import { requestContext } from './common/request-context';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import session from 'express-session';
import { AppModule } from './app.module';
import { env } from './common/env';
import { PrismaSessionStore } from './common/session-store';
import { PrismaService } from './prisma/prisma.service';

declare module 'express-session' {
  interface SessionData {
    citizenId?: string;
    staffId?: string;
    /** Hyrja e punonjësit pas fjalëkalimit, në pritje të kodit me email */
    staffPending?: { id: string; codeHash: string; expires: number; attempts: number; sends: number; sentAt: number };
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true });
  const isProd = env.NODE_ENV === 'production';

  app.setGlobalPrefix('api');
  app.set('trust proxy', 1); // pas Nginx
  app.use(requestContext);
  app.disable('x-powered-by');
  app.enableCors({ origin: env.PORTAL_URL, credentials: true });

  // Sesionet ruhen në MySQL, në tabelën Session
  const store = new PrismaSessionStore(app.get(PrismaService));

  app.use(
    session({
      name: 'arkiva.sid',
      secret: env.SESSION_SECRET,
      store,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        maxAge: 8 * 60 * 60 * 1000, // 8 orë pa aktivitet
      },
    }),
  );

  app.enableShutdownHooks();
  await app.listen(env.PORT, env.HOST);
  console.log(`API po punon në http://${env.HOST}:${env.PORT}/api`);
}

bootstrap();
