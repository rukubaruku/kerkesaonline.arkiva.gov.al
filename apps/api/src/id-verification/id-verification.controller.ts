import { Body, Controller, Get, Module, Post, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { ID_IMAGE_MAX_BYTES, idDetailsSchema } from '@arkiva/shared';
import { CitizenGuard, CitizenId, ZodPipe } from '../common/http';
import { IdVerificationService } from './id-verification.service';
import { MrzReader } from './mrz-reader';

type Files = { front?: Express.Multer.File[]; back?: Express.Multer.File[]; selfie?: Express.Multer.File[] };

@Controller('id-verification')
@UseGuards(CitizenGuard)
export class IdVerificationController {
  constructor(private readonly service: IdVerificationService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'front', maxCount: 1 },
        { name: 'back', maxCount: 1 },
        { name: 'selfie', maxCount: 1 },
      ],
      { storage: memoryStorage(), limits: { fileSize: ID_IMAGE_MAX_BYTES + 1, files: 3, fields: 4 } },
    ),
  )
  submit(
    @CitizenId() citizenId: string,
    @Body(new ZodPipe(idDetailsSchema)) body: { documentNumber: string; nid: string },
    @UploadedFiles() files: Files,
  ) {
    return this.service.submit(citizenId, body, files?.front?.[0], files?.back?.[0], files?.selfie?.[0]);
  }

  @Get('latest')
  latest(@CitizenId() citizenId: string) {
    return this.service.latest(citizenId);
  }
}

@Module({ controllers: [IdVerificationController], providers: [IdVerificationService, MrzReader] })
export class IdVerificationModule {}
