# Vendosja në server

```
Qytetari ── HTTPS ──> kerkesaonline.arkiva.gov.al   (serveri i aplikacioneve, Ubuntu)
                        Nginx
                         ├─ /       → /var/www/arkiva-online   (portali)
                         └─ /api/   → 127.0.0.1:3000           (API, shërbimi arkiva-api)
                                        │  3306, vetëm nga ky server
                                        ▼
                      Serveri i databazës → Podman → MySQL 8 (databaza arkiva_online)
```

| Çfarë | Ku ndodhet |
|---|---|
| Kodi | `/opt/arkiva-online` |
| Konfigurimi dhe sekretet | `/etc/arkiva/api.env` |
| Dokumentet e enkriptuara | `/var/lib/arkiva/storage` |
| Portali i ndërtuar | `/var/www/arkiva-online` |
| Shërbimi i API-t | `arkiva-api` (systemd) |

Në shembujt më poshtë zëvendësoni:
- `IP_APP` me IP-në e serverit të aplikacioneve;
- `IP_DB` me IP-në e serverit të databazës.

---

## 1. DNS në Cloudflare

Te Cloudflare → **DNS → Records** krijoni:

| Type | Name | Content | Proxy status |
|---|---|---|---|
| A | `kerkesaonline` | IP publike e serverit të aplikacioneve | **DNS only** (re gri) në fillim |

Lëreni me re gri derisa të merrni certifikatën HTTPS (hapi 3.8). Pastaj mund ta ktheni në portokalli, siç tregohet aty.

Serveri duhet të jetë i arritshëm nga interneti në portat 80 dhe 443.

## 2. Serveri i databazës

Kopjoni `deploy/mysql-setup.sql` në server dhe ndërroni `FJALEKALIMI_I_FORTE` me një fjalëkalim të gjatë (p.sh. nga `openssl rand -base64 24`). Pastaj:

```bash
podman exec -i mysql mysql -uroot -p < mysql-setup.sql
```

Shikoni nëse porta 3306 e kontejnerit është e hapur drejt serverit:

```bash
podman port mysql
```

Duhet të shfaqet diçka si `3306/tcp -> 0.0.0.0:3306`. Nëse nuk shfaqet asgjë, kontejneri duhet rikrijuar me `-p 3306:3306`. Këtë bëjeni me kujdes, sepse e përdorin edhe aplikacione të tjera.

**Kufizimi i aksesit.** Porta 3306 duhet të pranojë lidhje vetëm nga serveri i aplikacioneve. Nëse `sudo ufw status` tregon që firewall-i është aktiv:

```bash
sudo ufw allow from IP_APP to any port 3306 proto tcp
```

Nëse firewall-i nuk është aktiv, mos e aktivizoni pa folur me administratorin e serverit, sepse mund të ndërpresë lidhje të tjera (përfshirë SSH). Pas çdo ndryshimi, provojeni nga një kompjuter **tjetër** (jo serveri i aplikacioneve): `nc -zv IP_DB 3306` duhet të dështojë.

## 3. Serveri i aplikacioneve: instalimi i parë

### 3.1 Programet

```bash
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx rsync curl ca-certificates
```

Node.js 22 (nga NodeSource):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
```

```bash
sudo corepack enable
```

Kontrolli: `node -v` duhet të fillojë me `v22`.

### 3.2 Përdoruesi dhe dosjet

API-ja punon me një përdorues të veçantë, pa të drejtë hyrjeje në sistem:

```bash
sudo useradd --system --home /var/lib/arkiva --shell /usr/sbin/nologin arkiva
```

```bash
sudo mkdir -p /opt/arkiva-online /etc/arkiva /var/lib/arkiva/storage /var/www/arkiva-online
```

```bash
sudo chown -R arkiva:arkiva /var/lib/arkiva && sudo chmod 700 /var/lib/arkiva/storage
```

### 3.3 Kodi nga GitHub

Repository-ja është private, prandaj serveri ka nevojë për një **çelës vetëm-për-lexim** (deploy key). Me të, serveri mund ta shkarkojë kodin, por nuk mund të ndryshojë asgjë në GitHub.

Krijoni çelësin në server:

```bash
sudo ssh-keygen -t ed25519 -N "" -C "kerkesaonline-server" -f /root/.ssh/arkiva_deploy
```

```bash
sudo cat /root/.ssh/arkiva_deploy.pub
```

Kopjoni rreshtin që shfaqet. Në GitHub hapni repository-n → **Settings → Deploy keys → Add deploy key**, ngjiteni dhe **mos** e shënoni "Allow write access".

Tregojini serverit ta përdorë këtë çelës për GitHub:

```bash
printf 'Host github.com\n  IdentityFile /root/.ssh/arkiva_deploy\n  IdentitiesOnly yes\n' | sudo tee -a /root/.ssh/config
```

Shkarkoni kodin:

```bash
sudo git clone git@github.com:rukubaruku/kerkesaonline.arkiva.gov.al.git /opt/arkiva-online
```

Herën e parë do t'ju pyesë nëse i besoni `github.com`; shkruani `yes`.

### 3.4 Konfigurimi

```bash
sudo cp /opt/arkiva-online/deploy/api.env.example /etc/arkiva/api.env
```

```bash
sudo chown root:arkiva /etc/arkiva/api.env && sudo chmod 640 /etc/arkiva/api.env
```

Gjeneroni sekretet. Ekzekutoni komandën tri herë dhe kopjoni rezultatet:

```bash
openssl rand -hex 32; openssl rand -hex 32; openssl rand -base64 32
```

Hapni skedarin me `sudo nano /etc/arkiva/api.env` dhe plotësoni:
- `DATABASE_URL`: fjalëkalimi nga hapi 2 dhe `IP_DB`;
- `PORTAL_URL`: është vendosur tashmë `https://kerkesaonline.arkiva.gov.al`;
- `SESSION_SECRET` dhe `CODE_SECRET`: dy vlerat e para;
- `STORAGE_KEY`: vlera e tretë (base64);
- `SMTP_*` dhe `MAIL_FROM`: të dhënat e serverit të email-it të institucionit. Pa SMTP, API-ja nuk niset në prodhim.

