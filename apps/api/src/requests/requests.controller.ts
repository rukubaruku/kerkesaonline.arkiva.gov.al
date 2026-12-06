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
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { REQUEST_DOC_MAX_BYTES, REQUEST_DOC_TYPE_KEYS, biographicFormSchema, type BiographicForm } from '@arkiva/shared';
import { CitizenGuard, CitizenId, ZodPipe } from '../common/http';
import { RequestsService } from './requests.service';

const createSchema = z.object({ serviceType: z.enum(['BIOGRAFIKE', 'PRONESORE']) });
const docTypeSchema = z.object({ type: z.enum(REQUEST_DOC_TYPE_KEYS, { message: 'Lloj dokumenti i panjohur' }) });
const uuid = new ParseUUIDPipe({ version: '4', exceptionFactory: () => new NotFoundException({ message: 'Nuk u gjet' }) });

@Controller('requests')
@UseGuards(CitizenGuard)
export class RequestsController {
  constructor(private readonly service: RequestsService) {}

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
  get(@CitizenId() citizenId: string, @Param('id', uuid) id: string) {
    return this.service.get(citizenId, id);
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

  @Post(':id/documents')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: REQUEST_DOC_MAX_BYTES + 1, files: 1, fields: 2 } }),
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
  async invoice(@CitizenId() citizenId: string, @Param('id', uuid) id: string, @Res() res: Response) {
    const { pdf, filename } = await this.service.invoicePdf(citizenId, id);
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
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: REQUEST_DOC_MAX_BYTES + 1, files: 1, fields: 1 } }),
  )
  uploadSlip(@CitizenId() citizenId: string, @Param('id', uuid) id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.service.uploadSlip(citizenId, id, file);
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

@Module({ controllers: [RequestsController], providers: [RequestsService] })
export class RequestsModule {}
