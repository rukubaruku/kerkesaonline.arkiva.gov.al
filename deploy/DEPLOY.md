# Vendosja në server: kerkesaonline.arkiva.gov.al

```
Qytetari ── HTTPS ──> Cloudflare ──> serveri i aplikacioneve (Ubuntu, Nginx)
                                       ├─ /       → /var/www/kerkesaonline   (portali)
                                       └─ /api/   → 127.0.0.1:3000           (shërbimi kerkesaonline-api, Node 22)
                                                     │  MySQL me TLS, porta 3306
                                                     ▼
                                     serveri i databazës → Podman → MySQL 8 → kerkesa_online
```

Projekti jeton krah aplikacioneve të tjera pa i prekur ato:

| Çfarë | Ku |
|---|---|
| Kodi | `/opt/kerkesaonline` |
| Node 22 (vetëm për këtë projekt) | `/opt/node-22` (Node-i i sistemit mbetet si është) |
| Konfigurimi dhe sekretet | `/etc/kerkesaonline/api.env` |
| Dokumentet e enkriptuara | `/var/lib/kerkesaonline/storage` |
| Portali i ndërtuar | `/var/www/kerkesaonline` |
| Shërbimi i API-t | `kerkesaonline-api` (systemd), përdoruesi `kerkesaonline` |
| Nginx | `sites-available/kerkesaonline.arkiva.gov.al.conf` |

Në komandat më poshtë zëvendësoni `IP_DB` me IP-në e serverit të databazës.

---

## 1. Cloudflare

**DNS → Records → Add record**:

| Type | Name | Content | Proxy status |
|---|---|---|---|
| A | `kerkesaonline` | IP publike e serverit të aplikacioneve | **DNS only** (re gri) |

Lëreni me re gri derisa të merrni certifikatën (hapi 7).

## 2. Databaza (serveri i DB, si `itworks`)

Fjalëkalimi i ri (vetëm shkronja dhe shifra), i gjeneruar në cilindo server:

```bash
openssl rand -hex 24
```

```bash
podman exec -it mysql mysql -uroot -p
```

Me fjalëkalimin në vend të `FJALEKALIMI`:

```sql
CREATE DATABASE IF NOT EXISTS kerkesa_online CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'kerkesaonline'@'10.89.%.%' IDENTIFIED BY 'FJALEKALIMI';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON kerkesa_online.* TO 'kerkesaonline'@'10.89.%.%';
FLUSH PRIVILEGES;
SHOW GRANTS FOR 'kerkesaonline'@'10.89.%.%';
exit
```

Host-i `10.89.%.%` është rrjeti i Podman: MySQL i sheh të gjitha lidhjet sikur vijnë prej tij. Përdoruesi ka të drejta vetëm mbi `kerkesa_online`, jo mbi databazat e aplikacioneve të tjera.

## 3. Kodi dhe Node 22 (serveri i aplikacioneve, si root)

Kontrolli i mjeteve (duhet të shfaqen të katërta):

```bash
which git curl certbot nginx
```

Nëse mungon `certbot`, shihni hapin 7. Nëse mungon `git`, më njoftoni.

Çelësi vetëm-për-lexim për GitHub:

```bash
ssh-keygen -t ed25519 -N "" -C "kerkesaonline-server" -f /root/.ssh/kerkesaonline_deploy && cat /root/.ssh/kerkesaonline_deploy.pub
```

GitHub → repository → **Settings → Deploy keys → Add deploy key**: ngjitni rreshtin, titulli `app-server`, **pa** "Allow write access".

```bash
printf '\nHost github-kerkesaonline\n  HostName github.com\n  User git\n  IdentityFile /root/.ssh/kerkesaonline_deploy\n  IdentitiesOnly yes\n' >> /root/.ssh/config
```

```bash
git clone github-kerkesaonline:rukubaruku/kerkesaonline.arkiva.gov.al.git /opt/kerkesaonline
```

(Te pyetja për `github.com` shkruani `yes`.) Emri `github-kerkesaonline` siguron që ky çelës përdoret vetëm për këtë repository, pa ndikuar te projektet e tjera në server.

Node 22, vetëm për këtë projekt:

```bash
/opt/kerkesaonline/deploy/install-node.sh
```

Duhet të shfaqet `✓ v22…` dhe Node-i i sistemit `v18.13.0` i pandryshuar.

Lidhja me databazën:

```bash
timeout 5 bash -c '</dev/tcp/IP_DB/3306' && echo "MySQL arrihet"
```

