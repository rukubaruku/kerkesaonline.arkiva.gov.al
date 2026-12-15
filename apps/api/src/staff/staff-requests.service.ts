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
  requestStatusLabels,
  confirmPaymentSchema,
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
import { notifyStaff, staffIdsWithRoles } from './staff-notify';
import { feeInvoice, pagesFileName, pagesInvoice, pagesReference, renderPagesInvoice } from '../requests/page-invoice';
import type { InvoiceLang } from '../requests/invoice-pdf';
import type { MailAttachment } from '../mail/mail.service';

/** Kartat e identitetit (të llogarisë ose të ngarkuara te kërkesa) */
const ID_CARD_TYPES: readonly string[] = ['KARTE_ID_PARA', 'KARTE_ID_MBRAPA', 'KARTE_ID_SELFIE', 'KARTE_IDENTITETI'];
/** Kartën e identitetit e shohin vetëm superadmini dhe Informacioni, që kontrollon kërkuesin */
const seesIdCard = (staff?: Staff) => !!staff && staffRoles(staff).some((r) => r === 'ADMIN' || r === 'INFORMACION');

import { deadlineFrom, holidaySet } from './work-days';

const DETAIL_INCLUDE = {
  ...FORM_INCLUDE,
  documents: { where: REQUEST_DOCS_WHERE, orderBy: { createdAt: 'asc' } },
  assignedTo: true,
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
      idVerifications: {
        where: { OR: [{ result: 'PERPUTHET' }, { approved: true }] },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  },
} satisfies Prisma.RequestInclude;

