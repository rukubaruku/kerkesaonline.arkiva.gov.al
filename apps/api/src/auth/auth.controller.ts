import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  loginSchema,
  profileEmailSchema,
  profilePasswordSchema,
  profilePhoneSchema,
  registerSchema,
  verifyEmailSchema,
  type LoginInput,
  type RegisterData,
  type VerifyEmailInput,
} from '@arkiva/shared';
import { AuthService } from './auth.service';
import { CitizenGuard, CitizenId, ZodPipe, endSession, startSession } from '../common/http';
import { IdVerificationModule, cardUpload } from '../id-verification/id-verification.controller';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(cardUpload(12))
  async register(
    @Body(new ZodPipe(registerSchema)) body: RegisterData,
    @UploadedFile() front: Express.Multer.File | undefined,
    @Req() req: Request,
  ) {
    const citizen = await this.auth.register(body, front);
    await startSession(req, citizen.id);
    return this.auth.me(citizen.id);
  }

  @Post('verify-email')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyEmail(@CitizenId() id: string, @Body(new ZodPipe(verifyEmailSchema)) body: VerifyEmailInput) {
    await this.auth.verifyEmail(id, body.code);
    return this.auth.me(id);
  }

  @Post('resend-code')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async resendCode(@CitizenId() id: string) {
    await this.auth.resendCode(id);
    return this.auth.me(id);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() req: Request) {
    const citizen = await this.auth.login(body);
    await startSession(req, citizen.id);
    return this.auth.me(citizen.id);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request) {
    await endSession(req);
  }

  @Get('me')
  @UseGuards(CitizenGuard)
  me(@CitizenId() id: string) {
    return this.auth.me(id);
  }

  /* ───────────── Profili ───────────── */

  @Post('profile/phone')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  async changePhone(@CitizenId() id: string, @Body(new ZodPipe(profilePhoneSchema)) body: { phone: string }) {
    await this.auth.changePhone(id, body.phone);
    return this.auth.me(id);
  }

  @Post('profile/password')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async changePassword(
    @CitizenId() id: string,
    @Body(new ZodPipe(profilePasswordSchema)) body: { currentPassword: string; password: string },
  ) {
    await this.auth.changePassword(id, body.currentPassword, body.password);
    return this.auth.me(id);
  }

  @Post('profile/email')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async requestEmailChange(
    @CitizenId() id: string,
    @Body(new ZodPipe(profileEmailSchema)) body: { email: string; password: string },
  ) {
    await this.auth.requestEmailChange(id, body.email, body.password);
    return this.auth.me(id);
  }

  @Post('profile/email/confirm')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async confirmEmailChange(@CitizenId() id: string, @Body(new ZodPipe(verifyEmailSchema)) body: VerifyEmailInput) {
    await this.auth.confirmEmailChange(id, body.code);
    return this.auth.me(id);
  }

  @Post('profile/email/cancel')
  @HttpCode(200)
  @UseGuards(CitizenGuard)
  async cancelEmailChange(@CitizenId() id: string) {
    await this.auth.cancelEmailChange(id);
    return this.auth.me(id);
  }
}

@Module({
  imports: [IdVerificationModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
