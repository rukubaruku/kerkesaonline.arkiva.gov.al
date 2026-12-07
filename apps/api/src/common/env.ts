import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

// Lexon .env pa paketa shtesë (Node 22 ka process.loadEnvFile)
const envFile = resolve(process.cwd(), '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  // Vetëm 127.0.0.1: API-ja arrihet nga jashtë vetëm përmes Nginx
  HOST: z.string().default('127.0.0.1'),
  DATABASE_URL: z.string().min(1),
  PORTAL_URL: z.string().url().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET duhet të ketë të paktën 32 karaktere'),
  CODE_SECRET: z.string().min(32, 'CODE_SECRET duhet të ketë të paktën 32 karaktere'),
  STORAGE_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'STORAGE_KEY duhet të jetë 32 bajte në base64'),
  STORAGE_DIR: z.string().default('../../storage'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  // Verifikimi me dy hapa i punonjësve (kodi me email). "off" vetëm në emergjencë, kur SMTP nuk punon.
  STAFF_2FA: z.enum(['on', 'off']).default('on'),
  // Verifikimi i kartës së identitetit të qytetarit (foto + MRZ + kontroll manual).
  // Përkohësisht i çaktivizuar: qytetari verifikon vetëm email-in. "on" e rikthen.
  CITIZEN_ID_CHECK: z.enum(['on', 'off']).default('off'),
  MAIL_FROM: z.string().default('Arkiva Online <no-reply@example.al>'),
  // Fatura: përfituesi dhe të dhënat bankare ku paguan qytetari.
  // Të dhënat bankare shkruhen si tekst i lirë në dy skedarë (lexohen në çdo faturë, pa rinisje).
  INVOICE_BENEFICIARY: orDefault(z.string().default('Drejtoria e Përgjithshme e Arkivave')),
  INVOICE_BENEFICIARY_EN: orDefault(z.string().default('General Directorate of Archives')),
  INVOICE_ADDRESS: orDefault(z.string().default('Rruga "Jordan Misja" 8303, Tiranë, Shqipëri')),
  INVOICE_ADDRESS_EN: orDefault(z.string().default('"Jordan Misja" Street 8303, Tirana, Albania')),
  INVOICE_BANK_DOMESTIC_FILE: orDefault(z.string().default('/etc/kerkesaonline/banka-shqiperi.txt')),
  INVOICE_BANK_FOREIGN_FILE: orDefault(z.string().default('/etc/kerkesaonline/banka-jashte.txt')),
  // Mënyra e vjetër (nëse skedarët mungojnë): "Banka|IBAN;..." dhe "Banka|IBAN|SWIFT;..."
  INVOICE_NIPT: z.string().optional().default(''),
  INVOICE_ACCOUNTS: z.string().optional().default(''),
  INVOICE_ACCOUNTS_FOREIGN: z.string().optional().default(''),
  INVOICE_NOTE: z.string().optional().default(''),
  INVOICE_NOTE_EN: z.string().optional().default(''),
  TESSDATA_DIR: z.string().default(resolve(__dirname, '../../assets/tessdata')),
});

// Një rresht bosh në api.env (p.sh. INVOICE_ADDRESS=) merr vlerën e paracaktuar
function orDefault(schema: z.ZodDefault<z.ZodString>) {
  return z.preprocess((v) => (v === '' ? undefined : v), schema);
}

// Databaza në një server tjetër: lidhja duhet të jetë e enkriptuar (TLS),
// përndryshe fjalëkalimi dhe të dhënat e qytetarëve kalojnë të hapura në rrjet.
function remoteDbWithoutTls(url: string) {
  try {
    const u = new URL(url);
    const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname);
    return !local && !u.searchParams.has('sslaccept');
  } catch {
    return false;
  }
}

const parsed = schema
  .refine((e) => e.NODE_ENV !== 'production' || !!e.SMTP_HOST, {
    path: ['SMTP_HOST'],
    message: 'në prodhim duhet SMTP; pa të kodet e konfirmimit do të shkruheshin në log',
  })
  .refine((e) => e.NODE_ENV !== 'production' || !remoteDbWithoutTls(e.DATABASE_URL), {
    path: ['DATABASE_URL'],
    message: 'databaza është në server tjetër: shtoni ?sslaccept=accept_invalid_certs që lidhja të enkriptohet',
  })
  .safeParse(process.env);
if (!parsed.success) {
  console.error('Konfigurimi në .env nuk është i saktë:');
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
