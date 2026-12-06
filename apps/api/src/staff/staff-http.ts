import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Staff } from '@prisma/client';
import type { StaffRole } from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';

const ROLES_KEY = 'staffRoles';
const PENDING_PASSWORD_KEY = 'allowPendingPassword';
/** Lejohet edhe kur punonjësi ende nuk ka ndryshuar fjalëkalimin e përkohshëm */
export const AllowPendingPassword = () => SetMetadata(PENDING_PASSWORD_KEY, true);
/** Kufizon një veprim te rolet e dhëna; pa të, lejohet çdo punonjës aktiv */
export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);

type StaffRequest = Request & { staff?: Staff };

export const staffRoles = (s: Pick<Staff, 'roles'>): StaffRole[] => (Array.isArray(s.roles) ? (s.roles as StaffRole[]) : []);

/** Lejon vetëm punonjësit aktivë; kontrollon rolin në çdo kërkesë, jo vetëm në hyrje */
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<StaffRequest>();
    const id = req.session?.staffId;
    if (!id) throw new UnauthorizedException({ message: 'Hyni në panel për të vazhduar' });
    const staff = await this.prisma.staff.findUnique({ where: { id } });
    if (!staff?.active) {
      req.session.staffId = undefined;
      throw new UnauthorizedException({ message: 'Llogaria nuk është aktive' });
    }
    const needed = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (staff.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(PENDING_PASSWORD_KEY, [ctx.getHandler(), ctx.getClass()]))
      throw new ForbiddenException({ message: 'Vendosni fjalëkalimin tuaj para se të vazhdoni', code: 'MUST_CHANGE_PASSWORD' });
    // Superadmini lejohet në çdo veprim
    const roles = staffRoles(staff);
    if (needed?.length && !roles.includes('ADMIN') && !roles.some((r) => needed.includes(r)))
      throw new ForbiddenException({ message: 'Ky veprim nuk lejohet për rolin tuaj' });
    req.staff = staff;
    return true;
  }
}

export const CurrentStaff = createParamDecorator((_: unknown, ctx: ExecutionContext): Staff => {
  const staff = ctx.switchToHttp().getRequest<StaffRequest>().staff;
  if (!staff) throw new ForbiddenException();
  return staff;
});

export const isAdmin = (s: Pick<Staff, 'roles'>) => staffRoles(s).includes('ADMIN');

export const staffName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName}`;
