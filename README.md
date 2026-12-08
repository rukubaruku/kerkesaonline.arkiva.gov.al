# Arkiva Online

Portali ku qytetarët aplikojnë online për të dhëna biografike dhe pronësore te Drejtoria e Përgjithshme e Arkivave.

Kjo fazë përmban **regjistrimin e qytetarit**:

1. Të dhënat e llogarisë (emri, atësia, mbiemri, email, celulari, fjalëkalimi).
2. Konfirmimi i email-it me kod me 6 shifra.
3. Verifikimi i kartës së identitetit: qytetari ngarkon të dyja anët dhe shkruan numrin e dokumentit dhe NID-in. Sistemi lexon rreshtat MRZ në anën e pasme dhe i krahason.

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

- Krahasohen: numri i dokumentit, NID-i, emri dhe mbiemri (pa dallim Ë/E, Ç/C), skadenca, si dhe shifrat kontrolluese të MRZ.
- Një NID mund të lidhet vetëm me një llogari.
- 5 përpjekje gjithsej. Pas 3 fotove të palexueshme, ose kur mbarojnë përpjekjet, karta kalon për kontroll manual te një punonjës.
- Fotot ruhen të enkriptuara (AES-256-GCM) në `storage/`.
- Leximi i MRZ bëhet në server me Tesseract (modeli OCR-B në `apps/api/assets/tessdata`). Nuk përdoret asnjë shërbim i jashtëm.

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
