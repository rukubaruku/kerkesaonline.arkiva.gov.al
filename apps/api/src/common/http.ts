import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  PipeTransform,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';
import type { ZodTypeAny, z } from 'zod';

/** Validon trupin e kërkesës me një skemë Zod nga paketa e përbashkët */
export class ZodPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const fieldErrors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || '_';
      fieldErrors[key] ??= issue.message;
    }
    throw new BadRequestException({ message: 'Kontrolloni fushat e shënuara', fieldErrors });
  }
}

/** Gabim me mesazh për një fushë të caktuar të formularit */
export const fieldError = (field: string, message: string) =>
  new BadRequestException({ message, fieldErrors: { [field]: message } });

/** Lejon vetëm qytetarët e identifikuar */
@Injectable()
export class CitizenGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!req.session?.citizenId) throw new UnauthorizedException({ message: 'Hyni në llogari për të vazhduar' });
    return true;
  }
}

export const CitizenId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.session?.citizenId) throw new ForbiddenException();
  return req.session.citizenId;
});

/** Krijon sesion të ri (kundër fiksimit të sesionit) dhe ruan qytetarin në të */
export const startSession = (req: Request, citizenId: string) =>
  new Promise<void>((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.citizenId = citizenId;
      req.session.save((err2) => (err2 ? reject(err2) : resolve()));
    });
  });

export const endSession = (req: Request) =>
  new Promise<void>((resolve) => req.session.destroy(() => resolve()));
