import { Injectable } from '@nestjs/common';
import type { Staff } from '@prisma/client';
import type { StaffNotificationItem } from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';

/** Njoftimet në panelin e punonjësit (p.sh. kërkesa erdhi për zgjidhje ose për nënshkrim) */
@Injectable()
export class StaffNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(staff: Staff): Promise<StaffNotificationItem[]> {
    const rows = await this.prisma.staffNotification.findMany({
      where: { staffId: staff.id },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: { request: { select: { code: true } } },
    });
    return rows.map((n) => ({
      id: n.id,
      text: n.text,
      requestId: n.requestId,
      requestCode: n.request?.code ?? null,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  async markRead(staff: Staff, id: string) {
    await this.prisma.staffNotification.updateMany({
      where: { id, staffId: staff.id, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(staff: Staff) {
    await this.prisma.staffNotification.updateMany({
      where: { staffId: staff.id, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
