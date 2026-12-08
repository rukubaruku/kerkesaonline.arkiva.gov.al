import { Body, Controller, Get, Header, Put, Req, Res, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { Staff } from '@prisma/client';
import { translationSchema, type TranslationInput } from '@arkiva/shared';
import { ZodPipe } from '../common/http';
import { CurrentStaff, Roles, StaffGuard } from '../staff/staff-http';
import { I18nService } from './i18n.service';

/** Fjalori anglisht për portalin (publik: e përdorin edhe vizitorët pa llogari) */
@Controller('i18n')
@SkipThrottle()
export class I18nController {
  constructor(private readonly service: I18nService) {}

  @Get('en')
  async en(@Req() req: Request, @Res() res: Response) {
    const dict = await this.service.dictionary();
    const etag = `"${dict.version}"`;
    res.set({ ETag: etag, 'Cache-Control': 'no-cache' });
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    res.json(dict);
  }
}

/** Menuja "Përkthime" e superadminit */
@Controller('staff/translations')
@UseGuards(StaffGuard)
@Roles('ADMIN')
export class StaffTranslationsController {
  constructor(private readonly service: I18nService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.service.list();
  }

  @Put()
  save(@CurrentStaff() staff: Staff, @Body(new ZodPipe(translationSchema)) body: TranslationInput) {
    return this.service.save(staff, body);
  }
}
