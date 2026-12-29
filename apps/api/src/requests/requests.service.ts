import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, type Priority, type ServiceType } from '@prisma/client';
import {
  FEES,
  MAX_DRAFTS,
  REQUEST_DOCS_MAX,
  REQUEST_DOC_MAX_BYTES,
  REQUEST_DOC_TYPE_KEYS,
  biographicIssues,
  emptyBiographicForm,
  formatLek,
  institutionLabel,
  onlySchool,
  serviceLabels,
  type BiographicForm,
  type BiographicRequestDetail,
  type RequestDocType,
  type RequestInvoice,
  type RequestSummary,
  type ResponseFileType,
  APPEAL_DAYS,
  appealDeadline,
  revisionText,
  type RevisionOutcome,
  type RevisionReason,
} from '@arkiva/shared';
import { env } from '../common/env';
import { notifyStaff, staffIdsWithRoles } from '../staff/staff-notify';
import { uploadName } from '../common/http';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { invoiceAccounts, renderInvoice, type InvoiceLang } from './invoice-pdf';
import { feeInvoice, pagesFileName, pagesInvoice, renderPagesInvoice } from './page-invoice';
import { deadlineFrom, holidaySet } from '../staff/work-days';

/** Cila faturë: tarifa e kërkesës ose fletët e përgjigjes */
export type InvoiceKind = 'tarifa' | 'fletet';

/** Pjesa e formularit në databazë, e njëjtë për qytetarin dhe punonjësin */
export const FORM_INCLUDE = {
  biographic: { include: { workPeriods: { orderBy: { sortOrder: 'asc' } } } },
  property: { include: { indications: { orderBy: { sortOrder: 'asc' } } } },
} satisfies Prisma.RequestInclude;

/** Dokumentet që ngarkon qytetari me kërkesën (pa mandatin, kartën dhe skedarët e përgjigjes) */
export const REQUEST_DOCS_WHERE = {
  deletedAt: null,
  type: { in: [...REQUEST_DOC_TYPE_KEYS] },
} satisfies Prisma.DocumentWhereInput;