type Detail = Prisma.RequestGetPayload<{ include: typeof DETAIL_INCLUDE }>;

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
  private tabWhere(tab: QueueTab): Prisma.RequestWhereInput {
    switch (tab) {
      case 'te-gjitha':
        return { status: { not: 'DRAFT' } };
      case 'verifikim':
        return { status: 'NE_VERIFIKIM' };
      case 'pret-pagesen':
        return { status: 'PRET_PAGESEN' };
      case 'trajtim':
        return { status: 'PRANUAR' };
      case 'plotesim':
        return { status: 'PER_PLOTESIM' };
      case 'pergjigje-gati':
        return { status: 'PERGJIGJE_GATI' };
      case 'pagese-pergjigje':
        return { status: 'PRET_FOTOKOPJET' };
      case 'per-dergim':
        return { status: 'PER_DERGIM' };
      case 'ankime':
        return { status: 'RISHIKIM' };
      case 'perfunduar':
        return { status: 'PERFUNDUAR' };
      case 'refuzuar':
        return { status: 'REFUZUAR' };
    }
  }

  /** Radha e një menuje; me kërkim, kërkohet në të gjitha menutë e rolit */
  async queue(staff: Staff, tabKey: string | undefined, q: string | undefined): Promise<StaffQueueResponse> {
    const tabs = queueTabsFor(staffRoles(staff)).map((t) => t.key);
    const tab = tabs.find((t) => t === tabKey) ?? tabs[0];
    const term = q?.trim().slice(0, 60);
    const scope: Prisma.RequestWhereInput = term
      ? { OR: tabs.map((t) => this.tabWhere(t)) }
      : tab
        ? this.tabWhere(tab)
        : { id: '' };
    const where: Prisma.RequestWhereInput = {
      AND: [
        scope,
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
          invoices: { where: { type: 'TARIFE' }, take: 1, orderBy: { issuedAt: 'desc' } },
          assignedTo: true,
        },
      }),
      Promise.all(tabs.map(async (t) => [t, await this.prisma.request.count({ where: this.tabWhere(t) })] as const)),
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
          invoiceStatus: r.invoices[0]?.status ?? null,
          hasSlip: !!r.invoices[0]?.paymentSlipId,
          assignee: r.assignedTo ? staffName(r.assignedTo) : null,
          appealForwarded: r.appealForwarded,
        }),
      ),
      counts: Object.fromEntries(counts),
    };
  }

  /* ───────────── Kërkesa ───────────── */

  async get(id: string, staff?: Staff): Promise<StaffRequestDetail> {
    const r = await this.load(id);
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
      assignee: r.assignedTo ? { id: r.assignedTo.id, name: staffName(r.assignedTo) } : null,
      response: this.responseDto(r),
      form: requestToForm(r),
      citizenIdVerified: c.idStatus === 'E_VERIFIKUAR',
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
    const r = await this.load(id);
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
    // Përgjegjësi (dhe superadmini) e printon kërkesën bashkë me përgjigjen e përgatitur
    const response = roles.includes('ADMIN') || roles.includes('PERGJEGJES') ? r.responses[0] : undefined;
    const cover = response?.files.find((f) => f.type === 'SHKRESE_PERCJELLESE');
    const materials = response?.files.filter((f) => f.type === 'MATERIAL_PERGJIGJE') ?? [];
    const sources: { label: string; doc: { storageKey: string; mimeType: string } }[] = [
      ...(seesAccount && front ? [{ label: 'Karta e identitetit (para)', doc: front }] : []),
      ...(seesAccount && back ? [{ label: 'Karta e identitetit (mbrapa)', doc: back }] : []),
      ...(seesAccount && selfie ? [{ label: 'Selfie e kërkuesit', doc: selfie }] : []),
      ...(inv.paymentSlip ? [{ label: 'Mandati i pagesës', doc: inv.paymentSlip }] : []),
      ...(pagesInvoice(r)?.paymentSlip
        ? [{ label: 'Mandati i pagesës për përgjigjen', doc: pagesInvoice(r)!.paymentSlip! }]
        : []),
      ...requestDocs.map((d) => ({ label: requestDocLabels[d.type as RequestDocType] ?? d.type, doc: d })),
      ...(cover ? [{ label: 'Përgjigjja: shkresa', doc: cover }] : []),
      ...materials.map((d, i) => ({
        label: `Përgjigjja: materiali ${i + 1}${materials.length > 1 ? ` nga ${materials.length}` : ''}`,
        doc: d,
      })),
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
      idVerified: c.idStatus === 'E_VERIFIKUAR' || r.documents.some((d) => d.type === 'KARTE_IDENTITETI'),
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

  /** Informacioni: pagesa në rregull, kërkesa pranohet dhe kalon te sektori; fillon afati */
  async confirmPayment(staff: Staff, id: string, input: z.output<typeof confirmPaymentSchema>) {
    const r = await this.load(id);
    const inv = feeInvoice(r);
    if (!inv || inv.status === 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Pagesa është konfirmuar tashmë' });
    if (env.CITIZEN_ID_CHECK === 'on' && r.citizen.idStatus !== 'E_VERIFIKUAR')
      throw new ConflictException({ message: 'Karta e identitetit e qytetarit nuk është e verifikuar' });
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
          message: 'Pagesa u konfirmua. Kërkesa u pranua dhe i kaloi Sektorit të Shërbimit ndaj Qytetarëve.',
          data: { paymentConfirmedAt: now, deadlineAt },
        });
        await this.audit(tx, staff, 'PAYMENT_CONFIRMED', r, {
          faturë: inv.referenceCode,
          afati: this.dateText(deadlineAt),
        });
        await notifyStaff(
          tx,
          await staffIdsWithRoles(tx, ['PERGJEGJES']),
          r.id,
          `Kërkesë e re me pagesë të konfirmuar: ${r.code}. Mund ta printoni dhe ta trajtoni.`,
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
      'Kërkesa do të trajtohet nga Sektori i Shërbimit ndaj Qytetarëve. Nëse nevojiten dokumente shtesë, do t’ju njoftojmë me email.',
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

  /* ───────────── Përgjegjësi i Sektorit ───────────── */

  /** Mungojnë dokumente: qytetari i plotëson dhe e ridërgon pa paguar sërish; kërkesa kthehet te përgjegjësi */
  async returnForCompletion(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR'], 'PER_PLOTESIM', staff, { message });
      await this.audit(tx, staff, 'REQUEST_RETURNED', r, { mesazhi: message });
    });
    this.notify(r, `Kërkesa ${r.code}: nevojiten dokumente shtesë`, [
      `Sektori i Shërbimit ndaj Qytetarëve e shqyrtoi kërkesën ${r.code} dhe kërkon:`,
      message,
      'Hapni kërkesën në llogarinë tuaj, shtoni dokumentet ose bëni ndryshimet dhe dërgojeni përsëri. Nuk paguani sërish.',
    ]);
    return this.get(id, staff);
  }

  /** Përgjigjja u përgatit (e skanuar): Informacioni vendos fletët dhe lëshon faturën; pas ankimit, dërgohet pa pagesë të re */
  async markReady(staff: Staff, id: string) {
    const r = await this.load(id);
    const appeal = r.appealForwarded;
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR'], appeal ? 'PER_DERGIM' : 'PERGJIGJE_GATI', staff, {
        message: null,
        internalNote: appeal ? 'Përgjigjja e rishikuar pas ankimit është gati' : 'Përgjigjja është gati',
      });
      await this.audit(tx, staff, 'RESPONSE_READY', r);
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['INFORMACION']),
        r.id,
        appeal
          ? `Përgjigjja e rishikuar për kërkesën ${r.code} (pas ankimit) është gati. Ngarkojeni dhe dërgojani qytetarit.`
          : `Përgjigjja për kërkesën ${r.code} është gati. Vendosni numrin e fletëve dhe lëshoni faturën.`,
        staff.id,
      );
    });
    return this.get(id, staff);
  }

  /** Shkresa (PDF e vulosur jashtë sistemit) ose një material përgjigjeje */
  async addResponseFile(staff: Staff, id: string, type: ResponseFileType, file?: Express.Multer.File) {
    const r = await this.load(id);
    this.assertSending(r);
    if (!file) throw new BadRequestException({ message: 'Zgjidhni një skedar' });
    if (file.size > RESPONSE_FILE_MAX_BYTES)
      throw new BadRequestException({
        message: `Skedari është më i madh se ${RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB`,
      });
    const mimeType = sniffMime(file.buffer);
    if (mimeType !== 'application/pdf')
      throw new BadRequestException({ message: 'Përgjigjja ngarkohet si PDF, e skanuar dhe e vulosur elektronikisht' });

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
    this.assertSending(r);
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

  /** Informacioni i dërgon qytetarit përgjigjen e skanuar dhe të vulosur; qytetari mund të ankohet brenda 14 ditëve */
  async sendResponse(staff: Staff, id: string) {
    const r = await this.load(id);
    this.assertSending(r);
    const response = r.responses[0];
    if (!response || response.publishedAt || !response.files.length)
      throw new BadRequestException({ message: 'Ngarkoni përgjigjen para se t’ia dërgoni qytetarit' });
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
      'Përgjigjen e skanuar dhe të vulosur elektronikisht e gjeni në llogarinë tuaj në Arkiva Online.',
      `Nëse nuk jeni dakord me përgjigjen, mund të bëni ankim nga faqja e kërkesës brenda ${APPEAL_DAYS} ditëve kalendarike.`,
    ]);
    return this.get(id, staff);
  }

  /* ───────────── Ankimi ───────────── */

  /** Ankimi nuk qëndron: përgjigjja mbetet ajo e dërguar */
  async rejectAppeal(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    const appeal = this.openAppeal(r);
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

  /** Informacioni e rishikon vetë: ngarkon përgjigjen e rishikuar dhe ia dërgon qytetarit pa pagesë të re */
  async reviseAppeal(staff: Staff, id: string) {
    const r = await this.load(id);
    this.openAppeal(r);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['RISHIKIM'], 'PER_DERGIM', staff, {
        message: 'Ankimi u pranua për rishikim. Përgjigjja e rishikuar do t’ju dërgohet në llogari.',
        internalNote: 'Informacioni po e rishikon përgjigjen',
      });
      await this.audit(tx, staff, 'APPEAL_REVIEW_STARTED', r);
    });
    return this.get(id, staff);
  }

  /** Ankimi kërkon rishqyrtim nga Sektori: kalon te përgjegjësi */
  async forwardAppeal(staff: Staff, id: string) {
    const r = await this.load(id);
    const appeal = this.openAppeal(r);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['RISHIKIM'], 'PRANUAR', staff, {
        message: 'Ankimi juaj iu kalua Sektorit të Shërbimit ndaj Qytetarëve për rishqyrtim.',
        internalNote: `${staffName(staff)} ia kaloi ankimin përgjegjësit të Sektorit`,
        data: { appealForwarded: true },
      });
      await tx.appeal.update({ where: { id: appeal.id }, data: { forwardedAt: new Date() } });
      await this.audit(tx, staff, 'APPEAL_FORWARDED', r);
      await notifyStaff(
        tx,
        await staffIdsWithRoles(tx, ['PERGJEGJES']),
        r.id,
        `Ankim për përgjigjen e kërkesës ${r.code}: rishqyrtojeni dhe njoftoni kur përgjigjja e rishikuar është gati.`,
        staff.id,
      );
    });
    this.notify(r, `Kërkesa ${r.code}: ankimi po rishqyrtohet`, [
      `Ankimi juaj për përgjigjen e kërkesës ${r.code} iu kalua Sektorit të Shërbimit ndaj Qytetarëve për rishqyrtim.`,
      'Përgjigjja e rishikuar do t’ju dërgohet në llogari, pa pagesë shtesë.',
    ]);
    return this.get(id, staff);
  }

  /* ───────────── Fletët e përgjigjes ───────────── */

  /**
   * Punonjësi vendos sa fletë ka përgjigjja dhe lëshon faturën (fletë × 100 lekë pronësore, × 50 biografike).
   * Qytetari e merr me email; përgjigjja ngarkohet pasi të konfirmohet pagesa. 0 fletë: pa faturë.
   * Derisa qytetari nuk ka ngarkuar mandat, numri mund të korrigjohet (fatura rilëshohet).
   */
  async setPages(staff: Staff, id: string, pages: number) {
    const r = await this.load(id);
    if (r.status !== 'PERGJIGJE_GATI' && r.status !== 'PRET_FOTOKOPJET')
      throw new ConflictException({
        message: `Ky veprim nuk lejohet kur kërkesa është "${requestStatusLabels[r.status]}"`,
      });
    const inv = pagesInvoice(r);
    if (inv?.status === 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Pagesa për përgjigjen është konfirmuar tashmë' });
    if (inv?.status === 'MANDAT_I_NGARKUAR')
      throw new ConflictException({
        message: 'Qytetari ka ngarkuar mandatin. Verifikojeni para se të ndryshoni numrin e fletëve.',
      });
    if (!r.code) throw new ConflictException({ message: 'Kërkesa nuk ka kod' });

    if (pages === 0) {
      await this.prisma.$transaction(async (tx) => {
        if (inv) await tx.invoice.delete({ where: { id: inv.id } });
        await this.transition(tx, r, ['PERGJIGJE_GATI', 'PRET_FOTOKOPJET'], 'PER_DERGIM', staff, {
          message: inv ? 'Fatura për përgjigjen u anulua: nuk ka fletë për t’u paguar.' : null,
          internalNote: 'Pa fletë për t’u paguar',
          data: { pagesFound: 0 },
        });
        await this.audit(tx, staff, 'PAGES_SET', r, { fletë: '0' });
      });
      if (inv)
        this.notify(r, `Kërkesa ${r.code}: fatura për përgjigjen u anulua`, [
          `Fatura ${inv.referenceCode} për përgjigjen e kërkesës ${r.code} u anulua.`,
          'Nuk keni për të paguar fletë. Përgjigjja do t’ju dërgohet së shpejti në llogari.',
        ]);
      return this.get(id, staff);
    }

    const price = pagePrice(r.serviceType);
    const amountLek = pages * price;
    const now = new Date();
    const reissue = !!inv;
    const invoice = await this.prisma.$transaction(async (tx) => {
      const saved = inv
        ? await tx.invoice.update({
            where: { id: inv.id },
            data: {
              pages,
              amountLek,
              status: 'E_PAPAGUAR',
              issuedAt: now,
              rejectionNote: null,
              paymentSlipId: null,
              slipUploadedAt: null,
            },
          })
        : await tx.invoice.create({
            data: {
              requestId: r.id,
              type: 'FOTOKOPJE',
              referenceCode: pagesReference(r.code!),
              pages,
              amountLek,
              issuedAt: now,
            },
          });
      const message = `Përgjigjja është gati. Paguani ${formatLek(amountLek)} për ${pages} fletë sipas faturës ${saved.referenceCode} dhe ngarkoni mandatin.`;
      if (r.status === 'PERGJIGJE_GATI')
        await this.transition(tx, r, ['PERGJIGJE_GATI'], 'PRET_FOTOKOPJET', staff, {
          message,
          internalNote: `Fatura për përgjigjen: ${pages} fletë × ${formatLek(price)} = ${formatLek(amountLek)}`,
          data: { pagesFound: pages },
        });
      else
        await this.transition(tx, r, ['PRET_FOTOKOPJET'], 'PRET_FOTOKOPJET', staff, {
          message,
          internalNote: `Fatura për përgjigjen u ndryshua: ${pages} fletë × ${formatLek(price)} = ${formatLek(amountLek)}`,
          data: { pagesFound: pages },
        });
      await this.audit(tx, staff, 'PAGES_INVOICE_ISSUED', r, {
        fletë: String(pages),
        shuma: formatLek(amountLek),
        faturë: saved.referenceCode,
      });
      return saved;
    });

    // Email-i me faturën bashkëngjitur; nëse PDF-ja nuk krijohet (pa llogari bankare), qytetari e gjen në llogari
    const pdf = await renderPagesInvoice(r, invoice, 'sq').catch(() => null);
    const attachments: MailAttachment[] = pdf
      ? [{ filename: pagesFileName(invoice.referenceCode, 'sq'), content: pdf, contentType: 'application/pdf' }]
      : [];
    this.notify(
      r,
      reissue
        ? `Kërkesa ${r.code}: fatura e përditësuar për përgjigjen`
        : `Kërkesa ${r.code}: përgjigjja juaj është gati`,
      [
        `Përgjigjja juaj për kërkesën ${r.code} është gati.`,
        `Kryeni pagesën për përgjigjen e marrë sipas faturës bashkëngjitur, të cilën mund ta gjeni edhe në profilin tuaj: ${pages} fletë × ${formatLek(price)} = ${formatLek(amountLek)}.`,
        `Në përshkrimin e pagesës shkruani kodin ${invoice.referenceCode}. Pas pagesës, ngarkoni mandatin te kërkesa në llogarinë tuaj. Përgjigjja ju dërgohet pasi të konfirmohet pagesa.`,
      ],
      attachments,
    );
    return this.get(id, staff);
  }

  /** Mandati i fletëve në rregull: Informacioni ngarkon përgjigjen dhe ia dërgon qytetarit */
  async confirmPagesPayment(staff: Staff, id: string, input: z.output<typeof confirmPaymentSchema>) {
    const r = await this.load(id);
    const inv = pagesInvoice(r);
    if (!inv || r.status !== 'PRET_FOTOKOPJET')
      throw new ConflictException({ message: 'Nuk ka pagesë për përgjigjen në pritje për këtë kërkesë' });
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
          message: 'Pagesa për përgjigjen u konfirmua. Përgjigjja do t’ju dërgohet së shpejti në llogari.',
        });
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
    this.notify(r, `Kërkesa ${r.code}: pagesa për përgjigjen u konfirmua`, [
      `Pagesa për përgjigjen e kërkesës ${r.code} u konfirmua.`,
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
        message: `Mandati i pagesës për përgjigjen nuk u pranua: ${message}`,
      });
      await this.audit(tx, staff, 'PAYMENT_SLIP_REJECTED', r, { faturë: inv.referenceCode, arsyeja: message });
    });
    this.notify(r, `Kërkesa ${r.code}: mandati i pagesës për përgjigjen nuk u pranua`, [
      `Mandati i pagesës për përgjigjen e kërkesës ${r.code} nuk u pranua.`,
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

  /** Superadmini (në çdo fazë) ose përgjegjësi gjatë trajtimit: mbyll kërkesën pa përgjigje */
  async reject(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    if (!isAdmin(staff) && r.status !== 'PRANUAR')
      throw new ConflictException({ message: 'Kërkesa refuzohet vetëm gjatë trajtimit' });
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
        await staffIdsWithRoles(tx, ['PERGJEGJES', 'INFORMACION']),
        r.id,
        `Kërkesa ${r.code} u refuzua nga ${staffName(staff)}: ${message}`,
        staff.id,
      );
    });
    this.notify(r, `Kërkesa ${r.code} u refuzua`, [`Kërkesa ${r.code} u refuzua.`, `Arsyeja: ${message}`]);
    return this.get(id, staff);
  }

  async addNote(staff: Staff, id: string, text: string) {
    const r = await this.load(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.requestNote.create({ data: { requestId: id, staffId: staff.id, text } });
      await this.audit(tx, staff, 'NOTE_ADDED', r, { shënimi: text.slice(0, 300) });
    });
    return this.get(id, staff);
  }

  /* ───────────── Ndihmëse ───────────── */

  private async load(id: string): Promise<Detail> {
    const r = await this.prisma.request.findFirst({ where: { id, status: { not: 'DRAFT' } }, include: DETAIL_INCLUDE });
    if (!r) throw new NotFoundException({ message: 'Kërkesa nuk u gjet' });
    return r;
  }

  private responseDto(r: Detail): StaffRequestDetail['response'] {
    const resp = r.responses[0];
    if (!resp) return null;
    const file = (f: (typeof resp.files)[number]): StaffResponseFile => ({
      id: f.id,
      type: f.type as ResponseFileType,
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
      materials: resp.files.filter((f) => f.type === 'MATERIAL_PERGJIGJE').map(file),
    };
  }

  /** Përgjigjja ngarkohet dhe dërgohet kur kërkesa është "Për dërgim" */
  private assertSending(r: Detail) {
    if (r.status !== 'PER_DERGIM')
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
