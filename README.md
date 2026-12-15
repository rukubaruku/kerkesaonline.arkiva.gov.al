# Arkiva Online

Portali ku qytetarët aplikojnë online për të dhëna biografike dhe pronësore te Drejtoria e Përgjithshme e Arkivave.

Kjo fazë përmban **regjistrimin e qytetarit**:

1. Të dhënat (emri, atësia, mbiemri, email, celulari, foto e anës së përparme të kartës së identitetit, numri i dokumentit, fjalëkalimi).
2. Konfirmimi i email-it me kod me 6 shifra.
3. Verifikimi i profilit nga punonjësi i Informacionit.

## Struktura

```
apps/api        NestJS + Prisma + MySQL 8     (backend, porta 3000)
apps/portal     React + Vite                  (portali i qytetarit, porta 5173)
packages/shared Skemat e validimit (Zod), të përbashkëta për të dyja anët
```

## Kërkesat

- Node.js 22+
- pnpm 10 (`corepack enable`)
- Docker, ose një MySQL 8 i instaluar

## Nisja

```bash
docker compose up -d
```

```bash
pnpm install
```

```bash
cp apps/api/.env.example apps/api/.env
```

Plotësoni `SESSION_SECRET`, `CODE_SECRET` dhe `STORAGE_KEY` në `apps/api/.env`. Komandat për t'i gjeneruar janë te skedari.
Për t'i parë email-et në Mailpit (http://localhost:8025), vendosni `SMTP_HOST=localhost` dhe `SMTP_PORT=1025`.
Nëse `SMTP_HOST` lihet bosh, kodi i konfirmimit shfaqet në konsolën e API-t.

```bash
pnpm db:migrate
```

`prisma migrate dev` krijon përkohësisht një databazë ndihmëse për krahasim, prandaj përdoruesi lokal i MySQL duhet të ketë të drejtë `CREATE`. Në docker-compose kjo i jepet me:
`docker compose exec mysql mysql -uroot -proot -e "GRANT ALL ON *.* TO 'arkiva'@'%'"`

```bash
pnpm dev
```

Portali hapet te http://localhost:5173.

## Vendosja në server

Shihni [deploy/DEPLOY.md](deploy/DEPLOY.md).

## Rregullat e verifikimit të kartës

- Në regjistrim qytetari ngarkon foton e anës së përparme të kartës dhe shkruan numrin e dokumentit.
- Pas konfirmimit të email-it profili kalon për verifikim te punonjësi i Informacionit, që krahason kartën me të dhënat, plotëson numrin personal (NID) dhe skadencën.
- Një NID mund të lidhet vetëm me një llogari.
- Pas refuzimit qytetari ngarkon foto të re; 5 përpjekje gjithsej.
- Fotot ruhen të enkriptuara (AES-256-GCM) në `storage/`.

## Gjuha (AL | EN)

- Shqipja është gjuha burim. Gjatë `pnpm build` skripti `scripts/i18n-extract.mjs` mbledh tekstet e ndërfaqes te `apps/api/assets/i18n/catalog.json`; pjesët e ndryshueshme shënohen `{1}`, `{2}`.
- Përkthimet fillestare janë te `apps/api/assets/i18n/en.json`. Ato që superadmini ndryshon te menuja **Përkthime** ruhen në tabelën `Translation` dhe kanë përparësi.
- Portali e përkthen faqen në shfletues. Pjesët me `translate="no"` nuk preken.
- Kur shtohet një tekst i ri, ai shfaqet te **Përkthime → Pa përkthim** pas deploy-t.

## Shënime për prodhimin

- ~~Pozicioni i NID-it në MRZ~~: u konfirmua me një kartë të vërtetë në prodhim (dhjetor 2026). NID-i është në fushën opsionale të rreshtit të parë.
- Kontaktet e ndihmës në `apps/portal/src/config.ts` janë shembuj dhe duhen zëvendësuar.
- Leximi OCR tani bëhet brenda procesit të API-t. Për ngarkesë të madhe do të kalojë në radhë (BullMQ + Redis).
- Skanimi antivirus i skedarëve (ClamAV) dhe ruajtja në MinIO do të shtohen në fazën tjetër.
