import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, CheckCircle2, ExternalLink, FileText, IdCard, Undo2, XCircle, Zap } from 'lucide-react';
import {
  biographicObjectRows,
  biographicRelations,
  confirmPaymentSchema,
  formatLek,
  invoiceStatusLabels,
  requestDocLabels,
  requestStatusLabels,
  type ConfirmPaymentInput,
  type StaffDocument,
  type StaffRequestDetail,
} from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { Textarea } from '../../components/choice';
import { ApiError, queryClient } from '../../lib/api';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';
import { StatusBadge } from '../request/request-page';
import { formatDate, formatDateTime } from '../request/format';

const docLabel = (d: StaffDocument) =>
  d.type === 'MANDAT_PAGESE' ? 'Mandati i pagesës' : d.type in requestDocLabels ? requestDocLabels[d.type as keyof typeof requestDocLabels] : d.type;

function DocLink({ doc, children }: { doc: StaffDocument; children?: ReactNode }) {
  return (
    <a href={staffApi.documentUrl(doc.id)} target="_blank" rel="noreferrer" className="doc-link">
      <FileText size={15} aria-hidden />
      <span className="doc-link__name">{children ?? doc.originalName}</span>
      <ExternalLink size={13} aria-hidden className="doc-link__ext" />
    </a>
  );
}

/** Foto nga serveri; kur skedari mungon shfaqet një shënim, jo ikona e thyer */
export function SafeImg({ src, alt }: { src: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="img-missing">Fotoja nuk u hap</span>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} />;
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts facts--tight">
      {rows.map(([k, v]) => (
        <div className="facts__row" key={k}>
          <dt>{k}</dt>
          <dd>{v || <span className="muted">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ───────────── Veprimet ───────────── */

type Mode = 'confirm' | 'reject-slip' | 'return' | 'reject';

const messageCopy: Record<Exclude<Mode, 'confirm'>, { title: string; hint: string; button: string; placeholder: string }> = {
  'reject-slip': {
    title: 'Refuzo mandatin',
    hint: 'Qytetari njoftohet me email dhe ngarkon një mandat tjetër.',
    button: 'Refuzo mandatin',
    placeholder: 'P.sh. Mandati nuk lexohet. Ngarkoni një foto më të qartë ku duket numri i transaksionit.',
  },
  return: {
    title: 'Kthe për plotësim',
    hint: 'Qytetari e plotëson kërkesën dhe e dërgon përsëri pa paguar sërish.',
    button: 'Kthe për plotësim',
    placeholder: 'P.sh. Certifikata familjare nuk tregon lidhjen me gjyshin. Ngarkoni certifikatën e lindjes së prindit.',
  },
  reject: {
    title: 'Refuzo kërkesën',
    hint: 'Kërkesa mbyllet. Përdoreni vetëm kur kërkesa nuk mund të plotësohet.',
    button: 'Refuzo kërkesën',
    placeholder: 'Arsyeja e refuzimit, siç do ta lexojë qytetari.',
  },
};

function MessageForm({ mode, detail, onDone, onCancel }: { mode: Exclude<Mode, 'confirm'>; detail: StaffRequestDetail; onDone: (d: StaffRequestDetail) => void; onCancel: () => void }) {
  const copy = messageCopy[mode];
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () =>
      mode === 'reject-slip'
        ? staffApi.rejectSlip(detail.id, text)
        : mode === 'return'
          ? staffApi.returnRequest(detail.id, text)
          : staffApi.reject(detail.id, text),
    onSuccess: onDone,
    onError: (e) => setError(e instanceof ApiError ? (e.fieldErrors.message ?? e.message) : errorText(e)),
  });

  return (
    <form
      className="action-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim().length < 10) return setError('Shkruani shpjegimin për qytetarin (të paktën 10 karaktere)');
        setError(null);
        m.mutate();
      }}
      noValidate
    >
      <h3 className="action-form__title">{copy.title}</h3>
      <Field label="Mesazhi për qytetarin" hint={copy.hint} error={error ?? undefined}>
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            rows={4}
            value={text}
            placeholder={copy.placeholder}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        )}
      </Field>
      <div className="action-form__buttons">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Anulo
        </Button>
        <Button type="submit" size="sm" loading={m.isPending} className={mode === 'reject' ? 'btn--danger' : undefined}>
          {copy.button}
        </Button>
      </div>
    </form>
  );
}

