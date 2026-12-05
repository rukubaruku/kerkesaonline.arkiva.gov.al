import { Store, type SessionData } from 'express-session';
import type { PrismaService } from '../prisma/prisma.service';

const DEFAULT_TTL_MS = 8 * 60 * 60 * 1000;
const CLEANUP_EVERY_MS = 15 * 60 * 1000;

type Cb<T = void> = (err?: unknown, value?: T) => void;

/** Ruan sesionet në tabelën Session (MySQL) nëpërmjet Prisma */
export class PrismaSessionStore extends Store {
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {
    super();
    // Fshirja periodike e sesioneve të skaduara
    this.timer = setInterval(() => {
      this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
    }, CLEANUP_EVERY_MS);
    this.timer.unref();
  }

  private expiry(sess: SessionData) {
    const ms = sess.cookie?.maxAge ?? DEFAULT_TTL_MS;
    return new Date(Date.now() + ms);
  }

  get(sid: string, cb: Cb<SessionData | null>) {
    this.prisma.session
      .findUnique({ where: { sid } })
      .then((row) => {
        if (!row || row.expiresAt < new Date()) return cb(null, null);
        cb(null, JSON.parse(row.data) as SessionData);
      })
      .catch(cb);
  }

  set(sid: string, sess: SessionData, cb?: Cb) {
    const data = JSON.stringify(sess);
    const expiresAt = this.expiry(sess);
    this.prisma.session
      .upsert({ where: { sid }, create: { sid, data, expiresAt }, update: { data, expiresAt } })
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }

  touch(sid: string, sess: SessionData, cb?: Cb) {
    this.prisma.session
      .updateMany({ where: { sid }, data: { expiresAt: this.expiry(sess) } })
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }

  destroy(sid: string, cb?: Cb) {
    this.prisma.session
      .deleteMany({ where: { sid } })
      .then(() => cb?.())
      .catch((e) => cb?.(e));
  }
}
