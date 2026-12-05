import { Body, Controller, Get, HttpCode, Module, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  loginSchema,
  registerSchema,
  verifyEmailSchema,
  type LoginInput,
  type RegisterData,
  type VerifyEmailInput,
} from '@arkiva/shared';
import { AuthService } from './auth.service';
import { CitizenGuard, CitizenId, ZodPipe, endSession, startSession } from '../common/http';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async register(@Body(new ZodPipe(registerSchema)) body: RegisterData, @Req() req: Request) {
    const citizen = await this.auth.register(body);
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
}

@Module({ controllers: [AuthController], providers: [AuthService], exports: [AuthService] })
export class AuthModule {}