const DETAIL_INCLUDE = {
  ...FORM_INCLUDE,
  documents: { where: REQUEST_DOCS_WHERE, orderBy: { createdAt: 'asc' } },
  // Përgjigjja shfaqet vetëm pasi i dërgohet qytetarit (fletët e paguara)
  responses: {
    where: { publishedAt: { not: null } },
    orderBy: { version: 'desc' },
    take: 1,
    include: {
      files: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        include: { assignment: { select: { institution: true } } },
      },
    },
  },
  // Fatura e tarifës dhe ajo e fletëve të përgjigjes
  invoices: { orderBy: { issuedAt: 'desc' }, include: { paymentSlip: true } },
  citizen: true,
  appeals: { orderBy: { createdAt: 'desc' }, take: 1 },
  // Mesazhi i fundit i punonjësit (p.sh. çfarë duhet plotësuar)
  statusHistory: { where: { changedByActor: 'PUNONJES' }, orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.RequestInclude;

type RequestWithDetails = Prisma.RequestGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type FormSource = Prisma.RequestGetPayload<{ include: typeof FORM_INCLUDE }>;

/** Sa skedarë lejohen për çdo lloj dokumenti */
const PER_TYPE_MAX = 5;

/** Kontrollon bajtet e para, jo vetëm emrin e skedarit */
export function sniffMime(buf: Buffer): string | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** Kontrolli i skedarit të ngarkuar: madhësia dhe lloji sipas bajteve të para */
function checkUpload(file?: Express.Multer.File): { mimeType: string; file: Express.Multer.File } {
  if (!file) throw new BadRequestException({ message: 'Zgjidhni një skedar' });
  if (file.size > REQUEST_DOC_MAX_BYTES)
    throw new BadRequestException({ message: `Skedari është më i madh se ${REQUEST_DOC_MAX_BYTES / 1024 / 1024} MB` });
  const mimeType = sniffMime(file.buffer);
  if (!mimeType) throw new BadRequestException({ message: 'Pranohen vetëm skedarë PDF, JPG ose PNG' });
  return { mimeType, file };
}

const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
const jsonList = <T>(v: Prisma.JsonValue | null | undefined): T[] => (Array.isArray(v) ? (v as T[]) : []);

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /* ───────────── Leximi ───────────── */

  async list(citizenId: string): Promise<RequestSummary[]> {
    const rows = await this.prisma.request.findMany({
      where: { citizenId },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: { invoices: { where: { type: 'FOTOKOPJE' }, orderBy: { issuedAt: 'desc' }, take: 1 } },
    });
    return rows.map((r) => this.summary(r, r.invoices[0]?.status === 'MANDAT_I_NGARKUAR'));
  }

  async get(citizenId: string, id: string): Promise<BiographicRequestDetail> {
    return this.detail(await this.load(citizenId, id));
  }

  /* ───────────── Drafti ───────────── */

  async create(citizenId: string, serviceType: ServiceType): Promise<BiographicRequestDetail> {
    const citizen = await this.prisma.citizen.findUniqueOrThrow({ where: { id: citizenId } });
    if (!citizen.emailVerifiedAt) throw new ForbiddenException({ message: 'Konfirmoni fillimisht email-in' });

    const drafts = await this.prisma.request.count({ where: { citizenId, status: 'DRAFT' } });
    if (drafts >= MAX_DRAFTS)
      throw new ConflictException({
        message: `Keni ${drafts} kërkesa të padërguara. Përfundoni ose fshini njërën prej tyre para se të filloni një të re.`,
      });

    const created = await this.prisma.request.create({
      data: {
        citizenId,
        serviceType,
        applicantFirstName: citizen.firstName,
        applicantFatherName: citizen.fatherName,
        applicantLastName: citizen.lastName,
        applicantPhone: citizen.phone,
        ...(serviceType === 'PRONESORE' ? { property: { create: {} } } : { biographic: { create: {} } }),
      },
    });
    return this.get(citizenId, created.id);
  }

  /** Ruajtja automatike: pranon formularin edhe të paplotë */
  async save(citizenId: string, id: string, form: BiographicForm): Promise<{ updatedAt: string }> {
    const request = await this.load(citizenId, id);
    this.assertEditable(request);
    const c = request.citizen;
    const self = form.applicantRole === 'KERKUES';
    const exact = form.appointmentExactDate;

    const requestData = {
      // Pas dërgimit tarifa është faturuar: lloji i shërbimit nuk ndryshon më
      priority: request.status === 'DRAFT' ? form.priority : request.priority,
      applicantRole: form.applicantRole,
      // Kur aplikon vetë, kërkuesi është gjithmonë mbajtësi i llogarisë së verifikuar
      applicantFirstName: self ? c.firstName : form.applicantFirstName,
      applicantFatherName: self ? c.fatherName : form.applicantFatherName,
      applicantLastName: self ? c.lastName : form.applicantLastName,
      applicantPhone: self ? c.phone : form.applicantPhone || null,
      applicantAddress: form.applicantAddress || null,
      // Lidhjet e pronësoreve nuk pranohen te biografiket
      relation:
        request.serviceType === 'BIOGRAFIKE' &&
        (form.relation === 'TRASHEGIMTAR_TJETER' || form.relation === 'INSTITUCION')
          ? null
          : form.relation,
      subjectFirstName: form.subjectFirstName || null,
      subjectFatherName: form.subjectFatherName || null,
      subjectLastName: form.subjectLastName || null,
      hasNameChange: form.hasNameChange,
      acceptedRules: form.acceptedRules,
    };

    if (request.serviceType === 'PRONESORE') {
      const after1945 = form.propertyPeriod === 'PAS_1945';
      const prev = form.previousRequest === true;
      const property = {
        county: form.county || null,
        cityQuarter: form.cityOrVillage || null,
        period: form.propertyPeriod,
        periodFromYear: after1945 ? form.propertyFromYear : null,
        periodToYear: after1945 ? form.propertyToYear : null,
        docTypes: form.propertyDocs,
        other: form.propertyOther || null,
        hadPreviousRequest: prev,
        // Po/Jo ruhet si "pa zgjedhur" derisa qytetari të përgjigjet
        previousAnswered: form.previousRequest !== null,
        previousProtNumber: prev ? form.previousProtNumber || null : null,
        previousDate: prev && form.previousDate ? new Date(`${form.previousDate}T00:00:00Z`) : null,
        previousIndications: prev ? form.previousIndications : null,
      };
      const [updated] = await this.prisma.$transaction([
        this.prisma.request.update({ where: { id }, data: requestData }),
        this.prisma.propertyDetails.upsert({
          where: { requestId: id },
          create: { requestId: id, ...property },
          update: property,
        }),
        this.prisma.archiveIndication.deleteMany({ where: { requestId: id } }),
        this.prisma.archiveIndication.createMany({
          data:
            prev && form.previousIndications === 'DISA'
              ? form.indications.map((x, i) => ({
                  requestId: id,
                  fond: x.fond,
                  year: x.year,
                  file: x.file,
                  sheet: x.sheet,
                  sortOrder: i,
                }))
              : [],
        }),
      ]);
      return { updatedAt: updated.updatedAt.toISOString() };
    }

    const details = {
      county: form.county || null,
      cityOrVillage: form.cityOrVillage || null,
      personalDocs: form.personalDocs,
      personalDocsPeriod: form.personalDocsPeriod || null,
      personalDocsFromYear: form.personalDocsFromYear,
      personalDocsToYear: form.personalDocsToYear,
      schoolLevels: form.schoolLevels,
      // Forma e studimit ka kuptim vetëm për arsimin e mesëm
      schoolMode: form.schoolLevels.includes('I_MESEM') ? form.schoolMode : null,
      schoolName: form.schoolName || null,
      schoolBranch: form.schoolBranch || null,
      schoolPeriod: form.schoolPeriod || null,
      schoolFromYear: form.schoolFromYear,
      schoolToYear: form.schoolToYear,
      registryNumber: form.registryNumber || null,
      studyRightGrant: form.studyRightGrant,
      appointmentDismissal: form.appointmentDismissal,
      appointmentExactDate: exact,
      appointmentDate: exact && form.appointmentDate ? new Date(`${form.appointmentDate}T00:00:00Z`) : null,
      appointmentFromYear: exact ? null : form.appointmentFromYear,
      appointmentToYear: exact ? null : form.appointmentToYear,
      persecution: form.persecution,
      persecutionPeriod: form.persecutionPeriod || null,
      persecutionFromYear: form.persecutionFromYear,
      persecutionToYear: form.persecutionToYear,
      persecutionCity: form.persecutionCity || null,
      veteran: form.veteran,
      veteranFromYear: form.veteranFromYear,
      veteranToYear: form.veteranToYear,
      veteranDecree: form.veteranDecree || null,
      notes: form.notes || null,
    };

    const [updated] = await this.prisma.$transaction([
      this.prisma.request.update({ where: { id }, data: requestData }),
      this.prisma.biographicDetails.upsert({
        where: { requestId: id },
        create: { requestId: id, ...details },
        update: details,
      }),
      this.prisma.workPeriod.deleteMany({ where: { requestId: id } }),
      this.prisma.workPeriod.createMany({
        data: form.workPeriods.map((w, i) => ({
          requestId: id,
          institution: w.institution,
          appointedBy: w.appointedBy || null,
          place: w.place || null,
          fromYear: w.fromYear,
          toYear: w.toYear,
          sortOrder: i,
        })),
      }),
    ]);
    return { updatedAt: updated.updatedAt.toISOString() };
  }

  async remove(citizenId: string, id: string): Promise<void> {
    const request = await this.load(citizenId, id);
    if (request.status !== 'DRAFT')
      throw new ConflictException({ message: 'Vetëm kërkesat e padërguara mund të fshihen' });
    await this.prisma.$transaction([
      this.prisma.document.deleteMany({ where: { requestId: id } }),
      this.prisma.request.delete({ where: { id } }),
    ]);
    await Promise.all(request.documents.map((d) => this.storage.remove(d.storageKey)));
  }

  /* ───────────── Dokumentet ───────────── */

  async addDocument(citizenId: string, id: string, type: RequestDocType, file?: Express.Multer.File) {
    const request = await this.load(citizenId, id);
    this.assertEditable(request);
    const { mimeType, file: f } = checkUpload(file);
    if (request.documents.length >= REQUEST_DOCS_MAX)
      throw new BadRequestException({ message: `Një kërkesë mund të ketë deri në ${REQUEST_DOCS_MAX} skedarë` });
    if (request.documents.filter((d) => d.type === type).length >= PER_TYPE_MAX)
      throw new BadRequestException({
        message: `Deri në ${PER_TYPE_MAX} skedarë për çdo dokument. Bashkojini faqet në një PDF.`,
      });

    const { storageKey, sha256 } = await this.storage.put('kerkesa', f.buffer);
    const doc = await this.prisma.document.create({
      data: {
        type,
        storageKey,
        sha256,
        mimeType,
        sizeBytes: f.size,
        originalName: uploadName(f, 'dokument'),
        citizenId,
        requestId: id,
      },
    });
    return this.docDto(doc);
  }

  async readDocument(citizenId: string, id: string, docId: string) {
    const request = await this.load(citizenId, id);
    const slips = request.invoices.map((i) => i.paymentSlip).filter((d) => !!d);
    const doc =
      request.documents.find((d) => d.id === docId) ??
      slips.find((d) => d.id === docId) ??
      request.responses[0]?.files.find((d) => d.id === docId);
    if (!doc) throw new NotFoundException({ message: 'Dokumenti nuk u gjet' });
    return { doc, data: await this.storage.get(doc.storageKey) };
  }

  async removeDocument(citizenId: string, id: string, docId: string): Promise<void> {
    const request = await this.load(citizenId, id);
    this.assertEditable(request);
    const doc = request.documents.find((d) => d.id === docId);
    if (!doc) throw new NotFoundException({ message: 'Dokumenti nuk u gjet' });
    await this.prisma.document.delete({ where: { id: doc.id } });
    await this.storage.remove(doc.storageKey);
  }

  /* ───────────── Dërgimi ───────────── */

  async submit(citizenId: string, id: string): Promise<BiographicRequestDetail> {
    const request = await this.load(citizenId, id);
    this.assertEditable(request);

    const form = requestToForm(request);
    const issues = biographicIssues(
      form,
      request.documents.map((d) => d.type as RequestDocType),
      request.serviceType,
    );
    if (Object.keys(issues).length)
      throw new BadRequestException({
        message: 'Kërkesa nuk është e plotë. Kontrolloni fushat e shënuara.',
        fieldErrors: issues,
      });

    if (request.status === 'PER_PLOTESIM') return this.resubmit(request);

    const priority = form.priority as Priority;
    const amountLek = await this.fee(request.serviceType, priority);
    const year = new Date().getFullYear();
    // B- për biografiket, P- për pronësoret
    const prefix = request.serviceType === 'PRONESORE' ? 'P' : 'B';

    await this.prisma.$transaction(async (tx) => {
      const seq = await tx.codeSequence.upsert({
        where: { prefix_year: { prefix, year } },
        create: { prefix, year, last: 1 },
        update: { last: { increment: 1 } },
      });
      const code = `${prefix}-${year}-${String(seq.last).padStart(6, '0')}`;
      // Kalimi DRAFT → PRET_PAGESEN bëhet vetëm një herë, edhe nëse butoni shtypet dy herë
      const moved = await tx.request.updateMany({
        where: { id, status: 'DRAFT' },
        data: { status: 'PRET_PAGESEN', code, submittedAt: new Date() },
      });
      if (moved.count !== 1) throw new ConflictException({ message: 'Kërkesa është dërguar tashmë' });
      await tx.invoice.create({ data: { requestId: id, type: 'TARIFE', referenceCode: code, amountLek } });
      await tx.statusHistory.create({
        data: {
          requestId: id,
          fromStatus: 'DRAFT',
          toStatus: 'PRET_PAGESEN',
          changedByActor: 'QYTETAR',
          messageToCitizen: `Kërkesa u dërgua. Paguani ${formatLek(amountLek)} me kodin ${code} dhe ngarkoni mandatin.`,
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: 'QYTETAR',
          actorId: citizenId,
          action: 'REQUEST_SUBMITTED',
          entityType: 'Request',
          entityId: id,
        },
      });
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['INFORMACION']),
        id,
        `Kërkesë e re ${code} (${serviceLabels[request.serviceType].toLowerCase()}) nga ${request.citizen.firstName} ${request.citizen.lastName}. Pret pagesën.`,
      );
    });
    return this.get(citizenId, id);
  }

  /**
   * Ridërgimi pas plotësimit: pa kod e faturë të re.
   * Nëse pagesa ishte konfirmuar, afati rifillon nga ky moment.
   */
  private async resubmit(request: RequestWithDetails): Promise<BiographicRequestDetail> {
    const inv = feeInvoice(request);
    const paid = inv?.status === 'E_KONFIRMUAR';
    // Pas pagesës, kërkesa kthehet te Informacioni, që t'ua dërgojë specialistëve
    const to = paid ? 'NE_SHQYRTIM' : inv?.status === 'MANDAT_I_NGARKUAR' ? 'NE_VERIFIKIM' : 'PRET_PAGESEN';
    const now = new Date();
    let deadlineAt: Date | undefined;
    if (paid) {
      const [holidays, cfg] = await Promise.all([
        this.prisma.holiday.findMany({ where: { date: { gte: now } } }),
        this.prisma.feeConfig.findFirst({
          where: { serviceType: request.serviceType, priority: request.priority as Priority, validFrom: { lte: now } },
          orderBy: { validFrom: 'desc' },
        }),
      ]);
      deadlineAt = deadlineFrom(
        now,
        request.serviceType,
        request.priority as Priority,
        onlySchool(requestToForm(request)),
        holidaySet(holidays),
        cfg,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.request.updateMany({
        where: { id: request.id, status: 'PER_PLOTESIM' },
        data: { status: to, ...(deadlineAt && { deadlineAt }) },
      });
      if (moved.count !== 1) throw new ConflictException({ message: 'Kërkesa është ridërguar tashmë' });
      await tx.statusHistory.create({
        data: {
          requestId: request.id,
          fromStatus: 'PER_PLOTESIM',
          toStatus: to,
          changedByActor: 'QYTETAR',
          messageToCitizen: 'Kërkesa u plotësua dhe u ridërgua.',
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: 'QYTETAR',
          actorId: request.citizenId,
          action: 'REQUEST_RESUBMITTED',
          entityType: 'Request',
          entityId: request.id,
        },
      });
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['INFORMACION', 'SEKTORI']),
        request.id,
        `Qytetari e plotësoi dhe e ridërgoi kërkesën ${request.code}.`,
      );
    });
    return this.get(request.citizenId, request.id);
  }

  /* ───────────── Ankimi ───────────── */

  /** Ankimi lejohet një herë për çdo përgjigje, brenda 14 ditëve kalendarike nga dërgimi */
  private canAppeal(r: RequestWithDetails) {
    const resp = r.responses[0];
    if (r.status !== 'PERFUNDUAR' || !resp?.publishedAt) return false;
    if (r.appeals.some((a) => a.responseVersion === resp.version)) return false;
    return appealDeadline(resp.publishedAt) > new Date();
  }

  async appeal(citizenId: string, id: string, reasons: RevisionReason[]): Promise<BiographicRequestDetail> {
    const reason = revisionText(reasons);
    const r = await this.load(citizenId, id);
    if (!this.canAppeal(r)) {
      const resp = r.responses[0];
      throw new ConflictException({
        message:
          resp && r.appeals.some((a) => a.responseVersion === resp.version)
            ? 'Keni kërkuar tashmë rishikim për këtë përgjigje'
            : `Rishikimi kërkohet brenda ${APPEAL_DAYS} ditëve kalendarike nga dërgimi i përgjigjes`,
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.request.updateMany({
        where: { id: r.id, status: 'PERFUNDUAR' },
        data: { status: 'RISHIKIM' },
      });
      if (moved.count !== 1) throw new ConflictException({ message: 'Kërkesa u ndryshua. Rifreskoni faqen.' });
      await tx.appeal.create({
        data: { requestId: r.id, responseVersion: r.responses[0]!.version, reason, reasons: reasons as never },
      });
      await tx.statusHistory.create({
        data: {
          requestId: r.id,
          fromStatus: 'PERFUNDUAR',
          toStatus: 'RISHIKIM',
          changedByActor: 'QYTETAR',
          messageToCitizen: `Kartelë rishikimi: ${reason}`,
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: 'QYTETAR',
          actorId: citizenId,
          action: 'APPEAL_SUBMITTED',
          entityType: 'Request',
          entityId: r.id,
        },
      });
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['INFORMACION']),
        r.id,
        `Kartelë rishikimi për kërkesën ${r.code}: printojeni për protokoll.`,
      );
    });
    return this.get(citizenId, id);
  }

  /* ───────────── Pagesa ───────────── */

  /** Fatura PDF, e gjeneruar nga të dhënat e ruajtura (shuma nuk ndryshon më pas dërgimit) */
  async invoicePdf(citizenId: string, id: string, lang: InvoiceLang = 'sq', kind: InvoiceKind = 'tarifa') {
    const request = await this.load(citizenId, id);
    const inv = kind === 'fletet' ? pagesInvoice(request) : feeInvoice(request);
    if (!inv) throw new NotFoundException({ message: 'Kërkesa nuk ka faturë. Dërgojeni fillimisht kërkesën.' });
    if (!invoiceAccounts().any)
      throw new ServiceUnavailableException({
        message: 'Fatura nuk është ende e disponueshme: llogaria bankare e arkivit po konfigurohet. Provoni më vonë.',
      });
    if (kind === 'fletet')
      return { pdf: await renderPagesInvoice(request, inv, lang), filename: pagesFileName(inv.referenceCode, lang) };
    const c = request.citizen;
    const pdf = await renderInvoice({
      referenceCode: inv.referenceCode,
      issuedAt: inv.issuedAt,
      amountLek: inv.amountLek,
      description:
        lang === 'en'
          ? `Service fee: ${request.serviceType === 'PRONESORE' ? 'property records' : 'biographical records'}, ${
              request.priority === 'PERSHPEJTUAR' ? 'expedited service' : 'standard service'
            }. Request ${request.code}.`
          : `Tarifë shërbimi: ${request.serviceType === 'PRONESORE' ? 'të dhëna pronësore' : 'të dhëna biografike'}, ${
              request.priority === 'PERSHPEJTUAR' ? 'shërbim i përshpejtuar' : 'shërbim normal'
            }. Kërkesa ${request.code}.`,
      payer: `${c.firstName} ${c.fatherName} ${c.lastName}`,
      payerEmail: c.email,
      portalUrl: env.PORTAL_URL,
      lang,
    });
    return { pdf, filename: `${lang === 'en' ? 'invoice' : 'fatura'}-${inv.referenceCode}.pdf` };
  }

  /** Mandati i pagesës: kalon kërkesën në verifikim; mund të zëvendësohet derisa të konfirmohet */
  async uploadSlip(
    citizenId: string,
    id: string,
    file?: Express.Multer.File,
    kind: InvoiceKind = 'tarifa',
  ): Promise<BiographicRequestDetail> {
    if (kind === 'fletet') return this.uploadPagesSlip(citizenId, id, file);
    const request = await this.load(citizenId, id);
    const inv = feeInvoice(request);
    if (!inv || !['PRET_PAGESEN', 'NE_VERIFIKIM'].includes(request.status) || inv.status === 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Për këtë kërkesë nuk pritet mandat pagese' });
    const { mimeType, file: f } = checkUpload(file);

    const { storageKey, sha256 } = await this.storage.put('mandat', f.buffer);
    await this.prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          type: 'MANDAT_PAGESE',
          storageKey,
          sha256,
          mimeType,
          sizeBytes: f.size,
          originalName: uploadName(f, 'mandat'),
          citizenId,
          requestId: id,
        },
      });
      // Mandati i mëparshëm ruhet për historik, por nuk është më ai aktiv
      if (inv.paymentSlipId)
        await tx.document.update({ where: { id: inv.paymentSlipId }, data: { deletedAt: new Date() } });
      await tx.invoice.update({
        where: { id: inv.id },
        data: { paymentSlipId: doc.id, slipUploadedAt: new Date(), status: 'MANDAT_I_NGARKUAR', rejectionNote: null },
      });
      if (request.status === 'PRET_PAGESEN') {
        await tx.request.update({ where: { id }, data: { status: 'NE_VERIFIKIM' } });
        await tx.statusHistory.create({
          data: {
            requestId: id,
            fromStatus: 'PRET_PAGESEN',
            toStatus: 'NE_VERIFIKIM',
            changedByActor: 'QYTETAR',
            messageToCitizen: 'Mandati u ngarkua. Punonjësi do të verifikojë pagesën dhe dokumentet.',
          },
        });
        await notifyStaff(
          tx,
          await staffIdsWithRoles(tx, ['INFORMACION']),
          id,
          `Mandati i pagesës për kërkesën ${request.code} u ngarkua dhe pret verifikimin.`,
        );
      }
      await tx.auditLog.create({
        data: {
          actorType: 'QYTETAR',
          actorId: citizenId,
          action: 'PAYMENT_SLIP_UPLOADED',
          entityType: 'Invoice',
          entityId: inv.id,
        },
      });
    });
    return this.get(citizenId, id);
  }

  /** Mandati për fletët e përgjigjes: punonjësi që e ka kërkesën e verifikon */
  private async uploadPagesSlip(
    citizenId: string,
    id: string,
    file?: Express.Multer.File,
  ): Promise<BiographicRequestDetail> {
    const request = await this.load(citizenId, id);
    const inv = pagesInvoice(request);
    if (!inv || request.status !== 'PRET_FOTOKOPJET' || inv.status === 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Për këtë kërkesë nuk pritet mandat pagese' });
    const { mimeType, file: f } = checkUpload(file);

    const { storageKey, sha256 } = await this.storage.put('mandat', f.buffer);
    await this.prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          type: 'MANDAT_PAGESE',
          storageKey,
          sha256,
          mimeType,
          sizeBytes: f.size,
          originalName: uploadName(f, 'mandat'),
          citizenId,
          requestId: id,
        },
      });
      if (inv.paymentSlipId)
        await tx.document.update({ where: { id: inv.paymentSlipId }, data: { deletedAt: new Date() } });
      await tx.invoice.update({
        where: { id: inv.id },
        data: { paymentSlipId: doc.id, slipUploadedAt: new Date(), status: 'MANDAT_I_NGARKUAR', rejectionNote: null },
      });
      await tx.statusHistory.create({
        data: {
          requestId: id,
          fromStatus: 'PRET_FOTOKOPJET',
          toStatus: 'PRET_FOTOKOPJET',
          changedByActor: 'QYTETAR',
          messageToCitizen: 'Mandati i pagesës për kopjet u ngarkua. Punonjësi do të verifikojë pagesën.',
        },
      });
      const to = await staffIdsWithRoles(tx, ['INFORMACION']);
      await notifyStaff(
        tx,
        to,
        id,
        `Mandati i pagesës për kopjet e kërkesës ${request.code} u ngarkua dhe pret verifikimin.`,
      );
      await tx.auditLog.create({
        data: {
          actorType: 'QYTETAR',
          actorId: citizenId,
          action: 'PAYMENT_SLIP_UPLOADED',
          entityType: 'Invoice',
          entityId: inv.id,
          metadata: { kodi: request.code, fatura: inv.referenceCode },
        },
      });
    });
    return this.get(citizenId, id);
  }

  /* ───────────── Ndihmëse ───────────── */

  /** Tarifa nga konfigurimi; nëse nuk ka, ajo e planit */
  private async fee(serviceType: ServiceType, priority: Priority) {
    const today = new Date();
    const cfg = await this.prisma.feeConfig.findFirst({
      where: { serviceType, priority, validFrom: { lte: today }, OR: [{ validTo: null }, { validTo: { gte: today } }] },
      orderBy: { validFrom: 'desc' },
    });
    return cfg?.amountLek ?? FEES[serviceType][priority];
  }

  private async load(citizenId: string, id: string): Promise<RequestWithDetails> {
    const request = await this.prisma.request.findFirst({ where: { id, citizenId }, include: DETAIL_INCLUDE });
    if (!request) throw new NotFoundException({ message: 'Kërkesa nuk u gjet' });
    return request;
  }

  /** Ndryshohet si draft, ose kur punonjësi e ka kthyer për plotësim */
  private assertEditable(r: { status: string }) {
    if (r.status !== 'DRAFT' && r.status !== 'PER_PLOTESIM')
      throw new ConflictException({ message: 'Kërkesa është dërguar dhe nuk mund të ndryshohet më' });
  }

  private summary(r: Prisma.RequestGetPayload<object>, pagesSlipInReview = false): RequestSummary {
    const subject =
      r.relation === 'VETE_PERSONI'
        ? `${r.applicantFirstName} ${r.applicantLastName}`
        : `${r.subjectFirstName ?? ''} ${r.subjectLastName ?? ''}`;
    return {
      id: r.id,
      code: r.code,
      serviceType: r.serviceType,
      // Hapat e brendshëm: qytetari sheh "Në trajtim" derisa të lëshohet fatura e kopjeve;
      // pas ankimit të pranuar, "Ankim në shqyrtim" derisa të dërgohet përgjigjja e rishikuar
      status:
        r.status === 'NE_SHQYRTIM' && r.appealForwarded
          ? 'RISHIKIM'
          : r.status === 'NE_MIRATIM' || r.status === 'NE_SHQYRTIM' || r.status === 'PERGJIGJE_GATI'
            ? 'PRANUAR'
            : r.status,
      priority: r.priority,
      subjectName: subject.trim(),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      submittedAt: r.submittedAt?.toISOString() ?? null,
      pagesSlipInReview,
    };
  }

  private docDto(d: {
    id: string;
    type: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
  }) {
    return {
      id: d.id,
      type: d.type as RequestDocType,
      originalName: d.originalName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      createdAt: d.createdAt.toISOString(),
    };
  }

  private invoiceDto(inv: RequestWithDetails['invoices'][number] | undefined): RequestInvoice | null {
    return inv
      ? {
          referenceCode: inv.referenceCode,
          amountLek: inv.amountLek,
          pages: inv.pages,
          status: inv.status,
          issuedAt: inv.issuedAt.toISOString(),
          slip:
            inv.paymentSlip && inv.slipUploadedAt
              ? {
                  id: inv.paymentSlip.id,
                  originalName: inv.paymentSlip.originalName,
                  uploadedAt: inv.slipUploadedAt.toISOString(),
                }
              : null,
          rejectionNote: inv.rejectionNote,
        }
      : null;
  }

  private detail(r: RequestWithDetails): BiographicRequestDetail {
    return {
      ...this.summary(r, r.status === 'PRET_FOTOKOPJET' && pagesInvoice(r)?.status === 'MANDAT_I_NGARKUAR'),
      form: requestToForm(r),
      documents: r.documents.map((d) => this.docDto(d)),
      invoice: this.invoiceDto(feeInvoice(r)),
      pagesInvoice: this.invoiceDto(pagesInvoice(r)),
      response: r.responses[0]?.publishedAt
        ? {
            publishedAt: r.responses[0].publishedAt.toISOString(),
            version: r.responses[0].version,
            files: r.responses[0].files.map((f) => ({
              id: f.id,
              type: f.type as ResponseFileType | 'PERGJIGJE_SPECIALISTI',
              institution: f.assignment ? institutionLabel(f.assignment.institution) : null,
              originalName: f.originalName,
              mimeType: f.mimeType,
              sizeBytes: f.sizeBytes,
            })),
          }
        : null,
      appeal: r.appeals[0]
        ? {
            id: r.appeals[0].id,
            reason: r.appeals[0].reason,
            reasons: Array.isArray(r.appeals[0].reasons) ? (r.appeals[0].reasons as unknown as RevisionReason[]) : [],
            outcome: (r.appeals[0].outcome as RevisionOutcome | null) ?? null,
            status: r.appeals[0].status,
            createdAt: r.appeals[0].createdAt.toISOString(),
            forwardedAt: r.appeals[0].forwardedAt?.toISOString() ?? null,
            decidedAt: r.appeals[0].decidedAt?.toISOString() ?? null,
            decisionNote: r.appeals[0].decisionNote,
          }
        : null,
      canAppeal: this.canAppeal(r),
      staffMessage:
        r.statusHistory[0] && r.statusHistory[0].toStatus === r.status ? r.statusHistory[0].messageToCitizen : null,
      account: {
        firstName: r.citizen.firstName,
        fatherName: r.citizen.fatherName,
        lastName: r.citizen.lastName,
        phone: r.citizen.phone,
        idVerified: r.citizen.idStatus === 'E_VERIFIKUAR',
        idCheckRequired: false,
      },
    };
  }
}

