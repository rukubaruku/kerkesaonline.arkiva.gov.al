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
<div style="font-family:Arial,Helvetica,sans-serif;color:#292728;max-width:480px">
  <p>Përshëndetje ${escapeHtml(firstName)},</p>
  <p>Kodi për të konfirmuar adresën tuaj të email-it është:</p>
  <p style="font-size:28px;letter-spacing:6px;font-weight:bold;font-family:'Courier New',monospace;margin:16px 0">${code}</p>
  <p style="color:#5f5a55">Kodi vlen ${EMAIL_CODE_TTL_MINUTES} minuta. Nëse nuk keni hapur llogari në Arkiva Online, injorojeni këtë mesazh.</p>
  <p style="color:#5f5a55;margin-top:24px">Drejtoria e Përgjithshme e Arkivave</p>
</div>`;
    await this.send(to, subject, text, html);
  }

  /** Kodi i hyrjes në panel për punonjësin (hapi i dytë pas fjalëkalimit) */
  async sendStaffLoginCode(to: string, firstName: string, code: string, ttlMinutes: number) {
    const subject = `${code} është kodi i hyrjes në panel`;
    const text = [
      `Përshëndetje ${firstName},`,
      '',
      `Kodi për të hyrë në panelin e punonjësit është: ${code}`,
      `Kodi vlen ${ttlMinutes} minuta dhe përdoret vetëm një herë.`,
      '',
      'Nëse nuk po hyni ju në panel, dikush e njeh fjalëkalimin tuaj: ndryshojeni menjëherë dhe njoftoni administratorin.',
      '',
      'Drejtoria e Përgjithshme e Arkivave',
    ].join('\n');
    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#292728;max-width:480px">
  <p>Përshëndetje ${escapeHtml(firstName)},</p>
  <p>Kodi për të hyrë në panelin e punonjësit është:</p>
  <p style="font-size:28px;letter-spacing:6px;font-weight:bold;font-family:'Courier New',monospace;margin:16px 0">${code}</p>
  <p style="color:#5f5a55">Kodi vlen ${ttlMinutes} minuta dhe përdoret vetëm një herë.</p>
  <p style="color:#5f5a55">Nëse nuk po hyni ju në panel, dikush e njeh fjalëkalimin tuaj: ndryshojeni menjëherë dhe njoftoni administratorin.</p>
  <p style="color:#5f5a55;margin-top:24px">Drejtoria e Përgjithshme e Arkivave</p>
</div>`;
    await this.send(to, subject, text, html);
  }

  /**
   * Njoftim i shkurtër për qytetarin (vendimet e punonjësit).
   * Nuk e ndal veprimin nëse SMTP dështon: gabimi shkruhet në log.
   */
  notify(
    to: string,
    firstName: string,
    subject: string,
    paragraphs: string[],
    link?: { url: string; label: string },
    attachments?: MailAttachment[],
  ) {
    const text = [`Përshëndetje ${firstName},`, '', ...paragraphs.flatMap((p) => [p, '']), ...(link ? [`${link.label}: ${link.url}`, ''] : []), 'Drejtoria e Përgjithshme e Arkivave'].join('\n');
    const html = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#292728;max-width:520px;line-height:1.5">
  <p>Përshëndetje ${escapeHtml(firstName)},</p>
  ${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n  ')}
  ${link ? `<p style="margin:20px 0"><a href="${escapeHtml(link.url)}" style="background:#292728;color:#fff;padding:10px 16px;border-radius:3px;text-decoration:none">${escapeHtml(link.label)}</a></p>` : ''}
  <p style="color:#5f5a55;margin-top:24px">Drejtoria e Përgjithshme e Arkivave</p>
</div>`;
    this.send(to, subject, text, html, attachments).catch((e: Error) => this.logger.error(`Email-i për ${to} nuk u dërgua: ${e.message}`));
  }

  private async send(to: string, subject: string, text: string, html: string, attachments?: MailAttachment[]) {
    if (!this.transporter) {
      // Vetëm në zhvillim: pa SMTP, mesazhi shfaqet në konsolë
      const files = attachments?.length ? `\n[bashkëngjitur: ${attachments.map((a) => a.filename).join(', ')}]` : '';
      this.logger.log(`\n── Email për ${to} ──\n${subject}\n\n${text}${files}\n──────────`);
      return;
    }
    await this.transporter.sendMail({ from: env.MAIL_FROM, to, subject, text, html, attachments });
  }
}

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
