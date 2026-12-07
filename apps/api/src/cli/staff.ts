/**
 * Vetëm për raste emergjence, nga terminali i serverit.
 * Punonjësit dhe rolet menaxhohen nga paneli: Punonjësit (superadmini).
 *
 *   staff.js superadmin <email> <emri> <mbiemri>   superadmini i parë, kur nuk ka asnjë aktiv
 *   staff.js rikuperim <email>                     fjalëkalim i ri për një superadmin që nuk hyn dot
 *   staff.js lista
 *
 * Lexon vetëm DATABASE_URL nga mjedisi (shih deploy/staff.sh).
 */
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { STAFF_PASSWORD_MIN } from '@arkiva/shared';

const prisma = new PrismaClient();

function fail(msg: string): never {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

/** Lexon fjalëkalimin pa e shfaqur në ekran */
function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function askPassword(): Promise<string> {
  const p1 = await askHidden(`Fjalëkalimi (të paktën ${STAFF_PASSWORD_MIN} karaktere): `);
  if (p1.length < STAFF_PASSWORD_MIN) fail(`Fjalëkalimi duhet të ketë të paktën ${STAFF_PASSWORD_MIN} karaktere`);
  const p2 = await askHidden('Përsëriteni: ');
  if (p1 !== p2) fail('Fjalëkalimet nuk përputhen');
  return argon2.hash(p1);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const isAdmin = (roles: unknown) => Array.isArray(roles) && roles.includes('ADMIN');
  switch (cmd) {
    case 'superadmin': {
      const [email, firstName, lastName] = args;
      if (!email || !firstName || !lastName) fail('Përdorimi: superadmin <email> <emri> <mbiemri>');
      const admins = await prisma.staff.findMany({ where: { active: true } });
      if (admins.some((a) => isAdmin(a.roles)))
        fail('Ka tashmë superadmin aktiv. Punonjësit e tjerë krijohen nga paneli: Punonjësit.');
      const normalized = email.trim().toLowerCase();
      if (await prisma.staff.findUnique({ where: { email: normalized } })) fail('Ky email ekziston.');
      const passwordHash = await askPassword();
      await prisma.staff.create({ data: { email: normalized, firstName, lastName, roles: ['ADMIN'], passwordHash } });
      await prisma.auditLog.create({ data: { actorType: 'SISTEM', action: 'STAFF_CREATED', entityType: 'Staff', entityId: normalized, metadata: { burimi: 'terminali i serverit', rolet: 'ADMIN' } } });
      console.log(`✓ U krijua superadmini ${firstName} ${lastName}. Hyni në panel dhe shtoni punonjësit te „Punonjësit”.`);
      break;
    }
    case 'rikuperim': {
      const staff = await prisma.staff.findUnique({ where: { email: (args[0] ?? '').trim().toLowerCase() } });
      if (!staff) fail('Punonjësi nuk u gjet');
      if (!isAdmin(staff.roles)) fail('Vetëm për superadminin. Fjalëkalimet e punonjësve të tjerë rivendosen nga paneli.');
      await prisma.staff.update({ where: { id: staff.id }, data: { passwordHash: await askPassword(), active: true, mustChangePassword: false } });
      await prisma.session.deleteMany({ where: { data: { contains: `"staffId":"${staff.id}"` } } });
      await prisma.auditLog.create({ data: { actorType: 'SISTEM', action: 'STAFF_PASSWORD_RESET', entityType: 'Staff', entityId: staff.id, metadata: { burimi: 'terminali i serverit' } } });
      console.log('✓ Fjalëkalimi u ndryshua');
      break;
    }
    case 'lista': {
      const all = await prisma.staff.findMany({ orderBy: { email: 'asc' } });
      if (!all.length) console.log('Nuk ka punonjës.');
      for (const s of all)
        console.log(`${s.active ? '●' : '○'} ${s.email.padEnd(36)} ${`${s.firstName} ${s.lastName}`.padEnd(28)} ${(s.roles as string[]).join(', ')}`);
      break;
    }
    default:
      console.log('Vetëm për emergjenca: superadmin <email> <emri> <mbiemri> | rikuperim <email> | lista');
      console.log('Punonjësit dhe rolet menaxhohen nga paneli: Punonjësit.');
  }
}

main()
  .catch((e) => fail(e instanceof Error ? e.message : String(e)))
  .finally(() => prisma.$disconnect());