/** Kërkesa nga databaza → formulari (i njëjtë për qytetarin dhe punonjësin) */
export function requestToForm(r: FormSource): BiographicForm {
  const b = r.biographic;
  const p = r.property;
  const f = emptyBiographicForm();
  return {
    ...f,
    priority: r.priority,
    applicantRole: r.applicantRole,
    applicantFirstName: r.applicantFirstName,
    applicantFatherName: r.applicantFatherName,
    applicantLastName: r.applicantLastName,
    applicantPhone: r.applicantPhone ?? '',
    applicantAddress: r.applicantAddress ?? '',
    relation: r.relation,
    subjectFirstName: r.subjectFirstName ?? '',
    subjectFatherName: r.subjectFatherName ?? '',
    subjectLastName: r.subjectLastName ?? '',
    hasNameChange: r.hasNameChange,
    acceptedRules: r.acceptedRules,
    ...(b && {
      county: (b.county ?? '') as BiographicForm['county'],
      cityOrVillage: b.cityOrVillage ?? '',
      personalDocs: jsonList(b.personalDocs),
      personalDocsPeriod: b.personalDocsPeriod ?? '',
      personalDocsFromYear: b.personalDocsFromYear,
      personalDocsToYear: b.personalDocsToYear,
      schoolLevels: jsonList(b.schoolLevels),
      schoolMode: b.schoolMode,
      schoolName: b.schoolName ?? '',
      schoolBranch: b.schoolBranch ?? '',
      schoolPeriod: b.schoolPeriod ?? '',
      schoolFromYear: b.schoolFromYear,
      schoolToYear: b.schoolToYear,
      registryNumber: b.registryNumber ?? '',
      studyRightGrant: b.studyRightGrant,
      workPeriods: b.workPeriods.map((w) => ({
        institution: w.institution,
        appointedBy: w.appointedBy ?? '',
        place: w.place ?? '',
        fromYear: w.fromYear,
        toYear: w.toYear,
      })),
      appointmentDismissal: b.appointmentDismissal,
      appointmentExactDate: b.appointmentExactDate,
      appointmentDate: isoDate(b.appointmentDate),
      appointmentFromYear: b.appointmentFromYear,
      appointmentToYear: b.appointmentToYear,
      persecution: jsonList(b.persecution),
      persecutionPeriod: b.persecutionPeriod ?? '',
      persecutionFromYear: b.persecutionFromYear,
      persecutionToYear: b.persecutionToYear,
      persecutionCity: b.persecutionCity ?? '',
      veteran: jsonList(b.veteran),
      veteranFromYear: b.veteranFromYear,
      veteranToYear: b.veteranToYear,
      veteranDecree: b.veteranDecree ?? '',
      notes: b.notes ?? '',
    }),
    ...(p && {
      county: (p.county ?? '') as BiographicForm['county'],
      cityOrVillage: p.cityQuarter ?? '',
      propertyPeriod: p.period,
      propertyFromYear: p.periodFromYear,
      propertyToYear: p.periodToYear,
      propertyDocs: jsonList(p.docTypes),
      propertyOther: p.other ?? '',
      previousRequest: p.previousAnswered ? p.hadPreviousRequest : null,
      previousProtNumber: p.previousProtNumber ?? '',
      previousDate: isoDate(p.previousDate),
      previousIndications: p.previousIndications,
      indications: p.indications.map((x) => ({ fond: x.fond, year: x.year, file: x.file, sheet: x.sheet })),
    }),
  };
}
