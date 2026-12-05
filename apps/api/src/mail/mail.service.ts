import { Global, Injectable, Logger, Module } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { EMAIL_CODE_TTL_MINUTES } from '@arkiva/shared';
import { env } from '../common/env';

@Injectable()
export class MailService {
  private readonly logger = new Logger('Email');
  private readonly transporter: Transporter | null = env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : null;

  async sendVerificationCode(to: string, firstName: string, code: string) {
    const subject = `${code} është kodi juaj i konfirmimit`;
    const text = [
      `Përshëndetje ${firstName},`,
      '',
      `Kodi për të konfirmuar adresën tuaj të email-it është: ${code}`,
      `Kodi vlen ${EMAIL_CODE_TTL_MINUTES} minuta.`,
      '',
      'Nëse nuk keni hapur llogari në Arkiva Online, injorojeni këtë mesazh.',
      '',
      'Drejtoria e Përgjithshme e Arkivave',
    ].join('\n');
    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#1c1e21;max-width:480px">
  <p>Përshëndetje ${escapeHtml(firstName)},</p>
  <p>Kodi për të konfirmuar adresën tuaj të email-it është:</p>
  <p style="font-size:28px;letter-spacing:6px;font-weight:bold;font-family:'Courier New',monospace;margin:16px 0">${code}</p>
  <p style="color:#5b6068">Kodi vlen ${EMAIL_CODE_TTL_MINUTES} minuta. Nëse nuk keni hapur llogari në Arkiva Online, injorojeni këtë mesazh.</p>
  <p style="color:#5b6068;margin-top:24px">Drejtoria e Përgjithshme e Arkivave</p>
</div>`;
    await this.send(to, subject, text, html);
  }

  private async send(to: string, subject: string, text: string, html: string) {
    if (!this.transporter) {
      // Vetëm në zhvillim: pa SMTP, mesazhi shfaqet në konsolë
      this.logger.log(`\n── Email për ${to} ──\n${subject}\n\n${text}\n──────────`);
      return;
    }
    await this.transporter.sendMail({ from: env.MAIL_FROM, to, subject, text, html });
  }
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
