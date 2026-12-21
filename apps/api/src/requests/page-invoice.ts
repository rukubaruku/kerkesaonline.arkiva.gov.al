import { env } from '../common/env';
import { renderInvoice, type InvoiceLang } from './invoice-pdf';

type WithInvoices<I> = { invoices: I[] };
type Typed = { type: string };

/** Fatura e tarifës së kërkesës (e para që lëshohet) */
export const feeInvoice = <I extends Typed>(r: WithInvoices<I>) => r.invoices.find((i) => i.type === 'TARIFE');
/** Fatura e fletëve të përgjigjes (më e fundit) */
export const pagesInvoice = <I extends Typed>(r: WithInvoices<I>) => r.invoices.find((i) => i.type === 'FOTOKOPJE');

/** Kodi i pagesës për fletët: kodi i kërkesës + "-F", p.sh. P-2026-000001-F */
export const pagesReference = (code: string) => `${code}-F`;

export const pagesFileName = (ref: string, lang: InvoiceLang) => `${lang === 'en' ? 'invoice' : 'fatura'}-${ref}.pdf`;

/** PDF-ja e faturës së fletëve, e njëjtë për qytetarin, punonjësin dhe email-in */
export function renderPagesInvoice(
  r: { serviceType: string; code: string | null; citizen: { firstName: string; fatherName: string; lastName: string; email: string } },
  inv: { referenceCode: string; issuedAt: Date; amountLek: number; pages: number | null },
  lang: InvoiceLang = 'sq',
) {
  const pages = inv.pages ?? 0;
  const price = pages ? Math.round(inv.amountLek / pages) : 0;
  const property = r.serviceType === 'PRONESORE';
  const description =
    lang === 'en'
      ? `Payment for the response (${property ? 'property records' : 'biographical records'}): ${pages} ${pages === 1 ? 'page' : 'pages'} × ${price.toLocaleString('de-DE')} ALL. Request ${r.code}.`
      : `Pagesa për kopjet e përgjigjes (${property ? 'të dhëna pronësore' : 'të dhëna biografike'}): ${pages} fletë × ${price.toLocaleString('de-DE')} lekë. Kërkesa ${r.code}.`;
  const c = r.citizen;
  return renderInvoice({
    referenceCode: inv.referenceCode,
    issuedAt: inv.issuedAt,
    amountLek: inv.amountLek,
    description,
    payer: `${c.firstName} ${c.fatherName} ${c.lastName}`,
    payerEmail: c.email,
    portalUrl: env.PORTAL_URL,
    lang,
    kind: 'pages',
  });
}
