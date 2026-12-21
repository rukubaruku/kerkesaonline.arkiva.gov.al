import type { Prisma, PrismaClient } from '@prisma/client';
import type { StaffRole } from '@arkiva/shared';

type Db = PrismaClient | Prisma.TransactionClient;

/** Punonjësit aktivë me një nga rolet e dhëna */
export async function staffIdsWithRoles(db: Db, roles: StaffRole[]): Promise<string[]> {
  const all = await db.staff.findMany({ where: { active: true }, select: { id: true, roles: true } });
  return all
    .filter((s) => Array.isArray(s.roles) && (s.roles as string[]).some((r) => roles.includes(r as StaffRole)))
    .map((s) => s.id);
}

/** Njoftim në panel për secilin punonjës (pa përsëritje, pa autorin e veprimit) */
export async function notifyStaff(
  db: Db,
  staffIds: (string | null | undefined)[],
  requestId: string,
  text: string,
  exceptId?: string,
) {
  const ids = [...new Set(staffIds.filter((x): x is string => !!x && x !== exceptId))];
  if (ids.length) await db.staffNotification.createMany({ data: ids.map((staffId) => ({ staffId, requestId, text })) });
}

/** Specialistët aktivë të institucioneve të dhëna */
export async function specialistIds(db: Db, institutions: string[]): Promise<string[]> {
  const all = await db.staff.findMany({
    where: { active: true, institution: { in: institutions as never[] } },
    select: { id: true, roles: true },
  });
  return all.filter((s) => Array.isArray(s.roles) && (s.roles as string[]).includes('SPECIALIST')).map((s) => s.id);
}
