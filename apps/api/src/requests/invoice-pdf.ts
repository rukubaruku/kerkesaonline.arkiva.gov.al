import { resolve } from 'node:path';
import PDFDocument from 'pdfkit';
import { formatLek } from '@arkiva/shared';
import { env } from '../common/env';

/** Llogaritë nga INVOICE_ACCOUNTS: "Banka|IBAN;Banka tjetër|IBAN" */
export function invoiceAccounts(): { bank: string; iban: string }[] {
  return env.INVOICE_ACCOUNTS.split(';')
    .map((part) => part.split('|').map((s) => s.trim()))
    .filter(([bank, iban]) => bank && iban)
    .map(([bank, iban]) => ({ bank, iban }));
}

export interface InvoiceData {
  referenceCode: string;
  issuedAt: Date;
  amountLek: number;
  description: string;
  payer: string;
  payerEmail: string;
  portalUrl: string;
}

// Fontet zyrtare IBM Plex (licencë OFL), të plota: mbështesin ë, ç dhe shenjat e pikësimit
const font = (pkg: string, file: string) => require.resolve(`@ibm/${pkg}/fonts/complete/woff/${file}`);
const FONTS = {
  regular: font('plex-sans', 'IBMPlexSans-Regular.woff'),
  bold: font('plex-sans', 'IBMPlexSans-SemiBold.woff'),
  mono: font('plex-mono', 'IBMPlexMono-Medium.woff'),
};

const INK = '#292728';
const MUTED = '#625d57';
const LINE = '#cfc9c0';
const BRAND = '#292728';
const MARK = '#f29327';
// Logoja e institucionit (e rasterizuar nga SVG-ja zyrtare)
export const LOGO_PNG = resolve(__dirname, '../../assets/logo.png');

const date = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

