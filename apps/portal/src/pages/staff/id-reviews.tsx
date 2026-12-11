import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, IdCard } from 'lucide-react';
import { approveIdSchema, type ApproveIdInput, type IdReview } from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { Textarea } from '../../components/choice';
import { ApiError, queryClient } from '../../lib/api';
import { errorText, staffApi } from '../../lib/staff-api';
import { formatDate, formatDateTime } from '../request/format';
import { SafeImg } from './request-detail';

const fieldNames: Record<string, string> = {
  documentNumber: 'Nr. i kartës',
  nid: 'Nr. personal',
  firstName: 'Emri',
  lastName: 'Mbiemri',
  expired: 'Karta ka skaduar',
  nidTaken: 'Nr. personal është në një llogari tjetër',
  checkDigits: 'Shifrat e kontrollit',
};

function Compare({ label, typed, mrz, exact = true }: { label: string; typed: string | null; mrz: string | null; exact?: boolean }) {
  const differs = exact && !!typed && !!mrz && typed.toUpperCase() !== mrz.toUpperCase();
  return (
    <tr data-differs={differs || undefined}>
      <th scope="row">{label}</th>
      <td className="mono">{typed || '—'}</td>
      <td className="mono">{mrz || <span className="muted">nuk u lexua</span>}</td>
    </tr>
  );
}

