import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import {
  REQUEST_DOC_MAX_BYTES,
  REQUEST_DOC_TYPE_KEYS,
  appealSchema,
  biographicFormSchema,
  type BiographicForm,
  type CitizenNotificationItem,
} from '@arkiva/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CitizenGuard, CitizenId, ZodPipe } from '../common/http';
import { RequestsService } from './requests.service';

const createSchema = z.object({ serviceType: z.enum(['BIOGRAFIKE', 'PRONESORE']) });
const docTypeSchema = z.object({ type: z.enum(REQUEST_DOC_TYPE_KEYS, { message: 'Lloj dokumenti i panjohur' }) });
const uuid = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () => new NotFoundException({ message: 'Nuk u gjet' }),
});

@Controller('requests')
@UseGuards(CitizenGuard)
export class RequestsController {
  constructor(
    private readonly service: RequestsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  list(@CitizenId() citizenId: string) {
    return this.service.list(citizenId);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@CitizenId() citizenId: string, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.service.create(citizenId, body.serviceType);
  }

  @Get(':id')
  async get(@CitizenId() citizenId: string, @Param('id', uuid) id: string) {
    const detail = await this.service.get(citizenId, id);
    // Qytetari e hapi kërkesën: njoftimet e saj quhen të lexuara
    await this.prisma.citizenNotification.updateMany({
      where: { citizenId, requestId: id, readAt: null },
      data: { readAt: new Date() },
    });
    return detail;
  }

  /** Ruajtja automatike e draftit */
  @Put(':id')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  save(
    @CitizenId() citizenId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(biographicFormSchema)) form: BiographicForm,
  ) {
    return this.service.save(citizenId, id, form);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CitizenId() citizenId: string, @Param('id', uuid) id: string) {
    return this.service.remove(citizenId, id);
  }

  @Post(':id/submit')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  submit(@CitizenId() citizenId: string, @Param('id', uuid) id: string) {
    return this.service.submit(citizenId, id);
  }

  /** Ankimi për përgjigjen, brenda 14 ditëve kalendarike */
  @Post(':id/appeal')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  appeal(
    @CitizenId() citizenId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(appealSchema)) body: z.output<typeof appealSchema>,
  ) {
    return this.service.appeal(citizenId, id, body.reasons);
  }

  @Post(':id/documents')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: REQUEST_DOC_MAX_BYTES + 1, files: 1, fields: 2 },
    }),
  )
  addDocument(
    @CitizenId() citizenId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(docTypeSchema)) body: z.infer<typeof docTypeSchema>,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.service.addDocument(citizenId, id, body.type, file);
  }

  @Get(':id/invoice.pdf')
  async invoice(
    @CitizenId() citizenId: string,
    @Param('id', uuid) id: string,
    @Query('lang') lang: string | undefined,
    @Query('fatura') kind: string | undefined,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.service.invoicePdf(
      citizenId,
      id,
      lang === 'en' ? 'en' : 'sq',
      kind === 'fletet' ? 'fletet' : 'tarifa',
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(pdf.length),
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdf);
  }

  @Post(':id/payment-slip')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: REQUEST_DOC_MAX_BYTES + 1, files: 1, fields: 1 },
    }),
  )
  uploadSlip(
    @CitizenId() citizenId: string,
    @Param('id', uuid) id: string,
    @Query('fatura') kind: string | undefined,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.service.uploadSlip(citizenId, id, file, kind === 'fletet' ? 'fletet' : 'tarifa');
  }

  @Get(':id/documents/:docId')
  async readDocument(
    @CitizenId() citizenId: string,
    @Param('id', uuid) id: string,
    @Param('docId', uuid) docId: string,
    @Res() res: Response,
  ) {
    const { doc, data } = await this.service.readDocument(citizenId, id, docId);
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Length': String(data.length),
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  }

  @Delete(':id/documents/:docId')
  @HttpCode(204)
  removeDocument(@CitizenId() citizenId: string, @Param('id', uuid) id: string, @Param('docId', uuid) docId: string) {
    return this.service.removeDocument(citizenId, id, docId);
  }
}

/** Njoftimet në llogarinë e qytetarit */
@Controller('notifications')
@UseGuards(CitizenGuard)
export class CitizenNotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CitizenId() citizenId: string): Promise<CitizenNotificationItem[]> {
    const rows = await this.prisma.citizenNotification.findMany({
      where: { citizenId },
      orderBy: { createdAt: 'desc' },
      take: 30,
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

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CitizenId() citizenId: string) {
    await this.prisma.citizenNotification.updateMany({
      where: { citizenId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@CitizenId() citizenId: string, @Param('id', uuid) id: string) {
    await this.prisma.citizenNotification.updateMany({
      where: { id, citizenId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}

@Module({ controllers: [RequestsController, CitizenNotificationsController], providers: [RequestsService] })
export class RequestsModule {}