function ConfirmPaymentForm({ detail, onDone, onCancel }: { detail: StaffRequestDetail; onDone: (d: StaffRequestDetail) => void; onCancel: () => void }) {
  const inv = detail.invoice!;
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<ConfirmPaymentInput>({
    resolver: zodResolver(confirmPaymentSchema),
    defaultValues: { bankName: '', bankTransactionNr: '', payerName: detail.citizen.name, paidAmountLek: inv.amountLek },
  });

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      onDone(await staffApi.confirmPayment(detail.id, data));
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length)
        for (const [k, v] of Object.entries(e.fieldErrors)) setFieldError(k as keyof ConfirmPaymentInput, { message: v });
      else setError(errorText(e));
    }
  });

  return (
    <form className="action-form" onSubmit={onSubmit} noValidate>
      <h3 className="action-form__title">Konfirmo pagesën</h3>
      <p className="muted" style={{ fontSize: 13.5 }}>
        Plotësoni të dhënat siç janë në mandat. Afati i përgjigjes fillon nga sot.
      </p>
      {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
      <Field label="Banka" error={errors.bankName?.message}>
        {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} autoFocus {...register('bankName')} />}
      </Field>
      <Field label="Nr. i transaksionit" error={errors.bankTransactionNr?.message}>
        {({ id, describedBy, invalid }) => <Input id={id} mono aria-describedby={describedBy} invalid={invalid} {...register('bankTransactionNr')} />}
      </Field>
      <Field label="Paguesi" error={errors.payerName?.message}>
        {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('payerName')} />}
      </Field>
      <Field label="Shuma e paguar" hint={`Tarifa: ${formatLek(inv.amountLek)}`} error={errors.paidAmountLek?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} inputMode="numeric" mono aria-describedby={describedBy} invalid={invalid} trailing={<span className="control__suffix">lekë</span>} {...register('paidAmountLek')} />
        )}
      </Field>
      <div className="action-form__buttons">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Anulo
        </Button>
        <Button type="submit" size="sm" loading={isSubmitting}>
          Konfirmo pagesën
        </Button>
      </div>
    </form>
  );
}

