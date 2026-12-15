import { Body, Controller, Get, Module, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { ID_IMAGE_MAX_BYTES, idDetailsSchema, type IdDetailsData } from '@arkiva/shared';
import { CitizenGuard, CitizenId, ZodPipe } from '../common/http';
import { IdVerificationService } from './id-verification.service';

/** Multer për foton e kartës (ana e përparme), në kujtesë: ruhet e enkriptuar nga StorageService */
export const cardUpload = (fields: number) =>
  FileInterceptor('front', {
    storage: memoryStorage(),
    limits: { fileSize: ID_IMAGE_MAX_BYTES + 1, files: 1, fields },
  });

@Controller('id-verification')
@UseGuards(CitizenGuard)
export class IdVerificationController {
  constructor(private readonly service: IdVerificationService) {}

  /** Karta e re pas refuzimit nga Informacioni */
  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(cardUpload(2))
  submit(
    @CitizenId() citizenId: string,
    @Body(new ZodPipe(idDetailsSchema)) body: IdDetailsData,
    @UploadedFile() front: Express.Multer.File | undefined,
  ) {
    return this.service.resubmit(citizenId, body.documentNumber, front);
  }

  @Get('latest')
  latest(@CitizenId() citizenId: string) {
    return this.service.latest(citizenId);
  }
}

@Module({
  controllers: [IdVerificationController],
  providers: [IdVerificationService],
  exports: [IdVerificationService],
})
export class IdVerificationModule {}
