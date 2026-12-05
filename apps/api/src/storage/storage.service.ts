import { Global, Injectable, Module } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { env } from '../common/env';

/**
 * Ruajtja e dokumenteve, e enkriptuar me AES-256-GCM.
 * Tani shkruan në disk; në prodhim zëvendësohet me MinIO pa ndryshuar pjesën tjetër të kodit.
 * Formati i skedarit: [12 bajte IV][16 bajte tag][të dhënat e enkriptuara]
 */
@Injectable()
export class StorageService {
  private readonly key = Buffer.from(env.STORAGE_KEY, 'base64');
  private readonly root = resolve(process.cwd(), env.STORAGE_DIR);

  async put(prefix: string, data: Buffer): Promise<{ storageKey: string; sha256: string }> {
    const storageKey = `${prefix}/${new Date().getFullYear()}/${randomUUID()}`;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    const file = this.pathOf(storageKey);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { mode: 0o600 });
    return { storageKey, sha256: createHash('sha256').update(data).digest('hex') };
  }

  async get(storageKey: string): Promise<Buffer> {
    const raw = await readFile(this.pathOf(storageKey));
    const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
  }

  async remove(storageKey: string): Promise<void> {
    await unlink(this.pathOf(storageKey)).catch(() => undefined);
  }

  private pathOf(storageKey: string) {
    const file = resolve(this.root, storageKey);
    if (!file.startsWith(this.root)) throw new Error('Çelës i pavlefshëm ruajtjeje');
    return file;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