/** Fatura A4 për pagesë në bankë */
export function renderInvoice(data: InvoiceData): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 56, left: 56, right: 56 },
    info: { Title: `Fatura ${data.referenceCode}`, Author: env.INVOICE_BENEFICIARY, Subject: 'Faturë për pagesë' },
  });
  doc.registerFont('r', FONTS.regular);
  doc.registerFont('b', FONTS.bold);
  doc.registerFont('m', FONTS.mono);

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const L = 56;
  const W = doc.page.width - 112;

  // Shiriti i identitetit dhe koka
  doc.rect(0, 0, doc.page.width, 4).fill(MARK);
  doc.image(LOGO_PNG, L, 52, { fit: [74, 52] });
  doc.fillColor(INK).font('b').fontSize(12.5).text(env.INVOICE_BENEFICIARY.toUpperCase(), L + 86, 56, { width: W * 0.62 - 86 });
  if (env.INVOICE_NIPT) doc.font('r').fontSize(9.5).fillColor(MUTED).text(`NIPT ${env.INVOICE_NIPT}`);
  doc.font('r').fontSize(9.5).fillColor(MUTED).text('Arkiva Online · ' + data.portalUrl.replace(/^https?:\/\//, ''));

  doc.font('b').fontSize(20).fillColor(BRAND).text('Faturë për pagesë', L, 56, { width: W, align: 'right' });
  doc.font('r').fontSize(9.5).fillColor(MUTED).text(`Nr. ${data.referenceCode}`, { width: W, align: 'right' });
  doc.text(`Data: ${date(data.issuedAt)}`, { width: W, align: 'right' });

  // Paguesi
  let y = 150;
  doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.7).strokeColor(LINE).stroke();
  y += 16;
  doc.font('r').fontSize(9).fillColor(MUTED).text('PAGUESI', L, y, { characterSpacing: 0.8 });
  doc.font('b').fontSize(12).fillColor(INK).text(data.payer, L, y + 14);
  doc.font('r').fontSize(9.5).fillColor(MUTED).text(data.payerEmail, L, y + 31);

  // Rreshti i shërbimit
  y += 72;
  doc.rect(L, y, W, 24).fill('#f3f1ed');
  doc.font('b').fontSize(9).fillColor(MUTED);
  doc.text('PËRSHKRIMI', L + 10, y + 8, { characterSpacing: 0.6 });
  doc.text('SHUMA', L + 10, y + 8, { width: W - 20, align: 'right', characterSpacing: 0.6 });
  y += 34;
  doc.font('r').fontSize(11).fillColor(INK).text(data.description, L + 10, y, { width: W * 0.7 });
  doc.text(formatLek(data.amountLek), L + 10, y, { width: W - 20, align: 'right' });
  y = Math.max(doc.y, y + 16) + 12;
  doc.moveTo(L, y).lineTo(L + W, y).strokeColor(LINE).stroke();
  y += 12;
  doc.font('b').fontSize(12).text('Totali për t’u paguar', L + 10, y);
  doc.fontSize(15).fillColor(BRAND).text(formatLek(data.amountLek), L + 10, y - 2, { width: W - 20, align: 'right' });

  // Kutia e pagesës
  y += 46;
  const accounts = invoiceAccounts();
  const boxH = 118 + accounts.length * 34;
  doc.roundedRect(L, y, W, boxH, 6).lineWidth(1).strokeColor(BRAND).stroke();
  let by = y + 16;
  doc.font('b').fontSize(11).fillColor(BRAND).text('Si të paguani', L + 16, by);
  by += 22;
  doc.font('r').fontSize(9).fillColor(MUTED).text('PËRSHKRIMI I PAGESËS (i detyrueshëm)', L + 16, by, { characterSpacing: 0.5 });
  doc.font('m').fontSize(16).fillColor(INK).text(data.referenceCode, L + 16, by + 12);
  by += 40;
  doc.font('r').fontSize(9).fillColor(MUTED).text('PËRFITUESI', L + 16, by, { characterSpacing: 0.5 });
  doc.font('b').fontSize(10.5).fillColor(INK).text(env.INVOICE_BENEFICIARY, L + 16, by + 12);
  by += 34;
  for (const a of accounts) {
    doc.font('r').fontSize(9).fillColor(MUTED).text(a.bank.toUpperCase(), L + 16, by, { characterSpacing: 0.5 });
    doc.font('m').fontSize(11).fillColor(INK).text(a.iban, L + 16, by + 12);
    by += 34;
  }

  // Udhëzimet
  y += boxH + 22;
  doc.font('b').fontSize(10.5).fillColor(INK).text('Udhëzime', L, y);
  const steps = [
    `Paguani ${formatLek(data.amountLek)} në cilëndo nga llogaritë e mësipërme, në sportel ose në e-banking.`,
    `Në përshkrimin e pagesës shkruani vetëm kodin ${data.referenceCode}. Pa këtë kod pagesa nuk lidhet dot me kërkesën.`,
    `Ngarkoni foton ose skanimin e mandatit në llogarinë tuaj te ${data.portalUrl.replace(/^https?:\/\//, '')}.`,
    'Afati i përgjigjes fillon kur punonjësi i arkivit konfirmon pagesën.',
    ...(env.INVOICE_NOTE ? [env.INVOICE_NOTE] : []),
  ];
  doc.font('r').fontSize(9.5).fillColor('#3d4148');
  doc.moveDown(0.4);
  steps.forEach((s, i) => doc.text(`${i + 1}.  ${s}`, L, doc.y + 3, { width: W, lineGap: 1.5 }));

  // Fundi i faqes
  doc
    .font('r')
    .fontSize(8)
    .fillColor(MUTED)
    .text(
      `Dokument i gjeneruar elektronikisht nga Arkiva Online më ${date(new Date())}. Nuk kërkon nënshkrim ose vulë.`,
      L,
      doc.page.height - 80,
      { width: W, align: 'center' },
    );

  doc.end();
  return done;
}
