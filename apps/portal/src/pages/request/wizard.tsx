import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, CloudOff, Loader2, MessageSquareWarning, Send, Trash2 } from 'lucide-react';
import {
  FEES,
  biographicFormSchema,
  biographicIssues,
  formatLek,
  stepOfField,
  type BiographicForm,
  type BiographicRequestDetail,
  type BiographicStep,
  type RequestDocument,
} from '@arkiva/shared';
import { Alert, Button } from '../../components/form';
import { ApiError, api, queryClient } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { StepApplicant } from './step-applicant';
import { StepDetails } from './step-details';
import { StepDocuments } from './step-documents';
import { StepProperty } from './step-property';
import { StepSummary } from './step-summary';

const STEPS: { key: BiographicStep; title: string; short: string; meta: string }[] = [
  { key: 'kerkuesi', title: 'Kërkuesi dhe lidhja', short: 'Kërkuesi', meta: 'Kush aplikon dhe për kë' },
  { key: 'te-dhenat', title: 'Të dhënat që kërkoni', short: 'Të dhënat', meta: 'Vendi dhe dokumentet në arkiv' },
  { key: 'dokumentet', title: 'Dokumentet', short: 'Dokumentet', meta: 'Karta e identitetit dhe skanimet' },
  { key: 'permbledhja', title: 'Shërbimi dhe dërgimi', short: 'Dërgimi', meta: 'Tarifa, afati, konfirmimi' },
];

const STEP_DESC: Record<BiographicStep, string> = {
  kerkuesi: 'Tregoni kush e bën kërkesën dhe për cilin person kërkohen të dhënat.',
  'te-dhenat': 'Zgjidhni një ose më shumë lloje dokumentesh. Sa më shumë hollësi, aq më i shpejtë kërkimi.',
  dokumentet: 'Ngarkoni kartën e identitetit dhe dokumentet që kërkohen sipas përgjigjeve tuaja.',
  permbledhja: 'Zgjidhni shërbimin, kontrolloni të dhënat dhe dërgojeni kërkesën.',
};

const PROPERTY_DESC: Partial<Record<BiographicStep, string>> = {
  kerkuesi: 'Tregoni kush e bën kërkesën dhe në emër të kujt ka qenë prona.',
  'te-dhenat': 'Vendndodhja, periudha dhe dokumentet e pronës. Sa më shumë hollësi, aq më i saktë kërkimi.',
};

const PROPERTY_META: Partial<Record<BiographicStep, string>> = {
  kerkuesi: 'Kush aplikon dhe pronari',
  'te-dhenat': 'Prona, periudha, dokumentet',
};

/* ───────── Ruajtja automatike ───────── */

type SaveState = { kind: 'saved'; at: Date } | { kind: 'pending' } | { kind: 'saving' } | { kind: 'error'; message: string };

/** Heq vlerat me format të gabuar (p.sh. viti 1700), që drafti të ruhet gjithsesi */
function sanitize(values: BiographicForm): BiographicForm {
  const parsed = biographicFormSchema.safeParse(values);
  if (parsed.success) return parsed.data;
  const copy = structuredClone(values) as Record<string, unknown>;
  for (const issue of parsed.error.issues) {
    let node: Record<string, unknown> = copy;
    issue.path.slice(0, -1).forEach((k) => (node = node[k] as Record<string, unknown>));
    const last = issue.path[issue.path.length - 1];
    if (node && last !== undefined) node[last] = typeof node[last] === 'string' ? '' : null;
  }
  return biographicFormSchema.parse(copy);
}

function useAutosave(id: string, form: UseFormReturn<BiographicForm>, updatedAt: string) {
  const [state, setState] = useState<SaveState>({ kind: 'saved', at: new Date(updatedAt) });
  const dirty = useRef(false);
  const timer = useRef<number>();
  const chain = useRef<Promise<void>>(Promise.resolve());

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return chain.current;
    dirty.current = false;
    chain.current = chain.current.then(async () => {
      setState({ kind: 'saving' });
      try {
        const res = await api.saveRequest(id, sanitize(form.getValues()));
        if (!dirty.current) setState({ kind: 'saved', at: new Date(res.updatedAt) });
      } catch (e) {
        dirty.current = true;
        setState({ kind: 'error', message: e instanceof ApiError ? e.message : 'Nuk u ruajt' });
        if (e instanceof ApiError && e.status === 409) queryClient.invalidateQueries({ queryKey: ['request', id] });
      }
    });
    return chain.current;
  }, [form, id]);

  useEffect(() => {
    const sub = form.watch(() => {
      dirty.current = true;
      setState({ kind: 'pending' });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 900);
    });
    const onHide = () => document.visibilityState === 'hidden' && flush();
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        flush();
        e.preventDefault();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      sub.unsubscribe();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onUnload);
      flush();
    };
  }, [form, flush]);

  return { state, flush };
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state.kind === 'error')
    return (
      <span className="save save--error" role="status">
        <CloudOff size={15} aria-hidden /> {state.message}.{' '}
        <button type="button" className="linklike" onClick={onRetry}>
          Provo përsëri
        </button>
      </span>
    );
  if (state.kind === 'saved')
    return (
      <span className="save" role="status">
        <Check size={15} aria-hidden /> U ruajt {state.at.toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit', hour12: false })}
      </span>
    );
  return (
    <span className="save" role="status">
      <Loader2 size={15} aria-hidden className="spin" /> Duke ruajtur…
    </span>
  );
}