## 4. Përdoruesi, dosjet dhe konfigurimi

```bash
useradd --system --home /var/lib/kerkesaonline --shell /usr/sbin/nologin kerkesaonline
```

```bash
mkdir -p /etc/kerkesaonline /var/lib/kerkesaonline/storage && chown -R kerkesaonline:kerkesaonline /var/lib/kerkesaonline && chmod 700 /var/lib/kerkesaonline/storage
```

```bash
cp /opt/kerkesaonline/deploy/api.env.example /etc/kerkesaonline/api.env && chown root:kerkesaonline /etc/kerkesaonline/api.env && chmod 640 /etc/kerkesaonline/api.env
```

Tri sekrete:

```bash
openssl rand -hex 32; openssl rand -hex 32; openssl rand -base64 32
```

```bash
nano /etc/kerkesaonline/api.env
```

- `DATABASE_URL`: fjalëkalimi i përdoruesit `kerkesaonline` dhe `IP_DB`; **lëreni** `?sslaccept=accept_invalid_certs` në fund.
- `SESSION_SECRET`, `CODE_SECRET`: dy vlerat e para.
- `STORAGE_KEY`: vlera e tretë. **Ruajeni edhe jashtë serverit**: pa të, dokumentet nuk hapen më.
- `SMTP_*`, `MAIL_FROM`: email-i i institucionit (pa SMTP API-ja nuk niset).

Ruani: `Ctrl+O`, `Enter`, `Ctrl+X`.

## 5. Shërbimi dhe Nginx

```bash
cp /opt/kerkesaonline/deploy/kerkesaonline-api.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable kerkesaonline-api
```

```bash
cp /opt/kerkesaonline/deploy/nginx/kerkesaonline-headers.conf /etc/nginx/snippets/ && /opt/kerkesaonline/deploy/cloudflare-realip.sh
```

```bash
cp /opt/kerkesaonline/deploy/nginx/kerkesaonline.arkiva.gov.al.conf /etc/nginx/sites-available/ && ln -s /etc/nginx/sites-available/kerkesaonline.arkiva.gov.al.conf /etc/nginx/sites-enabled/
```

```bash
nginx -t && systemctl reload nginx
```

`nginx -t` kontrollon të gjithë konfigurimin. Nëse jep gabim, **mos** bëni reload; më dërgoni mesazhin. Sajtet e tjera vazhdojnë të punojnë pa ndërprerje.

## 6. Ndërtimi dhe nisja

```bash
/opt/kerkesaonline/deploy/deploy.sh
```

Në fund: `✓ Gati`. Nëse jo:

```bash
journalctl -u kerkesaonline-api -n 50 --no-pager
```

## 7. HTTPS dhe Cloudflare

```bash
certbot --nginx -d kerkesaonline.arkiva.gov.al
```

Pranoni ridrejtimin HTTP → HTTPS. Pasi `https://kerkesaonline.arkiva.gov.al` hapet:

1. Cloudflare → **SSL/TLS → Overview** → **Full (strict)**. Jo "Flexible": me të, hyrja në llogari nuk punon.
2. Cloudflare → **DNS** → regjistrimi `kerkesaonline` në re portokalli (**Proxied**).
3. `certbot renew --dry-run` duhet të përfundojë me sukses.
4. Hiqni `#` para `Strict-Transport-Security` te `/etc/nginx/snippets/kerkesaonline-headers.conf`, pastaj `nginx -t && systemctl reload nginx`.

## 8. Kontrolli

- `https://kerkesaonline.arkiva.gov.al` hap faqen e regjistrimit.
- `curl https://kerkesaonline.arkiva.gov.al/api/health` → `{"ok":true}`.
- Një regjistrim provë: kodi vjen në email.

---

## Punonjësit e arkivit

Paneli i punonjësit hapet te `https://kerkesaonline.arkiva.gov.al/staf`.

Punonjësit dhe rolet menaxhohen nga superadmini te **Punonjësit** në panel:

- shton punonjës (emri, email-i, rolet); sistemi jep një fjalëkalim të përkohshëm që shfaqet vetëm një herë dhe punonjësi e ndryshon në hyrjen e parë;
- ndryshon emrin, email-in ose rolet;
- çaktivizon punonjësin (del menjëherë nga paneli; kërkesat që kishte në shqyrtim kthehen në radhën e sektorit) ose e riaktivizon;
- rivendos fjalëkalimin kur punonjësi e harron.

Çdo veprim regjistrohet te **Auditimi**.

