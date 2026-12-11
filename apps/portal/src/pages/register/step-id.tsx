import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Contrast,
  Crop,
  Info,
  Lightbulb,
  Glasses,
  ScanLine,
  ScanFace,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import {
  idDetailsSchema,
  idFieldLabels,
  type IdDetailsInput,
  type IdVerificationResponse,
  type MeResponse,
} from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { IdUpload } from '../../components/id-upload';
import { SelfieCapture } from '../../components/selfie-capture';
import { ApiError, api, queryClient, setMe } from '../../lib/api';

type View = 'form' | 'processing' | 'result';

/** Ajo që qytetari ka futur; ruhet që një përpjekje e re të mos nisë nga zero */
interface Draft {
  front: File | null;
  back: File | null;
  selfie: File | null;
  values?: IdDetailsInput;
}

export function StepId({ me }: { me: MeResponse }) {
  const [view, setView] = useState<View>(me.idStatus === 'NE_PERPUNIM' ? 'processing' : 'form');
  const [result, setResult] = useState<IdVerificationResponse | null>(null);
  const [draft, setDraft] = useState<Draft>({
    front: null,
    back: null,
    selfie: null,
  });

  // Rezultati i fundit, që qytetari ta shohë nëse rifreskon faqen
  useEffect(() => {
    if (me.idStatus === 'PER_KONTROLL_MANUAL') {
      api.latestId().then((r) => {
        setResult(r);
        setView('result');
      });
    }
    // Karta e refuzuar nga punonjësi: qytetari sheh arsyen para se të ngarkojë foto të reja
    if (me.idStatus === 'E_PAVERIFIKUAR') {
      api
        .latestId()
        .then((r) => r?.reviewNote && setResult(r))
        .catch(() => undefined);
    }
  }, [me.idStatus]);

  if (view === 'processing') {
    return (
      <Processing
        onDone={(r) => {
          setResult(r);
          setView('result');
          queryClient.invalidateQueries({ queryKey: ['me'] });
        }}
      />
    );
  }
  if (view === 'result' && result) {
    return (
      <Result
        result={result}
        onRetry={() => {
          // Nëse MRZ nuk u lexua, duhet foto e re e anës së pasme
          if (result.result === 'NUK_LEXOHET') setDraft((d) => ({ ...d, back: null }));
          setView('form');
        }}
      />
    );
  }
  return (
    <IdForm
      previous={result}
      draft={draft}
      onSubmitted={(d) => {
        setDraft(d);
        setView('processing');
      }}
    />
  );
}

/* ───────── Formulari ───────── */

