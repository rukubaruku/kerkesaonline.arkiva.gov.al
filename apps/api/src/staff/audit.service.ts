import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuditEntry, AuditPage } from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';
import { staffName } from './staff-http';

const PAGE = 50;

/** Fushat e metadata-s që shfaqen si lidhje, jo si tekst */
const HIDDEN_KEYS = new Set(['requestId', 'kodi']);

/** Regjistri i veprimeve, vetëm për superadminin */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async list(f: { staffId?: string; action?: string; q?: string; cursor?: string }): Promise<AuditPage> {
    const and: Prisma.AuditLogWhereInput[] = [];
    if (f.staffId) and.push({ actorType: 'PUNONJES', actorId: f.staffId });
    if (f.action && /^[A-Z_]{3,40}$/.test(f.action)) and.push({ action: f.action });
    if (f.cursor && /^\d+$/.test(f.cursor)) and.push({ id: { lt: BigInt(f.cursor) } });
    const term = f.q?.trim().toUpperCase().slice(0, 30);
    if (term) {
      // Kërkimi sipas kodit të kërkesës: veprimet mbi kërkesën dhe mbi dokumentet e saj
      const requests = await this.prisma.request.findMany({ where: { code: { contains: term } }, select: { id: true }, take: 20 });
      const ids = requests.map((r) => r.id);
      const docs = ids.length
        ? await this.prisma.document.findMany({ where: { requestId: { in: ids } }, select: { id: true } })
        : [];
      and.push({
        OR: [
          { entityType: 'Request', entityId: { in: ids } },
          { entityType: 'Document', entityId: { in: docs.map((d) => d.id) } },
        ],
      });
    }

    const rows = await this.prisma.auditLog.findMany({ where: { AND: and }, orderBy: { id: 'desc' }, take: PAGE + 1 });
    const page = rows.slice(0, PAGE);

    const staffIds = new Set<string>();
    const citizenIds = new Set<string>();
    const requestIds = new Set<string>();
    const docIds = new Set<string>();
    for (const r of page) {
      if (r.actorId) (r.actorType === 'QYTETAR' ? citizenIds : staffIds).add(r.actorId);
      if (r.entityType === 'Request') requestIds.add(r.entityId);
      const meta = (r.metadata ?? {}) as Record<string, unknown>;
      if (typeof meta.requestId === 'string') requestIds.add(meta.requestId);
      else if (r.entityType === 'Document') docIds.add(r.entityId);
    }
    // Regjistrimet e vjetra të pagesës mbanin faturën, jo kërkesën
    const invIds = page.filter((r) => r.entityType === 'Invoice').map((r) => r.entityId);
    const invoices = invIds.length
      ? await this.prisma.invoice.findMany({ where: { id: { in: invIds } }, select: { id: true, requestId: true } })
      : [];
    invoices.forEach((i) => requestIds.add(i.requestId));
    const invRequest = new Map(invoices.map((i) => [i.id, i.requestId]));
    const docs = docIds.size
      ? await this.prisma.document.findMany({ where: { id: { in: [...docIds] } }, select: { id: true, requestId: true } })
      : [];
    docs.forEach((d) => d.requestId && requestIds.add(d.requestId));
    const [staff, citizens, requests, allStaff] = await Promise.all([
      this.prisma.staff.findMany({ where: { id: { in: [...staffIds] } } }),
      this.prisma.citizen.findMany({ where: { id: { in: [...citizenIds] } }, select: { id: true, firstName: true, lastName: true } }),
      this.prisma.request.findMany({ where: { id: { in: [...requestIds] } }, select: { id: true, code: true } }),
      this.prisma.staff.findMany({ orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }] }),
    ]);
    const staffById = new Map(staff.map((s) => [s.id, staffName(s)]));
    const citizenById = new Map(citizens.map((c) => [c.id, `${c.firstName} ${c.lastName} (qytetar)`]));
    const requestById = new Map(requests.map((r) => [r.id, r]));
    const docRequest = new Map(docs.map((d) => [d.id, d.requestId]));

    const entries = page.map((r): AuditEntry => {
      const meta = (r.metadata ?? {}) as Record<string, unknown>;
      const reqId =
        r.entityType === 'Request'
          ? r.entityId
          : typeof meta.requestId === 'string'
            ? meta.requestId
            : r.entityType === 'Document'
              ? docRequest.get(r.entityId)
              : r.entityType === 'Invoice'
                ? invRequest.get(r.entityId)
                : undefined;
      const req = reqId ? requestById.get(reqId) : undefined;
      const details = Object.entries(meta)
        .filter(([k, v]) => !HIDDEN_KEYS.has(k) && v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · ');
      return {
        id: String(r.id),
        createdAt: r.createdAt.toISOString(),
        actorType: r.actorType,
        actor: r.actorId
          ? (r.actorType === 'QYTETAR' ? citizenById.get(r.actorId) : staffById.get(r.actorId)) ?? null
          : null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        request: req ? { id: req.id, code: req.code } : null,
        ip: r.ip,
        details: details || (r.action === 'STAFF_LOGIN_FAILED' ? `email: ${r.entityId}` : null),
      };
    });

    return {
      entries,
      next: rows.length > PAGE ? String(page[page.length - 1].id) : null,
      staff: allStaff.map((s) => ({ id: s.id, name: `${staffName(s)}${s.active ? '' : ' (joaktiv)'}` })),
    };
  }
}