/* ───────── Formulari me hapa ───────── */

export function Wizard({ detail }: { detail: BiographicRequestDetail }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step = Math.min(Math.max(Number(params.get('hapi') ?? 1) - 1, 0), STEPS.length - 1);
  const form = useForm<BiographicForm>({ defaultValues: detail.form });
  const values = form.watch();
  const [docs, setDocsState] = useState<RequestDocument[]>(detail.documents);
  const [checked, setChecked] = useState<Set<BiographicStep>>(() => new Set());
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { state: saveState, flush } = useAutosave(detail.id, form, detail.updatedAt);
  const top = useRef<HTMLDivElement>(null);

  const setDocs = useCallback((fn: (d: RequestDocument[]) => RequestDocument[]) => setDocsState(fn), []);
  const property = detail.serviceType === 'PRONESORE';
  const issues = biographicIssues(values, docs.map((d) => d.type), detail.serviceType);

  // Gabimet e formatit (p.sh. viti jashtë kufijve) shfaqen menjëherë
  const formatIssues = useMemo(() => {
    const parsed = biographicFormSchema.safeParse(values);
    const out: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) out[i.path.join('.')] ??= i.message;
    return out;
  }, [values]);

  const err = (field: string) => formatIssues[field] ?? (checked.has(stepOfField(field)) ? issues[field] : undefined);
  const stepIssues = (s: BiographicStep) => Object.keys(issues).filter((k) => stepOfField(k) === s);

  const goTo = (i: number) => {
    setFormError(null);
    void flush();
    setParams(i === 0 ? {} : { hapi: String(i + 1) }, { replace: false });
    requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const focusFirst = (keys: string[]) =>
    requestAnimationFrame(() => {
      for (const k of keys) {
        const el = document.querySelector<HTMLElement>(`[name="${k}"], [data-field="${k}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (el.matches('input, select, textarea')) el.focus({ preventScroll: true });
          return;
        }
      }
    });

  const next = () => {
    const key = STEPS[step].key;
    setChecked((c) => new Set(c).add(key));
    const open = [...stepIssues(key), ...Object.keys(formatIssues).filter((k) => stepOfField(k) === key)];
    if (open.length) return focusFirst(open);
    goTo(step + 1);
  };

  const submit = async () => {
    setFormError(null);
    setChecked(new Set(STEPS.map((s) => s.key)));
    const keys = Object.keys(issues);
    if (keys.length) {
      const first = STEPS.findIndex((s) => s.key === stepOfField(keys[0]));
      if (first !== step) goTo(first);
      return focusFirst(keys);
    }
    setSubmitting(true);
    try {
      await flush();
      const res = await api.submitRequest(detail.id);
      queryClient.setQueryData(['request', detail.id], res);
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Ndodhi një gabim. Provoni përsëri pas pak.');
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) {
        const keys2 = Object.keys(e.fieldErrors);
        const first = STEPS.findIndex((s) => s.key === stepOfField(keys2[0]));
        if (first !== step) goTo(first);
        focusFirst(keys2);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(tr('Ta fshijmë këtë draft? Të dhënat dhe dokumentet e ngarkuara do të hiqen.'))) return;
    try {
      await api.deleteRequest(detail.id);
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      navigate('/llogaria');
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Fshirja dështoi.');
    }
  };

  const current = STEPS[step];
  const returned = detail.status === 'PER_PLOTESIM';
  const props = { form, values, err, detail };
  const amount = values.priority ? formatLek(FEES[detail.serviceType][values.priority]) : null;

  return (
    <div className="page" ref={top} style={{ scrollMarginTop: 16 }}>
      <div className="page__head page__head--row">
        <div>
          <ol className="crumbs" aria-label="Vendndodhja">
            <li>
              <Link to="/llogaria">Llogaria ime</Link>
            </li>
            <li>{returned ? `Kërkesa ${detail.code}, për plotësim` : `Kërkesë për të dhëna ${property ? 'pronësore' : 'biografike'}`}</li>
          </ol>
          <h1 className="page__title">{current.title}</h1>
          <p className="page__lead">{(property && PROPERTY_DESC[current.key]) || STEP_DESC[current.key]}</p>
        </div>
      </div>

      {returned && (
        <div style={{ marginBottom: 24 }}>
          <Alert tone="warn" icon={<MessageSquareWarning size={18} />} title="Arkivi ju ktheu kërkesën për plotësim">
            {detail.staffMessage && <p style={{ whiteSpace: 'pre-line' }}>{detail.staffMessage}</p>}
            <p style={{ marginTop: 6 }}>Bëni ndryshimet, pastaj dërgojeni përsëri nga hapi i fundit. Nuk paguani sërish.</p>
          </Alert>
        </div>
      )}

      <div className="register">
        <aside className="register__aside">
          <ol className="steps steps--4" aria-label="Hapat e kërkesës">
            {STEPS.map((s, i) => {
              const done = checked.has(s.key) && stepIssues(s.key).length === 0 && i !== step;
              const state = i === step ? 'current' : done ? 'done' : 'upcoming';
              const hasErr = checked.has(s.key) && stepIssues(s.key).length > 0 && i !== step;
              return (
                <li key={s.key} className="step" data-state={state} data-error={hasErr || undefined}>
                  <button type="button" className="step__link" onClick={() => goTo(i)} aria-current={i === step ? 'step' : undefined}>
                    <span className="step__dot" aria-hidden>
                      {hasErr ? '!' : state === 'done' ? <Check size={16} strokeWidth={2.5} /> : i + 1}
                    </span>
                    <span className="step__bar" aria-hidden />
                    <span>
                      <span className="step__title">
                        <span className="hide-sm">{s.title}</span>
                        <span className="show-sm">{s.short}</span>
                      </span>
                      <span className="step__meta">{(property && PROPERTY_META[s.key]) || s.meta}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="aside-note">
            <p className="aside-note__title">Ruajtje automatike</p>
            Çdo ndryshim ruhet vetë si draft. Mund ta mbyllni faqen dhe të vazhdoni më vonë nga llogaria.
            {amount && (
              <p style={{ marginTop: 10, color: 'var(--ink)' }}>
                Tarifa: <strong>{amount}</strong>
              </p>
            )}
          </div>
        </aside>

        <section className="panel" aria-labelledby="step-title">
          <div className="panel__body">
            <div className="step-head">
              <h2 className="sr-only" id="step-title">
                {current.title}
              </h2>
              <SaveIndicator state={saveState} onRetry={() => void flush()} />
              <span className="step-head__count">
                {step + 1} / {STEPS.length}
              </span>
            </div>

            {formError && (
              <div style={{ marginBottom: 20 }}>
                <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
              </div>
            )}

            <form onSubmit={(e) => e.preventDefault()} noValidate key={current.key} className="enter">
              {current.key === 'kerkuesi' && <StepApplicant {...props} />}
              {current.key === 'te-dhenat' && (property ? <StepProperty {...props} /> : <StepDetails {...props} />)}
              {current.key === 'dokumentet' && <StepDocuments {...props} docs={docs} setDocs={setDocs} />}
              {current.key === 'permbledhja' && <StepSummary {...props} docs={docs} setDocs={setDocs} goTo={goTo} />}
            </form>
          </div>

          <div className="panel__footer">
            {step > 0 ? (
              <Button type="button" variant="ghost" onClick={() => goTo(step - 1)}>
                <ArrowLeft size={16} aria-hidden /> Kthehu
              </Button>
            ) : returned ? (
              <span />
            ) : (
              <Button type="button" variant="ghost" onClick={remove}>
                <Trash2 size={16} aria-hidden /> Fshi draftin
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button type="button" onClick={next}>
                Vazhdo
              </Button>
            ) : (
              <Button type="button" onClick={submit} loading={submitting} disabled={detail.account.idCheckRequired && !detail.account.idVerified}>
                <Send size={16} aria-hidden /> {returned ? 'Ridërgo kërkesën' : 'Dërgo kërkesën'}
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
