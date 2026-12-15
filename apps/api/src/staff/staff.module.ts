import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  Delete,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Staff } from '@prisma/client';
import type { z } from 'zod';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { z as zod } from 'zod';
import {
  RESPONSE_FILE_MAX_BYTES,
  ROLE_GROUPS,
  confirmPaymentSchema,
  responsePagesSchema,
  staffMessageSchema,
  staffNoteSchema,
  staffMemberSchema,
  type StaffMessageInput,
} from '@arkiva/shared';
import { AuditService } from './audit.service';
import { StaffNotificationsService } from './notifications.service';
import { StaffMembersService } from './staff-members.service';
import { ZodPipe } from '../common/http';
import { I18nController, StaffTranslationsController } from '../i18n/i18n.controller';
import { I18nService } from '../i18n/i18n.service';
import { IdReviewsService } from './id-reviews.service';
import { StaffAuthController } from './staff-auth.controller';
import { CurrentStaff, Roles, StaffGuard } from './staff-http';
import { StaffRequestsService } from './staff-requests.service';

const responseFileSchema = zod.object({ type: zod.literal('MATERIAL_PERGJIGJE').default('MATERIAL_PERGJIGJE') });

const activeSchema = zod.object({ active: zod.boolean() });

const uuid = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () => new NotFoundException({ message: 'Nuk u gjet' }),
});

@Controller('staff/requests')
@UseGuards(StaffGuard)
export class StaffRequestsController {
  constructor(private readonly service: StaffRequestsService) {}

  @Get()
  queue(@CurrentStaff() staff: Staff, @Query('tab') tab?: string, @Query('q') q?: string) {
    return this.service.queue(staff, tab, q);
  }

  @Get(':id')
  get(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.get(id, staff);
  }

  @Get(':id/dossier.pdf')
  async dossier(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { pdf, fileName } = await this.service.dossier(staff, id, req.ip);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(pdf.length),
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  /* Informacioni */

  @Post(':id/confirm-payment')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  confirmPayment(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(confirmPaymentSchema)) body: z.output<typeof confirmPaymentSchema>,
  ) {
    return this.service.confirmPayment(staff, id, body);
  }

  @Post(':id/reject-slip')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  rejectSlip(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.rejectSlip(staff, id, body.message);
  }

  /* Fletët e përgjigjes */

  @Post(':id/pages')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  setPages(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(responsePagesSchema)) body: z.output<typeof responsePagesSchema>,
  ) {
    return this.service.setPages(staff, id, body.pages);
  }

  @Post(':id/pages/confirm-payment')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  confirmPagesPayment(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(confirmPaymentSchema)) body: z.output<typeof confirmPaymentSchema>,
  ) {
    return this.service.confirmPagesPayment(staff, id, body);
  }

  @Post(':id/pages/reject-slip')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  rejectPagesSlip(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.rejectPagesSlip(staff, id, body.message);
  }

  @Get(':id/pages/invoice.pdf')
  async pagesInvoice(@Param('id', uuid) id: string, @Query('lang') lang: string | undefined, @Res() res: Response) {
    const { pdf, fileName } = await this.service.pagesInvoicePdf(id, lang === 'en' ? 'en' : 'sq');
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(pdf.length),
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  /* Përgjegjësi i Sektorit */

  @Post(':id/return')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.head)
  returnForCompletion(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.returnForCompletion(staff, id, body.message);
  }

  @Post(':id/ready')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.head)
  markReady(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.markReady(staff, id);
  }

  /* Superadmini, ose përgjegjësi gjatë trajtimit */

  @Post(':id/reject')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.head)
  reject(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.reject(staff, id, body.message);
  }

  /* Informacioni: përgjigjja dhe ankimet */

  @Post(':id/response/files')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: RESPONSE_FILE_MAX_BYTES + 1, files: 1, fields: 1 },
    }),
  )
  addResponseFile(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(responseFileSchema)) body: zod.infer<typeof responseFileSchema>,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.service.addResponseFile(staff, id, body.type, file);
  }

  @Delete(':id/response/files/:docId')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  removeResponseFile(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Param('docId', uuid) docId: string) {
    return this.service.removeResponseFile(staff, id, docId);
  }

  @Post(':id/response/send')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  sendResponse(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.sendResponse(staff, id);
  }

  @Post(':id/appeal/reject')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  rejectAppeal(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.rejectAppeal(staff, id, body.message);
  }

  @Post(':id/appeal/revise')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  reviseAppeal(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.reviseAppeal(staff, id);
  }

  @Post(':id/appeal/forward')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  forwardAppeal(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.forwardAppeal(staff, id);
  }

  @Post(':id/notes')
  @HttpCode(200)
  addNote(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffNoteSchema)) body: { text: string },
  ) {
    return this.service.addNote(staff, id, body.text);
  }
}

