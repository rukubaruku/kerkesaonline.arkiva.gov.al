import type { Priority, ServiceType } from '@prisma/client';
import { NORMAL_WORK_DAYS } from '@arkiva/shared';

const key = (d: Date) => d.toISOString().slice(0, 10);

/** Shton ditë pune: pa të shtunat, të dielat dhe festat zyrtare (tabela Holiday) */
export function addWorkDays(from: Date, days: number, holidays: Set<string>): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidays.has(key(d))) left -= 1;
  }
  return d;
}

/**
 * Afati i përgjigjes, nga momenti i konfirmimit të pagesës.
 * Normal: biografike 15 ditë pune, pronësore 23; i përshpejtuar: biografike 3 ditë pune (24 orë për dokumentet shkollore), pronësore 5.
 */
export function deadlineFrom(
  start: Date,
  service: ServiceType,
  priority: Priority,
  onlySchool: boolean,
  holidays: Set<string>,
  config?: { deadlineWorkDays: number | null; deadlineHours: number | null } | null,
): Date {
  if (priority === 'PERSHPEJTUAR' && service === 'BIOGRAFIKE' && onlySchool)
    return new Date(start.getTime() + (config?.deadlineHours ?? 24) * 3600_000);
  const days =
    config?.deadlineWorkDays ?? (priority === 'NORMAL' ? NORMAL_WORK_DAYS[service] : service === 'BIOGRAFIKE' ? 3 : 5);
  return addWorkDays(start, days, holidays);
}

export const holidaySet = (rows: { date: Date }[]) => new Set(rows.map((r) => key(r.date)));
