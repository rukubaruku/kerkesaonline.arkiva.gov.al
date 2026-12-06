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
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Staff } from '@prisma/client';
import type { z } from 'zod';
import {
  RECEPTION_ROLES,
  approveIdSchema,
  confirmPaymentSchema,
  staffMessageSchema,
  staffNoteSchema,
  type StaffMessageInput,
} from '@arkiva/shared';
import { ZodPipe } from '../common/http';
import { IdReviewsService } from './id-reviews.service';
import { StaffAuthController } from './staff-auth.controller';
import { CurrentStaff, Roles, StaffGuard } from './staff-http';
import { StaffRequestsService } from './staff-requests.service';

const uuid = new ParseUUIDPipe({ version: '4', exceptionFactory: () => new NotFoundException({ message: 'Nuk u gjet' }) });

@Controller('staff/requests')
@UseGuards(StaffGuard)
export class StaffRequestsController {
  constructor(private readonly service: StaffRequestsService) {}

  @Get()
  queue(@Query('status') status?: string, @Query('q') q?: string) {
    return this.service.queue(status, q);
  }

  @Get(':id')
  get(@Param('id', uuid) id: string) {
    return this.service.get(id);
  }

  @Get(':id/dossier.pdf')
  async dossier(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Req() req: Request, @Res() res: Response) {
    const { pdf, fileName } = await this.service.dossier(staff, id, req.ip);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(pdf.length),
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  @Post(':id/confirm-payment')
  @HttpCode(200)
  @Roles(...RECEPTION_ROLES)
  confirmPayment(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Body(new ZodPipe(confirmPaymentSchema)) body: z.output<typeof confirmPaymentSchema>) {
    return this.service.confirmPayment(staff, id, body);
  }

  @Post(':id/reject-slip')
  @HttpCode(200)
  @Roles(...RECEPTION_ROLES)
  rejectSlip(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput) {
    return this.service.rejectSlip(staff, id, body.message);
  }

  @Post(':id/return')
  @HttpCode(200)
  @Roles(...RECEPTION_ROLES)
  returnForCompletion(
    @CurrentStaff() staff: Staff,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput,
  ) {
    return this.service.returnForCompletion(staff, id, body.message);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles(...RECEPTION_ROLES)
  reject(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput) {
    return this.service.reject(staff, id, body.message);
  }

  @Post(':id/notes')
  @HttpCode(200)
  addNote(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Body(new ZodPipe(staffNoteSchema)) body: { text: string }) {
    return this.service.addNote(staff, id, body.text);
  }
}

@Controller('staff/documents')
@UseGuards(StaffGuard)
export class StaffDocumentsController {
  constructor(private readonly service: StaffRequestsService) {}

  @Get(':docId')
  async read(@CurrentStaff() staff: Staff, @Param('docId', uuid) docId: string, @Req() req: Request, @Res() res: Response) {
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
@Roles(...RECEPTION_ROLES)
export class IdReviewsController {
  constructor(private readonly service: IdReviewsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post(':id/approve')
  @HttpCode(204)
  approve(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Body(new ZodPipe(approveIdSchema)) body: z.output<typeof approveIdSchema>) {
    return this.service.approve(staff, id, body);
  }

  @Post(':id/reject')
  @HttpCode(204)
  reject(@CurrentStaff() staff: Staff, @Param('id', uuid) id: string, @Body(new ZodPipe(staffMessageSchema)) body: StaffMessageInput) {
    return this.service.reject(staff, id, body.message);
  }
}

@Module({
  controllers: [StaffAuthController, StaffRequestsController, StaffDocumentsController, IdReviewsController],
  providers: [StaffGuard, StaffRequestsService, IdReviewsService],
})
export class StaffModule {}
