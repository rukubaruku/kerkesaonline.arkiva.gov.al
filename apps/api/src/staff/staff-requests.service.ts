import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Priority, type RequestStatus, type Staff } from '@prisma/client';
import type { z } from 'zod';
import {
  formatLek,
  onlySchool,
  REQUEST_DOC_TYPE_KEYS,
  requestDocLabels,
  type RequestDocType,
  requestStatusLabels,
  confirmPaymentSchema,
  type StaffDocument,
  type StaffQueueResponse,
  type StaffRequestDetail,
  type StaffRequestRow,
} from '@arkiva/shared';
import { env } from '../common/env';
import { fieldError } from '../common/http';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { requestToForm } from '../requests/requests.service';
import { staffName } from './staff-http';
import { renderDossier, type DossierAttachment } from './dossier-pdf';
import { deadlineFrom, holidaySet } from './work-days';

const DETAIL_INCLUDE = {
  biographic: { include: { workPeriods: { orderBy: { sortOrder: 'asc' } } } },
  documents: { where: { deletedAt: null, type: { not: 'MANDAT_PAGESE' } }, orderBy: { createdAt: 'asc' } },
  invoices: {
    where: { type: 'TARIFE' },
    orderBy: { issuedAt: 'desc' },
    take: 1,
    include: { paymentSlip: true, confirmedBy: true },
  },
  statusHistory: { orderBy: { createdAt: 'desc' }, include: { changedBy: true } },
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

/** Statuset që shfaqen në radhë; draftet nuk i sheh punonjësi */
const QUEUE_STATUSES: RequestStatus[] = [
  'NE_VERIFIKIM',
  'PRET_PAGESEN',
  'PER_PLOTESIM',
  'NE_KERKIM',
  'PRET_FOTOKOPJET',
  'NE_NENSHKRIM',
  'RISHIKIM',
  'PERFUNDUAR',
  'REFUZUAR',
];

const docDto = (d: { id: string; type: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date }): StaffDocument => ({
  id: d.id,
  type: d.type as StaffDocument['type'],
  originalName: d.originalName,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  createdAt: d.createdAt.toISOString(),
});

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

  async queue(status: string | undefined, q: string | undefined): Promise<StaffQueueResponse> {
    const statuses = status && QUEUE_STATUSES.includes(status as RequestStatus) ? [status as RequestStatus] : QUEUE_STATUSES;
    const term = q?.trim().slice(0, 60);
    const where: Prisma.RequestWhereInput = {
      status: { in: statuses },
      ...(term && {
        OR: [
          { code: { contains: term } },
          { subjectFirstName: { contains: term } },
          { subjectLastName: { contains: term } },
          { applicantFirstName: { contains: term } },
          { applicantLastName: { contains: term } },
          { citizen: { nid: { contains: term.toUpperCase() } } },
          { citizen: { email: { contains: term.toLowerCase() } } },
        ],
      }),
    };
    const [rows, grouped] = await Promise.all([
      this.prisma.request.findMany({
        where,
        take: 300,
        orderBy: { submittedAt: 'asc' },
        include: { invoices: { where: { type: 'TARIFE' }, take: 1, orderBy: { issuedAt: 'desc' } } },
      }),
      this.prisma.request.groupBy({ by: ['status'], where: { status: { in: QUEUE_STATUSES } }, _count: true }),
    ]);

    // Të përshpejtuarat dhe ato me afat më të afërt dalin të parat; të mbyllurat në fund
    const closed = (s: RequestStatus) => s === 'PERFUNDUAR' || s === 'REFUZUAR';
    rows.sort(
      (a, b) =>
        Number(closed(a.status)) - Number(closed(b.status)) ||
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
        }),
      ),
      counts: Object.fromEntries(grouped.map((g) => [g.status, g._count])),
    };
  }

  /* ───────────── Kërkesa ───────────── */

  async get(id: string): Promise<StaffRequestDetail> {
    const r = await this.load(id);
    const inv = r.invoices[0];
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
      form: requestToForm(r),
      citizen: {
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
      },
      documents: r.documents.map(docDto),
      invoice: inv
        ? {
            id: inv.id,
            referenceCode: inv.referenceCode,
            amountLek: inv.amountLek,
            status: inv.status,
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
        : null,
      history: r.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        message: h.messageToCitizen,
        actor: h.changedBy ? staffName(h.changedBy) : h.changedByActor === 'QYTETAR' ? 'Qytetari' : 'Sistemi',
        createdAt: h.createdAt.toISOString(),
      })),
      notes: r.notes.map((n) => ({ id: n.id, text: n.text, author: staffName(n.staff), createdAt: n.createdAt.toISOString() })),
    };
  }

  /** Çdo dokument i një qytetari ose kërkese; çdo hapje regjistrohet */
  async readDocument(staff: Staff, docId: string, ip?: string) {
    const doc = await this.prisma.document.findUnique({ where: { id: docId } });
    if (!doc) throw new NotFoundException({ message: 'Dokumenti nuk u gjet' });
    await this.prisma.auditLog.create({
      data: { actorType: 'PUNONJES', actorId: staff.id, action: 'DOCUMENT_VIEWED', entityType: 'Document', entityId: doc.id, ip },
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
    if (r.serviceType !== 'BIOGRAFIKE')
      throw new ConflictException({ message: 'Dosja për kërkesat pronësore vjen bashkë me formularin pronësor' });
    const inv = r.invoices[0];
    if (!r.paymentConfirmedAt || !inv || inv.status !== 'E_KONFIRMUAR')
      throw new ConflictException({ message: 'Dosja krijohet pasi të konfirmohet pagesa' });

    const c = r.citizen;
    const idv = c.idVerifications[0];
    const idDocs = await this.prisma.document.findMany({
      where: { id: { in: [idv?.frontDocumentId, idv?.backDocumentId].filter((x): x is string => !!x) } },
    });
    const front = idDocs.find((d) => d.id === idv?.frontDocumentId);
    const back = idDocs.find((d) => d.id === idv?.backDocumentId);
    const order = REQUEST_DOC_TYPE_KEYS as readonly string[];
    const requestDocs = [...r.documents].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

    const sources: { label: string; doc: { storageKey: string; originalName: string; mimeType: string } }[] = [
      ...(front ? [{ label: 'Karta e identitetit (para)', doc: front }] : []),
      ...(back ? [{ label: 'Karta e identitetit (mbrapa)', doc: back }] : []),
      ...(inv.paymentSlip ? [{ label: 'Mandati i pagesës', doc: inv.paymentSlip }] : []),
      ...requestDocs.map((d) => ({ label: requestDocLabels[d.type as RequestDocType] ?? d.type, doc: d })),
    ];
    const attachments: DossierAttachment[] = [];
    for (const src of sources) {
      const data = await this.storage.get(src.doc.storageKey).catch(() => null);
      // Skedari që mungon shfaqet në listë si "nuk u bashkua"
      attachments.push({ label: src.label, fileName: src.doc.originalName, mimeType: data ? src.doc.mimeType : 'missing', data: data ?? Buffer.alloc(0) });
    }

    const form = requestToForm(r);
    const pdf = await renderDossier({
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
        nid: c.nid ?? '',
      },
      idVerified: c.idStatus === 'E_VERIFIKUAR',
      hasSlip: !!inv.paymentSlip,
      docTypes: r.documents.map((d) => d.type),
      receivedBy: inv.confirmedBy ? staffName(inv.confirmedBy) : null,
      receivedAt: inv.confirmedAt,
      generatedBy: staffName(staff),
      attachments,
    });
    await this.prisma.auditLog.create({
      data: { actorType: 'PUNONJES', actorId: staff.id, action: 'DOSSIER_DOWNLOADED', entityType: 'Request', entityId: r.id, ip },
    });
    return { pdf, fileName: `Kerkesa-${r.code}.pdf` };
  }

  /* ───────────── Veprimet ───────────── */

  /** Pagesa dhe dokumentet në rregull: kërkesa kalon në kërkim dhe fillon afati */
  async confirmPayment(staff: Staff, id: string, input: z.output<typeof confirmPaymentSchema>) {
    const r = await this.load(id);
    const inv = r.invoices[0];
    if (!inv || inv.status === 'E_KONFIRMUAR') throw new ConflictException({ message: 'Pagesa është konfirmuar tashmë' });
    if (r.citizen.idStatus !== 'E_VERIFIKUAR')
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
    const deadlineAt = deadlineFrom(now, r.serviceType, r.priority as Priority, onlySchool(form), holidaySet(holidays), cfg);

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
        await this.transition(tx, r, ['PRET_PAGESEN', 'NE_VERIFIKIM'], 'NE_KERKIM', staff, {
          message: `Pagesa u konfirmua. Afati i përgjigjes: ${this.dateText(deadlineAt)}.`,
          data: { paymentConfirmedAt: now, deadlineAt },
        });
        await this.audit(tx, staff, 'PAYMENT_CONFIRMED', 'Invoice', inv.id);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw fieldError('bankTransactionNr', 'Ky transaksion është përdorur tashmë për një pagesë tjetër');
      throw e;
    }

    this.notify(r, `Kërkesa ${r.code}: pagesa u konfirmua`, [
      `Pagesa për kërkesën ${r.code} u konfirmua dhe kërkesa kaloi në kërkim në arkiv.`,
      `Afati i përgjigjes: ${this.dateText(deadlineAt)}. Përgjigjen do ta gjeni në llogarinë tuaj.`,
    ]);
    return this.get(id);
  }

  /** Mandati nuk lexohet ose nuk përputhet: qytetari ngarkon një tjetër */
  async rejectSlip(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    const inv = r.invoices[0];
    if (!inv?.paymentSlipId || inv.status !== 'MANDAT_I_NGARKUAR')
      throw new ConflictException({ message: 'Nuk ka mandat në pritje për këtë kërkesë' });
    await this.prisma.$transaction(async (tx) => {
      await tx.invoice.update({ where: { id: inv.id }, data: { status: 'E_REFUZUAR', rejectionNote: message } });
      await this.transition(tx, r, ['NE_VERIFIKIM'], 'PRET_PAGESEN', staff, { message: `Mandati nuk u pranua: ${message}` });
      await this.audit(tx, staff, 'PAYMENT_SLIP_REJECTED', 'Invoice', inv.id);
    });
    this.notify(r, `Kërkesa ${r.code}: mandati nuk u pranua`, [
      `Mandati i pagesës për kërkesën ${r.code} nuk u pranua.`,
      `Arsyeja: ${message}`,
      'Ngarkoni një mandat tjetër nga llogaria juaj.',
    ]);
    return this.get(id);
  }

  /** Mungon diçka: qytetari e plotëson dhe e ridërgon pa paguar sërish */
  async returnForCompletion(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRET_PAGESEN', 'NE_VERIFIKIM', 'NE_KERKIM'], 'PER_PLOTESIM', staff, { message });
      await this.audit(tx, staff, 'REQUEST_RETURNED', 'Request', r.id);
    });
    this.notify(r, `Kërkesa ${r.code}: duhet plotësuar`, [
      `Kërkesa ${r.code} ju është kthyer për plotësim.`,
      message,
      'Hapni kërkesën në llogarinë tuaj, bëni ndryshimet dhe dërgojeni përsëri. Nuk paguani sërish.',
    ]);
    return this.get(id);
  }

  async reject(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM'], 'REFUZUAR', staff, {
        message,
        data: { rejectionReason: message, completedAt: new Date() },
      });
      await this.audit(tx, staff, 'REQUEST_REJECTED', 'Request', r.id);
    });
    this.notify(r, `Kërkesa ${r.code} u refuzua`, [`Kërkesa ${r.code} u refuzua.`, `Arsyeja: ${message}`]);
    return this.get(id);
  }

  async addNote(staff: Staff, id: string, text: string) {
    await this.load(id);
    await this.prisma.requestNote.create({ data: { requestId: id, staffId: staff.id, text } });
    return this.get(id);
  }

  /* ───────────── Ndihmëse ───────────── */

  private async load(id: string): Promise<Detail> {
    const r = await this.prisma.request.findFirst({ where: { id, status: { not: 'DRAFT' } }, include: DETAIL_INCLUDE });
    if (!r) throw new NotFoundException({ message: 'Kërkesa nuk u gjet' });
    return r;
  }

  /** Ndryshon statusin vetëm nëse kërkesa është ende në një nga statuset e pritura (dy punonjës njëkohësisht) */
  private async transition(
    tx: Prisma.TransactionClient,
    r: Detail,
    from: RequestStatus[],
    to: RequestStatus,
    staff: Staff,
    opts: { message: string; data?: Prisma.RequestUpdateManyMutationInput },
  ) {
    if (!from.includes(r.status))
      throw new ConflictException({
        message: `Ky veprim nuk lejohet kur kërkesa është "${requestStatusLabels[r.status]}"`,
      });
    const moved = await tx.request.updateMany({ where: { id: r.id, status: r.status }, data: { status: to, ...opts.data } });
    if (moved.count !== 1) throw new ConflictException({ message: 'Kërkesa u ndryshua nga dikush tjetër. Rifreskoni faqen.' });
    await tx.statusHistory.create({
      data: {
        requestId: r.id,
        fromStatus: r.status,
        toStatus: to,
        messageToCitizen: opts.message,
        changedById: staff.id,
        changedByActor: 'PUNONJES',
      },
    });
  }

  private audit(tx: Prisma.TransactionClient, staff: Staff, action: string, entityType: string, entityId: string) {
    return tx.auditLog.create({ data: { actorType: 'PUNONJES', actorId: staff.id, action, entityType, entityId } });
  }

  private notify(r: Detail, subject: string, paragraphs: string[]) {
    this.mail.notify(r.citizen.email, r.citizen.firstName, subject, paragraphs, {
      url: `${env.PORTAL_URL}/kerkesa/${r.id}`,
      label: 'Hapni kërkesën',
    });
  }

  private dateText(d: Date) {
    // en-GB jep ditë/muaj/vit; ora sipas Tiranës
    return d.toLocaleDateString('en-GB', { timeZone: 'Europe/Tirane' }).replace(/\//g, '.');
  }
}
