import { useRef, useState } from 'react';
import { AlertCircle, Banknote, CheckCircle2, Download, FileUp, Info, Languages, Paperclip, ReceiptText, Upload } from 'lucide-react';
import {
  REQUEST_DOC_MAX_BYTES,
  REQUEST_DOC_TYPES,
  deadlineText,
  formatLek,
  onlySchool,
  type BiographicRequestDetail,
} from '@arkiva/shared';
import { Alert, Button } from '../../components/form';
import { ApiError, api, queryClient, type InvoiceKind } from '../../lib/api';
import { formatDate } from './format';

/** Butoni i faturës PDF, i përdorur në hapat e pagesës dhe në kolonën anësore */
export function InvoiceButton({
  detail,
  variant = 'secondary',
  kind = 'tarifa',
}: {
  detail: BiographicRequestDetail;
  variant?: 'secondary' | 'ghost';
  kind?: InvoiceKind;
}) {
  const [busy, setBusy] = useState<'sq' | 'en' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const invoice = kind === 'fletet' ? detail.pagesInvoice : detail.invoice;
  if (!invoice) return null;
  const code = invoice.referenceCode;
  const download = async (lang: 'sq' | 'en') => {
    setError(null);
    setBusy(lang);
    try {
      await api.downloadInvoice(detail.id, lang === 'en' ? `invoice-${code}.pdf` : `fatura-${code}.pdf`, lang, kind);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Fatura nuk u shkarkua. Provoni përsëri.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="invoice-btn">
      <div className="invoice-btn__row">
        <Button type="button" variant={variant} size="sm" onClick={() => download('sq')} loading={busy === 'sq'} disabled={!!busy}>
          {busy !== 'sq' && <Download size={15} aria-hidden />} Shkarko faturën (PDF)
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => download('en')}
          loading={busy === 'en'}
          disabled={!!busy}
          title="Fatura në anglisht, për pagesat nga jashtë Shqipërisë"
        >
          {busy !== 'en' && <Languages size={15} aria-hidden />} In English
        </Button>
      </div>
      {error && (
        <p className="field__error" role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

export function PaymentSteps({ detail: d }: { detail: BiographicRequestDetail }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inv = d.invoice;
  if (!inv || !['PRET_PAGESEN', 'NE_VERIFIKIM'].includes(d.status)) return null;

  const slip = inv.slip;
  const rejected = inv.status === 'E_REFUZUAR';
  const f = d.form;

  const upload = async (file?: File) => {
    setError(null);
    if (!file) return;
    if (!(REQUEST_DOC_TYPES as readonly string[]).includes(file.type)) return setError('Pranohen vetëm PDF, JPG ose PNG.');
    if (file.size > REQUEST_DOC_MAX_BYTES) return setError('Skedari është më i madh se 10 MB.');
    setBusy(true);
    try {
      const res = await api.uploadSlip(d.id, file);
      queryClient.setQueryData(['request', d.id], res);
      queryClient.invalidateQueries({ queryKey: ['requests'] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ngarkimi dështoi. Provoni përsëri.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <>
      <h2 className="panel__title">{d.status === 'NE_VERIFIKIM' && !rejected ? 'Pagesa në verifikim' : 'Hapi tjetër: pagesa'}</h2>

      {rejected && (
        <div style={{ marginTop: 16 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title="Mandati nuk u pranua">
            {inv.rejectionNote ?? 'Ngarkoni përsëri një foto të qartë të mandatit.'}
          </Alert>
        </div>
      )}

      <ol className="next-steps">
        <li data-done={!!slip || undefined}>
          {slip ? <CheckCircle2 size={18} aria-hidden /> : <ReceiptText size={18} aria-hidden />}
          <div>
            <p className="next-steps__title">Paguani {formatLek(inv.amountLek)} në çdo bankë</p>
            <p className="next-steps__desc">
              Në përshkrimin e pagesës shkruani kodin <strong className="mono">{inv.referenceCode}</strong>. Llogaritë
              bankare janë te fatura.
            </p>
            {!slip && <InvoiceButton detail={d} />}
          </div>
        </li>
        <li data-done={(!!slip && !rejected) || undefined}>
          {slip && !rejected ? <CheckCircle2 size={18} aria-hidden /> : <FileUp size={18} aria-hidden />}
          <div>
            <p className="next-steps__title">Ngarkoni mandatin e pagesës</p>
            <p className="next-steps__desc">Foto ose skanim i qartë i mandatit që ju jep banka. PDF, JPG ose PNG, deri në 10 MB.</p>
            {slip && (
              <ul className="files">
                <li className="file">
                  <Paperclip size={15} aria-hidden />
                  <a href={api.documentUrl(d.id, slip.id)} target="_blank" rel="noreferrer" className="file__name">
                    {slip.originalName}
                  </a>
                  <span className="file__meta">Ngarkuar më {formatDate(slip.uploadedAt)}</span>
                </li>
              </ul>
            )}
            <input
              ref={input}
              type="file"
              hidden
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              aria-label="Ngarko mandatin"
              data-slot="mandat"
              onChange={(e) => upload(e.target.files?.[0])}
            />
            <div style={{ marginTop: 12 }}>
              <Button
                type="button"
                size="sm"
                variant={slip && !rejected ? 'ghost' : 'primary'}
                onClick={() => input.current?.click()}
                loading={busy}
              >
                {!busy && <Upload size={15} aria-hidden />} {slip ? 'Zëvendëso mandatin' : 'Ngarko mandatin'}
              </Button>
            </div>
            {error && (
              <p className="field__error" role="alert">
                <AlertCircle size={14} aria-hidden />
                {error}
              </p>
            )}
          </div>
        </li>
        <li>
          <Banknote size={18} aria-hidden />
          <div>
            <p className="next-steps__title">Punonjësi konfirmon pagesën</p>
            <p className="next-steps__desc">
              Nga ky moment fillon afati i përgjigjes: {f.priority && deadlineText(d.serviceType, f.priority, d.serviceType === 'BIOGRAFIKE' && onlySchool(f))}.
            </p>
          </div>
        </li>
      </ol>

      {slip && !rejected && (
        <div style={{ marginTop: 20 }}>
          <Alert tone="info" icon={<Info size={18} />} title="Mandati u ngarkua">
            Punonjësi do të kontrollojë pagesën dhe dokumentet. Nëse mungon diçka, shpjegimi do të shfaqet në këtë faqe.
          </Alert>
        </div>
      )}
    </>
  );
}

/** Fletët e përgjigjes: qytetari paguan faturën, ngarkon mandatin dhe punonjësi i dërgon përgjigjen */
export function PagesPaymentSteps({ detail: d }: { detail: BiographicRequestDetail }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inv = d.pagesInvoice;
  if (!inv || d.status !== 'PRET_FOTOKOPJET') return null;

  const slip = inv.slip;
  const rejected = inv.status === 'E_REFUZUAR';
  const pages = inv.pages ?? 0;

  const upload = async (file?: File) => {
    setError(null);
    if (!file) return;
    if (!(REQUEST_DOC_TYPES as readonly string[]).includes(file.type)) return setError('Pranohen vetëm PDF, JPG ose PNG.');
    if (file.size > REQUEST_DOC_MAX_BYTES) return setError('Skedari është më i madh se 10 MB.');
    setBusy(true);
    try {
      const res = await api.uploadSlip(d.id, file, 'fletet');
      queryClient.setQueryData(['request', d.id], res);
      queryClient.invalidateQueries({ queryKey: ['requests'] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ngarkimi dështoi. Provoni përsëri.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <>
      <h2 className="panel__title">Përgjigjja juaj është gati</h2>
      <p className="muted" style={{ marginTop: 6 }}>
        Kryeni pagesën për fletët e përgjigjes sipas faturës. Përgjigjja ju dërgohet këtu pasi punonjësi të konfirmojë pagesën.
      </p>

      {rejected && (
        <div style={{ marginTop: 16 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title="Mandati nuk u pranua">
            {inv.rejectionNote ?? 'Ngarkoni përsëri një foto të qartë të mandatit.'}
          </Alert>
        </div>
      )}

      <ol className="next-steps">
        <li data-done={!!slip || undefined}>
          {slip ? <CheckCircle2 size={18} aria-hidden /> : <ReceiptText size={18} aria-hidden />}
          <div>
            <p className="next-steps__title">Paguani {formatLek(inv.amountLek)} në çdo bankë</p>
            <p className="next-steps__desc">
              {pages === 1 ? '1 fletë' : `${pages} fletë`} × {formatLek(pages ? Math.round(inv.amountLek / pages) : 0)}. Në përshkrimin e pagesës
              shkruani kodin <strong className="mono">{inv.referenceCode}</strong>.
            </p>
            {!slip && <InvoiceButton detail={d} kind="fletet" />}
          </div>
        </li>
        <li data-done={(!!slip && !rejected) || undefined}>
          {slip && !rejected ? <CheckCircle2 size={18} aria-hidden /> : <FileUp size={18} aria-hidden />}
          <div>
            <p className="next-steps__title">Ngarkoni mandatin e pagesës</p>
            <p className="next-steps__desc">Foto ose skanim i qartë i mandatit që ju jep banka. PDF, JPG ose PNG, deri në 10 MB.</p>
            {slip && (
              <ul className="files">
                <li className="file">
                  <Paperclip size={15} aria-hidden />
                  <a href={api.documentUrl(d.id, slip.id)} target="_blank" rel="noreferrer" className="file__name">
                    {slip.originalName}
                  </a>
                  <span className="file__meta">Ngarkuar më {formatDate(slip.uploadedAt)}</span>
                </li>
              </ul>
            )}
            <input
              ref={input}
              type="file"
              hidden
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              aria-label="Ngarko mandatin"
              data-slot="mandat-fletet"
              onChange={(e) => upload(e.target.files?.[0])}
            />
            <div style={{ marginTop: 12 }}>
              <Button type="button" size="sm" variant={slip && !rejected ? 'ghost' : 'primary'} onClick={() => input.current?.click()} loading={busy}>
                {!busy && <Upload size={15} aria-hidden />} {slip ? 'Zëvendëso mandatin' : 'Ngarko mandatin'}
              </Button>
            </div>
            {error && (
              <p className="field__error" role="alert">
                <AlertCircle size={14} aria-hidden />
                {error}
              </p>
            )}
          </div>
        </li>
        <li>
          <Banknote size={18} aria-hidden />
          <div>
            <p className="next-steps__title">Punonjësi konfirmon pagesën</p>
            <p className="next-steps__desc">Pas konfirmimit dhe miratimit, shkresa dhe materialet shfaqen në këtë faqe dhe njoftoheni me email.</p>
          </div>
        </li>
      </ol>

      {slip && !rejected && (
        <div style={{ marginTop: 20 }}>
          <Alert tone="info" icon={<Info size={18} />} title="Mandati u ngarkua">
            Punonjësi do të kontrollojë pagesën. Nëse mungon diçka, shpjegimi do të shfaqet në këtë faqe.
          </Alert>
        </div>
      )}
    </>
  );
}