Hyrja në panel ka dy hapa: email-i dhe fjalëkalimi, pastaj një kod me 6 shifra që vjen në email-in e punës. Kodi vlen 10 minuta dhe përdoret një herë. Pas 5 kodeve të gabuara hyrja anulohet dhe nis nga e para. Kodet e dërguara dhe të gabuara shfaqen te **Auditimi**.

Rolet:

- Superadmin: çdo veprim në sistem, punonjësit dhe auditimi i veprimeve;
- Informacioni: konfirmon ose refuzon pagesën, printon kërkesën, verifikon kartat e identitetit;
- Sektori i shërbimit ndaj qytetarëve: merr kërkesën në shqyrtim, e kthen te qytetari për materiale shtesë, ngarkon shkresën e vulosur dhe materialet e përgjigjes;
- Përgjegjësi i sektorit: miraton përgjigjen (qytetari njoftohet) ose ia kthen punonjësit me arsye.

### Vetëm për emergjenca, nga serveri

Superadmini i parë, kur sistemi nuk ka asnjë superadmin aktiv:

```bash
sudo /opt/kerkesaonline/deploy/staff.sh superadmin emri.mbiemri@arkiva.gov.al Emri Mbiemri
```

Fjalëkalim i ri për një superadmin që nuk hyn dot:

```bash
sudo /opt/kerkesaonline/deploy/staff.sh rikuperim emri.mbiemri@arkiva.gov.al
```

Komandat pyesin për fjalëkalimin pa e shfaqur në ekran.

Nëse serveri i email-it nuk punon dhe askush nuk hyn dot, kodi me email mund të çaktivizohet përkohësisht: shtoni `STAFF_2FA=off` në `/etc/kerkesaonline/api.env` dhe rinisni shërbimin (`systemctl restart kerkesaonline-api`). Hiqeni sapo email-i të punojë sërish.

Në regjistrim qytetari plotëson emrin, atësinë, mbiemrin, email-in, celularin, ngarkon foton e anës së përparme të kartës së identitetit dhe shkruan numrin e dokumentit. Pasi konfirmon email-in me kod, profili shkon te punonjësi i Informacionit (Verifikimi i profilit), që kontrollon nëse numri i kartës në foto është i njëjtë me atë që shkroi qytetari dhe e verifikon ose e refuzon me arsye. Pas refuzimit qytetari ngarkon foto të re. Qytetarëve pa kartë të verifikuar u kërkohet karta para se të dërgojnë kërkesën.

Për ta çaktivizuar verifikimin e kartës, shtoni `CITIZEN_ID_CHECK=off` në `/etc/kerkesaonline/api.env` dhe rinisni shërbimin. Nëse skedari ka ende rreshtin `CITIZEN_ID_CHECK=off` nga më parë, hiqeni që verifikimi të jetë aktiv.

## Backup-i i databazës dhe i dokumenteve

Çdo natë rreth orës 02:30, serveri i aplikacioneve merr një kopje të databazës nga serveri i databazës. Lidhja është me TLS dhe pa ndalur aplikacionin. Kopja kompresohet, enkriptohet (AES-256) dhe ruhet te `/var/backups/kerkesaonline`. Mbahen ditoret e 14 ditëve të fundit dhe ato të datës 1 të çdo muaji për 12 muaj.

Në të njëjtën kohë kopjohen edhe dokumentet e ngarkuara (`/var/lib/kerkesaonline/storage`) te `/var/backups/kerkesaonline/dokumentet/DATA_ORA`, me të njëjtat rregulla ruajtjeje. Dokumentet janë tashmë të enkriptuara nga aplikacioni me `STORAGE_KEY`, prandaj kopja i ruan ashtu siç janë. Çdo kopje ditore duket e plotë, por skedarët që nuk kanë ndryshuar nuk zënë vend të dytë në disk (hard link). Kështu hapësira rritet vetëm me dokumentet e reja.

Aktivizimi, një herë:

```bash
git -C /opt/kerkesaonline pull --ff-only && sudo /opt/kerkesaonline/deploy/backup-install.sh
```

Skripti instalon klientin MySQL (`mysqldump`, jo serverin) dhe `rsync`, krijon çelësin `/etc/kerkesaonline/backup.key`, aktivizon timer-in dhe merr backup-in e parë.

**Ruajeni çelësin jashtë serverit** (`cat /etc/kerkesaonline/backup.key`), bashkë me `STORAGE_KEY`. Pa çelësin, backup-et e databazës nuk hapen. Pa `STORAGE_KEY`, dokumentet nuk lexohen.

Kontrolli:

