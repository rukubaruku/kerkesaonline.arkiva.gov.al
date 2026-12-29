import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLib, StandardFonts, rgb } from 'pdf-lib';
import sharp from 'sharp';
import { LOGO_PNG } from '../requests/invoice-pdf';
import {
  COUNTIES,
  FEES,
  formatLek,
  personalDocLabels,
  personalDocOptions,
  persecutionLabels,
  schoolLevelLabels,
  schoolModeLabels,
  veteranLabels,
  previousIndicationLabels,
  propertyDocLabels,
  propertyPeriodLabels,
  REVISION_REASONS,
  revisionNeedsDetail,
  revisionReasonLabels,
  type BiographicForm,
  type Priority,
  type RevisionReasonType,
  type ServiceType,
} from '@arkiva/shared';

/* ─────────────────────────────────────────────────────────────
   Dosja e kërkesës: formulari zyrtar i plotësuar me të dhënat e
   portalit, rregullat, lista e punonjësit pranues dhe pas tyre
   të gjitha dokumentet e qytetarit, në një PDF të vetëm.
   ───────────────────────────────────────────────────────────── */

export interface DossierAttachment {
  label: string;
  mimeType: string;
  data: Buffer;
}

export interface DossierData {
  service: ServiceType;
  code: string;
  priority: Priority;
  submittedAt: Date;
  form: BiographicForm;
  /** Mbajtësi i llogarisë: kërkuesi, ose i autorizuari kur aplikohet me prokurë */
  account: { firstName: string; fatherName: string; lastName: string; phone: string; address: string; idRef: string };
  idVerified: boolean;
  hasSlip: boolean;
  docTypes: string[];
  receivedBy: string | null;
  receivedAt: Date | null;
  generatedBy: string;
  attachments: DossierAttachment[];
}

const font = (pkg: string, file: string) => require.resolve(`@ibm/${pkg}/fonts/complete/woff/${file}`);
const FONTS = {
  r: font('plex-sans', 'IBMPlexSans-Regular.woff'),
  i: font('plex-sans', 'IBMPlexSans-Italic.woff'),
  b: font('plex-sans', 'IBMPlexSans-SemiBold.woff'),
};

const INK = '#292728';
const MUTED = '#5b6069';
const LINE = '#9a978f';
const SOFT = '#efede8';
const MARK = '#f29327';

const A4 = { w: 595.28, h: 841.89 };
const L = 46;
const W = A4.w - 2 * L;
const BOTTOM = A4.h - 52;