@Controller('staff/documents')
@UseGuards(StaffGuard)
export class StaffDocumentsController {
  constructor(private readonly service: StaffRequestsService) {}

  @Get(':docId')
  async read(
    @CurrentStaff() staff: Staff,
    @Param('docId', uuid) docId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { doc, data } = await this.service.readDocument(staff, docId, req.ip);
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Length': String(data.length),
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  }
}

@Controller('staff/id-reviews')
@UseGuards(StaffGuard)
@Roles(...ROLE_GROUPS.payment)
export class IdReviewsController {
  constructor(private readonly service: IdReviewsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post(':id/approve')
  @HttpCode(204)
  approve(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.approve(staff, id);
  }

  @Post(':id/reject')
  @HttpCode(204)
  reject(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.reject(staff, id, body.message);
  }
}

@Controller('staff/notifications')
@UseGuards(StaffGuard)
export class StaffNotificationsController {
  constructor(private readonly service: StaffNotificationsService) {}

  @Get()
  list(@CurrentStaff() staff: Staff) {
    return this.service.list(staff);
  }

  @Post('read-all')
  @HttpCode(204)
  readAll(@CurrentStaff() staff: Staff) {
    return this.service.markAllRead(staff);
  }

  @Post(':id/read')
  @HttpCode(204)
  read(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.markRead(staff, id);
  }
}

@Controller('staff/audit')
@UseGuards(StaffGuard)
@Roles('ADMIN')
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Get()
  list(
    @Query('staffId') staffId?: string,
    @Query('action') action?: string,
    @Query('q') q?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.service.list({ staffId, action, q, cursor });
  }
}

@Controller('staff/members')
@UseGuards(StaffGuard)
@Roles('ADMIN')
export class StaffMembersController {
  constructor(private readonly service: StaffMembersService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @HttpCode(201)
  create(@CurrentStaff() staff: Staff, @Body(new ZodPipe(staffMemberSchema)) body: z.output<typeof staffMemberSchema>) {
    return this.service.create(staff, body);
  }

  @Post(':id')
  @HttpCode(200)
  update(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMemberSchema)) body: z.output<typeof staffMemberSchema>,
  ) {
    return this.service.update(staff, id, body);
  }

  @Post(':id/active')
  @HttpCode(200)
  setActive(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(activeSchema)) body: { active: boolean },
  ) {
    return this.service.setActive(staff, id, body.active);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.resetPassword(staff, id);
  }
}

@Module({
  controllers: [
    StaffAuthController,
    StaffRequestsController,
    StaffDocumentsController,
    IdReviewsController,
    StaffNotificationsController,
    AuditController,
    StaffMembersController,
    I18nController,
    StaffTranslationsController,
  ],
  providers: [
    StaffGuard,
    StaffRequestsService,
    IdReviewsService,
    StaffNotificationsService,
    AuditService,
    StaffMembersService,
    I18nService,
  ],
})
export class StaffModule {}