```bash
systemctl list-timers kerkesaonline-backup.timer
```

```bash
journalctl -u kerkesaonline-backup -n 20
```

Backup me dorë, p.sh. para një ndryshimi të madh:

```bash
sudo systemctl start kerkesaonline-backup
```

Lista dhe rikthimi:

```bash
sudo /opt/kerkesaonline/deploy/db-restore.sh
```

```bash
sudo /opt/kerkesaonline/deploy/db-restore.sh /var/backups/kerkesaonline/kerkesa_online_DATA.sql.gz.enc
```

Rikthimi kërkon të shkruani `RIKTHE`. Para tij merret automatikisht një backup i gjendjes aktuale (`…_para-rikthimit`). API-ja ndalet gjatë rikthimit dhe riniset vetë.

Rikthimi i dokumenteve nga një kopje:

```bash
sudo /opt/kerkesaonline/deploy/db-restore.sh --dokumentet /var/backups/kerkesaonline/dokumentet/DATA_ORA
```

Skedarët që mungojnë rikthehen. Ata që ekzistojnë zëvendësohen me versionin e kopjes. Dokumentet e ngarkuara pas kopjes nuk fshihen. Zakonisht databaza dhe dokumentet rikthehen nga e njëjta datë.

Backup-et janë në serverin e aplikacioneve, jo në atë të databazës, ndaj mbijetojnë një prishje të serverit të databazës. Për mbrojtje edhe nga humbja e të dy serverave, kopjoni rregullisht dosjen `/var/backups/kerkesaonline` edhe në një vend tjetër (p.sh. me `rsync -aH`, që ruan hard link-et).

## Reset-i i të dhënave (nisje nga e para)

Fshin qytetarët, kërkesat, dokumentet (edhe skedarët në disk), faturat, njoftimet, auditimin,
sesionet dhe punonjësit e tjerë. Mbeten superadminët (me fjalëkalimin dhe kodin e hyrjes),
tarifat, festat dhe afatet e ruajtjes. Kodet e kërkesave nisin sërish nga 000001.
Para fshirjes merret vetë një backup i plotë me emrin `para-resetit`; kërkon shkrimin e `FSHIJ`.

```bash
sudo /opt/kerkesaonline/deploy/db-reset.sh                      # mban të gjithë superadminët
sudo /opt/kerkesaonline/deploy/db-reset.sh emri@arkiva.gov.al   # mban vetëm këtë superadmin
```

## Të dhënat bankare në faturë

Fatura shtyp dy blloqe me të dhëna bankare, të shkruara si tekst i lirë (banka, dega, kodi i degës, llogaria, IBAN, SWIFT…):

```bash
sudo nano /etc/kerkesaonline/banka-shqiperi.txt   # pagesat brenda Shqipërisë
sudo nano /etc/kerkesaonline/banka-jashte.txt     # pagesat nga jashtë Shqipërisë
```

`deploy.sh` i krijon bosh herën e parë. Rreshtat që nisin me `#` nuk shtypen. Ndryshimet vlejnë menjëherë, pa rinisje.
Nëse njëri skedar është bosh, fatura shfaq vetëm tjetrin. Përfituesi dhe adresa (shqip dhe anglisht) kanë vlera të paracaktuara
dhe ndryshohen te `api.env` me `INVOICE_BENEFICIARY`, `INVOICE_ADDRESS`, `INVOICE_BENEFICIARY_EN`, `INVOICE_ADDRESS_EN`.

## Përditësimet

```bash
git -C /opt/kerkesaonline pull --ff-only && /opt/kerkesaonline/deploy/deploy.sh
```

## Mirëmbajtja

| Detyra | Komanda |
|---|---|
| Statusi | `systemctl status kerkesaonline-api` |
| Log-et e API-t | `journalctl -u kerkesaonline-api -f` |
| Log-et e Nginx | `/var/log/nginx/kerkesaonline.*.log` |
| Rinisja | `systemctl restart kerkesaonline-api` |
| IP-të e Cloudflare (një herë në muaj) | `/opt/kerkesaonline/deploy/cloudflare-realip.sh && nginx -t && systemctl reload nginx` |

**Backup-et** (çdo natë, jashtë serverëve):
1. Databaza (serveri i DB): `podman exec mysql mysqldump -uroot -p --single-transaction kerkesa_online > kerkesa_online.sql`
2. Dokumentet: `/var/lib/kerkesaonline/storage`
3. `STORAGE_KEY`: një herë, në vend të sigurt, të ndarë nga backup-et.