const p2 = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
const dayTime = (d: Date) => `${day(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;

function newDoc(title: string) {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    info: { Title: title, Author: 'Drejtoria e Përgjithshme e Arkivave' },
  });
  doc.registerFont('r', FONTS.r);
  doc.registerFont('i', FONTS.i);
  doc.registerFont('b', FONTS.b);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return { doc, done };
}

/** Shkruesi me pozicion vertikal dhe kalim automatik në faqe të re */
class Sheet {
  y = 0;
  constructor(
    readonly doc: PDFKit.PDFDocument,
    private readonly title: string,
  ) {}

  page() {
    this.doc.addPage({ size: 'A4', margin: 0 });
    this.doc.rect(0, 0, A4.w, 3).fill(MARK);
    this.y = 40;
    this.header();
  }

  private header() {
    const d = this.doc;
    d.image(LOGO_PNG, L, this.y - 2, { fit: [92, 50], align: 'center' });
    d.font('b')
      .fontSize(13)
      .fillColor(INK)
      .text('DREJTORIA E PËRGJITHSHME E ARKIVAVE', L + 106, this.y + 6, { width: W - 106, align: 'center' });
    d.font('b')
      .fontSize(11)
      .text(this.title, L + 106, this.y + 25, { width: W - 106, align: 'center' });
    this.y += 56;
    this.rule(1.2);
  }

  ensure(h: number) {
    if (this.y + h > BOTTOM) this.page();
  }

  rule(width = 0.7) {
    this.doc
      .moveTo(L, this.y)
      .lineTo(L + W, this.y)
      .lineWidth(width)
      .strokeColor(INK)
      .stroke();
  }

  section(title: string, sub?: string) {
    this.ensure(sub ? 60 : 44);
    this.y += 8;
    this.doc.rect(L, this.y, W, 20).fill(SOFT);
    this.doc
      .font('b')
      .fontSize(10.5)
      .fillColor(INK)
      .text(title, L, this.y + 4.5, { width: W, align: 'center' });
    this.y += 20;
    if (sub) {
      this.doc
        .font('i')
        .fontSize(8.5)
        .fillColor(MUTED)
        .text(sub, L, this.y + 3, { width: W, align: 'center' });
      this.y += 14;
    }
    this.y += 8;
  }

  /** Kuti zgjedhjeje me etiketë; kthen x-in e radhës */
  check(x: number, y: number, on: boolean, label: string, size = 9.5) {
    const d = this.doc;
    d.lineWidth(0.8)
      .strokeColor(INK)
      .rect(x, y + 1.5, 9, 9)
      .stroke();
    if (on) {
      d.lineWidth(1.4)
        .moveTo(x + 1.8, y + 3.3)
        .lineTo(x + 7.2, y + 8.7)
        .moveTo(x + 7.2, y + 3.3)
        .lineTo(x + 1.8, y + 8.7)
        .stroke();
    }
    d.font(on ? 'b' : 'r')
      .fontSize(size)
      .fillColor(on ? INK : MUTED);
    d.text(label, x + 14, y, { lineBreak: false });
    return x + 14 + d.widthOfString(label) + 16;
  }

  /** Rresht kutish që kalon në rresht të ri kur nuk ka vend */
  checks(items: [string, boolean][], x0 = L + 14) {
    let x = x0;
    this.doc.font('b').fontSize(9.5);
    for (const [label, on] of items) {
      const w = 14 + this.doc.widthOfString(label) + 16;
      if (x + w > L + W && x > x0) {
        x = x0;
        this.y += 16;
      }
      x = this.check(x, this.y, on, label);
    }
    this.y += 18;
  }

  /** Fushë me etiketë dhe vijë, si në formularin e letrës */
  field(label: string, value: string, x: number, w: number, y = this.y) {
    const d = this.doc;
    d.font('r').fontSize(8).fillColor(MUTED).text(label, x, y, { width: w, lineBreak: false });
    d.font('b')
      .fontSize(10)
      .fillColor(INK)
      .text(value || ' ', x, y + 10, { width: w, height: 13, ellipsis: true });
    d.moveTo(x, y + 25)
      .lineTo(x + w, y + 25)
      .lineWidth(0.5)
      .strokeColor(LINE)
      .dash(1.5, { space: 1.5 })
      .stroke()
      .undash();
  }

  fields(cols: [string, string, number][], gap = 12) {
    this.ensure(34);
    const total = cols.reduce((a, c) => a + c[2], 0);
    const free = W - 14 - gap * (cols.length - 1);
    let x = L + 14;
    for (const [label, value, weight] of cols) {
      const w = (free * weight) / total;
      this.field(label, value, x, w);
      x += w + gap;
    }
    this.y += 33;
  }

  label(n: string, text: string, note?: string) {
    this.ensure(30);
    this.doc.font('b').fontSize(10).fillColor(INK).text(`${n}  ${text}`, L, this.y, { continued: !!note });
    if (note) this.doc.font('i').fontSize(8.5).fillColor(MUTED).text(`  ${note}`);
    this.y = this.doc.y + 5;
  }

  note(text: string, x = L + 14) {
    this.doc
      .font('i')
      .fontSize(8)
      .fillColor(MUTED)
      .text(text, x, this.y, { width: L + W - x });
    this.y = this.doc.y + 6;
  }

  paragraph(text: string, opts: { bold?: boolean; size?: number; indent?: number } = {}) {
    const d = this.doc;
    const x = L + (opts.indent ?? 0);
    d.font(opts.bold ? 'b' : 'r').fontSize(opts.size ?? 9.5);
    const h = d.heightOfString(text, { width: L + W - x, lineGap: 1.5 });
    this.ensure(h + 6);
    d.fillColor(INK).text(text, x, this.y, { width: L + W - x, lineGap: 1.5 });
    this.y += h + 6;
  }
}

/** Periudha me vite; te kërkesat e vjetra, teksti i lirë */
const years = (from: number | null, to: number | null, legacy = '') =>
  from || to ? [from, to].filter(Boolean).join('–') : legacy;

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ');

/* ───────────── Formulari ───────────── */

function renderForm(s: Sheet, data: DossierData) {
  const f = data.form;
  const a = data.account;
  const proxy = f.applicantRole === 'I_AUTORIZUAR';
  const fee = FEES[data.service];

  s.page();
  s.y += 8;
  let x = L + 60;
  x = s.check(x, s.y, data.priority === 'NORMAL', `APLIKIM NORMAL (${formatLek(fee.NORMAL)})`, 10.5);
  s.check(
    Math.max(x, L + 290),
    s.y,
    data.priority === 'PERSHPEJTUAR',
    `APLIKIM I PËRSHPEJTUAR (${formatLek(fee.PERSHPEJTUAR)})`,
    10.5,
  );
  s.y += 18;
  s.doc
    .font('r')
    .fontSize(8.5)
    .fillColor(MUTED)
    .text(`Nr. i kërkesës: ${data.code}   ·   Dërguar në Arkiva Online më ${dayTime(data.submittedAt)}`, L, s.y, {
      width: W,
      align: 'center',
    });
  s.y += 14;

  s.section('I. TË DHËNA TË PËRGJITHSHME');
  s.label(
    '1.',
    'Kërkuesi:',
    data.service === 'PRONESORE'
      ? 'trashëgimtari i pronarit ose personi të cilit i kërkohet origjina e pronës'
      : 'vetë personi, trashëgimtari ose personi të cilit i kërkohet dokumentacioni',
  );
  s.fields([
    ['Emri', f.applicantFirstName, 1],
    ['Atësia', f.applicantFatherName, 1],
    ['Mbiemri', f.applicantLastName, 1],
  ]);
  s.fields([
    ['Nr. tel.', proxy ? f.applicantPhone : a.phone, 1],
    ['Adresa', proxy ? f.applicantAddress : f.applicantAddress || a.address, 2.2],
  ]);
  if (!proxy) s.note(`Identifikuar me kartën e identitetit, ${a.idRef}.`);

  s.ensure(70);
  s.doc
    .font('b')
    .fontSize(9.5)
    .fillColor(INK)
    .text('Nëse nuk jeni kërkuesi, por keni prokurë përfaqësimi të tij, plotësoni EDHE këto të dhëna:', L, s.y);
  s.y += 16;
  s.label('', 'I autorizuari:', 'personi i cili ka prokurën');
  s.fields([
    ['Emri', proxy ? a.firstName : '', 1],
    ['Atësia', proxy ? a.fatherName : '', 1],
    ['Mbiemri', proxy ? a.lastName : '', 1],
  ]);
  s.fields([
    ['Nr. tel.', proxy ? a.phone : '', 1],
    ['Adresa', proxy ? a.address : '', 2.2],
  ]);
  if (proxy) s.note(`Identifikuar me kartën e identitetit, ${a.idRef}. Prokura bashkëngjitur.`);

  if (data.service === 'PRONESORE') propertyBody(s, f);
  else biographicBody(s, f);

  s.ensure(96);
  s.y += 6;
  s.doc
    .font('b')
    .fontSize(9.5)
    .fillColor(INK)
    .text(
      'Kam lexuar rregullat bashkëlidhur kësaj kërkese dhe vërtetoj që të dhënat e mësipërme janë të sakta.',
      L,
      s.y,
      {
        width: W,
        align: 'center',
        underline: true,
      },
    );
  s.y = s.doc.y + 10;
  s.doc.font('r').fontSize(9.5).text('Kërkuesi, ose përfaqësuesi me prokurë', L, s.y, { width: W, align: 'center' });
  s.y += 16;
  s.doc.font('b').fontSize(10.5).text(join(a.firstName, a.lastName), L, s.y, { width: W, align: 'center' });
  s.y += 15;
  s.doc
    .font('i')
    .fontSize(8.5)
    .fillColor(MUTED)
    .text(
      `Konfirmuar elektronikisht në Arkiva Online më ${dayTime(data.submittedAt)}, nga llogaria e verifikuar me kartë identiteti (${a.idRef}).`,
      L + 40,
      s.y,
      { width: W - 80, align: 'center' },
    );
  s.y = s.doc.y + 8;
}

function biographicBody(s: Sheet, f: BiographicForm) {
  const self = f.relation === 'VETE_PERSONI';
  s.label('2.', 'Personi për të cilin kërkohen të dhëna:');
  s.fields([
    ['Emri', self ? f.applicantFirstName : f.subjectFirstName, 1],
    ['Atësia', self ? f.applicantFatherName : f.subjectFatherName, 1],
    ['Mbiemri', self ? f.applicantLastName : f.subjectLastName, 1],
  ]);
  s.label(
    '3.',
    'A ka ndryshime gjeneraliteti (emër, atësi, mbiemër) të kërkuesit apo personit për të cilin kërkohen të dhëna?',
  );
  s.checks([
    ['Po', f.hasNameChange],
    ['Jo', !f.hasNameChange],
  ]);

  s.section('II. LIDHJA E KËRKUESIT ME PERSONIN PËR TË CILIN KËRKOHEN TË DHËNA', 'Lidhja direkte, konkretisht');
  s.checks([
    ['Vetë personi', f.relation === 'VETE_PERSONI'],
    ['I ati / e ëma', f.relation === 'PRIND'],
    ['Gjysh(e)', f.relation === 'GJYSH'],
  ]);

  s.section('III. OBJEKTI I KËRKESËS');
  const county = (COUNTIES as readonly string[]).includes(f.county) ? f.county : '';
  s.fields([
    ['Vendndodhja: Qarku', county, 1],
    ['Qyteti / Fshati', f.cityOrVillage, 1.6],
  ]);

  s.label('1.', 'Dokumente personale:');
  // Aktet e martesës dhe vdekjes shfaqen vetëm te kërkesat e vjetra që i kanë zgjedhur
  s.checks(
    Object.entries(personalDocLabels)
      .filter(([k]) => k in personalDocOptions || f.personalDocs.includes(k as never))
      .map(([k, v]) => [v, f.personalDocs.includes(k as never)]),
  );
  s.fields([['Periudha kohore', years(f.personalDocsFromYear, f.personalDocsToYear, f.personalDocsPeriod), 1]]);

  s.label('2.', 'Dokumenta shkollore:');
  s.checks([
    ...Object.entries(schoolLevelLabels).map(([k, v]) => [v, f.schoolLevels.includes(k as never)] as [string, boolean]),
    ...(f.schoolMode || f.schoolLevels.includes('I_MESEM')
      ? Object.entries(schoolModeLabels).map(([k, v]) => [v, f.schoolMode === k] as [string, boolean])
      : []),
    ['Dhënie të drejte studimi', f.studyRightGrant],
  ]);
  s.fields([
    ['Shkolla', f.schoolName, 2],
    ['Dega', f.schoolBranch, 1.4],
  ]);
  s.fields([
    ['Periudha', years(f.schoolFromYear, f.schoolToYear, f.schoolPeriod), 1],
    ['Amza nr.', f.registryNumber, 1],
  ]);

  s.label('3.', 'Vite pune:');
  const periods = f.workPeriods.length
    ? f.workPeriods
    : [{ institution: '', appointedBy: '', place: '', fromYear: null, toYear: null }];
  for (const w of periods) {
    s.fields([
      ['Institucioni', w.institution, 3],
      ['Nga', w.fromYear ? String(w.fromYear) : '', 0.6],
      ['Deri', w.toYear ? String(w.toYear) : '', 0.6],
    ]);
    s.fields([
      ['Institucioni që ka dhënë emërimin', w.appointedBy, 2.4],
      ['Qyteti / Fshati', w.place, 1.8],
    ]);
  }
  s.ensure(52);
  s.checks([['Emërim / Largim / Pushim', f.appointmentDismissal]], L);
  const exact = f.appointmentDismissal && f.appointmentExactDate;
  s.fields([
    ['Data / muaji / viti', exact ? f.appointmentDate.split('-').reverse().join('.') : '', 1.4],
    ['ose, nga', f.appointmentDismissal && !exact && f.appointmentFromYear ? String(f.appointmentFromYear) : '', 0.7],
    ['deri', f.appointmentDismissal && !exact && f.appointmentToYear ? String(f.appointmentToYear) : '', 0.7],
  ]);

  s.label('4.', 'Ish të përndjekur politikë:');
  s.checks(Object.entries(persecutionLabels).map(([k, v]) => [v, f.persecution.includes(k as never)]));
  s.fields([
    ['Periudha kohore', years(f.persecutionFromYear, f.persecutionToYear, f.persecutionPeriod), 1],
    ['Qyteti', f.persecutionCity, 1],
  ]);

  s.label('5.', 'Veteranë:');
  s.checks(Object.entries(veteranLabels).map(([k, v]) => [v, f.veteran.includes(k as never)]));
  s.fields([
    ['Periudha kohore', years(f.veteranFromYear, f.veteranToYear), 1],
    ['Nr. i dekretit', f.veteranDecree, 1],
  ]);

  s.label('6.', 'Shënime specifike për të dhënat që kërkoni:');
  if (f.notes) s.paragraph(f.notes, { indent: 14 });
  else s.fields([['', '', 1]]);
}

function propertyBody(s: Sheet, f: BiographicForm) {
  const self = f.relation === 'VETE_PERSONI';
  s.label('2.', 'Pronari:', 'të dhënat e individit në emër të të cilit ka qenë prona');
  s.fields([
    ['Emri', self ? f.applicantFirstName : f.subjectFirstName, 1],
    ['Atësia', self ? f.applicantFatherName : f.subjectFatherName, 1],
    ['Mbiemri', self ? f.applicantLastName : f.subjectLastName, 1],
  ]);
  s.label('3.', 'A ka ndryshime gjeneraliteti (emër, atësi, mbiemër) të kërkuesit apo pronarit?');
  s.checks([
    ['Po', f.hasNameChange],
    ['Jo', !f.hasNameChange],
  ]);

  s.section('II. LIDHJA E KËRKUESIT ME PRONARIN', 'Vetëm një nga pikat e mëposhtme');
  s.label('1.', 'Lidhje direkte, konkretisht:');
  s.checks([
    ['Vetë personi', f.relation === 'VETE_PERSONI'],
    ['I ati / e ëma', f.relation === 'PRIND'],
    ['Gjysh(e)', f.relation === 'GJYSH'],
    ['Stërgjysh(e)', f.relation === 'STERGJYSH'],
    ['Katragjysh(e)', f.relation === 'KATRAGJYSH'],
  ]);
  s.note(
    'Bashkëlidhni certifikatë (familjare, martese, trungu, vdekje) ose dokument zyrtar (dëshmi trashëgimie, vendim gjykate).',
  );
  s.label('2.', 'OSE');
  s.checks([['Trashëgimtar tjetër', f.relation === 'TRASHEGIMTAR_TJETER']]);
  s.note('Bashkëlidhni aktin e trashëgimisë, akt/kontratë dhurimi, pjesëtimi, shitblerjeje, ose vendimin e gjykatës.');
  s.label('3.', 'OSE');
  s.checks([
    [
      'Nuk jam trashëgimtar, dokumenti kërkohet për origjinë prone nga institucion tjetër shtetëror',
      f.relation === 'INSTITUCION',
    ],
  ]);
  s.note('Bashkëlidhni aktin e institucionit që ju ka kërkuar origjinën e pronës.');

  s.section('III. TË DHËNA MBI PRONËN');
  const county = (COUNTIES as readonly string[]).includes(f.county) ? f.county : '';
  s.label('1.', 'Vendndodhja e pronës:');
  s.fields([
    ['Qarku', county, 1],
    ['Qyteti dhe/ose lagjja, fshati', f.cityOrVillage, 1.6],
  ]);
  s.label('2.', 'Periudha kohore:');
  s.checks(Object.entries(propertyPeriodLabels).map(([k, v]) => [v, f.propertyPeriod === k]));
  s.fields([
    [
      'Përcakto periudhën (maksimale 5-vjeçare): nga',
      f.propertyPeriod === 'PAS_1945' && f.propertyFromYear ? String(f.propertyFromYear) : '',
      1,
    ],
    ['deri', f.propertyPeriod === 'PAS_1945' && f.propertyToYear ? String(f.propertyToYear) : '', 1],
  ]);
  s.label('3.', 'Shënime specifike për dokumentacionin që kërkoni:');
  s.checks(Object.entries(propertyDocLabels).map(([k, v]) => [v, f.propertyDocs.includes(k as never)]));
  s.label('4.', 'Tjetër, specifiko:');
  if (f.propertyOther) s.paragraph(f.propertyOther, { indent: 14 });
  else s.fields([['', '', 1]]);

  s.ensure(60);
  s.label('5.', 'Janë marrë më parë të dhëna në AQSH?');
  s.checks([
    ['Po', f.previousRequest === true],
    ['Jo', f.previousRequest === false],
  ]);
  const prev = f.previousRequest === true;
  s.fields([
    ['Nëse po, nr. prot.', prev ? f.previousProtNumber : '', 1],
    ['datë', prev && f.previousDate ? f.previousDate.split('-').reverse().join('.') : '', 1],
  ]);
  s.doc
    .font('r')
    .fontSize(9.5)
    .fillColor(INK)
    .text('Nga kërkesa e mëparshme dëshiroj të rimarr këto indikacione:', L + 14, s.y);
  s.y += 16;
  s.checks(Object.entries(previousIndicationLabels).map(([k, v]) => [v, prev && f.previousIndications === k]));
  const rows =
    prev && f.previousIndications === 'DISA' && f.indications.length
      ? f.indications
      : [{ fond: '', year: '', file: '', sheet: '' }];
  for (const x of rows)
    s.fields([
      ['F.', x.fond, 1],
      ['V.', x.year, 1],
      ['D.', x.file, 1],
      ['fl.', x.sheet, 1],
    ]);
}

/* ───────────── Rregullat dhe lista e punonjësit pranues ───────────── */

const BIO_RULES: [string, boolean][] = [
  [
    'Nuk mund të aplikojnë për të dhëna biografike të gjithë personat që, pavarësisht lidhjes së gjakut, nuk janë trashëgimtarë të vijës së parë, si p.sh.: nipi/mbesa për xhaxhain, dajën, tezen, hallën, etj.',
    false,
  ],
  [
    'Tarifa e aplikimit normal për të dhëna biografike është 500 (pesëqind) lekë, dhe e aplikimit të përshpejtuar është 4,000 (katërmijë) lekë, e cila paguhet në momentin e dorëzimit të aplikimit.',
    false,
  ],
  [
    'Çdo fletë fotokopje është 50 (pesëdhjetë) lekë. Fotokopjet e shërbyera nuk mund të kthehen mbrapsht, dhe do të paguhen përpara se të tërhiqen.',
    false,
  ],
  [
    'Në rast se ka indicie të vërtetuara me shkresat përkatëse se DPA disponon dokumente të cilat janë pjesë e kërkesave specifike të formularit dhe nuk janë vendosur në dispozicion të kërkuesit, mund të kërkohet rishikimi i kërkesës pranë zyrave të DPA jo më vonë se 15 (pesëmbëdhjetë) ditë pune nga marrja e përgjigjes, e vërtetuar me mandatin e pagesës.',
    false,
  ],
  [
    'DPA nuk mban përgjegjësi për plotësimin jo të saktë të formularit të aplikimit për të dhëna biografike. Nëse pas verifikimit, dokumentacioni bashkëlidhur kërkesës nuk është i plotë, ai do të kthehet për plotësim dhe kërkesa do të përpunohet vetëm pas dorëzimit të plotë të dokumentacionit të kërkuar.',
    true,
  ],
  [
    'Afati për kthimin e përgjigjes normale është 15 ditë pune nga aplikimi. Afati për kthimin e përgjigjes së përshpejtuar është deri në 3 ditë pune për dokumenta joshkollore dhe brenda 24 orëve për dokumenta shkollore. Në rastin e kthimit të aplikimit për pasaktësi plotësimi ose dokumentacioni, ky afat rivendoset në momentin e plotësimit të saktë të kërkesës.',
    false,
  ],
  [
    'Kërkimi i dokumentacionit bëhet në bazë të kërkesës specifike të kërkuesit; sa më saktësi të ketë kjo kërkesë, aq më i thelluar dhe i saktë bëhet kërkimi, gjithmonë në varësi të dokumentacionit që disponojmë.',
    true,
  ],
];

const PROPERTY_RULES: [string, boolean][] = [
  [
    'Në bazë të nenit 64 të Ligjit nr. 9154, datë 06.11.2003 „Për arkivat”, „Dokumentet e pronësisë u shërbehen trashëgimtarëve të pronës, përfaqësuesve të tyre ligjorë dhe institucioneve shtetërore që kanë kompetenca vendimmarrëse të njohura me ligj për trashëgiminë e pronave”.',
    false,
  ],
  [
    'Nuk mund të aplikojnë për të dhëna pronësie të gjithë personat që, pavarësisht lidhjes së gjakut, nuk janë trashëgimtarë të vijës së parë, si p.sh.: nipi/mbesa për xhaxhain, dajën, tezen, hallën, etj.',
    false,
  ],
  [
    'Gjithashtu nuk lejohet të aplikojnë ata persona që janë në konflikt gjyqësor me trashëgimtarët e pronarëve dhe kërkojnë të dhëna për këta të fundit. Në këtë rast, të dhënat duhet të merren me anën e gjykatës përkatëse ose institucionit tjetër sipas rastit. Nuk mund të aplikohet për të dhëna pronësie për kufitarët. Si më sipër, kërkesa duhet të bëhet nga institucioni që i kërkon, etj.',
    false,
  ],
  [
    'Tarifa e aplikimit normal për të dhëna pronësie është 1,500 (njëmijë e pesëqind) lekë, dhe e aplikimit të përshpejtuar është 10,000 (dhjetë mijë) lekë, dhe paguhet në momentin e dorëzimit të aplikimit. Çdo fletë fotokopje është 100 (njëqind) lekë. Fotokopjet e shërbyera nuk mund të kthehen mbrapsht dhe të paguhen përpara se të tërhiqen.',
    false,
  ],
  [
    'Në rast se ka indicie të vërtetuara me shkresat përkatëse se DPA disponon dokumente të cilat janë pjesë e kërkesave specifike të formularit dhe nuk janë vendosur në dispozicion të kërkuesit, mund të kërkohet rishikimi i kërkesës pranë zyrave të DPA jo më vonë se 15 (pesëmbëdhjetë) ditë pune nga marrja e përgjigjes, e verifikuar me mandatin e pagesës.',
    false,
  ],
  [
    'DPA nuk mban përgjegjësi për plotësimin jo të saktë të formularit të aplikimit për të dhëna pronësie. Nëse pas verifikimit, dokumentacioni i bashkëlidhur kërkesës nuk është i plotë, ai do të kthehet për plotësim dhe kërkesa do të përpunohet vetëm pas dorëzimit të plotë të dokumentacionit të kërkuar.',
    true,
  ],
  [
    'Afati për kthimin e përgjigjes është 23 ditë pune nga aplikimi. Afati për kthimin e përgjigjeve të përshpejtuara është deri në 5 (pesë) ditë pune. Në rastin e kthimit të aplikimit për pasaktësi plotësimi ose dokumentacioni, ky afat vendoset në momentin e plotësimit të saktë të kërkesës.',
    false,
  ],
  [
    'Kërkimi i dokumentacionit bëhet në bazë të kërkesës specifike të kërkuesit; sa më saktësi të ketë kjo kërkesë, aq më i thelluar dhe i saktë bëhet kërkimi, gjithmonë në varësi të dokumentacionit që disponojmë.',
    false,
  ],
];

function renderRules(s: Sheet, data: DossierData) {
  const property = data.service === 'PRONESORE';
  const f = data.form;
  s.page();
  s.y += 6;
  s.doc
    .font('b')
    .fontSize(11)
    .fillColor(INK)
    .text(`Rregulla për aplikimin për të dhëna ${property ? 'pronësie' : 'biografike'}`, L, s.y, {
      width: W,
      align: 'center',
    });
  s.y += 22;
  for (const [text, bold] of property ? PROPERTY_RULES : BIO_RULES) {
    s.doc.font('r').fontSize(9.5).fillColor(INK).text('–', L, s.y);
    s.paragraph(text, { bold, indent: 14 });
  }
  s.y += 6;
  s.rule(1);
  s.y += 16;

  s.doc.font('b').fontSize(10.5).fillColor(INK).text('PLOTËSOHET NGA PUNONJËSI PRANUES', L, s.y);
  s.y += 18;
  s.doc.font('r').fontSize(9.5).text('Bashkëlidhur kërkesës gjenden:', L, s.y, { width: W, align: 'center' });
  s.y += 20;

  const has = (t: string) => data.docTypes.includes(t);
  const self = f.relation === 'VETE_PERSONI';
  const proxy = f.applicantRole === 'I_AUTORIZUAR';
  const colW = W / 2 - 10;
  const left = L;
  const right = L + W / 2 + 10;
  const top = s.y;

  const item = (x: number, y: number, n: string, text: string, on?: boolean) => {
    s.doc
      .font('r')
      .fontSize(9.5)
      .fillColor(INK)
      .text(`${n}  ${text}`, x, y, { width: colW - 20 });
    const h = s.doc.heightOfString(`${n}  ${text}`, { width: colW - 20 });
    if (on !== undefined) s.check(x + colW - 12, y, on, '');
    return y + h + 6;
  };
  const sub = (x: number, y: number, text: string, on: boolean) => {
    s.check(x + 16, y, on, '');
    s.doc
      .font(on ? 'b' : 'r')
      .fontSize(9)
      .fillColor(on ? INK : MUTED)
      .text(text, x + 30, y, { width: colW - 30 });
    return s.doc.y + 4;
  };

  let y = top;
  y = item(left, y, '1.', 'Dokument identifikimi i kërkuesit', data.idVerified);
  y = item(left, y, '2.', 'Mandati i pagesës', data.hasSlip);
  y = item(
    left,
    y,
    '3.',
    `Dokument që vërteton se kërkuesi ka lidhje me ${property ? 'pronarin' : 'personin për të cilin kërkon të dhëna'}, konkretisht:`,
  );
  if (property) {
    y = sub(
      left,
      y,
      'Certifikatë (familjare, martese, trungu, vdekje)',
      !self && (has('CERTIFIKATE') || has('TRUNG_FAMILJAR')),
    );
    y = sub(
      left,
      y,
      'Dokument zyrtar (dëshmi trashëgimie, vendim gjykate) ose kontratë',
      !self && (has('DOKUMENT_ZYRTAR') || has('AKT_TRASHEGIMIE') || has('KONTRATE') || has('VENDIM_GJYKATE')),
    );
  } else {
    y = sub(left, y, 'Certifikatat e trungut familjar', !self && has('TRUNG_FAMILJAR'));
    y = sub(left, y, 'Akt trashëgimie', !self && has('AKT_TRASHEGIMIE'));
  }
  if (property)
    y = sub(
      left,
      y,
      'Akt zyrtar i një institucioni shtetëror që kërkon vërtetim origjine të pronës',
      has('AKT_INSTITUCIONI'),
    );
  if (self)
    y = sub(
      left,
      y,
      property ? 'Nuk nevojitet: kërkuesi është vetë pronari' : 'Nuk nevojitet: kërkuesi kërkon për veten',
      true,
    );

  let y2 = top;
  y2 = item(right, y2, '4.', 'A ka ndryshime gjeneralitetesh:');
  y2 = sub(
    right,
    y2,
    `Emrat e kërkuesit dhe ${property ? 'pronarit' : 'personit për të cilin kërkon të dhëna'} janë njësoj në formular dhe në dokumentin e pikës 3.`,
    !f.hasNameChange,
  );
  y2 = sub(
    right,
    y2,
    'Emrat e sipërpërmendur nuk janë njësoj dhe bashkëlidhur është dokumenti vërtetues.',
    f.hasNameChange && has('NDRYSHIM_GJENERALITETESH'),
  );
  y2 = item(right, y2 + 2, '5.', 'A ka prokurë përfaqësimi:');
  y2 = sub(right, y2, 'Nuk ka, kërkuesi aplikon vetë me llogarinë e tij të verifikuar', !proxy);
  y2 = sub(right, y2, 'Bashkëngjitur është prokura', proxy && has('PROKURE'));

  s.y = Math.max(y, y2) + 22;
  s.ensure(60);
  s.field('Punonjësi pranues (emër, mbiemër)', data.receivedBy ?? '', L, W * 0.55);
  s.field('Data', data.receivedAt ? day(data.receivedAt) : '', L + W * 0.7, W * 0.3);
  s.y += 32;
  s.note('Pagesa dhe dokumentet u verifikuan në Arkiva Online. Nënshkrimi dhe vula vendosen në dosjen fizike.', L);
}

/* ───────────── Lista e shtojcave ───────────── */

function renderIndex(s: Sheet, rows: { label: string; page: number | null; pages: number }[], data: DossierData) {
  s.page();
  s.y += 6;
  s.doc
    .font('b')
    .fontSize(11)
    .fillColor(INK)
    .text('Dokumentet bashkëlidhur kërkesës', L, s.y, { width: W, align: 'center' });
  s.y += 24;
  const cols = [L, L + 34, L + W - 60];
  s.doc.font('b').fontSize(8.5).fillColor(MUTED);
  s.doc
    .text('Nr.', cols[0], s.y)
    .text('Dokumenti', cols[1], s.y)
    .text('Faqja', cols[2], s.y, { width: 60, align: 'right' });
  s.y += 14;
  s.rule(0.6);
  s.y += 6;
  rows.forEach((r, i) => {
    s.ensure(22);
    s.doc.font('r').fontSize(9.5).fillColor(INK);
    s.doc.text(String(i + 1), cols[0], s.y);
    s.doc.font('b').text(r.label, cols[1], s.y, { width: cols[2] - cols[1] - 30, height: 13, ellipsis: true });
    s.doc
      .font('r')
      .fillColor(r.page ? INK : MARK)
      .text(
        r.page ? (r.pages > 1 ? `${r.page}–${r.page + r.pages - 1}` : String(r.page)) : 'nuk u bashkua',
        cols[2] - 20,
        s.y,
        { width: 80, align: 'right' },
      );
    s.y += 20;
  });
  if (!rows.length) s.paragraph('Nuk ka dokumente bashkëlidhur.');
  s.y += 10;
  s.note(
    `Dosja u krijua nga ${data.generatedBy} më ${dayTime(new Date())}. Dokumentet janë kopje të skedarëve të ngarkuar në Arkiva Online.`,
    L,
  );
}

/* ───────────── Shtojcat ───────────── */

/** Foto e rrotulluar sipas EXIF dhe e zvogëluar në madhësi të arsyeshme për printim */
async function normalizeImage(data: Buffer) {
  return sharp(data, { failOn: 'none' })
    .rotate()
    .resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86 })
    .toBuffer();
}

function caption(page: import('pdf-lib').PDFPage, font: import('pdf-lib').PDFFont, text: string) {
  const { width, height } = page.getSize();
  const size = 7.5;
  const safe = text.replace(/[^\u0000-ÿ–]/g, '?');
  const w = font.widthOfTextAtSize(safe, size);
  page.drawRectangle({ x: 18, y: height - 22, width: w + 12, height: 14, color: rgb(1, 1, 1), opacity: 0.85 });
  page.drawText(safe, { x: 24, y: height - 18, size, font, color: rgb(0.12, 0.23, 0.37) });
  void width;
}

export async function renderDossier(data: DossierData): Promise<Buffer> {
  // 1. Shtojcat: PDF-të ngarkohen që të dihet numri i faqeve
  type Part = { a: DossierAttachment; pdf?: PdfLib; image?: Buffer; pages: number };
  const parts: Part[] = [];
  for (const a of data.attachments) {
    try {
      if (a.mimeType === 'application/pdf') {
        const pdf = await PdfLib.load(a.data, { ignoreEncryption: true });
        parts.push({ a, pdf, pages: pdf.getPageCount() });
      } else {
        parts.push({ a, image: await normalizeImage(a.data), pages: 1 });
      }
    } catch {
      // Skedar i dëmtuar ose që mungon: një faqe shënimi, që dosja e printuar të mos ketë boshllëk pa shpjegim
      parts.push({ a, pages: 1 });
    }
  }

  // 2. Formulari dhe rregullat
  const form = newDoc(`Kërkesa ${data.code}`);
  const s = new Sheet(
    form.doc,
    data.service === 'PRONESORE' ? 'KËRKESË PËR TË DHËNA PRONËSIE' : 'KËRKESË PËR TË DHËNA BIOGRAFIKE',
  );
  renderForm(s, data);
  renderRules(s, data);
  form.doc.end();
  const formPdf = await PdfLib.load(await form.done);

  // 3. Lista e shtojcave me numrat e faqeve
  let next = formPdf.getPageCount() + 2;
  const rows = parts.map((p) => {
    const row = { label: p.a.label, page: p.pdf || p.image ? next : null, pages: p.pages };
    next += p.pages;
    return row;
  });
  const index = newDoc('Shtojcat');
  const si = new Sheet(index.doc, 'DOKUMENTET BASHKËLIDHUR');
  renderIndex(si, rows, data);
  index.doc.end();
  const indexPdf = await PdfLib.load(await index.done);

  // 4. Bashkimi
  const out = await PdfLib.create();
  out.setTitle(`Kërkesa ${data.code}`);
  out.setAuthor('Drejtoria e Përgjithshme e Arkivave');
  out.setCreator('Arkiva Online');
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);

  for (const src of [formPdf, indexPdf])
    for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg);

  let n = 0;
  for (const p of parts) {
    n++;
    const title = `Shtojca ${n} – ${p.a.label}`;
    if (p.pdf) {
      const pages = await out.copyPages(p.pdf, p.pdf.getPageIndices());
      pages.forEach((pg, i) => {
        out.addPage(pg);
        caption(pg, bold, p.pages > 1 ? `${title} (${i + 1}/${p.pages})` : title);
      });
    } else if (p.image) {
      const img = await out.embedJpg(p.image);
      const pg = out.addPage([A4.w, A4.h]);
      pg.drawText(title.replace(/[^\u0000-ÿ–]/g, '?'), {
        x: L,
        y: A4.h - 52,
        size: 11,
        font: bold,
        color: rgb(0.1, 0.11, 0.13),
      });
      const maxW = W;
      const maxH = A4.h - 66 - 60;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1.5);
      const w = img.width * scale;
      const h = img.height * scale;
      pg.drawImage(img, { x: L + (maxW - w) / 2, y: A4.h - 66 - h, width: w, height: h });
    } else {
      const pg = out.addPage([A4.w, A4.h]);
      const t = (v: string) => v.replace(/[^\u0000-\u00ff–]/g, '?');
      pg.drawText(t(title), { x: L, y: A4.h - 52, size: 11, font: bold });
      pg.drawText(t('Ky dokument nuk mund të bashkohej në dosje (i dëmtuar ose i mbrojtur).'), {
        x: L,
        y: A4.h - 80,
        size: 9.5,
        font,
      });
      pg.drawText('Hapeni veçmas nga paneli i punonjësit.', { x: L, y: A4.h - 94, size: 9.5, font });
    }
  }

  // 5. Numri i kërkesës dhe faqja në fund të çdo faqeje
  const total = out.getPageCount();
  out.getPages().forEach((pg, i) => {
    const { width } = pg.getSize();
    const text = `${data.code}  ·  faqe ${i + 1} / ${total}`;
    const tw = font.widthOfTextAtSize(text, 7.5);
    pg.drawRectangle({ x: width - tw - 30, y: 10, width: tw + 12, height: 13, color: rgb(1, 1, 1), opacity: 0.85 });
    pg.drawText(text, { x: width - tw - 24, y: 14, size: 7.5, font, color: rgb(0.36, 0.38, 0.41) });
  });

  return Buffer.from(await out.save());
}

/* ───────────── Kartela e rishikimit ───────────── */

export interface RevisionCardData {
  code: string;
  applicant: string;
  /** Data kur qytetari e dërgoi kartelën */
  createdAt: Date;
  reasons: { type: RevisionReasonType; detail: string }[];
  outcome: 'POZITIVE' | 'NEGATIVE' | null;
}

/** Formulari tip për rishikimin e kërkesave social-juridike; nr. i protokollit shkruhet me dorë */
export async function renderRevisionCard(data: RevisionCardData): Promise<Buffer> {
  const { doc, done } = newDoc(`Kartela e rishikimit ${data.code}`);
  const s = new Sheet(doc, 'DREJTORIA E SHËRBIMEVE ARKIVORE');
  s.page();
  s.y += 14;
  doc
    .font('b')
    .fontSize(11.5)
    .fillColor(INK)
    .text('Formular tip për rishikimin e kërkesave social-juridike të qytetarëve', L, s.y, {
      width: W,
      align: 'center',
    });
  s.y = doc.y + 18;

  s.fields([
    ['Kërkuesi', data.applicant, 3],
    ['Kodi i kërkesës në Arkiva Online', data.code, 2],
  ]);
  s.fields([
    ['Nr. prot.', '', 1],
    ['Datë', '', 1],
    ['Data e rishikimit', day(data.createdAt), 1],
  ]);
  s.y += 6;

  s.label('', 'Arsyeja e rishikimit');
  s.y += 2;
  for (const type of REVISION_REASONS) {
    const r = data.reasons.find((x) => x.type === type);
    s.ensure(revisionNeedsDetail(type) ? 46 : 34);
    s.check(L + 14, s.y, !!r, revisionReasonLabels[type], 10);
    s.y += 17;
    if (revisionNeedsDetail(type)) {
      doc
        .font('r')
        .fontSize(9)
        .fillColor(MUTED)
        .text('Cilëso', L + 28, s.y + 1, { lineBreak: false });
      const x = L + 66;
      const w = L + W - x;
      const text = r?.detail ?? '';
      doc.font('b').fontSize(9.5).fillColor(INK);
      const h = text ? doc.heightOfString(text, { width: w }) : 12;
      doc.text(text || ' ', x, s.y, { width: w });
      s.y += Math.max(h, 12) + 2;
      doc
        .moveTo(x, s.y)
        .lineTo(L + W, s.y)
        .lineWidth(0.5)
        .strokeColor(LINE)
        .dash(1.5, { space: 1.5 })
        .stroke()
        .undash();
      s.y += 10;
    } else {
      s.note('(bashkëlidh fotokopje dhe shkresë përcjellëse të marrë më përpara)', L + 28);
      s.y += 4;
    }
  }

  s.y += 14;
  s.ensure(40);
  doc
    .font('b')
    .fontSize(10.5)
    .fillColor(INK)
    .text('Kërkesa u rishikua dhe u kthye përgjigje:', L, s.y, { lineBreak: false });
  let x = L + 260;
  x = s.check(x, s.y, data.outcome === 'POZITIVE', 'Pozitive', 10.5);
  s.check(x + 24, s.y, data.outcome === 'NEGATIVE', 'Negative', 10.5);

  const fy = A4.h - 70;
  doc
    .moveTo(L, fy)
    .lineTo(L + W, fy)
    .lineWidth(0.8)
    .strokeColor(INK)
    .stroke();
  doc
    .font('r')
    .fontSize(8)
    .fillColor(INK)
    .text(
      'Rruga "Jordan Misja" 8303 Tiranë, Albania; Tel.: +355 4 660 1001; www.arkiva.gov.al; dpa@arkiva.gov.al',
      L,
      fy + 6,
      { width: W, align: 'center' },
    );
  doc.end();
  return done;
}