function Actions({ detail, canAct }: { detail: StaffRequestDetail; canAct: boolean }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const s = detail.status;
  const inv = detail.invoice;
  const idOk = detail.citizen.idStatus === 'E_VERIFIKUAR';

  const can = {
    confirm: (s === 'NE_VERIFIKIM' || s === 'PRET_PAGESEN') && !!inv && inv.status !== 'E_KONFIRMUAR' && idOk,
    rejectSlip: s === 'NE_VERIFIKIM' && inv?.status === 'MANDAT_I_NGARKUAR',
    return: ['PRET_PAGESEN', 'NE_VERIFIKIM', 'NE_KERKIM'].includes(s),
    reject: ['PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM'].includes(s),
  };
  if (!canAct || !Object.values(can).some(Boolean)) return null;

  const finish = (label: string) => (d: StaffRequestDetail) => {
    queryClient.setQueryData(['staff-request', d.id], d);
    queryClient.invalidateQueries({ queryKey: ['staff-queue'] });
    setMode(null);
    setDone(label);
  };

  return (
    <section className="panel">
      <div className="panel__body">
        <h2 className="panel__title" style={{ fontSize: 16 }}>
          Veprimet
        </h2>
        {done && !mode && (
          <div style={{ marginTop: 12 }}>
            <Alert tone="ok" icon={<CheckCircle2 size={18} />} title={done} />
          </div>
        )}
        {s === 'NE_VERIFIKIM' && !idOk && (
          <div style={{ marginTop: 12 }}>
            <Alert tone="warn" icon={<IdCard size={18} />} title="Karta e identitetit nuk është verifikuar">
              Pagesa konfirmohet pasi të verifikohet karta te <Link to="/staf/karta">Kartat e identitetit</Link>.
            </Alert>
          </div>
        )}
        {mode === 'confirm' ? (
          <ConfirmPaymentForm detail={detail} onDone={finish('Pagesa u konfirmua. Kërkesa kaloi në kërkim.')} onCancel={() => setMode(null)} />
        ) : mode ? (
          <MessageForm
            mode={mode}
            detail={detail}
            onDone={finish(
              mode === 'reject-slip' ? 'Mandati u refuzua. Qytetari u njoftua.' : mode === 'return' ? 'Kërkesa u kthye për plotësim.' : 'Kërkesa u refuzua.',
            )}
            onCancel={() => setMode(null)}
          />
        ) : (
          <div className="action-list">
            {can.confirm && (
              <Button size="sm" onClick={() => setMode('confirm')}>
                <CheckCircle2 size={16} aria-hidden /> Konfirmo pagesën
              </Button>
            )}
            {can.rejectSlip && (
              <Button size="sm" variant="secondary" onClick={() => setMode('reject-slip')}>
                <XCircle size={16} aria-hidden /> Refuzo mandatin
              </Button>
            )}
            {can.return && (
              <Button size="sm" variant="secondary" onClick={() => setMode('return')}>
                <Undo2 size={16} aria-hidden /> Kthe për plotësim
              </Button>
            )}
            {can.reject && (
              <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setMode('reject')}>
                Refuzo kërkesën
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Notes({ detail }: { detail: StaffRequestDetail }) {
  const [text, setText] = useState('');
  const m = useMutation({
    mutationFn: () => staffApi.addNote(detail.id, text),
    onSuccess: (d) => {
      queryClient.setQueryData(['staff-request', d.id], d);
      setText('');
    },
  });
  return (
    <section className="panel">
      <div className="panel__body">
        <h2 className="panel__title" style={{ fontSize: 16 }}>
          Shënime të brendshme
        </h2>
        <p className="muted" style={{ fontSize: 13 }}>
          Nuk i shfaqen qytetarit.
        </p>
        {detail.notes.length > 0 && (
          <ul className="notes">
            {detail.notes.map((n) => (
              <li key={n.id}>
                <p>{n.text}</p>
                <small>
                  {n.author} · {formatDateTime(n.createdAt)}
                </small>
              </li>
            ))}
          </ul>
        )}
        <form
          className="notes__form"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length >= 2) m.mutate();
          }}
        >
          <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Shkruani një shënim" aria-label="Shënim i ri" />
          {m.error && <p className="field__error">{errorText(m.error)}</p>}
          <Button type="submit" size="sm" variant="secondary" loading={m.isPending} disabled={text.trim().length < 2}>
            Shto shënimin
          </Button>
        </form>
      </div>
    </section>
  );
}

/* ───────────── Faqja ───────────── */

export function StaffRequestPage() {
  const { id = '' } = useParams();
  const { data: me } = useStaffMe();
  const q = useQuery({ queryKey: ['staff-request', id], queryFn: () => staffApi.get(id), staleTime: 0 });

  if (q.isLoading) return <div className="staff-page" aria-busy="true" />;
  if (q.error || !q.data)
    return (
      <div className="staff-page">
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(q.error)}>
          <Link to="/staf">Kthehuni te kërkesat</Link>
        </Alert>
      </div>
    );

  const d = q.data;
  const f = d.form;
  const inv = d.invoice;
  const canAct = !!me?.roles.some((r) => r === 'ADMIN' || r === 'PRANUES');
  const self = f.relation === 'VETE_PERSONI';
  const late = d.deadlineAt && new Date(d.deadlineAt) < new Date() && d.status !== 'PERFUNDUAR' && d.status !== 'REFUZUAR';
  const slip = inv?.slip;
  const idDocs = [
    d.citizen.idFrontId && { id: d.citizen.idFrontId, label: 'Para' },
    d.citizen.idBackId && { id: d.citizen.idBackId, label: 'Mbrapa' },
  ].filter(Boolean) as { id: string; label: string }[];

  return (
    <div className="staff-page">
      <Link to="/staf" className="back">
        <ArrowLeft size={16} aria-hidden /> Kërkesat
      </Link>
      <div className="staff-page__head">
        <div>
          <p className="eyebrow">Kërkesë për të dhëna biografike</p>
          <h1 className="page__title page__title--code">
            <span className="mono">{d.code}</span> <StatusBadge status={d.status} />
            {d.priority === 'PERSHPEJTUAR' && (
              <span className="badge badge--fast">
                <Zap size={12} aria-hidden /> I përshpejtuar
              </span>
            )}
          </h1>
          <p className="page__lead">
            Dërguar më {d.submittedAt && formatDateTime(d.submittedAt)}
            {d.deadlineAt && (
              <>
                {' · '}
                <span className={late ? 'text-err' : undefined}>Afati {formatDate(d.deadlineAt)}</span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="staff-grid">
        <div className="staff-grid__main">
          {d.rejectionReason && (
            <Alert tone="error" icon={<XCircle size={18} />} title="Kërkesa u refuzua">
              {d.rejectionReason}
            </Alert>
          )}

          <section className="panel">
            <div className="panel__body">
              <h2 className="section-label" style={{ marginTop: 0 }}>
                Llogaria e qytetarit
              </h2>
              <div className="citizen">
                <Facts
                  rows={[
                    ['Emri', d.citizen.name],
                    ['Nr. personal', d.citizen.nid && <span className="mono">{d.citizen.nid}</span>],
                    ['Nr. i kartës', d.citizen.idDocumentNumber && <span className="mono">{d.citizen.idDocumentNumber}</span>],
                    ['Email', d.citizen.email],
                    ['Telefoni', d.citizen.phone],
                    [
                      'Karta',
                      d.citizen.idStatus === 'E_VERIFIKUAR' ? (
                        <span className="text-ok">Verifikuar{d.citizen.idVerifiedAt && ` më ${formatDate(d.citizen.idVerifiedAt)}`}</span>
                      ) : (
                        <span className="text-warn">Pa verifikuar</span>
                      ),
                    ],
                  ]}
                />
                {idDocs.length > 0 && (
                  <div className="id-thumbs">
                    {idDocs.map((x) => (
                      <a key={x.id} href={staffApi.documentUrl(x.id)} target="_blank" rel="noreferrer" className="id-thumb">
                        <SafeImg src={staffApi.documentUrl(x.id)} alt={`Karta e identitetit, ${x.label.toLowerCase()}`} />
                        <span>{x.label}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <h2 className="section-label">Kërkuesi dhe personi</h2>
              <Facts
                rows={[
                  [
                    f.applicantRole === 'I_AUTORIZUAR' ? 'Kërkuesi (me prokurë)' : 'Kërkuesi',
                    `${f.applicantFirstName} ${f.applicantFatherName} ${f.applicantLastName}`,
                  ],
                  ['Telefoni', f.applicantPhone],
                  ['Adresa', f.applicantAddress],
                  ['Lidhja', biographicRelations.find((r) => r.value === f.relation)?.label ?? ''],
                  ...(!self ? ([['Personi', `${f.subjectFirstName} ${f.subjectFatherName} ${f.subjectLastName}`]] as [string, string][]) : []),
                  ...(f.hasNameChange ? ([['Ndryshim emri', 'Po']] as [string, string][]) : []),
                  ['Vendi', [f.cityOrVillage, f.county].filter(Boolean).join(', ')],
                ]}
              />

              <h2 className="section-label">Të dhënat që kërkohen</h2>
              <Facts rows={biographicObjectRows(f, true)} />

              <h2 className="section-label">Dokumentet</h2>
              {d.documents.length ? (
                <ul className="doc-list">
                  {d.documents.map((doc) => (
                    <li key={doc.id}>
                      <span className="doc-list__type">{docLabel(doc)}</span>
                      <DocLink doc={doc} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Pa dokumente.</p>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel__body">
              <h2 className="section-label" style={{ marginTop: 0 }}>
                Historia
              </h2>
              <ol className="timeline">
                {d.history.map((h) => (
                  <li key={h.id}>
                    <div className="timeline__head">
                      <strong>{requestStatusLabels[h.toStatus]}</strong>
                      <span>
                        {h.actor} · {formatDateTime(h.createdAt)}
                      </span>
                    </div>
                    {h.message && <p>{h.message}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>

        <aside className="staff-grid__side">
          {inv && (
            <section className="panel">
              <div className="panel__body">
                <h2 className="panel__title" style={{ fontSize: 16 }}>
                  Pagesa
                </h2>
                <dl className="facts">
                  <dt>Tarifa</dt>
                  <dd>{formatLek(inv.amountLek)}</dd>
                  <dt>Kodi</dt>
                  <dd className="mono">{inv.referenceCode}</dd>
                  <dt>Statusi</dt>
                  <dd>{invoiceStatusLabels[inv.status]}</dd>
                  {inv.status === 'E_KONFIRMUAR' && (
                    <>
                      <dt>Banka</dt>
                      <dd>{inv.bankName}</dd>
                      <dt>Transaksioni</dt>
                      <dd className="mono">{inv.bankTransactionNr}</dd>
                      <dt>Paguesi</dt>
                      <dd>{inv.payerName}</dd>
                      <dt>Paguar</dt>
                      <dd>{inv.paidAmountLek != null && formatLek(inv.paidAmountLek)}</dd>
                      <dt>Konfirmoi</dt>
                      <dd>
                        {inv.confirmedBy}
                        {inv.confirmedAt && <small className="block muted">{formatDateTime(inv.confirmedAt)}</small>}
                      </dd>
                    </>
                  )}
                </dl>
                {inv.rejectionNote && inv.status === 'E_REFUZUAR' && (
                  <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>
                    Mandati i refuzuar: {inv.rejectionNote}
                  </p>
                )}
                {slip && (
                  <div className="slip">
                    {slip.mimeType.startsWith('image/') ? (
                      <a href={staffApi.documentUrl(slip.id)} target="_blank" rel="noreferrer" className="slip__preview">
                        <SafeImg src={staffApi.documentUrl(slip.id)} alt="Mandati i pagesës" />
                      </a>
                    ) : null}
                    <DocLink doc={slip}>Hap mandatin</DocLink>
                    {inv.slipUploadedAt && <small className="muted">Ngarkuar më {formatDateTime(inv.slipUploadedAt)}</small>}
                  </div>
                )}
              </div>
            </section>
          )}
          <Actions detail={d} canAct={canAct} />
          <Notes detail={d} />
        </aside>
      </div>
    </div>
  );
}