function IdForm({
  previous,
  draft,
  onSubmitted,
}: {
  previous: IdVerificationResponse | null;
  draft: Draft;
  onSubmitted: (draft: Draft) => void;
}) {
  const [front, setFront] = useState<File | null>(draft.front);
  const [back, setBack] = useState<File | null>(draft.back);
  const [selfie, setSelfie] = useState<File | null>(draft.selfie);
  const [fileErrors, setFileErrors] = useState<{
    front?: string;
    back?: string;
    selfie?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<IdDetailsInput>({
    resolver: zodResolver(idDetailsSchema),
    mode: 'onTouched',
    defaultValues: draft.values,
  });

  const flagged = new Set(previous?.mismatchedFields ?? []);

  const missingFiles = () => ({
    front: front ? undefined : 'Fotoja e anës së përparme nuk mund të mungojë',
    back: back ? undefined : 'Fotoja e anës së pasme nuk mund të mungojë',
    selfie: selfie ? undefined : 'Selfie nuk mund të mungojë. Hapni kamerën dhe bëni foton.',
  });

  // Gabimet e fotove shfaqen bashkë me ato të fushave, jo vetëm pasi fushat të jenë në rregull
  const onSubmit = handleSubmit(
    async (data) => {
      const missing = missingFiles();
      if (missing.front || missing.back || missing.selfie) {
        setFileErrors(missing);
        return;
      }
      setFormError(null);
      const form = new FormData();
      form.append('documentNumber', data.documentNumber);
      form.append('nid', data.nid);
      form.append('front', front!);
      form.append('back', back!);
      form.append('selfie', selfie!);
      try {
        await api.submitId(form);
        onSubmitted({ front, back, selfie, values: data });
      } catch (e) {
        if (e instanceof ApiError) {
          const { front: fe, back: be, selfie: se, ...rest } = e.fieldErrors;
          if (fe || be || se) setFileErrors({ front: fe, back: be, selfie: se });
          Object.entries(rest).forEach(([k, m]) => setError(k as keyof IdDetailsInput, { message: m }));
          if (!fe && !be && !se && !Object.keys(rest).length) setFormError(e.message);
        } else setFormError('Ndodhi një gabim. Provoni përsëri.');
      }
    },
    () => setFileErrors(missingFiles()),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="enter">
      <div className="panel__body">
        <div className="step-head">
          <div>
            <h2 className="panel__title">Verifikoni kartën e identitetit</h2>
            <p className="panel__desc">
              Ngarkoni të dyja anët e kartës dhe bëni një selfie me kamerë. Sistemi lexon rreshtat në fund të anës së
              pasme dhe i krahason me numrat që shkruani.
            </p>
          </div>
          <span className="step-head__count">3 / 3</span>
        </div>

        {formError && (
          <div style={{ marginBottom: 20 }}>
            <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
          </div>
        )}
        {previous?.reviewNote && (
          <div style={{ marginBottom: 20 }}>
            <Alert
              tone="warn"
              icon={<AlertTriangle size={18} />}
              title="Punonjësi i arkivit nuk e verifikoi dot kartën"
            >
              <p style={{ whiteSpace: 'pre-line' }}>{previous.reviewNote}</p>
              <p style={{ marginTop: 6 }}>Ngarkoni foto të reja të të dy anëve dhe bëni një selfie të re.</p>
            </Alert>
          </div>
        )}
        {previous && !previous.reviewNote && previous.attemptsLeft > 0 && (
          <div style={{ marginBottom: 20 }}>
            <Alert
              tone="warn"
              icon={<AlertTriangle size={18} />}
              title={`Ju ${previous.attemptsLeft === 1 ? 'mbetet 1 përpjekje' : `mbeten ${previous.attemptsLeft} përpjekje`}`}
            >
              Pas tyre, karta kontrollohet nga një punonjës.
            </Alert>
          </div>
        )}

        <div className="uploads">
          <IdUpload
            side="front"
            label="Ana e përparme"
            note="me foton tuaj"
            file={front}
            onChange={(f) => {
              setFront(f);
              setFileErrors((x) => ({ ...x, front: undefined }));
            }}
            error={fileErrors.front}
            onError={(m) => setFileErrors((x) => ({ ...x, front: m }))}
          />
          <IdUpload
            side="back"
            label="Ana e pasme"
            note="me 3 rreshtat në fund"
            file={back}
            onChange={(f) => {
              setBack(f);
              setFileErrors((x) => ({ ...x, back: undefined }));
            }}
            error={fileErrors.back}
            onError={(m) => setFileErrors((x) => ({ ...x, back: m }))}
          />
        </div>

        <div className="tips" aria-label="Këshilla për foton">
          <p className="tip">
            <Crop size={16} aria-hidden />E gjithë karta brenda fotos
          </p>
          <p className="tip">
            <Lightbulb size={16} aria-hidden />
            Dritë e mirë, pa reflektim
          </p>
          <p className="tip">
            <Contrast size={16} aria-hidden />
            Mbi një sipërfaqe të errët
          </p>
          <p className="tip">
            <ScanLine size={16} aria-hidden />
            Rreshtat në fund të qartë
          </p>
        </div>

        <h3 className="section-label">Selfie</h3>
        <div className="selfie-block">
          <SelfieCapture
            file={selfie}
            onChange={(f) => {
              setSelfie(f);
              setFileErrors((x) => ({ ...x, selfie: undefined }));
            }}
            error={fileErrors.selfie}
            onError={(m) => setFileErrors((x) => ({ ...x, selfie: m }))}
          />
          <div className="selfie-tips" aria-label="Këshilla për selfien">
            <p>
              <ScanFace size={16} aria-hidden />
              Vendoseni fytyrën brenda ovalit dhe shikoni drejt kamerës.
            </p>
            <p>
              <Sun size={16} aria-hidden />
              Qëndroni në vend me dritë, me dritën përpara jush.
            </p>
            <p>
              <Glasses size={16} aria-hidden />
              Pa syze dielli, kapelë ose maskë.
            </p>
            <p>
              <ShieldCheck size={16} aria-hidden />
              Selfie përdoret vetëm për të konfirmuar që karta është e juaja.
            </p>
          </div>
        </div>

        <h3 className="section-label">Numrat e kartës</h3>
        <div className="grid grid--2">
          <Field
            label="Numri i dokumentit"
            error={
              errors.documentNumber?.message ??
              (flagged.has('documentNumber') && !dirtyFields.documentNumber ? 'Kontrolloni këtë numër' : undefined)
            }
            hint="Shkruajeni ashtu siç është në kartë."
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                mono
                autoComplete="off"
                spellCheck={false}
                aria-describedby={describedBy}
                invalid={invalid}
                {...register('documentNumber')}
              />
            )}
          </Field>
          <Field
            label="Numri personal (NID)"
            error={
              errors.nid?.message ?? (flagged.has('nid') && !dirtyFields.nid ? 'Kontrolloni këtë numër' : undefined)
            }
            hint="10 karaktere, p.sh. J00101001A"
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                mono
                maxLength={12}
                autoComplete="off"
                spellCheck={false}
                placeholder="J00101001A"
                aria-describedby={describedBy}
                invalid={invalid}
                {...register('nid')}
              />
            )}
          </Field>
        </div>
      </div>

      <div className="panel__footer">
        <span
          style={{
            fontSize: 13.5,
            color: 'var(--muted)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <ShieldCheck size={16} aria-hidden />
          Fotot ruhen të enkriptuara dhe nuk dalin nga institucioni.
        </span>
        <Button type="submit" loading={isSubmitting}>
          Verifiko kartën
        </Button>
      </div>
    </form>
  );
}