function ReviewCard({ review: r, onDone }: { review: IdReview; onDone: (msg: string) => void }) {
  const [mode, setMode] = useState<'approve' | 'reject' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [messageError, setMessageError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<ApproveIdInput>({
    resolver: zodResolver(approveIdSchema),
    defaultValues: {
      nid: r.mrz.nid ?? r.typedNid,
      documentNumber: r.mrz.documentNumber ?? r.typedDocumentNumber,
      expiresOn: r.mrz.expiresOn ?? '',
    },
  });

  const approve = handleSubmit(async (data) => {
    setError(null);
    try {
      await staffApi.approveId(r.verificationId, data);
      onDone(`Karta e ${r.citizen.name} u verifikua.`);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length)
        for (const [k, v] of Object.entries(e.fieldErrors)) setFieldError(k as keyof ApproveIdInput, { message: v });
      else setError(errorText(e));
    }
  });

  const reject = async () => {
    if (!message.trim()) return setMessageError('Arsyeja për qytetarin nuk mund të jetë bosh');
    if (message.trim().length < 10) return setMessageError('Shkruani arsyen për qytetarin (të paktën 10 karaktere)');
    setMessageError(undefined);
    setError(null);
    setBusy(true);
    try {
      await staffApi.rejectId(r.verificationId, message);
      onDone(`Karta e ${r.citizen.name} u refuzua. Qytetari u njoftua të ngarkojë foto të reja.`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <article className="panel id-review">
      <div className="panel__body">
        <header className="id-review__head">
          <div>
            <h2 className="panel__title" style={{ fontSize: 17 }}>
              {r.citizen.name}
            </h2>
            <p className="muted" style={{ fontSize: 13.5 }}>
              {r.citizen.email} · regjistruar më {formatDate(r.citizen.registeredAt)} · {r.attempts} përpjekje
            </p>
          </div>
          <small className="muted">Ngarkuar më {formatDateTime(r.createdAt)}</small>
        </header>

        <div className="id-review__grid">
          <div className="id-review__photos">
            {[
              r.frontId && { id: r.frontId, label: 'Para', alt: 'Karta, para' },
              r.backId && { id: r.backId, label: 'Mbrapa', alt: 'Karta, mbrapa' },
              r.selfieId && { id: r.selfieId, label: 'Selfie', alt: 'Selfie e qytetarit' },
            ]
              .filter((x): x is { id: string; label: string; alt: string } => !!x)
              .map((x) => (
                <a key={x.id} href={staffApi.documentUrl(x.id)} target="_blank" rel="noreferrer" className="id-photo">
                  <SafeImg src={staffApi.documentUrl(x.id)} alt={x.alt} />
                  <span>{x.label}</span>
                </a>
              ))}
          </div>

          <div>
            {r.mismatchedFields.length > 0 && (
              <p className="id-review__why">
                Nuk përputhet: {r.mismatchedFields.map((m) => fieldNames[m] ?? m).join(', ')}
              </p>
            )}
            {!r.mrz.documentNumber && !r.mrz.nid && <p className="id-review__why">Zona MRZ në pjesën e pasme nuk u lexua.</p>}
            {r.result === 'PERPUTHET' && (
              <p className="id-review__ok">
                <CheckCircle2 size={15} aria-hidden /> Numrat e kartës përputhen me të dhënat. Kontrolloni që selfie është e
                të njëjtit person si fotoja e kartës.
              </p>
            )}
            <table className="compare">
              <thead>
                <tr>
                  <th />
                  <th>Shkruar nga qytetari</th>
                  <th>Lexuar nga karta</th>
                </tr>
              </thead>
              <tbody>
                <Compare label="Nr. personal" typed={r.typedNid} mrz={r.mrz.nid} />
                <Compare label="Nr. i kartës" typed={r.typedDocumentNumber} mrz={r.mrz.documentNumber} />
                <Compare
                  label="Emri, mbiemri"
                  typed={r.citizen.name}
                  mrz={r.mrz.lastName ? `${r.mrz.firstName ?? ''} ${r.mrz.lastName}` : null}
                  exact={false}
                />
                <Compare label="Skadenca" typed={null} mrz={r.mrz.expiresOn && formatDate(r.mrz.expiresOn)} />
              </tbody>
            </table>

            {error && (
              <div style={{ marginTop: 14 }}>
                <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />
              </div>
            )}

            {mode === 'approve' ? (
              <form className="action-form" onSubmit={approve} noValidate>
                <p className="muted" style={{ fontSize: 13.5 }}>
                  Kontrolloni numrat me foton e kartës dhe korrigjojini nëse duhet.
                </p>
                <div className="grid grid--3">
                  <Field label="Nr. personal" error={errors.nid?.message}>
                    {({ id, describedBy, invalid }) => <Input id={id} mono aria-describedby={describedBy} invalid={invalid} {...register('nid')} />}
                  </Field>
                  <Field label="Nr. i kartës" error={errors.documentNumber?.message}>
                    {({ id, describedBy, invalid }) => <Input id={id} mono aria-describedby={describedBy} invalid={invalid} {...register('documentNumber')} />}
                  </Field>
                  <Field label="Skadenca" error={errors.expiresOn?.message}>
                    {({ id, describedBy, invalid }) => <Input id={id} type="date" aria-describedby={describedBy} invalid={invalid} {...register('expiresOn')} />}
                  </Field>
                </div>
                <div className="action-form__buttons">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                    Anulo
                  </Button>
                  <Button type="submit" size="sm" loading={isSubmitting}>
                    Verifiko kartën
                  </Button>
                </div>
              </form>
            ) : mode === 'reject' ? (
              <div className="action-form">
                <Field
                  label="Arsyeja për qytetarin"
                  hint="Qytetari e merr me email dhe ngarkon foto të reja."
                  error={messageError}
                >
                  {({ id, describedBy, invalid }) => (
                    <Textarea
                      id={id}
                      aria-describedby={describedBy}
                      invalid={invalid}
                      rows={3}
                      value={message}
                      autoFocus
                      placeholder="P.sh. Fotoja e pjesës së pasme është e paqartë. Fotografojeni në dritë të mirë, pa reflekse."
                      onChange={(e) => {
                        setMessage(e.target.value);
                        setMessageError(undefined);
                      }}
                    />
                  )}
                </Field>
                <div className="action-form__buttons">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                    Anulo
                  </Button>
                  <Button type="button" size="sm" loading={busy} onClick={reject}>
                    Refuzo kartën
                  </Button>
                </div>
              </div>
            ) : (
              <div className="action-list action-list--row">
                <Button size="sm" onClick={() => setMode('approve')}>
                  <CheckCircle2 size={16} aria-hidden /> Verifiko
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setMode('reject')}>
                  Refuzo
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function IdReviewsPage() {
  const [done, setDone] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['staff-id-reviews'], queryFn: staffApi.idReviews, staleTime: 0 });

  const onDone = (msg: string) => {
    setDone(msg);
    queryClient.invalidateQueries({ queryKey: ['staff-id-reviews'] });
    queryClient.invalidateQueries({ queryKey: ['staff-me'] });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="staff-page staff-page--medium">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">Verifikimi i profilit</h1>
          <p className="page__lead">
            Krahasoni kartën dhe selfien me të dhënat e qytetarit. Pas verifikimit qytetari mund të
            dërgojë kërkesat.
          </p>
        </div>
      </div>
      {done && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="ok" icon={<CheckCircle2 size={18} />} title={done} />
        </div>
      )}
      {q.error ? (
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(q.error)} />
      ) : q.data && q.data.length === 0 ? (
        <div className="empty">
          <IdCard size={28} aria-hidden />
          <p>Nuk ka karta në pritje.</p>
        </div>
      ) : (
        <div className="id-reviews">
          {q.data?.map((r) => <ReviewCard key={r.verificationId} review={r} onDone={onDone} />)}
        </div>
      )}
    </div>
  );
}
