import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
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
  seesOnlyOwn,
  type StaffAssignee,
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

/** Statuset ku kërkesa është në punë te një punonjës i sektorit */
const WORKING_STATUSES: RequestStatus[] = ['NE_SHQYRTIM', 'NE_MIRATIM', 'PER_PLOTESIM', 'RISHIKIM', 'PRET_FOTOKOPJET'];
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

const docDto = (d: { id: string; type: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date }): StaffDocument => ({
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

  /** Kushti i secilës menu; punonjësi i sektorit sheh vetëm kërkesat e veta te të mbyllurat */
  private tabWhere(staff: Staff, tab: QueueTab): Prisma.RequestWhereInput {
    const own = seesOnlyOwn(staffRoles(staff));
    switch (tab) {
      case 'te-gjitha':
        return { status: { not: 'DRAFT' } };
      case 'te-reja':
        // Vetëm kërkesat që Informacioni i ka verifikuar (karta dhe pagesa), ende pa punonjës
        return { status: 'PRANUAR', assignedToId: null };
      case 'verifikim':
        return { status: 'NE_VERIFIKIM' };
      case 'pret-pagesen':
        return { status: 'PRET_PAGESEN' };
      case 'te-miat':
        return { assignedToId: staff.id, status: { in: WORKING_STATUSES } };
      case 'shqyrtim':
        return { status: { in: ['NE_SHQYRTIM', 'NE_MIRATIM', 'PRET_FOTOKOPJET'] } };
      case 'plotesim':
        return { status: 'PER_PLOTESIM', ...(own && { assignedToId: staff.id }) };
      case 'perfunduar':
        return { status: 'PERFUNDUAR', ...(own && { assignedToId: staff.id }) };
      case 'refuzuar':
        return { status: 'REFUZUAR', ...(own && { statusHistory: { some: { toStatus: 'REFUZUAR', changedById: staff.id } } }) };
    }
  }

  /** Radha e një menuje; me kërkim, kërkohet në të gjitha menutë e rolit */
  async queue(staff: Staff, tabKey: string | undefined, q: string | undefined): Promise<StaffQueueResponse> {
    const tabs = queueTabsFor(staffRoles(staff)).map((t) => t.key);
    const tab = tabs.find((t) => t === tabKey) ?? tabs[0];
    const term = q?.trim().slice(0, 60);
    const scope: Prisma.RequestWhereInput = term ? { OR: tabs.map((t) => this.tabWhere(staff, t)) } : tab ? this.tabWhere(staff, tab) : { id: '' };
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
          responses: { orderBy: { version: 'desc' }, take: 1, select: { returnedAt: true, submittedAt: true } },
        },
      }),
      Promise.all(tabs.map(async (t) => [t, await this.prisma.request.count({ where: this.tabWhere(staff, t) })] as const)),
    ]);

    // Të përshpejtuarat dhe ato me afat më të afërt dalin të parat; të mbyllurat në fund
    const closed = (s: RequestStatus) => s === 'PERFUNDUAR' || s === 'REFUZUAR';
    rows.sort(
      (a, b) =>
        Number(closed(a.status)) - Number(closed(b.status)) ||
        Number(b.status === 'NE_MIRATIM') - Number(a.status === 'NE_MIRATIM') ||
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
          returned: r.status === 'NE_SHQYRTIM' && !!r.responses[0]?.returnedAt && !r.responses[0]?.submittedAt,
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
      citizen: staff && isAdmin(staff) ? {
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
      } : null,
      documents: r.documents.filter((d) => seesIdCard(staff) || !ID_CARD_TYPES.includes(d.type)).map(docDto),
      invoice: invoiceDto(feeInvoice(r)),
      pagesFound: r.pagesFound,
      pagesInvoice: invoiceDto(pagesInvoice(r)),
      history: r.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        message: h.messageToCitizen,
        internalNote: h.internalNote,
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
      where: { id: { in: [idv?.frontDocumentId, idv?.backDocumentId, idv?.selfieDocumentId].filter((x): x is string => !!x) } },
    });
    const front = idDocs.find((d) => d.id === idv?.frontDocumentId);
    const back = idDocs.find((d) => d.id === idv?.backDocumentId);
    const selfie = idDocs.find((d) => d.id === idv?.selfieDocumentId);
    const order = REQUEST_DOC_TYPE_KEYS as readonly string[];
    const requestDocs = r.documents.filter((d) => seesIdCard(staff) || !ID_CARD_TYPES.includes(d.type)).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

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
      ...(pagesInvoice(r)?.paymentSlip ? [{ label: 'Mandati i pagesës për përgjigjen', doc: pagesInvoice(r)!.paymentSlip! }] : []),
      ...requestDocs.map((d) => ({ label: requestDocLabels[d.type as RequestDocType] ?? d.type, doc: d })),
      ...(cover ? [{ label: 'Përgjigjja: shkresa', doc: cover }] : []),
      ...materials.map((d, i) => ({ label: `Përgjigjja: materiali ${i + 1}${materials.length > 1 ? ` nga ${materials.length}` : ''}`, doc: d })),
    ];
    const attachments: DossierAttachment[] = [];
    for (const src of sources) {
      const data = await this.storage.get(src.doc.storageKey).catch(() => null);
      // Skedari që mungon shfaqet në listë si "nuk u bashkua"
      attachments.push({ label: src.label, mimeType: data ? src.doc.mimeType : 'missing', data: data ?? Buffer.alloc(0) });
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
    if (!inv || inv.status === 'E_KONFIRMUAR') throw new ConflictException({ message: 'Pagesa është konfirmuar tashmë' });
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
        await this.transition(tx, r, ['PRET_PAGESEN', 'NE_VERIFIKIM'], 'PRANUAR', staff, {
          message: 'Pagesa u konfirmua. Kërkesa u pranua dhe i kaloi sektorit përkatës për shqyrtim.',
          data: { paymentConfirmedAt: now, deadlineAt },
        });
        await this.audit(tx, staff, 'PAYMENT_CONFIRMED', r, { faturë: inv.referenceCode, afati: this.dateText(deadlineAt) });
        await notifyStaff(tx, await staffIdsWithRoles(tx, ['PERGJEGJES']), r.id, `Kërkesa ${r.code} u pranua (pagesa u konfirmua). Caktoni punonjësin që do ta shqyrtojë.`, staff.id);
        await notifyStaff(tx, await this.sectorWorkerIds(tx), r.id, `Kërkesë e re me pagesë të verifikuar: ${r.code}. Mund ta merrni në shqyrtim.`, staff.id);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw fieldError('bankTransactionNr', 'Ky transaksion është përdorur tashmë për një pagesë tjetër');
      throw e;
    }

    this.notify(r, `Kërkesa ${r.code}: pagesa u konfirmua`, [
      `Pagesa për kërkesën ${r.code} u konfirmua dhe kërkesa juaj u pranua.`,
      'Kërkesa do të shqyrtohet nga punonjësit e Sektorit të Shërbimit ndaj Qytetarëve. Për materiale apo informacione të tjera do t’ju kthejnë përgjigje punonjësit e sektorit.',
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
      await this.transition(tx, r, ['NE_VERIFIKIM'], 'PRET_PAGESEN', staff, { message: `Mandati nuk u pranua: ${message}` });
      await this.audit(tx, staff, 'PAYMENT_SLIP_REJECTED', r, { arsyeja: message });
    });
    this.notify(r, `Kërkesa ${r.code}: mandati nuk u pranua`, [
      `Mandati i pagesës për kërkesën ${r.code} nuk u pranua.`,
      `Arsyeja: ${message}`,
      'Ngarkoni një mandat tjetër nga llogaria juaj.',
    ]);
    return this.get(id, staff);
  }

  /* ───────────── Sektori i shërbimit ndaj qytetarëve ───────────── */

  /** Punonjësi i sektorit e merr kërkesën përsipër */
  async take(staff: Staff, id: string) {
    const r = await this.load(id);
    if (r.assignedTo && r.assignedToId !== staff.id)
      throw new ConflictException({ message: `Kërkesën e ka marrë në shqyrtim ${staffName(r.assignedTo)}` });
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR'], 'NE_SHQYRTIM', staff, {
        message: null,
        internalNote: `Mori në shqyrtim: ${staffName(staff)}`,
        data: { assignedToId: staff.id },
      });
      await this.audit(tx, staff, 'REQUEST_TAKEN', r);
      // Përgjegjësi dhe kolegët e sektorit e dinë kush e ka marrë
      const others = [...(await staffIdsWithRoles(tx, ['PERGJEGJES'])), ...(await this.sectorWorkerIds(tx))];
      await notifyStaff(tx, others, r.id, `${staffName(staff)} e mori në shqyrtim kërkesën ${r.code}.`, staff.id);
    });
    return this.get(id, staff);
  }

  /** E kthen në radhën e sektorit, që ta marrë një punonjës tjetër */
  async release(staff: Staff, id: string) {
    const r = await this.load(id);
    this.assertAssignee(staff, r);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['NE_SHQYRTIM'], 'PRANUAR', staff, {
        message: null,
        internalNote: `U lirua nga ${r.assignedTo ? staffName(r.assignedTo) : 'punonjësi'} dhe u kthye në radhën e sektorit`,
        data: { assignedToId: null },
      });
      await this.audit(tx, staff, 'REQUEST_RELEASED', r);
      await notifyStaff(tx, await staffIdsWithRoles(tx, ['PERGJEGJES']), r.id, `Kërkesa ${r.code} u kthye në radhë nga ${staffName(staff)}. Caktoni një punonjës tjetër.`, staff.id);
      await notifyStaff(tx, await this.sectorWorkerIds(tx), r.id, `Kërkesa ${r.code} u kthye në radhën e sektorit. Mund ta merrni në shqyrtim.`, staff.id);
    });
    return this.get(id, staff);
  }

  /** Mungojnë materiale: qytetari i plotëson dhe e ridërgon pa paguar sërish; kërkesa kthehet te i njëjti punonjës */
  async returnForCompletion(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    if (r.status === 'NE_SHQYRTIM') this.assertAssignee(staff, r);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR', 'NE_SHQYRTIM'], 'PER_PLOTESIM', staff, {
        message,
        data: { assignedToId: r.assignedToId ?? staff.id },
      });
      await this.audit(tx, staff, 'REQUEST_RETURNED', r, { mesazhi: message });
      await notifyStaff(tx, await staffIdsWithRoles(tx, ['PERGJEGJES']), r.id, `Kërkesa ${r.code} iu kthye qytetarit për plotësim dokumentesh nga ${staffName(staff)}.`, staff.id);
    });
    this.notify(r, `Kërkesa ${r.code}: nevojiten materiale shtesë`, [
      `Punonjësi i Sektorit të Shërbimit ndaj Qytetarëve e shqyrtoi kërkesën ${r.code} dhe kërkon:`,
      message,
      'Hapni kërkesën në llogarinë tuaj, shtoni materialet ose bëni ndryshimet dhe dërgojeni përsëri. Nuk paguani sërish.',
    ]);
    return this.get(id, staff);
  }

  /* ───────────── Caktimi nga përgjegjësi ───────────── */

  /** Punonjësit e sektorit, me numrin e kërkesave që kanë në punë */
  async assignees(): Promise<StaffAssignee[]> {
    const all = await this.prisma.staff.findMany({ where: { active: true }, orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }] });
    const sector = all.filter((s) => staffRoles(s).includes('SEKTORI'));
    const open = await this.prisma.request.groupBy({
      by: ['assignedToId'],
      where: { assignedToId: { in: sector.map((s) => s.id) }, status: { in: WORKING_STATUSES } },
      _count: true,
    });
    const count = new Map(open.map((o) => [o.assignedToId, o._count]));
    return sector.map((s) => ({ id: s.id, name: staffName(s), open: count.get(s.id) ?? 0 }));
  }

  /** Përgjegjësi ia kalon kërkesën një punonjësi të sektorit (ose ia rikalon një tjetri) */
  async assign(staff: Staff, id: string, staffId: string) {
    const r = await this.load(id);
    const target = await this.prisma.staff.findUnique({ where: { id: staffId } });
    if (!target?.active || !staffRoles(target).includes('SEKTORI'))
      throw new BadRequestException({ message: 'Zgjidhni një punonjës aktiv të sektorit' });
    if (r.assignedToId === target.id) throw new ConflictException({ message: `Kërkesa është tashmë te ${staffName(target)}` });
    const previous = r.assignedToId;
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRANUAR', 'NE_SHQYRTIM'], 'NE_SHQYRTIM', staff, {
        message: null,
        internalNote: `${staffName(staff)} ia caktoi kërkesën ${staffName(target)}`,
        data: { assignedToId: target.id },
      });
      await this.audit(tx, staff, 'REQUEST_ASSIGNED', r, { punonjësi: staffName(target) });
      await notifyStaff(tx, [target.id], r.id, `${staffName(staff)} ju caktoi kërkesën ${r.code} për shqyrtim.`, staff.id);
      if (previous) await notifyStaff(tx, [previous], r.id, `Kërkesa ${r.code} iu kalua ${staffName(target)}.`, staff.id);
    });
    this.mail.notify(target.email, target.firstName, `Kërkesa ${r.code} ju është caktuar`, [`${staffName(staff)} ju caktoi kërkesën ${r.code} për shqyrtim.`], {
      url: `${env.PORTAL_URL}/staf/kerkesa/${r.id}`,
      label: 'Hapni kërkesën',
    });
    return this.get(id, staff);
  }

  /** Shkresa (PDF e vulosur jashtë sistemit) ose një material përgjigjeje */
  async addResponseFile(staff: Staff, id: string, type: ResponseFileType, file?: Express.Multer.File) {
    const r = await this.load(id);
    this.assertWorking(staff, r);
    this.assertPagesSettled(r);
    if (!file) throw new BadRequestException({ message: 'Zgjidhni një skedar' });
    if (file.size > RESPONSE_FILE_MAX_BYTES)
      throw new BadRequestException({ message: `Skedari është më i madh se ${RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB` });
    const mimeType = sniffMime(file.buffer);
    if (type === 'SHKRESE_PERCJELLESE' && mimeType !== 'application/pdf')
      throw new BadRequestException({ message: 'Shkresa ngarkohet si PDF, e vulosur elektronikisht' });
    if (!mimeType) throw new BadRequestException({ message: 'Pranohen vetëm skedarë PDF, JPG ose PNG' });

    const current = r.responses[0];
    const response =
      current && !current.publishedAt
        ? current
        : await this.prisma.response.create({ data: { requestId: r.id, version: (current?.version ?? 0) + 1, preparedById: staff.id } });
    const existing = current && !current.publishedAt ? current.files : [];
    if (type === 'MATERIAL_PERGJIGJE' && existing.filter((f) => f.type === type).length >= RESPONSE_MATERIALS_MAX)
      throw new BadRequestException({ message: `Deri në ${RESPONSE_MATERIALS_MAX} materiale për një përgjigje` });

    const { storageKey, sha256 } = await this.storage.put('pergjigje', file.buffer);
    const replaced = type === 'SHKRESE_PERCJELLESE' ? existing.filter((f) => f.type === type) : [];
    await this.prisma.$transaction(async (tx) => {
      // Një shkresë për përgjigje: e reja zëvendëson të vjetrën
      if (replaced.length)
        await tx.document.updateMany({ where: { id: { in: replaced.map((f) => f.id) } }, data: { deletedAt: new Date() } });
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
      await this.audit(tx, staff, 'RESPONSE_FILE_UPLOADED', r, { lloji: responseFileLabels[type], skedari: uploadName(file, 'pergjigje') });
    });
    return this.get(id, staff);
  }

  async removeResponseFile(staff: Staff, id: string, docId: string) {
    const r = await this.load(id);
    this.assertWorking(staff, r);
    const doc = r.responses[0]?.files.find((f) => f.id === docId);
    if (!doc || r.responses[0]?.publishedAt) throw new NotFoundException({ message: 'Skedari nuk u gjet' });
    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({ where: { id: doc.id }, data: { deletedAt: new Date() } });
      await this.audit(tx, staff, 'RESPONSE_FILE_REMOVED', r, { lloji: responseFileLabels[doc.type as ResponseFileType], skedari: doc.originalName });
    });
    return this.get(id, staff);
  }

  /** Përgjigjja gati: kalon te përgjegjësi i Sektorit për miratim */
  async submitResponse(staff: Staff, id: string) {
    const r = await this.load(id);
    this.assertWorking(staff, r);
    this.assertPagesSettled(r);
    const response = r.responses[0];
    if (!response || response.publishedAt || !response.files.some((f) => f.type === 'SHKRESE_PERCJELLESE'))
      throw new BadRequestException({ message: 'Ngarkoni shkresën e vulosur para se ta dërgoni për miratim' });

    const heads = await this.staffWithRole('PERGJEGJES');
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['NE_SHQYRTIM'], 'NE_MIRATIM', staff, {
        message: null,
        internalNote: `Përgjigjja u dërgua për miratim (${response.files.length} skedarë)`,
      });
      await tx.response.update({ where: { id: response.id }, data: { submittedAt: new Date(), preparedById: staff.id } });
      await notifyStaff(tx, heads.map((h) => h.id), r.id, `Përgjigjja për kërkesën ${r.code} pret miratimin tuaj (përgatitur nga ${staffName(staff)}).`, staff.id);
      await this.audit(tx, staff, 'RESPONSE_SUBMITTED', r);
    });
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
    this.assertAssignee(staff, r);
    if (r.status !== 'NE_SHQYRTIM' && r.status !== 'PRET_FOTOKOPJET')
      throw new ConflictException({ message: `Ky veprim nuk lejohet kur kërkesa është "${requestStatusLabels[r.status]}"` });
    const inv = pagesInvoice(r);
    if (inv?.status === 'E_KONFIRMUAR') throw new ConflictException({ message: 'Pagesa për përgjigjen është konfirmuar tashmë' });
    if (inv?.status === 'MANDAT_I_NGARKUAR')
      throw new ConflictException({ message: 'Qytetari ka ngarkuar mandatin. Verifikojeni para se të ndryshoni numrin e fletëve.' });
    if (!r.code) throw new ConflictException({ message: 'Kërkesa nuk ka kod' });

    if (pages === 0) {
      await this.prisma.$transaction(async (tx) => {
        if (inv) await tx.invoice.delete({ where: { id: inv.id } });
        if (r.status === 'PRET_FOTOKOPJET')
          await this.transition(tx, r, ['PRET_FOTOKOPJET'], 'NE_SHQYRTIM', staff, {
            message: inv ? 'Fatura për përgjigjen u anulua: nuk ka fletë për t’u paguar.' : null,
            internalNote: 'Pa fletë për t’u paguar',
            data: { pagesFound: 0 },
          });
        else await tx.request.update({ where: { id: r.id }, data: { pagesFound: 0 } });
        await this.audit(tx, staff, 'PAGES_SET', r, { fletë: '0' });
      });
      if (inv)
        this.notify(r, `Kërkesa ${r.code}: fatura për përgjigjen u anulua`, [
          `Fatura ${inv.referenceCode} për përgjigjen e kërkesës ${r.code} u anulua.`,
          'Nuk keni për të paguar fletë. Përgjigjja do t’ju dërgohet pasi të miratohet.',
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
            data: { pages, amountLek, status: 'E_PAPAGUAR', issuedAt: now, rejectionNote: null, paymentSlipId: null, slipUploadedAt: null },
          })
        : await tx.invoice.create({
            data: { requestId: r.id, type: 'FOTOKOPJE', referenceCode: pagesReference(r.code!), pages, amountLek, issuedAt: now },
          });
      const message = `Përgjigjja është gati. Paguani ${formatLek(amountLek)} për ${pages} fletë sipas faturës ${saved.referenceCode} dhe ngarkoni mandatin.`;
      if (r.status === 'NE_SHQYRTIM')
        await this.transition(tx, r, ['NE_SHQYRTIM'], 'PRET_FOTOKOPJET', staff, {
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
      await this.audit(tx, staff, 'PAGES_INVOICE_ISSUED', r, { fletë: String(pages), shuma: formatLek(amountLek), faturë: saved.referenceCode });
      return saved;
    });

    // Email-i me faturën bashkëngjitur; nëse PDF-ja nuk krijohet (pa llogari bankare), qytetari e gjen në llogari
    const pdf = await renderPagesInvoice(r, invoice, 'sq').catch(() => null);
    const attachments: MailAttachment[] = pdf
      ? [{ filename: pagesFileName(invoice.referenceCode, 'sq'), content: pdf, contentType: 'application/pdf' }]
      : [];
    this.notify(
      r,
      reissue ? `Kërkesa ${r.code}: fatura e përditësuar për përgjigjen` : `Kërkesa ${r.code}: përgjigjja juaj është gati`,
      [
        `Përgjigjja juaj për kërkesën ${r.code} është gati.`,
        `Kryeni pagesën për përgjigjen e marrë sipas faturës bashkëngjitur, të cilën mund ta gjeni edhe në profilin tuaj: ${pages} fletë × ${formatLek(price)} = ${formatLek(amountLek)}.`,
        `Në përshkrimin e pagesës shkruani kodin ${invoice.referenceCode}. Pas pagesës, ngarkoni mandatin te kërkesa në llogarinë tuaj. Përgjigjja ju dërgohet pasi punonjësi të konfirmojë pagesën.`,
      ],
      attachments,
    );
    return this.get(id, staff);
  }

  /** Mandati i fletëve në rregull: hapet ngarkimi i shkresës dhe i materialeve */
  async confirmPagesPayment(staff: Staff, id: string, input: z.output<typeof confirmPaymentSchema>) {
    const r = await this.load(id);
    this.assertPagesHandler(staff, r);
    const inv = pagesInvoice(r);
    if (!inv || r.status !== 'PRET_FOTOKOPJET') throw new ConflictException({ message: 'Nuk ka pagesë për përgjigjen në pritje për këtë kërkesë' });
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
        await this.transition(tx, r, ['PRET_FOTOKOPJET'], 'NE_SHQYRTIM', staff, {
          message: 'Pagesa për përgjigjen u konfirmua. Përgjigjja ju dërgohet pasi të miratohet.',
        });
        await this.audit(tx, staff, 'PAGES_PAYMENT_CONFIRMED', r, { faturë: inv.referenceCode, shuma: formatLek(inv.amountLek) });
        await notifyStaff(tx, [r.assignedToId], r.id, `Pagesa për përgjigjen e kërkesës ${r.code} u konfirmua. Mund të ngarkoni shkresën dhe përgjigjen.`, staff.id);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw fieldError('bankTransactionNr', 'Ky transaksion është përdorur tashmë për një pagesë tjetër');
      throw e;
    }
    this.notify(r, `Kërkesa ${r.code}: pagesa për përgjigjen u konfirmua`, [
      `Pagesa për përgjigjen e kërkesës ${r.code} u konfirmua.`,
      'Përgjigjja ju dërgohet në llogari pasi të miratohet nga përgjegjësi i Sektorit.',
    ]);
    return this.get(id, staff);
  }

  /** Mandati i fletëve nuk është në rregull: qytetari ngarkon një tjetër */
  async rejectPagesSlip(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    this.assertPagesHandler(staff, r);
    const inv = pagesInvoice(r);
    if (!inv?.paymentSlipId || inv.status !== 'MANDAT_I_NGARKUAR')
      throw new ConflictException({ message: 'Nuk ka mandat në pritje për këtë kërkesë' });
    await this.prisma.$transaction(async (tx) => {
      await tx.invoice.update({ where: { id: inv.id }, data: { status: 'E_REFUZUAR', rejectionNote: message } });
      await this.transition(tx, r, ['PRET_FOTOKOPJET'], 'PRET_FOTOKOPJET', staff, { message: `Mandati i pagesës për përgjigjen nuk u pranua: ${message}` });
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

  /* ───────────── Përgjegjësi i sektorit ───────────── */

  /** Miratimi: qytetari njoftohet dhe e gjen përgjigjen në llogari */
  async approveResponse(staff: Staff, id: string) {
    const r = await this.load(id);
    const response = r.responses[0];
    if (!response?.submittedAt) throw new ConflictException({ message: 'Nuk ka përgjigje në pritje të miratimit' });
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['NE_MIRATIM'], 'PERFUNDUAR', staff, {
        message: 'Përgjigjja u miratua. E gjeni në llogarinë tuaj.',
        data: { completedAt: now },
      });
      await tx.response.update({ where: { id: response.id }, data: { approvedById: staff.id, approvedAt: now, publishedAt: now } });
      await notifyStaff(tx, [response.preparedById, r.assignedToId], r.id, `Përgjigjja për kërkesën ${r.code} u miratua nga ${staffName(staff)} dhe iu dërgua qytetarit.`, staff.id);
      await this.audit(tx, staff, 'RESPONSE_APPROVED', r);
    });
    this.notify(r, `Kërkesa ${r.code}: përgjigjja është gati`, [
      `Përgjigjja për kërkesën ${r.code} është gati.`,
      'Shkresën dhe materialet e gjeni në llogarinë tuaj në Arkiva Online.',
    ]);
    return this.get(id, staff);
  }

  /** Kthimi te punonjësi me arsye; punonjësi e sheh si njoftim në panel */
  async returnResponse(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    const response = r.responses[0];
    if (!response?.submittedAt) throw new ConflictException({ message: 'Nuk ka përgjigje në pritje të miratimit' });
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['NE_MIRATIM'], 'NE_SHQYRTIM', staff, { message: null, internalNote: message });
      await tx.response.update({ where: { id: response.id }, data: { submittedAt: null, returnedAt: new Date(), returnReason: message } });
      await notifyStaff(tx, [r.assignedToId], r.id, `${staffName(staff)} e ktheu për shqyrtim kërkesën ${r.code}: ${message}`, staff.id);
      await this.audit(tx, staff, 'RESPONSE_RETURNED', r, { arsyeja: message });
    });
    return this.get(id, staff);
  }

  /** Superadmini (në çdo fazë) ose punonjësi që e ka në shqyrtim: mbyll kërkesën pa përgjigje */
  async reject(staff: Staff, id: string, message: string) {
    const r = await this.load(id);
    if (!isAdmin(staff)) {
      if (r.status !== 'NE_SHQYRTIM') throw new ConflictException({ message: 'Kërkesa refuzohet vetëm gjatë shqyrtimit' });
      this.assertAssignee(staff, r);
    }
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, r, ['PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'PRANUAR', 'NE_SHQYRTIM', 'NE_MIRATIM', 'PRET_FOTOKOPJET'], 'REFUZUAR', staff, {
        message,
        data: { rejectionReason: message, completedAt: new Date() },
      });
      await this.audit(tx, staff, 'REQUEST_REJECTED', r, { arsyeja: message });
      await notifyStaff(tx, [...(await staffIdsWithRoles(tx, ['PERGJEGJES'])), r.assignedToId], r.id, `Kërkesa ${r.code} u refuzua nga ${staffName(staff)}: ${message}`, staff.id);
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

  /** Punonjësit e sektorit pa rol drejtues (përgjegjësi njoftohet më vete) */
  private async sectorWorkerIds(tx: Prisma.TransactionClient) {
    const ids = await staffIdsWithRoles(tx, ['SEKTORI']);
    const heads = new Set(await staffIdsWithRoles(tx, ['PERGJEGJES', 'ADMIN']));
    return ids.filter((id) => !heads.has(id));
  }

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
      coverLetter: resp.files.filter((f) => f.type === 'SHKRESE_PERCJELLESE').map(file).at(-1) ?? null,
      materials: resp.files.filter((f) => f.type === 'MATERIAL_PERGJIGJE').map(file),
    };
  }

  /** Vetëm punonjësi që e ka marrë (ose superadmini) vepron mbi kërkesën në shqyrtim */
  private assertAssignee(staff: Staff, r: Detail) {
    if (r.assignedToId !== staff.id && !isAdmin(staff))
      throw new ForbiddenException({
        message: r.assignedTo ? `Kërkesa është në shqyrtim te ${staffName(r.assignedTo)}` : 'Merreni kërkesën në shqyrtim fillimisht',
      });
  }

  /** Pagesën e fletëve e verifikon punonjësi që e ka kërkesën, ose përgjegjësi/superadmini */
  private assertPagesHandler(staff: Staff, r: Detail) {
    if (staffRoles(staff).includes('PERGJEGJES')) return;
    this.assertAssignee(staff, r);
  }

  /** Shkresa dhe përgjigjja ngarkohen pasi të paguhen fletët (ose kur nuk ka fletë) */
  private assertPagesSettled(r: Detail) {
    if (r.pagesFound === 0 || pagesInvoice(r)?.status === 'E_KONFIRMUAR') return;
    throw new ConflictException({
      message: pagesInvoice(r)
        ? 'Përgjigjja ngarkohet pasi të konfirmohet pagesa për përgjigjen'
        : 'Vendosni fillimisht numrin e fletëve të përgjigjes dhe lëshoni faturën',
    });
  }

  /** Përgjigjja ndryshohet vetëm gjatë shqyrtimit, jo kur pret miratimin */
  private assertWorking(staff: Staff, r: Detail) {
    if (r.status !== 'NE_SHQYRTIM')
      throw new ConflictException({ message: `Përgjigjja nuk ndryshohet kur kërkesa është "${requestStatusLabels[r.status]}"` });
    this.assertAssignee(staff, r);
  }

  private async staffWithRole(role: string) {
    const all = await this.prisma.staff.findMany({ where: { active: true } });
    return all.filter((s) => Array.isArray(s.roles) && (s.roles as string[]).includes(role));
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
    const moved = await tx.request.updateMany({ where: { id: r.id, status: r.status }, data: { status: to, ...opts.data } });
    if (moved.count !== 1) throw new ConflictException({ message: 'Kërkesa u ndryshua nga dikush tjetër. Rifreskoni faqen.' });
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
    this.mail.notify(r.citizen.email, r.citizen.firstName, subject, paragraphs, {
      url: `${env.PORTAL_URL}/kerkesa/${r.id}`,
      label: 'Hapni kërkesën',
    }, attachments);
  }

  private dateText(d: Date) {
    // en-GB jep ditë/muaj/vit; ora sipas Tiranës
    return d.toLocaleDateString('en-GB', { timeZone: 'Europe/Tirane' }).replace(/\//g, '.');
  }
}
