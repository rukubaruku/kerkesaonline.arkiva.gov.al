import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Priority, type RequestStatus, type Staff } from '@prisma/client';
import type { z } from 'zod';
import {
  formatLek,
  pagePrice,
  type StaffInvoice,
  onlySchool,
  RESPONSE_FILE_MAX_BYTES,
  RESPONSE_MATERIALS_MAX,
  responseFileLabels,
  REQUEST_DOC_TYPE_KEYS,
  type ResponseFileType,
  type StaffResponseFile,
  requestDocLabels,
  type RequestDocType,
  staffStatusLabels as requestStatusLabels,
  confirmPaymentSchema,
  type Institution,
  institutionLabel,
  type StaffAssignment,
  type StaffDocument,
  type QueueTab,
  queueTabsFor,
  APPEAL_DAYS,
  type StaffQueueResponse,
  type StaffRequestDetail,
  type StaffRequestRow,
} from '@arkiva/shared';
import { env } from '../common/env';
import { fieldError, uploadName } from '../common/http';
import { currentIp } from '../common/request-context';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { FORM_INCLUDE, REQUEST_DOCS_WHERE, requestToForm, sniffMime } from '../requests/requests.service';
import { isAdmin, staffName, staffRoles } from './staff-http';
import { renderDossier, type DossierAttachment } from './dossier-pdf';
import { notifyStaff, specialistIds, staffIdsWithRoles } from './staff-notify';
import { feeInvoice, pagesFileName, pagesInvoice, pagesReference, renderPagesInvoice } from '../requests/page-invoice';
import type { InvoiceLang } from '../requests/invoice-pdf';
import type { MailAttachment } from '../mail/mail.service';

/** Kartat e identitetit (të llogarisë ose të ngarkuara te kërkesa) */
const ID_CARD_TYPES: readonly string[] = ['KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'KARTE_ID_SELFIE', 'KARTE_IDENTITETI'];
/** Kartën e identitetit e shohin vetëm superadmini dhe Informacioni, që kontrollon kërkuesin */
const seesIdCard = (staff?: Staff) => !!staff && staffRoles(staff).some((r) => r === 'ADMIN' || r === 'INFORMACION');
/** Specialisti (pa role të tjera) sheh vetëm kërkesat e institucionit të vet */
const onlySpecialist = (staff?: Staff) => {
  const roles = staff ? staffRoles(staff) : [];
  return roles.includes('SPECIALIST') && !roles.some((r) => r !== 'SPECIALIST');
};
const institutionList = (list: string[]) => list.map(institutionLabel).join(', ');

import { deadlineFrom, holidaySet } from './work-days';

const DETAIL_INCLUDE = {
  ...FORM_INCLUDE,
  documents: { where: REQUEST_DOCS_WHERE, orderBy: { createdAt: 'asc' } },
  assignments: {
    orderBy: [{ round: 'desc' }, { institution: 'asc' }],
    include: {
      submittedBy: true,
      files: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, include: { uploadedByStaff: true } },
    },
  },
  responses: {
    orderBy: { version: 'desc' },
    take: 1,
    include: {
      preparedBy: true,
      approvedBy: true,
      files: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, include: { uploadedByStaff: true } },
    },
  },
  // Tarifa e kërkesës dhe fatura e fletëve të përgjigjes
  invoices: {
    orderBy: { issuedAt: 'desc' },
    include: { paymentSlip: true, confirmedBy: true },
  },
  statusHistory: { orderBy: { createdAt: 'desc' }, include: { changedBy: true } },
  appeals: { orderBy: { createdAt: 'desc' }, take: 1, include: { decidedBy: true } },
  notes: { orderBy: { createdAt: 'desc' }, include: { staff: true } },
  citizen: {
    include: {
      idVerifications: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  },
} satisfies Prisma.RequestInclude;

type Detail = Prisma.RequestGetPayload<{ include: typeof DETAIL_INCLUDE }>;

/** Raundi aktual: 1 në fillim, rritet kur ankimi u kthehet specialistëve */
const currentRound = (r: { assignments: { round: number }[] }) => Math.max(0, ...r.assignments.map((a) => a.round));
const roundAssignments = <T extends { round: number }>(r: { assignments: T[] }) => {
  const round = currentRound(r);
  return r.assignments.filter((a) => a.round === round);
};

const docDto = (d: {
  id: string;
  type: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
}): StaffDocument => ({
  id: d.id,
  type: d.type as StaffDocument['type'],
  originalName: d.originalName,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  createdAt: d.createdAt.toISOString(),
});

type InvoiceRow = Detail['invoices'][number];
const invoiceDto = (inv: InvoiceRow | undefined): StaffInvoice | null =>
  inv
    ? {
        id: inv.id,
        referenceCode: inv.referenceCode,
        amountLek: inv.amountLek,
        pages: inv.pages,
        status: inv.status,
        issuedAt: inv.issuedAt.toISOString(),
        slip: inv.paymentSlip ? docDto(inv.paymentSlip) : null,
        slipUploadedAt: inv.slipUploadedAt?.toISOString() ?? null,
        bankName: inv.bankName,
        bankTransactionNr: inv.bankTransactionNr,
        payerName: inv.payerName,
        paidAmountLek: inv.paidAmountLek,
        confirmedBy: inv.confirmedBy ? staffName(inv.confirmedBy) : null,
        confirmedAt: inv.confirmedAt?.toISOString() ?? null,
        rejectionNote: inv.rejectionNote,
      }
    : null;

const fullName = (first: string | null, father: string | null, last: string | null) =>
  [first, father, last].filter(Boolean).join(' ');

