/**
 * Menaxhimi i punonjësve nga terminali i serverit.
 *
 *   staff.js shto   <email> <emri> <mbiemri> <ROLI[,ROLI]>   krijon punonjës (pyet për fjalëkalimin)
 *   staff.js fjalekalim <email>                               vendos fjalëkalim të ri
 *   staff.js caktivizo <email> | aktivizo <email>
 *   staff.js lista
 *
 * Rolet: ADMIN (superadmin), INFORMACION, SEKTORI, PERGJEGJES
 * Lexon vetëm DATABASE_URL nga mjedisi (shih deploy/staff.sh).
 */
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const ROLES = ['ADMIN', 'INFORMACION', 'SEKTORI', 'PERGJEGJES'];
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
  const p1 = await askHidden('Fjalëkalimi (të paktën 12 karaktere): ');
  if (p1.length < 12) fail('Fjalëkalimi duhet të ketë të paktën 12 karaktere');
  const p2 = await askHidden('Përsëriteni: ');
  if (p1 !== p2) fail('Fjalëkalimet nuk përputhen');
  return argon2.hash(p1);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case 'shto': {
      const [email, firstName, lastName, rolesArg] = args;
      if (!email || !firstName || !lastName || !rolesArg) fail('Përdorimi: shto <email> <emri> <mbiemri> <ROLI[,ROLI]>');
      const roles = rolesArg.toUpperCase().split(',');
      const bad = roles.filter((r) => !ROLES.includes(r));
      if (bad.length) fail(`Rol i panjohur: ${bad.join(', ')}. Rolet: ${ROLES.join(', ')}`);
      const normalized = email.trim().toLowerCase();
      if (await prisma.staff.findUnique({ where: { email: normalized } })) fail('Ky email ekziston. Përdorni "fjalekalim" për ta ndryshuar.');
      const passwordHash = await askPassword();
      await prisma.staff.create({ data: { email: normalized, firstName, lastName, roles, passwordHash } });
      console.log(`✓ U krijua ${firstName} ${lastName} (${roles.join(', ')})`);
      break;
    }
    case 'fjalekalim': {
      const staff = await prisma.staff.findUnique({ where: { email: (args[0] ?? '').toLowerCase() } });
      if (!staff) fail('Punonjësi nuk u gjet');
      await prisma.staff.update({ where: { id: staff.id }, data: { passwordHash: await askPassword() } });
      console.log('✓ Fjalëkalimi u ndryshua');
      break;
    }
    case 'caktivizo':
    case 'aktivizo': {
      const res = await prisma.staff.updateMany({
        where: { email: (args[0] ?? '').toLowerCase() },
        data: { active: cmd === 'aktivizo' },
      });
      if (!res.count) fail('Punonjësi nuk u gjet');
      console.log(cmd === 'aktivizo' ? '✓ U aktivizua' : '✓ U çaktivizua: nuk hyn më në panel');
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
      console.log('Komandat: shto <email> <emri> <mbiemri> <ROLI[,ROLI]> | fjalekalim <email> | caktivizo <email> | aktivizo <email> | lista');
      console.log(`Rolet: ${ROLES.join(', ')}`);
  }
}

main()
  .catch((e) => fail(e instanceof Error ? e.message : String(e)))
  .finally(() => prisma.$disconnect());