/* ───────── Leximi në vazhdim ───────── */

const stages = ['Fotot u ngarkuan', 'Po lexohen të dhënat e kartës', 'Po krahasohen me të dhënat tuaja'];

function Processing({ onDone }: { onDone: (r: IdVerificationResponse) => void }) {
  const [stage, setStage] = useState(1);

  useEffect(() => {
    let alive = true;
    const started = Date.now();
    const tick = async () => {
      const r = await api.latestId().catch(() => null);
      if (!alive) return;
      if (Date.now() - started > 1800) setStage(2);
      if (r && r.status === 'PERFUNDUAR') {
        setStage(3);
        // Pak kohë që hapi i fundit të shihet
        setTimeout(() => alive && onDone(r), 500);
        return;
      }
      setTimeout(tick, 1200);
    };
    const t = setTimeout(tick, 900);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [onDone]);

  return (
    <div className="panel__body enter" aria-live="polite">
      <div className="step-head">
        <div>
          <h2 className="panel__title">Po verifikojmë kartën</h2>
          <p className="panel__desc">Zakonisht zgjat disa sekonda. Mos e mbyllni faqen.</p>
        </div>
        <span className="step-head__count">3 / 3</span>
      </div>
      <ol className="progress">
        {stages.map((s, i) => {
          const state = i < stage ? 'done' : i === stage ? 'active' : 'pending';
          return (
            <li key={s} data-state={state}>
              <span className="progress__icon" aria-hidden>
                {state === 'done' ? (
                  <Check size={14} strokeWidth={3} />
                ) : state === 'active' ? (
                  <span className="spinner" style={{ width: 12, height: 12 }} />
                ) : null}
              </span>
              {s}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ───────── Rezultati ───────── */

function Result({ result, onRetry }: { result: IdVerificationResponse; onRetry: () => void }) {
  const navigate = useNavigate();

  if (result.result === 'PERPUTHET') {
    return (
      <div className="enter">
        <div className="panel__body result">
          <div className="result__badge result__badge--ok">
            <CheckCircle2 size={28} />
          </div>
          <h2 className="panel__title">Karta u verifikua</h2>
          <p className="panel__desc">
            Llogaria juaj është gati. Tani mund të bëni kërkesa për të dhëna biografike dhe pronësore.
          </p>
        </div>
        <div className="panel__footer">
          <span />
          <Button
            onClick={async () => {
              setMe(await api.me());
              navigate('/llogaria');
            }}
          >
            Vazhdo te llogaria
          </Button>
        </div>
      </div>
    );
  }

  if (result.idStatus === 'PER_KONTROLL_MANUAL') {
    return (
      <div className="enter">
        <div className="panel__body result">
          <div className="result__badge result__badge--info">
            <UserCheck size={26} />
          </div>
          <h2 className="panel__title">Karta do të kontrollohet nga një punonjës</h2>
          <p className="panel__desc">
            Sistemi nuk e verifikoi dot kartën automatikisht. Një punonjës i arkivit do t'i shohë fotot dhe do t'ju
            njoftojë me email. Ndërkohë mund të filloni të plotësoni kërkesën; ajo dërgohet pasi të verifikohet karta.
          </p>
        </div>
        <div className="panel__footer">
          <span />
          <Button
            variant="secondary"
            onClick={async () => {
              setMe(await api.me());
              navigate('/llogaria');
            }}
          >
            Shko te llogaria
          </Button>
        </div>
      </div>
    );
  }

  const unreadable = result.result === 'NUK_LEXOHET';
  return (
    <div className="enter">
      <div className="panel__body result">
        <div className="result__badge result__badge--warn">
          <AlertTriangle size={26} />
        </div>
        <h2 className="panel__title">{unreadable ? 'Karta nuk u lexua qartë' : 'Të dhënat nuk përputhen'}</h2>
        <p className="panel__desc">
          {unreadable
            ? 'Rreshtat në fund të anës së pasme nuk u lexuan. Bëni një foto më të qartë dhe provoni përsëri.'
            : 'Kontrolloni të dhënat më poshtë dhe provoni përsëri.'}
        </p>
        {!unreadable && result.mismatchedFields.length > 0 && (
          <ul className="issues">
            {result.mismatchedFields.map((f) => (
              <li key={f}>
                <AlertCircle size={15} aria-hidden />
                {idFieldLabels[f]}
              </li>
            ))}
          </ul>
        )}
        {(result.mismatchedFields.includes('firstName') || result.mismatchedFields.includes('lastName')) && (
          <div style={{ marginTop: 16 }}>
            <Alert tone="info" icon={<Info size={18} />}>
              Emri dhe mbiemri i llogarisë duhet të jenë si në kartë. Nëse keni gabuar gjatë regjistrimit, na
              kontaktoni.
            </Alert>
          </div>
        )}
      </div>
      <div className="panel__footer">
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>
          {result.attemptsLeft === 1 ? 'Ju mbetet 1 përpjekje' : `Ju mbeten ${result.attemptsLeft} përpjekje`}
        </span>
        <Button onClick={onRetry}>Provo përsëri</Button>
      </div>
    </div>
  );
}
