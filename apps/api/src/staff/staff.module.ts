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
  forwardSchema,
  institutionEnum,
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
import { StaffAuthController } from './staff-auth.controller';
import { CurrentStaff, Roles, StaffGuard } from './staff-http';
import { StaffRequestsService } from './staff-requests.service';

// Nënshkruesi ngarkon shkresën e nënshkruar; MATERIAL_PERGJIGJE mbetet për përgjigjet e vjetra
const responseFileSchema = zod.object({
  type: zod.enum(['SHKRESE_PERCJELLESE', 'MATERIAL_PERGJIGJE']).default('SHKRESE_PERCJELLESE'),
});
/** Superadmini zgjedh institucionin kur vepron në vend të specialistit; specialisti përdor gjithmonë të vetin */
const institutionField = institutionEnum.optional();
const assignmentFileSchema = zod.object({ institution: institutionField });
const assignmentSubmitSchema = responsePagesSchema.extend({ institution: institutionField });
const appealForwardSchema = zod.object({ institutions: zod.array(institutionEnum).optional() });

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

  /* Informacioni dhe Përgjegjësi i sektorit: plotësimi, refuzimi dhe shpërndarja te specialistët */

  @Post(':id/return')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment, ...ROLE_GROUPS.distributor)
  returnForCompletion(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.returnForCompletion(staff, id, body.message);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  reject(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.reject(staff, id, body.message);
  }

  @Post(':id/forward')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.distributor)
  forward(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(forwardSchema)) body: z.output<typeof forwardSchema>,
  ) {
    return this.service.forward(staff, id, body.institutions);
  }

  /* Specialisti: përgjigjja e institucionit */

  @Post(':id/assignment/files')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.specialist)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: RESPONSE_FILE_MAX_BYTES + 1, files: 1, fields: 1 },
    }),
  )
  addAssignmentFile(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(assignmentFileSchema)) body: zod.infer<typeof assignmentFileSchema>,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.service.addAssignmentFile(staff, id, file, body.institution);
  }

  @Delete(':id/assignment/files/:docId')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.specialist)
  removeAssignmentFile(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Param('docId', uuid) docId: string,
    @Query('institution') institution?: string,
  ) {
    return this.service.removeAssignmentFile(staff, id, docId, institutionField.parse(institution || undefined));
  }

  @Post(':id/assignment/submit')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.specialist)
  submitAssignment(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(assignmentSubmitSchema)) body: z.output<typeof assignmentSubmitSchema>,
  ) {
    return this.service.submitAssignment(staff, id, body.pages, body.institution);
  }

  @Post(':id/assignment/reopen')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.specialist)
  reopenAssignment(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(assignmentFileSchema)) body: zod.infer<typeof assignmentFileSchema>,
  ) {
    return this.service.reopenAssignment(staff, id, body.institution);
  }

  /* Nënshkruesi: përgjigjja e nënshkruar; Informacioni: ankimet */

  /* Informacioni: përgjigjja dhe ankimet */

  @Post(':id/response/files')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.signer)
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
  @Roles(...ROLE_GROUPS.signer)
  removeResponseFile(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Param('docId', uuid) docId: string) {
    return this.service.removeResponseFile(staff, id, docId);
  }

  @Post(':id/response/send')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.signer)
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

  @Post(':id/appeal/escalate')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.payment)
  escalateAppeal(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string) {
    return this.service.escalateAppeal(staff, id);
  }

  @Post(':id/appeal/forward')
  @HttpCode(200)
  @Roles(...ROLE_GROUPS.distributor)
  forwardAppeal(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(appealForwardSchema)) body: zod.infer<typeof appealForwardSchema>,
  ) {
    return this.service.forwardAppeal(staff, id, body.institutions);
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
    StaffNotificationsController,
    AuditController,
    StaffMembersController,
    I18nController,
    StaffTranslationsController,
  ],
  providers: [
    StaffGuard,
    StaffRequestsService,
    StaffNotificationsService,
    AuditService,
    StaffMembersService,
    I18nService,
  ],
})
export class StaffModule {}