@Injectable()
export class StaffRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
  ) {}

  /* ───────────── Radha ───────────── */

  /** Kushti i secilës menu */
  private tabWhere(tab: QueueTab, staff: Staff): Prisma.RequestWhereInput {
    switch (tab) {
      case 'te-gjitha':
        return { status: { not: 'DRAFT' } };
      case 'verifikim':
        return { status: 'NE_VERIFIKIM' };
      case 'pret-pagesen':
        return { status: 'PRET_PAGESEN' };
      case 'per-specialistet':
        return { status: 'PRANUAR' };
      case 'plotesim':
        return { status: 'PER_PLOTESIM' };
      case 'te-specialistet':
        return { status: 'NE_SHQYRTIM' };
      case 'per-zgjidhje':
        return {
          status: 'NE_SHQYRTIM',
          assignments: {
            some: {
              submittedAt: null,
              ...(staff.institution && !isAdmin(staff) && { institution: staff.institution }),
            },
          },
        };
      case 'te-pergjigjura':
        return {
          status: { in: ['NE_SHQYRTIM', 'PRET_FOTOKOPJET', 'PER_DERGIM', 'RISHIKIM'] },
          NOT: this.tabWhere('per-zgjidhje', staff),
          assignments: {
            some: {
              submittedAt: { not: null },
              ...(staff.institution && !isAdmin(staff) && { institution: staff.institution }),
            },
          },
        };
      case 'pagese-pergjigje':
        return { status: 'PRET_FOTOKOPJET' };
      case 'per-nenshkrim':
        return { status: 'PER_DERGIM' };
      // Ankimet që pret vendimin e Informacionit
      case 'ankime':
        return { status: 'RISHIKIM', appeals: { some: { status: 'HAPUR', forwardedAt: null } } };
      // Ankimet e pranuara, që Përgjegjësi i sektorit ua shpërndan specialistëve
      case 'ankime-shperndarje':
        return { status: 'RISHIKIM', appeals: { some: { status: 'HAPUR', forwardedAt: { not: null } } } };
      case 'perfunduar':
        return { status: 'PERFUNDUAR' };
      case 'refuzuar':
        return { status: 'REFUZUAR' };
    }
  }

  /** Specialisti sheh vetëm kërkesat e dërguara institucionit të vet */
  private scope(staff: Staff): Prisma.RequestWhereInput {
    if (!onlySpecialist(staff)) return {};
    return staff.institution ? { assignments: { some: { institution: staff.institution } } } : { id: '' };
  }

  /** Radha e një menuje; me kërkim, kërkohet në të gjitha menutë e rolit */
  async queue(staff: Staff, tabKey: string | undefined, q: string | undefined): Promise<StaffQueueResponse> {
    const tabs = queueTabsFor(staffRoles(staff)).map((t) => t.key);
    const tab = tabs.find((t) => t === tabKey) ?? tabs[0];
    const term = q?.trim().slice(0, 60);
    const scope: Prisma.RequestWhereInput = term
      ? { OR: tabs.map((t) => this.tabWhere(t, staff)) }
      : tab
        ? this.tabWhere(tab, staff)
        : { id: '' };
    const where: Prisma.RequestWhereInput = {
      AND: [
        scope,
        this.scope(staff),
        ...(term
          ? [
              {
                OR: [
                  { code: { contains: term } },
                  { subjectFirstName: { contains: term } },
                  { subjectLastName: { contains: term } },
                  { applicantFirstName: { contains: term } },
                  { applicantLastName: { contains: term } },
                  { citizen: { nid: { contains: term.toUpperCase() } } },
                  { citizen: { idDocumentNumber: { contains: term.toUpperCase() } } },
                  { citizen: { email: { contains: term.toLowerCase() } } },
                ],
              },
            ]
          : []),
      ],
    };
    const [rows, counts] = await Promise.all([
      this.prisma.request.findMany({
        where,
        take: 300,
        orderBy: { submittedAt: 'asc' },
        include: {
          invoices: { where: { type: { in: ['TARIFE', 'FOTOKOPJE'] } }, orderBy: { issuedAt: 'desc' } },
          assignments: { select: { institution: true, round: true, submittedAt: true } },
        },
      }),
      Promise.all(
        tabs.map(
          async (t) =>
            [
              t,
              await this.prisma.request.count({ where: { AND: [this.tabWhere(t, staff), this.scope(staff)] } }),
            ] as const,
        ),
      ),
    ]);

    // Të përshpejtuarat dhe ato me afat më të afërt dalin të parat; të mbyllurat në fund
    const closed = (s: RequestStatus) => s === 'PERFUNDUAR' || s === 'REFUZUAR';
    rows.sort(
      (a, b) =>
        Number(closed(a.status)) - Number(closed(b.status)) ||
        Number(b.status === 'RISHIKIM') - Number(a.status === 'RISHIKIM') ||
        Number(b.priority === 'PERSHPEJTUAR') - Number(a.priority === 'PERSHPEJTUAR') ||
        (a.deadlineAt?.getTime() ?? Infinity) - (b.deadlineAt?.getTime() ?? Infinity) ||
        (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0),
    );

    return {
      rows: rows.map(
        (r): StaffRequestRow => ({
          id: r.id,
          code: r.code,
          serviceType: r.serviceType,
          priority: r.priority,
          status: r.status,
          applicantName: fullName(r.applicantFirstName, null, r.applicantLastName),
          subjectName:
            r.relation === 'VETE_PERSONI'
              ? fullName(r.applicantFirstName, null, r.applicantLastName)
              : fullName(r.subjectFirstName, null, r.subjectLastName),
          submittedAt: r.submittedAt?.toISOString() ?? null,
          deadlineAt: r.deadlineAt?.toISOString() ?? null,
          invoiceStatus: r.invoices.find((i) => i.type === 'TARIFE')?.status ?? null,
          // Mandat që pret verifikimin: i tarifës (Verifikim pagese) ose i kopjeve (Pagesa e kopjeve)
          hasSlip:
            r.status === 'PRET_FOTOKOPJET'
              ? r.invoices.find((i) => i.type === 'FOTOKOPJE')?.status === 'MANDAT_I_NGARKUAR'
              : !!r.invoices.find((i) => i.type === 'TARIFE')?.paymentSlipId,
          institutions: roundAssignments(r).map((a) => ({ institution: a.institution, done: !!a.submittedAt })),
          appealForwarded: r.appealForwarded,
        }),
      ),
      counts: Object.fromEntries(counts),
    };
  }

  /* ───────────── Kërkesa ───────────── */

  async get(id: string, staff?: Staff): Promise<StaffRequestDetail> {
    const r = await this.load(id, staff);
    const idv = r.citizen.idVerifications[0];
    const c = r.citizen;
    return {
      id: r.id,
      code: r.code,
      serviceType: r.serviceType,
      status: r.status,
      priority: r.priority,
      submittedAt: r.submittedAt?.toISOString() ?? null,
      paymentConfirmedAt: r.paymentConfirmedAt?.toISOString() ?? null,
      deadlineAt: r.deadlineAt?.toISOString() ?? null,
      rejectionReason: r.rejectionReason,
      response: this.responseDto(r),
      round: currentRound(r),
      assignments: roundAssignments(r).map((a) => this.assignmentDto(a, staff)),
      form: requestToForm(r),
      account: seesIdCard(staff)
        ? {
            idDocumentNumber: c.idDocumentNumber ?? idv?.typedDocumentNumber ?? null,
            idCardId: idv?.frontDocumentId ?? null,
          }
        : null,
      // Të dhënat e llogarisë (email, nr. personal, karta) i sheh vetëm superadmini
      citizen:
        staff && isAdmin(staff)
          ? {
              id: c.id,
              name: fullName(c.firstName, c.fatherName, c.lastName),
              email: c.email,
              phone: c.phone,
              nid: c.nid,
              idDocumentNumber: c.idDocumentNumber,
              idStatus: c.idStatus,
              idVerifiedAt: c.idVerifiedAt?.toISOString() ?? null,
              idFrontId: idv?.frontDocumentId ?? null,
              idBackId: idv?.backDocumentId ?? null,
              idSelfieId: idv?.selfieDocumentId ?? null,
            }
          : null,
      documents: r.documents.filter((d) => seesIdCard(staff) || !ID_CARD_TYPES.includes(d.type)).map(docDto),
      invoice: invoiceDto(feeInvoice(r)),
      pagesFound: r.pagesFound,
      pagesInvoice: invoiceDto(pagesInvoice(r)),
      appeal: r.appeals[0]
        ? {
            id: r.appeals[0].id,
            reason: r.appeals[0].reason,
            status: r.appeals[0].status,
            createdAt: r.appeals[0].createdAt.toISOString(),
            forwardedAt: r.appeals[0].forwardedAt?.toISOString() ?? null,
            decidedAt: r.appeals[0].decidedAt?.toISOString() ?? null,
            decisionNote: r.appeals[0].decisionNote,
            decidedBy: r.appeals[0].decidedBy ? staffName(r.appeals[0].decidedBy) : null,
          }
        : null,
      appealForwarded: r.appealForwarded,
      history: r.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        message: h.messageToCitizen,
        internalNote: h.internalNote,
        actor: h.changedBy ? staffName(h.changedBy) : h.changedByActor === 'QYTETAR' ? 'Qytetari' : 'Sistemi',
        createdAt: h.createdAt.toISOString(),
      })),
      notes: r.notes.map((n) => ({
        id: n.id,
        text: n.text,
        author: staffName(n.staff),
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  /** Çdo dokument i një qytetari ose kërkese; çdo hapje regjistrohet */
  async readDocument(staff: Staff, docId: string, ip?: string) {
    const doc = await this.prisma.document.findUnique({ where: { id: docId } });
    if (!doc) throw new NotFoundException({ message: 'Dokumenti nuk u gjet' });
    if (ID_CARD_TYPES.includes(doc.type) && !seesIdCard(staff))
      throw new ForbiddenException({ message: 'Nuk keni të drejtë të hapni këtë dokument' });
    if (onlySpecialist(staff)) {
      // Specialisti hap dokumentet e kërkesave të institucionit të vet, dhe nga përgjigjet vetëm të institucionit të vet
      const own = doc.assignmentId
        ? await this.prisma.assignment.count({
            where: { id: doc.assignmentId, institution: staff.institution ?? undefined },
          })
        : doc.requestId
          ? await this.prisma.assignment.count({
              where: { requestId: doc.requestId, institution: staff.institution ?? undefined },
            })
          : 0;
      if (!own || !staff.institution)
        throw new ForbiddenException({ message: 'Nuk keni të drejtë të hapni këtë dokument' });
    }
    await this.prisma.auditLog.create({
      data: {
        actorType: 'PUNONJES',
        actorId: staff.id,
        action: 'DOCUMENT_VIEWED',
        entityType: 'Document',
        entityId: doc.id,
        ip,
        metadata: { requestId: doc.requestId, skedari: doc.originalName, lloji: doc.type },
      },
    });
    const data = await this.storage.get(doc.storageKey).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') throw new NotFoundException({ message: 'Skedari i dokumentit mungon në server' });
      throw e;
    });
    return { doc, data };
  }

  /** Dosja PDF: formulari i plotësuar, rregullat, lista e pranimit dhe dokumentet e qytetarit */
  async dossier(staff: Staff, id: string, ip?: string) {
    const r = await this.load(id, staff);
    const inv = feeInvoice(r);
    if (!r.paymentConfirmedAt || !inv || inv.status !== 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Dosja krijohet pasi të konfirmohet pagesa' });

    const c = r.citizen;
    const idv = c.idVerifications[0];
    const idDocs = await this.prisma.document.findMany({
      where: {
        id: { in: [idv?.frontDocumentId, idv?.backDocumentId, idv?.selfieDocumentId].filter((x): x is string => !!x) },
      },
    });
    const front = idDocs.find((d) => d.id === idv?.frontDocumentId);
    const back = idDocs.find((d) => d.id === idv?.backDocumentId);
    const selfie = idDocs.find((d) => d.id === idv?.selfieDocumentId);
    const order = REQUEST_DOC_TYPE_KEYS as readonly string[];
    const requestDocs = r.documents
      .filter((d) => seesIdCard(staff) || !ID_CARD_TYPES.includes(d.type))
      .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

    // Karta e identitetit është e dhënë e llogarisë: vetëm superadmini dhe Informacioni (që e verifikon)
    const roles = staffRoles(staff);
    const seesAccount = roles.includes('ADMIN') || roles.includes('INFORMACION');
    const sources: { label: string; doc: { storageKey: string; mimeType: string } }[] = [
      ...(seesAccount && front ? [{ label: 'Karta e identitetit (para)', doc: front }] : []),
      ...(seesAccount && back ? [{ label: 'Karta e identitetit (mbrapa)', doc: back }] : []),
      ...(seesAccount && selfie ? [{ label: 'Selfie e kërkuesit', doc: selfie }] : []),
      ...(inv.paymentSlip ? [{ label: 'Mandati i pagesës', doc: inv.paymentSlip }] : []),
      ...(pagesInvoice(r)?.paymentSlip
        ? [{ label: 'Mandati i pagesës për kopjet', doc: pagesInvoice(r)!.paymentSlip! }]
        : []),
      ...requestDocs.map((d) => ({ label: requestDocLabels[d.type as RequestDocType] ?? d.type, doc: d })),
    ];
    const attachments: DossierAttachment[] = [];
    for (const src of sources) {
      const data = await this.storage.get(src.doc.storageKey).catch(() => null);
      // Skedari që mungon shfaqet në listë si "nuk u bashkua"
      attachments.push({
        label: src.label,
        mimeType: data ? src.doc.mimeType : 'missing',
        data: data ?? Buffer.alloc(0),
      });
    }

    const form = requestToForm(r);
    const pdf = await renderDossier({
      service: r.serviceType,
      code: r.code ?? r.id,
      priority: r.priority as Priority,
      submittedAt: r.submittedAt ?? r.createdAt,
      form,
      account: {
        firstName: c.firstName,
        fatherName: c.fatherName,
        lastName: c.lastName,
        phone: c.phone,
        address: c.address ?? '',
        // Llogaritë e reja verifikohen me numrin e kartës; numri personal ka vetëm llogaritë e vjetra
        idRef: c.nid ? `nr. personal ${c.nid}` : `nr. i kartës ${c.idDocumentNumber ?? ''}`,
      },
      idVerified: r.documents.some((d) => d.type === 'KARTE_IDENTITETI'),
      hasSlip: !!inv.paymentSlip,
      docTypes: r.documents.map((d) => d.type),
      receivedBy: inv.confirmedBy ? staffName(inv.confirmedBy) : null,
      receivedAt: inv.confirmedAt,
      generatedBy: staffName(staff),
      attachments,
    });
    await this.audit(this.prisma, staff, 'DOSSIER_DOWNLOADED', r, undefined, ip);
    return { pdf, fileName: `Kerkesa-${r.code}.pdf` };
  }

  /* ───────────── Veprimet ───────────── */

  /** Informacioni: pagesa në rregull, kërkesa pranohet dhe kalon për dërgim te specialistët; fillon afati */
  async confirmPayment(staff: Staff, id: string, input: z.output<typeof confirmPaymentSchema>) {
    const r = await this.load(id);
    const inv = feeInvoice(r);
    if (!inv || inv.status === 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Pagesa është konfirmuar tashmë' });
    if (input.paidAmountLek !== undefined && input.paidAmountLek < inv.amountLek)
      throw fieldError('paidAmountLek', `Shuma e paguar është më e vogël se tarifa (${formatLek(inv.amountLek)})`);

    const now = new Date();
    const [holidays, cfg] = await Promise.all([
      this.prisma.holiday.findMany({ where: { date: { gte: now } } }),
      this.prisma.feeConfig.findFirst({
        where: { serviceType: r.serviceType, priority: r.priority as Priority, validFrom: { lte: now } },
        orderBy: { validFrom: 'desc' },
      }),
    ]);
    const form = requestToForm(r);
    const deadlineAt = deadlineFrom(
      now,
      r.serviceType,
      r.priority as Priority,
      onlySchool(form),
      holidaySet(holidays),
      cfg,
    );

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            status: 'E_KONFIRMUAR',
            bankName: input.bankName ?? null,
            bankTransactionNr: input.bankTransactionNr ?? null,
            payerName: input.payerName ?? null,
            paidAmountLek: input.paidAmountLek ?? inv.amountLek,
            confirmedById: staff.id,
            confirmedAt: now,
            rejectionNote: null,
          },
        });
        await this.transition(tx, r, ['PRET_PAGESEN', 'NE_VERIFIKIM'], 'PRANUAR', staff, {
          message: 'Pagesa u konfirmua. Kërkesa u pranua dhe po trajtohet.',
          data: { paymentConfirmedAt: now, deadlineAt },
        });
        await this.audit(tx, staff, 'PAYMENT_CONFIRMED', r, {
          faturë: inv.referenceCode,
          afati: this.dateText(deadlineAt),
        });
        await notifyStaff(
          tx,
          await staffIdsWithRoles(tx, ['PERGJEGJES_SEKTORI']),
          r.id,
          `Kërkesë e re për shpërndarje: ${r.code}. Pagesa u konfirmua.`,
          staff.id,
        );
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw fieldError('bankTransactionNr', 'Ky transaksion është përdorur tashmë për një pagesë tjetër');
      throw e;
    }

    this.notify(r, `Kërkesa ${r.code}: pagesa u konfirmua`, [
      `Pagesa për kërkesën ${r.code} u konfirmua dhe kërkesa juaj u pranua.`,
      'Kërkesa po trajtohet nga specialistët e arkivit. Nëse nevojiten dokumente shtesë, do t’ju njoftojmë me email.',
    ]);
    return this.get(id, staff);
  }

  /** Mandati nuk lexohet ose nuk përputhet: qytetari ngarkon një tjetër */
  async rejectSlip(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    const inv = feeInvoice(r);
    if (!inv?.paymentSlipId || inv.status !== 'MANDAT_I_NGARKUAR')
      throw new ConflictException({ message: 'Nuk ka mandat në pritje për këtë kërkesë' });
    await this.prisma.$transaction(async (tx) => {
      await tx.invoice.update({ where: { id: inv.id }, data: { status: 'E_REFUZUAR', rejectionNote: message } });
      await this.transition(tx, r, ['NE_VERIFIKIM'], 'PRET_PAGESEN', staff, {
        message: `Mandati nuk u pranua: ${message}`,
      });
      await this.audit(tx, staff, 'PAYMENT_SLIP_REJECTED', r, { arsyeja: message });
    });
    this.notify(r, `Kërkesa ${r.code}: mandati nuk u pranua`, [
      `Mandati i pagesës për kërkesën ${r.code} nuk u pranua.`,
      `Arsyeja: ${message}`,
      'Ngarkoni një mandat tjetër nga llogaria juaj.',
    ]);
    return this.get(id, staff);
  }

  /* ───────────── Përgjegjësi i sektorit: shpërndarja te specialistët ───────────── */

  /** Mungojnë dokumente: qytetari i plotëson dhe e ridërgon pa paguar sërish; kërkesa kthehet për shpërndarje */
  async returnForCompletion(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR'], 'PER_PLOTESIM', staff, { message });
      await this.audit(tx, staff, 'REQUEST_RETURNED', r, { mesazhi: message });
    });
    this.notify(r, `Kërkesa ${r.code}: nevojiten dokumente shtesë`, [
      `Kërkesa ${r.code} u shqyrtua dhe nevojitet:`,
      message,
      'Hapni kërkesën në llogarinë tuaj, shtoni dokumentet ose bëni ndryshimet dhe dërgojeni përsëri. Nuk paguani sërish.',
    ]);
    return this.get(id, staff);
  }

  /** Përgjegjësi i sektorit ua shpërndan kërkesën e paguar një ose disa institucioneve */
  async forward(staff: Staff, id: string, institutions: Institution[]) {
    const r = await this.load(id);
    const round = currentRound(r) + 1;
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR'], 'NE_SHQYRTIM', staff, {
        message: null,
        internalNote: `${staffName(staff)} ua shpërndau specialistëve: ${institutionList(institutions)}`,
      });
      await tx.assignment.createMany({
        data: institutions.map((institution) => ({ requestId: r.id, institution, round })),
      });
      await this.audit(tx, staff, 'REQUEST_FORWARDED', r, { institucionet: institutionList(institutions) });
      await notifyStaff(
        tx,
        await specialistIds(tx, institutions),
        r.id,
        `Kërkesë e re për zgjidhje: ${r.code}${institutions.length > 1 ? ` (bashkë me ${institutionList(institutions)})` : ''}.`,
        staff.id,
      );
    });
    return this.get(id, staff);
  }

  /* ───────────── Specialisti ───────────── */

  /** Pjesa e institucionit të specialistit në raundin aktual, ende e padërguar */
  private openAssignment(r: Detail, staff: Staff, institution?: Institution) {
    if (r.status !== 'NE_SHQYRTIM')
      throw new ConflictException({
        message: `Ky veprim nuk lejohet kur kërkesa është "${requestStatusLabels[r.status]}"`,
      });
    // Superadmini mund të veprojë për çdo institucion; specialisti vetëm për të vetin
    const inst = isAdmin(staff) ? (institution ?? staff.institution) : staff.institution;
    const a = roundAssignments(r).find((x) => x.institution === inst);
    if (!a) throw new ForbiddenException({ message: 'Kjo kërkesë nuk i është dërguar institucionit tuaj' });
    return a;
  }

  /** Specialisti ngarkon përgjigjen e institucionit të vet (PDF) */
  async addAssignmentFile(staff: Staff, id: string, file: Express.Multer.File | undefined, institution?: Institution) {
    const r = await this.load(id, staff);
    const a = this.openAssignment(r, staff, institution);
    if (a.submittedAt) throw new ConflictException({ message: 'Përgjigjja është dërguar. Rihapeni për ta ndryshuar.' });
    const doc = await this.storeResponsePdf(file);
    if (a.files.length >= RESPONSE_MATERIALS_MAX)
      throw new BadRequestException({ message: `Deri në ${RESPONSE_MATERIALS_MAX} skedarë për një përgjigje` });
    await this.prisma.$transaction(async (tx) => {
      await tx.document.create({
        data: {
          ...doc,
          type: 'PERGJIGJE_SPECIALISTI',
          requestId: r.id,
          assignmentId: a.id,
          uploadedByStaffId: staff.id,
        },
      });
      await this.audit(tx, staff, 'RESPONSE_FILE_UPLOADED', r, {
        institucioni: institutionLabel(a.institution),
        skedari: doc.originalName,
      });
    });
    return this.get(id, staff);
  }

  async removeAssignmentFile(staff: Staff, id: string, docId: string, institution?: Institution) {
    const r = await this.load(id, staff);
    const a = this.openAssignment(r, staff, institution);
    if (a.submittedAt) throw new ConflictException({ message: 'Përgjigjja është dërguar. Rihapeni për ta ndryshuar.' });
    const doc = a.files.find((f) => f.id === docId);
    if (!doc) throw new NotFoundException({ message: 'Skedari nuk u gjet' });
    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } });
      await this.audit(tx, staff, 'RESPONSE_FILE_REMOVED', r, {
        institucioni: institutionLabel(a.institution),
        skedari: doc.originalName,
      });
    });
    return this.get(id, staff);
  }

  /**
   * Specialisti dërgon përgjigjen e institucionit me numrin e fletëve.
   * Specialisti i fundit i kërkesës i dërgon qytetarit faturën e përbashkët (fletët e të gjitha institucioneve);
   * pa fletë, ose pas ankimit, kërkesa kalon direkt te Nënshkruesi.
   */
  async submitAssignment(staff: Staff, id: string, pages: number, institution?: Institution) {
    const r = await this.load(id, staff);
    const a = this.openAssignment(r, staff, institution);
    if (a.submittedAt) throw new ConflictException({ message: 'Përgjigjja e institucionit është dërguar tashmë' });
    if (!a.files.length) throw new BadRequestException({ message: 'Ngarkoni përgjigjen para se ta dërgoni' });
    if (!r.code) throw new ConflictException({ message: 'Kërkesa nuk ka kod' });

    const all = roundAssignments(r);
    const last = all.every((x) => x.id === a.id || !!x.submittedAt);
    const parts = all.map((x) => ({ institution: x.institution, pages: x.id === a.id ? pages : (x.pages ?? 0) }));
    const total = parts.reduce((n, x) => n + x.pages, 0);
    const appeal = r.appealForwarded;
    const price = pagePrice(r.serviceType);
    const amountLek = total * price;
    const breakdown = parts.map((x) => `${institutionLabel(x.institution)} ${x.pages}`).join(' + ');
    const now = new Date();

    const invoice = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.assignment.updateMany({
        where: { id: a.id, submittedAt: null },
        data: { pages, submittedAt: now, submittedById: staff.id },
      });
      if (moved.count !== 1)
        throw new ConflictException({ message: 'Përgjigjja u dërgua nga dikush tjetër. Rifreskoni faqen.' });
      await this.audit(tx, staff, 'SPECIALIST_SUBMITTED', r, {
        institucioni: institutionLabel(a.institution),
        fletë: String(pages),
      });
      if (!last) return null;

      // Specialisti i fundit: fatura e përbashkët, ose direkt te Nënshkruesi
      if (appeal || total === 0) {
        await this.transition(tx, r, ['NE_SHQYRTIM'], 'PER_DERGIM', staff, {
          message: null,
          internalNote: appeal
            ? 'Përgjigjet e rishikuara pas ankimit janë gati për nënshkrim'
            : `Përgjigjet janë gati për nënshkrim, pa fletë për t’u paguar (${breakdown})`,
          data: { pagesFound: appeal ? r.pagesFound : 0 },
        });
        await notifyStaff(
          tx,
          await staffIdsWithRoles(tx, ['NENSHKRUES']),
          r.id,
          `Kërkesa ${r.code}: ${appeal ? 'përgjigjja e rishikuar pas ankimit' : 'përgjigjja'} është gati për nënshkrim.`,
          staff.id,
        );
        return null;
      }
      const old = pagesInvoice(r);
      if (old) await tx.invoice.delete({ where: { id: old.id } });
      const saved = await tx.invoice.create({
        data: {
          requestId: r.id,
          type: 'FOTOKOPJE',
          referenceCode: pagesReference(r.code!),
          pages: total,
          amountLek,
          issuedAt: now,
        },
      });
      await this.transition(tx, r, ['NE_SHQYRTIM'], 'PRET_FOTOKOPJET', staff, {
        message: `Përgjigjja është gati. Paguani ${formatLek(amountLek)} për ${total} fletë sipas faturës ${saved.referenceCode} dhe ngarkoni mandatin.`,
        internalNote: `Fatura e përbashkët: ${breakdown} = ${total} fletë × ${formatLek(price)} = ${formatLek(amountLek)}`,
        data: { pagesFound: total },
      });
      await this.audit(tx, staff, 'PAGES_INVOICE_ISSUED', r, {
        fletë: `${breakdown} = ${total}`,
        shuma: formatLek(amountLek),
        faturë: saved.referenceCode,
      });
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['NENSHKRUES']),
        r.id,
        `Kërkesa ${r.code}: përgjigjet e specialistëve janë gati. Qytetari po paguan fletët; mund ta përgatisni nënshkrimin.`,
        staff.id,
      );
      return saved;
    });

    if (invoice) {
      // Email-i me faturën bashkëngjitur; nëse PDF-ja nuk krijohet (pa llogari bankare), qytetari e gjen në llogari
      const pdf = await renderPagesInvoice(r, invoice, 'sq').catch(() => null);
      const attachments: MailAttachment[] = pdf
        ? [{ filename: pagesFileName(invoice.referenceCode, 'sq'), content: pdf, contentType: 'application/pdf' }]
        : [];
      this.notify(
        r,
        `Kërkesa ${r.code}: përgjigjja juaj është gati`,
        [
          `Përgjigjja juaj për kërkesën ${r.code} është gati.`,
          `Kryeni pagesën për kopjet e përgjigjes sipas faturës bashkëngjitur, të cilën mund ta gjeni edhe në profilin tuaj: ${total} fletë × ${formatLek(price)} = ${formatLek(amountLek)}.`,
          `Në përshkrimin e pagesës shkruani kodin ${invoice.referenceCode}. Pas pagesës, ngarkoni mandatin te kërkesa në llogarinë tuaj. Përgjigjja ju dërgohet pasi të konfirmohet pagesa.`,
        ],
        attachments,
      );
    }
    return this.get(id, staff);
  }

  /** Specialisti e rihap përgjigjen e dërguar, derisa specialistët e tjerë nuk kanë përfunduar */
  async reopenAssignment(staff: Staff, id: string, institution?: Institution) {
    const r = await this.load(id, staff);
    const a = this.openAssignment(r, staff, institution);
    if (!a.submittedAt) return this.get(id, staff);
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.assignment.updateMany({
        where: { id: a.id, submittedAt: { not: null }, request: { status: 'NE_SHQYRTIM' } },
        data: { submittedAt: null, submittedById: null },
      });
      if (moved.count !== 1)
        throw new ConflictException({ message: 'Kërkesa u ndryshua nga dikush tjetër. Rifreskoni faqen.' });
      await this.audit(tx, staff, 'SPECIALIST_REOPENED', r, { institucioni: institutionLabel(a.institution) });
    });
    return this.get(id, staff);
  }

  /* ───────────── Nënshkruesi ───────────── */

  /** Përgjigjja e nënshkruar elektronikisht jashtë sistemit (PDF); ngarkohet që gjatë pagesës së fletëve */
  async addResponseFile(staff: Staff, id: string, type: ResponseFileType, file?: Express.Multer.File) {
    const r = await this.load(id);
    this.assertSigning(r);
    await this.storeResponsePdf(file, true);
    if (!file) throw new BadRequestException({ message: 'Zgjidhni një skedar' });
    const mimeType = 'application/pdf';

    const current = r.responses[0];
    const response =
      current && !current.publishedAt
        ? current
        : await this.prisma.response.create({
            data: { requestId: r.id, version: (current?.version ?? 0) + 1, preparedById: staff.id },
          });
    const existing = current && !current.publishedAt ? current.files : [];
    if (type === 'MATERIAL_PERGJIGJE' && existing.filter((f) => f.type === type).length >= RESPONSE_MATERIALS_MAX)
      throw new BadRequestException({ message: `Deri në ${RESPONSE_MATERIALS_MAX} skedarë për një përgjigje` });

    const { storageKey, sha256 } = await this.storage.put('pergjigje', file.buffer);
    const replaced = type === 'SHKRESE_PERCJELLESE' ? existing.filter((f) => f.type === type) : [];
    await this.prisma.$transaction(async (tx) => {
      // Një shkresë për përgjigje: e reja zëvendëson të vjetrën
      if (replaced.length)
        await tx.document.updateMany({
          where: { id: { in: replaced.map((f) => f.id) } },
          data: { deletedAt: new Date() },
        });
      await tx.document.create({
        data: {
          type,
          storageKey,
          sha256,
          mimeType,
          sizeBytes: file.size,
          originalName: uploadName(file, 'pergjigje'),
          requestId: r.id,
          responseId: response.id,
          uploadedByStaffId: staff.id,
        },
      });
      await this.audit(tx, staff, 'RESPONSE_FILE_UPLOADED', r, {
        lloji: responseFileLabels[type],
        skedari: uploadName(file, 'pergjigje'),
      });
    });
    return this.get(id, staff);
  }

  async removeResponseFile(staff: Staff, id: string, docId: string) {
    const r = await this.load(id);
    this.assertSigning(r);
    const doc = r.responses[0]?.files.find((f) => f.id === docId);
    if (!doc || r.responses[0]?.publishedAt) throw new NotFoundException({ message: 'Skedari nuk u gjet' });
    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } });
      await this.audit(tx, staff, 'RESPONSE_FILE_REMOVED', r, {
        lloji: responseFileLabels[doc.type as ResponseFileType],
        skedari: doc.originalName,
      });
    });
    return this.get(id, staff);
  }

  /** Nënshkruesi i dërgon qytetarit përgjigjen e nënshkruar, pasi të paguhen fletët; qytetari mund të ankohet brenda 14 ditëve */
  async sendResponse(staff: Staff, id: string) {
    const r = await this.load(id);
    if (r.status === 'PRET_FOTOKOPJET')
      throw new ConflictException({
        message: 'Përgjigjja dërgohet pasi Informacioni të konfirmojë pagesën për fletët',
      });
    this.assertSigning(r);
    const response = r.responses[0];
    if (!response || response.publishedAt || !response.files.length)
      throw new BadRequestException({ message: 'Ngarkoni shkresën e nënshkruar para se t’ia dërgoni qytetarit' });
    const appeal = r.appeals[0]?.status === 'HAPUR' ? r.appeals[0] : undefined;
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PER_DERGIM'], 'PERFUNDUAR', staff, {
        message: appeal
          ? 'Përgjigjja u rishikua pas ankimit. E gjeni në llogarinë tuaj.'
          : 'Përgjigjja u dërgua. E gjeni në llogarinë tuaj.',
        data: { completedAt: now, appealForwarded: false },
      });
      await tx.response.update({
        where: { id: response.id },
        data: { submittedAt: response.submittedAt ?? now, approvedById: staff.id, approvedAt: now, publishedAt: now },
      });
      // Qytetari merr shkresën e nënshkruar dhe dokumentet që ngarkuan specialistët në këtë raund
      const assignmentIds = roundAssignments(r).map((a) => a.id);
      if (assignmentIds.length)
        await tx.document.updateMany({
          where: { assignmentId: { in: assignmentIds }, deletedAt: null },
          data: { responseId: response.id },
        });
      if (appeal)
        await tx.appeal.update({
          where: { id: appeal.id },
          data: { status: 'PRANUAR', decidedById: staff.id, decidedAt: now },
        });
      await this.audit(tx, staff, 'RESPONSE_SENT', r, { skedarë: String(response.files.length) });
    });
    this.notify(r, appeal ? `Kërkesa ${r.code}: përgjigjja e rishikuar` : `Kërkesa ${r.code}: përgjigjja juaj`, [
      appeal
        ? `Pas ankimit tuaj, përgjigjja për kërkesën ${r.code} u rishikua.`
        : `Përgjigjja për kërkesën ${r.code} ju është dërguar.`,
      'Shkresën e nënshkruar elektronikisht dhe dokumentet e përgjigjes i gjeni në llogarinë tuaj në Arkiva Online.',
      `Nëse nuk jeni dakord me përgjigjen, mund të bëni ankim nga faqja e kërkesës brenda ${APPEAL_DAYS} ditëve kalendarike.`,
    ]);
    return this.get(id, staff);
  }

  /* ───────────── Ankimi ───────────── */

  /** Ankimi nuk qëndron: përgjigjja mbetet ajo e dërguar */
  async rejectAppeal(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    const appeal = this.openAppeal(r);
    if (appeal.forwardedAt)
      throw new ConflictException({ message: 'Ankimi u pranua për rishqyrtim dhe është te Përgjegjësi i sektorit' });
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['RISHIKIM'], 'PERFUNDUAR', staff, { message: `Ankimi nuk u pranua: ${message}` });
      await tx.appeal.update({
        where: { id: appeal.id },
        data: { status: 'REFUZUAR', decidedById: staff.id, decidedAt: new Date(), decisionNote: message },
      });
      await this.audit(tx, staff, 'APPEAL_REJECTED', r, { arsyeja: message });
    });
    this.notify(r, `Kërkesa ${r.code}: ankimi juaj nuk u pranua`, [
      `Ankimi juaj për përgjigjen e kërkesës ${r.code} u shqyrtua dhe nuk u pranua.`,
      `Arsyeja: ${message}`,
    ]);
    return this.get(id, staff);
  }

  /** Ankimi qëndron: Informacioni ia kalon Përgjegjësit të sektorit, që zgjedh specialistët për rishqyrtim */
  async escalateAppeal(staff: Staff, id: string) {
    const r = await this.load(id);
    const appeal = this.openAppeal(r);
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.appeal.updateMany({
        where: { id: appeal.id, status: 'HAPUR', forwardedAt: null },
        data: { forwardedAt: new Date() },
      });
      if (moved.count !== 1) throw new ConflictException({ message: 'Ankimi është kaluar tashmë' });
      await tx.statusHistory.create({
        data: {
          requestId: r.id,
          fromStatus: 'RISHIKIM',
          toStatus: 'RISHIKIM',
          messageToCitizen: 'Ankimi juaj u pranua për rishqyrtim.',
          internalNote: `${staffName(staff)} ia kaloi ankimin Përgjegjësit të sektorit`,
          changedById: staff.id,
          changedByActor: 'PUNONJES',
        },
      });
      await this.audit(tx, staff, 'APPEAL_ESCALATED', r);
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['PERGJEGJES_SEKTORI']),
        r.id,
        `Ankim për shpërndarje: ${r.code}. Zgjidhni specialistët që e rishqyrtojnë.`,
        staff.id,
      );
    });
    this.notify(r, `Kërkesa ${r.code}: ankimi u pranua për rishqyrtim`, [
      `Ankimi juaj për përgjigjen e kërkesës ${r.code} u pranua për rishqyrtim nga specialistët e arkivit.`,
      'Përgjigjja e rishikuar do t’ju dërgohet në llogari, pa pagesë shtesë.',
    ]);
    return this.get(id, staff);
  }

  /** Përgjegjësi i sektorit ua shpërndan ankimin e pranuar specialistëve (raund i ri, pa pagesë të re) */
  async forwardAppeal(staff: Staff, id: string, institutions?: Institution[]) {
    const r = await this.load(id);
    const appeal = this.openAppeal(r);
    if (!appeal.forwardedAt)
      throw new ConflictException({ message: 'Informacioni nuk e ka pranuar ende ankimin për rishqyrtim' });
    const previous = roundAssignments(r).map((a) => a.institution);
    const list = institutions?.length ? institutions : previous;
    if (!list.length) throw fieldError('institutions', 'Zgjidhni të paktën një institucion');
    const round = currentRound(r) + 1;
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['RISHIKIM'], 'NE_SHQYRTIM', staff, {
        message: 'Ankimi juaj iu kalua specialistëve për rishqyrtim.',
        internalNote: `${staffName(staff)} ua shpërndau ankimin specialistëve: ${institutionList(list)}`,
        data: { appealForwarded: true },
      });
      await tx.assignment.createMany({ data: list.map((institution) => ({ requestId: r.id, institution, round })) });
      await this.audit(tx, staff, 'APPEAL_FORWARDED', r, { institucionet: institutionList(list) });
      await notifyStaff(
        tx,
        await specialistIds(tx, list),
        r.id,
        `Ankim për përgjigjen e kërkesës ${r.code}: rishqyrtojeni dhe ngarkoni përgjigjen e rishikuar.`,
        staff.id,
      );
    });
    return this.get(id, staff);
  }

  /* ───────────── Fletët e përgjigjes ───────────── */

  /** Mandati i fletëve në rregull: përgjigjja kalon te Nënshkruesi */
  async confirmPagesPayment(staff: Staff, id: string, input: z.output<typeof confirmPaymentSchema>) {
    const r = await this.load(id);
    const inv = pagesInvoice(r);
    if (!inv || r.status !== 'PRET_FOTOKOPJET')
      throw new ConflictException({ message: 'Nuk ka pagesë për kopjet në pritje për këtë kërkesë' });
    if (inv.status === 'E_KONFIRMUAR') throw new ConflictException({ message: 'Pagesa është konfirmuar tashmë' });
    if (input.paidAmountLek !== undefined && input.paidAmountLek < inv.amountLek)
      throw fieldError('paidAmountLek', `Shuma e paguar është më e vogël se fatura (${formatLek(inv.amountLek)})`);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            status: 'E_KONFIRMUAR',
            bankName: input.bankName ?? null,
            bankTransactionNr: input.bankTransactionNr ?? null,
            payerName: input.payerName ?? null,
            paidAmountLek: input.paidAmountLek ?? inv.amountLek,
            confirmedById: staff.id,
            confirmedAt: new Date(),
            rejectionNote: null,
          },
        });
        await this.transition(tx, r, ['PRET_FOTOKOPJET'], 'PER_DERGIM', staff, {
          message: 'Pagesa për kopjet u konfirmua. Përgjigjja do t’ju dërgohet së shpejti në llogari.',
        });
        await notifyStaff(
          tx,
          await staffIdsWithRoles(tx, ['NENSHKRUES']),
          r.id,
          `Kërkesa ${r.code}: pagesa për fletët u konfirmua. Nënshkruani dhe dërgojani përgjigjen qytetarit.`,
          staff.id,
        );
        await this.audit(tx, staff, 'PAGES_PAYMENT_CONFIRMED', r, {
          faturë: inv.referenceCode,
          shuma: formatLek(inv.amountLek),
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw fieldError('bankTransactionNr', 'Ky transaksion është përdorur tashmë për një pagesë tjetër');
      throw e;
    }
    this.notify(r, `Kërkesa ${r.code}: pagesa për kopjet u konfirmua`, [
      `Pagesa për kopjet e kërkesës ${r.code} u konfirmua.`,
      'Përgjigjja do t’ju dërgohet së shpejti në llogarinë tuaj.',
    ]);
    return this.get(id, staff);
  }

  /** Mandati i fletëve nuk është në rregull: qytetari ngarkon një tjetër */
  async rejectPagesSlip(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    const inv = pagesInvoice(r);
    if (!inv?.paymentSlipId || inv.status !== 'MANDAT_I_NGARKUAR')
      throw new ConflictException({ message: 'Nuk ka mandat në pritje për këtë kërkesë' });
    await this.prisma.$transaction(async (tx) => {
      await tx.invoice.update({ where: { id: inv.id }, data: { status: 'E_REFUZUAR', rejectionNote: message } });
      await this.transition(tx, r, ['PRET_FOTOKOPJET'], 'PRET_FOTOKOPJET', staff, {
        message: `Mandati i pagesës për kopjet nuk u pranua: ${message}`,
      });
      await this.audit(tx, staff, 'PAYMENT_SLIP_REJECTED', r, { faturë: inv.referenceCode, arsyeja: message });
    });
    this.notify(r, `Kërkesa ${r.code}: mandati i pagesës për kopjet nuk u pranua`, [
      `Mandati i pagesës për kopjet e kërkesës ${r.code} nuk u pranua.`,
      `Arsyeja: ${message}`,
      'Ngarkoni një mandat tjetër nga llogaria juaj.',
    ]);
    return this.get(id, staff);
  }

  /** Fatura e fletëve, siç i shkon qytetarit */
  async pagesInvoicePdf(id: string, lang: InvoiceLang) {
    const r = await this.load(id);
    const inv = pagesInvoice(r);
    if (!inv) throw new NotFoundException({ message: 'Kërkesa nuk ka faturë për përgjigjen' });
    return { pdf: await renderPagesInvoice(r, inv, lang), fileName: pagesFileName(inv.referenceCode, lang) };
  }

  /** Superadmini (në çdo fazë) ose Informacioni para se t'ua dërgojë specialistëve: mbyll kërkesën pa përgjigje */
  async reject(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    if (!isAdmin(staff) && !['PRET_PAGESEN', 'NE_VERIFIKIM', 'PRANUAR'].includes(r.status))
      throw new ConflictException({ message: 'Kërkesa refuzohet para se t’u dërgohet specialistëve' });
    await this.prisma.$transaction(async (tx) => {
      await this.transition(
        tx,
        r,
        [
          'PRET_PAGESEN',
          'NE_VERIFIKIM',
          'PER_PLOTESIM',
          'PRANUAR',
          'NE_SHQYRTIM',
          'NE_MIRATIM',
          'PERGJIGJE_GATI',
          'PRET_FOTOKOPJET',
          'PER_DERGIM',
        ],
        'REFUZUAR',
        staff,
        { message, data: { rejectionReason: message, completedAt: new Date() } },
      );
      await this.audit(tx, staff, 'REQUEST_REJECTED', r, { arsyeja: message });
      await notifyStaff(
        tx,
        [
          ...(await staffIdsWithRoles(tx, ['INFORMACION'])),
          ...(await specialistIds(
            tx,
            roundAssignments(r).map((a) => a.institution),
          )),
        ],
        r.id,
        `Kërkesa ${r.code} u refuzua nga ${staffName(staff)}: ${message}`,
        staff.id,
      );
    });
    this.notify(r, `Kërkesa ${r.code} u refuzua`, [`Kërkesa ${r.code} u refuzua.`, `Arsyeja: ${message}`]);
    return this.get(id, staff);
  }

  async addNote(staff: Staff, id: string, text: string) {
    const r = await this.load(id, staff);
    await this.prisma.$transaction(async (tx) => {
      await tx.requestNote.create({ data: { requestId: id, staffId: staff.id, text } });
      await this.audit(tx, staff, 'NOTE_ADDED', r, { shënimi: text.slice(0, 300) });
    });
    return this.get(id, staff);
  }

  /* ───────────── Ndihmëse ───────────── */

  /** Me punonjësin e dhënë, specialisti nuk gjen dot kërkesat e institucioneve të tjera */
  private async load(id: string, staff?: Staff): Promise<Detail> {
    const r = await this.prisma.request.findFirst({
      where: { AND: [{ id, status: { not: 'DRAFT' } }, staff ? this.scope(staff) : {}] },
      include: DETAIL_INCLUDE,
    });
    if (!r) throw new NotFoundException({ message: 'Kërkesa nuk u gjet' });
    return r;
  }

  private assignmentDto(a: Detail['assignments'][number], staff?: Staff): StaffAssignment {
    // Specialisti sheh skedarët vetëm të institucionit të vet; të tjerët vetëm gjendjen dhe fletët
    const own = !onlySpecialist(staff) || a.institution === staff?.institution;
    return {
      id: a.id,
      institution: a.institution,
      round: a.round,
      pages: a.pages,
      submittedAt: a.submittedAt?.toISOString() ?? null,
      submittedBy: a.submittedBy ? staffName(a.submittedBy) : null,
      files: own
        ? a.files.map((f) => ({
            id: f.id,
            type: 'PERGJIGJE_SPECIALISTI',
            originalName: f.originalName,
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
            uploadedBy: f.uploadedByStaff ? staffName(f.uploadedByStaff) : null,
            createdAt: f.createdAt.toISOString(),
          }))
        : [],
    };
  }

  /** Kontrollon PDF-në e përgjigjes dhe e ruan; kthen të dhënat e dokumentit */
  private async storeResponsePdf(file: Express.Multer.File | undefined, checkOnly = false) {
    if (!file) throw new BadRequestException({ message: 'Zgjidhni një skedar' });
    if (file.size > RESPONSE_FILE_MAX_BYTES)
      throw new BadRequestException({
        message: `Skedari është më i madh se ${RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB`,
      });
    const mimeType = sniffMime(file.buffer);
    if (mimeType !== 'application/pdf') throw new BadRequestException({ message: 'Përgjigjja ngarkohet si PDF' });
    if (checkOnly) return null as never;
    const { storageKey, sha256 } = await this.storage.put('pergjigje', file.buffer);
    return { storageKey, sha256, mimeType, sizeBytes: file.size, originalName: uploadName(file, 'pergjigje') };
  }

  private responseDto(r: Detail): StaffRequestDetail['response'] {
    const resp = r.responses[0];
    if (!resp) return null;
    const file = (f: (typeof resp.files)[number]): StaffResponseFile => ({
      id: f.id,
      type: f.type as StaffResponseFile['type'],
      originalName: f.originalName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      uploadedBy: f.uploadedByStaff ? staffName(f.uploadedByStaff) : null,
      createdAt: f.createdAt.toISOString(),
    });
    return {
      id: resp.id,
      preparedBy: resp.preparedBy ? staffName(resp.preparedBy) : null,
      submittedAt: resp.submittedAt?.toISOString() ?? null,
      returnedAt: resp.returnedAt?.toISOString() ?? null,
      returnReason: resp.returnReason,
      approvedBy: resp.approvedBy ? staffName(resp.approvedBy) : null,
      approvedAt: resp.approvedAt?.toISOString() ?? null,
      publishedAt: resp.publishedAt?.toISOString() ?? null,
      version: resp.version,
      coverLetter:
        resp.files
          .filter((f) => f.type === 'SHKRESE_PERCJELLESE')
          .map(file)
          .at(-1) ?? null,
      materials: resp.files
        .filter((f) => f.type === 'MATERIAL_PERGJIGJE' || f.type === 'PERGJIGJE_SPECIALISTI')
        .map(file),
    };
  }

  /** Nënshkruesi ngarkon përgjigjen kur fletët janë faturuar ose paguar */
  private assertSigning(r: Detail) {
    if (r.status !== 'PER_DERGIM' && r.status !== 'PRET_FOTOKOPJET')
      throw new ConflictException({
        message: `Përgjigjja nuk ndryshohet kur kërkesa është "${requestStatusLabels[r.status]}"`,
      });
  }

  private openAppeal(r: Detail) {
    const appeal = r.appeals[0];
    if (r.status !== 'RISHIKIM' || appeal?.status !== 'HAPUR')
      throw new ConflictException({ message: 'Nuk ka ankim në shqyrtim për këtë kërkesë' });
    return appeal;
  }

  /** Ndryshon statusin vetëm nëse kërkesa është ende në një nga statuset e pritura (dy punonjës njëkohësisht) */
  private async transition(
    tx: Prisma.TransactionClient,
    r: Detail,
    from: RequestStatus[],
    to: RequestStatus,
    staff: Staff,
    opts: { message: string | null; internalNote?: string; data?: Prisma.RequestUncheckedUpdateManyInput },
  ) {
    if (!from.includes(r.status))
      throw new ConflictException({
        message: `Ky veprim nuk lejohet kur kërkesa është "${requestStatusLabels[r.status]}"`,
      });
    const moved = await tx.request.updateMany({
      where: { id: r.id, status: r.status },
      data: { status: to, ...opts.data },
    });
    if (moved.count !== 1)
      throw new ConflictException({ message: 'Kërkesa u ndryshua nga dikush tjetër. Rifreskoni faqen.' });
    await tx.statusHistory.create({
      data: {
        requestId: r.id,
        fromStatus: r.status,
        toStatus: to,
        messageToCitizen: opts.message,
        internalNote: opts.internalNote ?? null,
        changedById: staff.id,
        changedByActor: 'PUNONJES',
      },
    });
  }

  /** Çdo veprim i punonjësit mbi një kërkesë shkon në regjistër, me kodin e kërkesës */
  private audit(
    tx: Prisma.TransactionClient,
    staff: Staff,
    action: string,
    r: { id: string; code: string | null },
    details?: Record<string, string>,
    ip?: string,
  ) {
    return tx.auditLog.create({
      data: {
        actorType: 'PUNONJES',
        actorId: staff.id,
        action,
        entityType: 'Request',
        entityId: r.id,
        ip: ip ?? currentIp(),
        metadata: { kodi: r.code, ...details },
      },
    });
  }

  /** Qytetari njoftohet me email dhe në llogari (teksti: dy paragrafët e parë të email-it) */
  private notify(r: Detail, subject: string, paragraphs: string[], attachments?: MailAttachment[]) {
    this.prisma.citizenNotification
      .create({ data: { citizenId: r.citizenId, requestId: r.id, text: paragraphs.slice(0, 2).join(' ') || subject } })
      .catch(() => undefined);
    this.mail.notify(
      r.citizen.email,
      r.citizen.firstName,
      subject,
      paragraphs,
      {
        url: `${env.PORTAL_URL}/kerkesa/${r.id}`,
        label: 'Hapni kërkesën',
      },
      attachments,
    );
  }

  private dateText(d: Date) {
    // en-GB jep ditë/muaj/vit; ora sipas Tiranës
    return d.toLocaleDateString('en-GB', { timeZone: 'Europe/Tirane' }).replace(/\//g, '.');
  }
}