> **Ruajeni `STORAGE_KEY` edhe jashtë serverit** (p.sh. në kasafortën e fjalëkalimeve të institucionit). Nëse humbet, dokumentet e ruajtura nuk mund të hapen më nga askush.

### 3.5 Shërbimi i API-t

```bash
sudo cp /opt/arkiva-online/deploy/arkiva-api.service /etc/systemd/system/
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable arkiva-api
```

### 3.6 Nginx

```bash
sudo cp /opt/arkiva-online/deploy/nginx/arkiva-online-headers.conf /etc/nginx/snippets/
```

```bash
sudo cp /opt/arkiva-online/deploy/nginx/arkiva-online.conf /etc/nginx/sites-available/
```

```bash
sudo ln -s /etc/nginx/sites-available/arkiva-online.conf /etc/nginx/sites-enabled/
```

IP-të e Cloudflare, që API-ja të shohë IP-në reale të qytetarit:

```bash
sudo /opt/arkiva-online/deploy/cloudflare-realip.sh
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### 3.7 Ndërtimi dhe nisja

```bash
sudo /opt/arkiva-online/deploy/deploy.sh
```

Skripti instalon paketat, ndërton projektin, krijon tabelat në MySQL, publikon portalin dhe nis API-n. Në fund duhet të shfaqet `✓ Gati`.

### 3.8 HTTPS

Me DNS-in ende me re gri:

```bash
sudo certbot --nginx -d kerkesaonline.arkiva.gov.al
```

Certbot merr certifikatën falas nga Let's Encrypt, e vendos te Nginx dhe e rinovon vetë.

**Cloudflare proxy (rekomandohet, mbron nga sulmet).** Pasi `https://kerkesaonline.arkiva.gov.al` hapet:
1. Cloudflare → **SSL/TLS → Overview**: zgjidhni **Full (strict)**. Mos përdorni "Flexible": me të, hyrja në llogari nuk funksionon dhe faqja mund të bjerë në cikël ridrejtimesh.
2. Cloudflare → **DNS**: kthejeni regjistrimin në re portokalli (**Proxied**).
3. Provoni: `sudo certbot renew --dry-run` duhet të përfundojë me sukses.

Pasi gjithçka punon me HTTPS, hiqni `#` para rreshtit `Strict-Transport-Security` te `/etc/nginx/snippets/arkiva-online-headers.conf`, pastaj ekzekutoni `sudo systemctl reload nginx`.

> Hyrja në llogari punon **vetëm me HTTPS**: në prodhim cookie i sesionit dërgohet vetëm në lidhje të sigurt.

### 3.9 Kontrolli

- `https://kerkesaonline.arkiva.gov.al` hap faqen e regjistrimit.
- `curl https://kerkesaonline.arkiva.gov.al/api/health` kthen `{"ok":true}`.
- Bëni një regjistrim provë dhe kontrolloni që kodi vjen në email.

---

## Përditësimet

Pasi ndryshimet janë në GitHub (dega `main`), në server:

```bash
sudo git -C /opt/arkiva-online pull --ff-only
```

```bash
sudo /opt/arkiva-online/deploy/deploy.sh
```

Migrimet e databazës aplikohen vetë. Sesionet e qytetarëve ruhen në databazë, prandaj askush nuk nxirret nga llogaria gjatë rinisjes.

## Mirëmbajtja

| Detyra | Komanda |
|---|---|
| Statusi i API-t | `sudo systemctl status arkiva-api` |
| Log-et e API-t | `sudo journalctl -u arkiva-api -f` |
| Log-et e Nginx | `/var/log/nginx/arkiva-online.*.log` |
| Rinisja | `sudo systemctl restart arkiva-api` |

**Backup-et** (çdo natë, të ruajtura jashtë serverëve):
1. Databaza, në serverin e DB:
   ```bash
   podman exec mysql mysqldump -uroot -p --single-transaction arkiva_online > arkiva_online.sql
   ```
2. Dokumentet: dosja `/var/lib/arkiva/storage` në serverin e aplikacioneve.
3. `STORAGE_KEY`, një herë, në vend të sigurt dhe të ndarë nga backup-et.

Backup-i i dokumenteve pa çelësin nuk vlen, por edhe çelësi bashkë me dokumentet në të njëjtin vend ul mbrojtjen. Mbajini të ndara.
