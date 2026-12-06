import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Staff } from '@prisma/client';
import argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import type { z } from 'zod';
import type { StaffMember, StaffMemberSaved, StaffRole, staffMemberSchema } from '@arkiva/shared';
import { fieldError } from '../common/http';
import { currentIp } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { staffName, staffRoles } from './staff-http';

type MemberInput = z.output<typeof staffMemberSchema>;

/** Pa shkronja që ngatërrohen (0/O, 1/l/I) */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Fjalëkalim i përkohshëm, p.sh. "k7Qm-xP4a-Wn9r" */
export function tempPassword(): string {
  for (;;) {
    const p = Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')).join('-');
    if (/\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p)) return p;
  }
}

/** Menaxhimi i punonjësve nga superadmini; çdo ndryshim shkon në regjistër */
@Injectable()
export class StaffMembersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<StaffMember[]> {
    const [all, open] = await Promise.all([
      this.prisma.staff.findMany({ orderBy: [{ active: 'desc' }, { firstName: 'asc' }, { lastName: 'asc' }] }),
      this.prisma.request.groupBy({ by: ['assignedToId'], where: { status: 'NE_SHQYRTIM', assignedToId: { not: null } }, _count: true }),
    ]);
    const openBy = new Map(open.map((o) => [o.assignedToId, o._count]));
    return all.map((s) => this.dto(s, openBy.get(s.id) ?? 0));
  }

  async create(admin: Staff, input: MemberInput): Promise<StaffMemberSaved> {
    const password = tempPassword();
    try {
      const member = await this.prisma.$transaction(async (tx) => {
        const s = await tx.staff.create({
          data: {
            email: input.email,
            firstName: input.firstName,
            lastName: input.lastName,
            roles: input.roles,
            passwordHash: await argon2.hash(password),
            mustChangePassword: true,
            createdById: admin.id,
          },
        });
        await this.audit(tx, admin, 'STAFF_CREATED', s, { email: s.email, rolet: input.roles.join(', ') });
        return s;
      });
      return { member: this.dto(member, 0), tempPassword: password };
    } catch (e) {
      throw this.duplicate(e);
    }
  }

  async update(admin: Staff, id: string, input: MemberInput): Promise<StaffMemberSaved> {
    const s = await this.find(id);
    const before = staffRoles(s);
    if (s.id === admin.id && !input.roles.includes('ADMIN'))
      throw fieldError('roles', 'Nuk mund t’ia hiqni vetes rolin e superadminit');
    if (before.includes('ADMIN') && !input.roles.includes('ADMIN')) await this.assertOtherAdmin(s.id);

    const changes: Record<string, string> = {};
    if (s.email !== input.email) changes.email = `${s.email} → ${input.email}`;
    if (s.firstName !== input.firstName || s.lastName !== input.lastName)
      changes.emri = `${staffName(s)} → ${input.firstName} ${input.lastName}`;
    if ([...before].sort().join() !== [...input.roles].sort().join()) changes.rolet = `${before.join(', ')} → ${input.roles.join(', ')}`;
    if (!Object.keys(changes).length) return { member: await this.member(id) };

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.staff.update({
          where: { id },
          data: { email: input.email, firstName: input.firstName, lastName: input.lastName, roles: input.roles },
        });
        await this.audit(tx, admin, 'STAFF_UPDATED', s, changes);
      });
    } catch (e) {
      throw this.duplicate(e);
    }
    return { member: await this.member(id) };
  }

  /**
   * Çaktivizimi: punonjësi del menjëherë nga paneli dhe nuk hyn më.
   * Kërkesat që kishte në shqyrtim kthehen në radhën e sektorit.
   */
  async setActive(admin: Staff, id: string, active: boolean): Promise<StaffMemberSaved> {
    const s = await this.find(id);
    if (s.active === active) return { member: await this.member(id) };
    if (!active && s.id === admin.id) throw new BadRequestException({ message: 'Nuk mund ta çaktivizoni llogarinë tuaj' });
    if (!active && staffRoles(s).includes('ADMIN')) await this.assertOtherAdmin(s.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.staff.update({ where: { id }, data: { active } });
      let released = 0;
      if (!active) {
        const open = await tx.request.findMany({ where: { assignedToId: id, status: 'NE_SHQYRTIM' }, select: { id: true } });
        for (const r of open) {
          await tx.request.update({ where: { id: r.id }, data: { status: 'PRANUAR', assignedToId: null } });
          await tx.statusHistory.create({
            data: {
              requestId: r.id,
              fromStatus: 'NE_SHQYRTIM',
              toStatus: 'PRANUAR',
              internalNote: `${staffName(s)} u çaktivizua; kërkesa u kthye në radhën e sektorit`,
              changedById: admin.id,
              changedByActor: 'PUNONJES',
            },
          });
        }
        released = open.length;
        await this.endSessions(tx, id);
      }
      await this.audit(tx, admin, active ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED', s, released ? { 'kërkesa të liruara': String(released) } : undefined);
    });
    return { member: await this.member(id) };
  }

  /** Fjalëkalim i ri i përkohshëm; sesionet e hapura të punonjësit mbyllen */
  async resetPassword(admin: Staff, id: string): Promise<StaffMemberSaved> {
    const s = await this.find(id);
    if (s.id === admin.id) throw new BadRequestException({ message: 'Fjalëkalimin tuaj e ndryshoni te „Fjalëkalimi im”' });
    const password = tempPassword();
    await this.prisma.$transaction(async (tx) => {
      await tx.staff.update({ where: { id }, data: { passwordHash: await argon2.hash(password), mustChangePassword: true } });
      await this.endSessions(tx, id);
      await this.audit(tx, admin, 'STAFF_PASSWORD_RESET', s);
    });
    return { member: await this.member(id), tempPassword: password };
  }

  /* ───────────── Ndihmëse ───────────── */

  private async find(id: string) {
    const s = await this.prisma.staff.findUnique({ where: { id } });
    if (!s) throw new NotFoundException({ message: 'Punonjësi nuk u gjet' });
    return s;
  }

  private async member(id: string) {
    const s = await this.find(id);
    const open = await this.prisma.request.count({ where: { assignedToId: id, status: 'NE_SHQYRTIM' } });
    return this.dto(s, open);
  }

  /** Sistemi nuk mbetet kurrë pa superadmin aktiv */
  private async assertOtherAdmin(exceptId: string) {
    const admins = await this.prisma.staff.findMany({ where: { active: true, id: { not: exceptId } } });
    if (!admins.some((a) => staffRoles(a).includes('ADMIN')))
      throw new ConflictException({ message: 'Duhet të mbetet të paktën një superadmin aktiv' });
  }

  private endSessions(tx: Prisma.TransactionClient, staffId: string) {
    return tx.session.deleteMany({ where: { data: { contains: `"staffId":"${staffId}"` } } });
  }

  private duplicate(e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      return fieldError('email', 'Ky email i përket një punonjësi tjetër');
    return e;
  }

  private dto(s: Staff, openRequests: number): StaffMember {
    return {
      id: s.id,
      email: s.email,
      firstName: s.firstName,
      lastName: s.lastName,
      roles: staffRoles(s) as StaffRole[],
      active: s.active,
      mustChangePassword: s.mustChangePassword,
      lastLoginAt: s.lastLoginAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
      openRequests,
    };
  }

  private audit(tx: Prisma.TransactionClient, admin: Staff, action: string, target: Staff, details?: Record<string, string>) {
    return tx.auditLog.create({
      data: {
        actorType: 'PUNONJES',
        actorId: admin.id,
        action,
        entityType: 'Staff',
        entityId: target.id,
        ip: currentIp(),
        metadata: { punonjësi: staffName(target), ...details },
      },
    });
  }
}
