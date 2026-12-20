import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  ChevronDown,
  FileDown,
  FileSearch,
  Inbox,
  Mail,
  Phone,
  PlayCircle,
  ReceiptText,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { APPEAL_DAYS, FEES, REQUEST_DOCS_MAX, formatLek } from '@arkiva/shared';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../config';

/** Manuali i qytetarit, në portal/public */
export const MANUAL_URL = '/manuali-i-perdorimit.pdf';
/** Videoja udhëzuese për qytetarët, në portal/public */
const VIDEO_URL = '/video-udhezues-qytetaret.mp4';

const STEPS = [
  {
    icon: UserPlus,
    title: 'Hapni llogarinë',
    text: 'Të dhënat tuaja, email, celular dhe foto e kartës së identitetit.',
  },
  {
    icon: BadgeCheck,
    title: 'Verifikimi i profilit',
    text: 'Punonjësi i Informacionit krahason kartën me të dhënat tuaja.',
  },
  {
    icon: FileSearch,
    title: 'Plotësoni kërkesën',
    text: 'Zgjidhni të dhëna biografike ose pronësore dhe ngarkoni dokumentet.',
  },
  { icon: ReceiptText, title: 'Paguani tarifën', text: 'Në çdo bankë, me kodin e kërkesës. Ngarkoni mandatin.' },
  {
    icon: Inbox,
    title: 'Merrni përgjigjen',
    text: 'Pas shqyrtimit dhe pagesës për përgjigjen, e shkarkoni nga llogaria.',
  },
];

type Faq = { q: string; a: string[] };
const GROUPS: { title: string; items: Faq[] }[] = [
  {
    title: 'Llogaria dhe verifikimi i profilit',
    items: [
      {
        q: 'Kush mund të aplikojë në Arkiva Online?',
        a: [
          'Çdo person me kartë identiteti dhe adresë email. Të dhëna biografike mund të kërkoni për veten, për prindin ose për gjyshin tuaj; ose si person i autorizuar me prokurë.',
          'Për të dhëna pronësore aplikojnë trashëgimtarët e pronës, përfaqësuesit e tyre ligjorë dhe institucionet shtetërore që kanë kompetenca për trashëgiminë e pronave.',
        ],
      },
      {
        q: 'Çfarë më duhet për të hapur llogarinë?',
        a: [
          'Një adresë email, numrin e celularit dhe një foto të qartë të anës së përparme të kartës së identitetit, bashkë me numrin e dokumentit (p.sh. AA1234567).',
          'Regjistrimi ka tre hapa: plotësimi i të dhënave me kartën e identitetit, konfirmimi i email-it me kodin me 6 shifra dhe verifikimi i profilit nga punonjësi i Informacionit.',
        ],
      },
      {
        q: 'Si ta fotografoj kartën e identitetit?',
        a: [
          'Vendoseni kartën mbi një sipërfaqe të errët, me dritë të mirë dhe pa reflektim. E gjithë karta duhet të jetë brenda fotos dhe shkrimet të lexohen qartë.',
          'Pranohen foto JPG, PNG ose WEBP deri në 10 MB. Në telefon mund ta fotografoni drejtpërdrejt me butonin „Bëni foto”.',
        ],
      },
      {
        q: 'Kush e verifikon profilin tim dhe sa zgjat?',
        a: [
          'Pasi konfirmoni email-in, një punonjës i Informacionit krahason kartën e identitetit me të dhënat që keni shkruar. Sapo profili verifikohet, merrni njoftim me email.',
          'Kërkesat mund të bëhen vetëm pasi të verifikohet profili.',
        ],
      },
      {
        q: 'Nuk më erdhi kodi i konfirmimit në email.',
        a: [
          'Kontrolloni edhe dosjen Spam ose Promotions. Kodi vlen për pak minuta; nëse ka skaduar, klikoni „Dërgo një kod të ri”. Kodi i mëparshëm nuk vlen më.',
        ],
      },
      {
        q: 'Profili im nuk u verifikua. Çfarë bëj?',
        a: [
          'Në email dhe në llogari shihni arsyen. Zakonisht fotoja e kartës nuk lexohet qartë ose të dhënat nuk përputhen me kartën. Hyni në llogari dhe ngarkoni një foto të re të kartës.',
        ],
      },
      {
        q: 'Harrova fjalëkalimin.',
        a: [
          'Na shkruani në email ose na telefononi nga kontaktet më poshtë dhe ju ndihmojmë të rifitoni hyrjen në llogari.',
        ],
      },
    ],
  },
  {
    title: 'Kërkesa',
    items: [
      {
        q: 'Cili është ndryshimi mes kërkesës biografike dhe asaj pronësore?',
        a: [
          'Kërkesa për të dhëna biografike: akte pagëzimi ose lindjeje, martese, vdekjeje, ndryshim emri, ndarje trungu, dokumente shkollore, periudha pune, përndjekje, medalje dhe tituj.',
          'Kërkesa për të dhëna pronësore: leje ndërtimi, vendime shpronësimi ose shtetëzimi, akte noteriale, dokumente privatizimi dhe kredie, sipas qarkut, vendit dhe periudhës kohore.',
        ],
      },
      {
        q: 'Çfarë dokumentesh duhet të ngarkoj me kërkesën?',
        a: [
          'Për çdo kërkesë: kartën e identitetit të kërkuesit. Nëse kërkoni të dhëna biografike për një të afërm: certifikatën e trungut familjar ose aktin e trashëgimisë. Nëse aplikoni për dikë tjetër: prokurën. Nëse personi ka ndryshuar emrin: dokumentin e ndryshimit të gjeneraliteteve.',
          'Te kërkesat pronësore, për lidhjen me pronarin ngarkoni një certifikatë (familjare, martese, trungu, vdekje) ose një dokument zyrtar (dëshmi trashëgimie, vendim gjykate). Trashëgimtarët e tjerë ngarkojnë aktin e trashëgimisë, kontratën ose vendimin e gjykatës, ndërsa institucionet ngarkojnë shkresën e tyre.',
          `Pranohen PDF, JPG ose PNG deri në 10 MB secili, deri në ${REQUEST_DOCS_MAX} skedarë për kërkesë. Sistemi ju tregon vetë cilat dokumente duhen sipas përgjigjeve tuaja.`,
        ],
      },
      {
        q: 'A mund ta ruaj kërkesën dhe ta vazhdoj më vonë?',
        a: [
          'Po. Çdo ndryshim ruhet automatikisht si draft. Mund ta mbyllni faqen dhe ta vazhdoni nga „Kërkesat e mia” në llogari.',
        ],
      },
      {
        q: 'Si e ndjek kërkesën time?',
        a: [
          'Në llogari, te „Kërkesat e mia”, shihni statusin e çdo kërkese. Për çdo hap merrni njoftim me email dhe te zilja në krye të faqes.',
          'Statuset kryesore: Pret pagesën → Në verifikim → Në trajtim → Pret pagesën për përgjigjen → E përfunduar. Nëse bëni ankim, kërkesa kalon në “Ankim në shqyrtim”.',
        ],
      },
      {
        q: 'Kërkesa m’u kthye „Për plotësim”. Çfarë do të thotë?',
        a: [
          'Arkivit i duhet një informacion ose dokument shtesë. Hapni kërkesën, lexoni shpjegimin, plotësoni atë që mungon dhe dërgojeni përsëri. Pagesa e bërë nuk humbet.',
        ],
      },
    ],
  },
  {
    title: 'Pagesa dhe afatet',
    items: [
      {
        q: 'Si e paguaj tarifën e kërkesës?',
        a: [
          'Pas dërgimit, kërkesa merr një kod (p.sh. B-2026-000123). Shkarkoni faturën në PDF, paguani në çdo bankë dhe shkruani kodin e kërkesës në përshkrimin e pagesës.',
          'Pastaj ngarkoni në llogari një foto ose skanim të qartë të mandatit. Punonjësi i Informacionit e verifikon pagesën; kur konfirmohet, kërkesa pranohet dhe statusi bëhet “Në trajtim”.',
        ],
      },
      {
        q: 'Kur fillon afati i përgjigjes?',
        a: [
          'Afati fillon kur konfirmohet pagesa. Shërbimi normal: 15 ditë pune për të dhëna biografike dhe 23 ditë pune për të dhëna pronësore. Shërbimi i përshpejtuar: 3 ditë pune për të dhëna biografike (24 orë kur kërkohen vetëm dokumente shkollore) dhe 5 ditë pune për të dhëna pronësore.',
        ],
      },
      {
        q: 'Çfarë është pagesa për përgjigjen?',
        a: [
          `Kur dokumentet gjenden, punonjësi numëron fletët e përgjigjes. Çdo fletë kushton ${formatLek(FEES.BIOGRAFIKE.copy)} për të dhëna biografike dhe ${formatLek(FEES.PRONESORE.copy)} për të dhëna pronësore.`,
          'Fatura ju vjen me email dhe shfaqet në llogari. Paguani në bankë me kodin e faturës dhe ngarkoni mandatin. Nëse përgjigjja nuk ka fletë për t’u paguar, nuk paguani asgjë.',
        ],
      },
      {
        q: 'Mandati im nuk u pranua.',
        a: [
          'Në llogari dhe në email shihni arsyen. Ngarkoni përsëri një foto të qartë të mandatit ku duken shuma, kodi dhe data.',
        ],
      },
    ],
  },
  {
    title: 'Përgjigjja',
    items: [
      {
        q: 'Ku e marr përgjigjen?',
        a: [
          'Përgjigjja shfaqet në llogari, te faqja e kërkesës, si një dokument PDF i skanuar. Aty e shkarkoni sa herë të doni. Ju njoftojmë edhe me email.',
        ],
      },
      {
        q: 'Nuk jam dakord me përgjigjen.',
        a: [
          `Brenda ${APPEAL_DAYS} ditëve kalendarike nga marrja e përgjigjes mund të bëni ankim, te faqja e kërkesës, me butonin “Bëj ankim”. Ankimi bëhet një herë për çdo përgjigje dhe përgjigjja e rishikuar vjen pa pagesë shtesë.`,
        ],
      },
      {
        q: 'Si mbrohen të dhënat e mia?',
        a: [
          'Të dhënat dhe dokumentet përdoren vetëm për shqyrtimin e kërkesave, ruhen të enkriptuara në serverat e institucionit dhe nuk u jepen palëve të treta.',
        ],
      },
    ],
  },
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function HelpPage() {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const k = norm(q.trim());
    if (!k) return GROUPS;
    return GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((f) => norm(f.q + ' ' + f.a.join(' ')).includes(k)),
    })).filter((g) => g.items.length);
  }, [q]);

  return (
    <div className="page help">
      <div className="page__head">
        <h1 className="page__title">Ndihmë dhe pyetje të shpeshta</h1>
        <p className="page__lead">
          Gjithçka që ju duhet për të bërë një kërkesë për të dhëna biografike ose pronësore në Arkivën Online.
        </p>
      </div>

      <div className="help__top">
        <section className="panel help__manual" aria-labelledby="manual-title">
          <div className="help__manual-icon" aria-hidden>
            <FileDown size={26} />
          </div>
          <div>
            <h2 className="panel__title" id="manual-title">
              Manuali i përdorimit
            </h2>
            <p className="panel__desc">
              Udhëzues hap pas hapi me pamje nga ekrani: regjistrimi, verifikimi i profilit, kërkesa biografike dhe
              pronësore, pagesat dhe marrja e përgjigjes.
            </p>
            <a className="btn btn--primary" href={MANUAL_URL} target="_blank" rel="noopener" data-slot="manual">
              <FileDown size={16} aria-hidden />
              Hap manualin (PDF)
            </a>
          </div>
        </section>
        <section className="panel help__contact" aria-labelledby="contact-title">
          <h2 className="panel__title" id="contact-title">
            Nuk e gjetët përgjigjen?
          </h2>
          <p className="panel__desc">
            Na shkruani ose na telefononi. Për një kërkesë ekzistuese, përmendni kodin e saj.
          </p>
          <a className="help__contact-row" href={`mailto:${SUPPORT_EMAIL}`}>
            <Mail size={17} aria-hidden /> {SUPPORT_EMAIL}
          </a>
          <a className="help__contact-row" href={`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`}>
            <Phone size={17} aria-hidden /> {SUPPORT_PHONE}
          </a>
        </section>
      </div>

      <section className="panel help__video" aria-labelledby="video-title">
        <video
          controls
          preload="none"
          poster="/video-udhezues-qytetaret.jpg"
          src={VIDEO_URL}
          aria-labelledby="video-title"
        />
        <div className="help__video-body">
          <span className="help__video-kicker">
            <PlayCircle size={15} aria-hidden />
            Video udhëzuese · 6 minuta
          </span>
          <h2 className="panel__title" id="video-title">
            Si të bëni një kërkesë, hap pas hapi
          </h2>
          <p className="panel__desc">
            Regjistrimi me kartën e identitetit, kërkesa për të dhëna biografike dhe pronësore, pagesat dhe marrja e
            përgjigjes.
          </p>
        </div>
      </section>

      <h2 className="help__h2">Si funksionon</h2>
      <ol className="help__steps">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <span className="help__step-n">{i + 1}</span>
            <s.icon size={22} aria-hidden className="help__step-icon" />
            <strong>{s.title}</strong>
            <span>{s.text}</span>
          </li>
        ))}
      </ol>

      <h2 className="help__h2">Tarifat dhe afatet</h2>
      <div className="panel help__fees">
        <table>
          <thead>
            <tr>
              <th scope="col">Shërbimi</th>
              <th scope="col">Të dhëna biografike</th>
              <th scope="col">Të dhëna pronësore</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Normal</th>
              <td>
                {formatLek(FEES.BIOGRAFIKE.NORMAL)} <small>15 ditë pune</small>
              </td>
              <td>
                {formatLek(FEES.PRONESORE.NORMAL)} <small>23 ditë pune</small>
              </td>
            </tr>
            <tr>
              <th scope="row">I përshpejtuar</th>
              <td>
                {formatLek(FEES.BIOGRAFIKE.PERSHPEJTUAR)}{' '}
                <small>3 ditë pune · 24 orë vetëm për dokumente shkollore</small>
              </td>
              <td>
                {formatLek(FEES.PRONESORE.PERSHPEJTUAR)} <small>5 ditë pune</small>
              </td>
            </tr>
            <tr>
              <th scope="row">Pagesa për përgjigjen</th>
              <td>{formatLek(FEES.BIOGRAFIKE.copy)} për fletë</td>
              <td>{formatLek(FEES.PRONESORE.copy)} për fletë</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="help__faq-head">
        <h2 className="help__h2">Pyetje të shpeshta</h2>
        <label className="help__search">
          <Search size={17} aria-hidden />
          <input
            type="search"
            placeholder="Kërkoni një pyetje…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Kërkoni një pyetje"
          />
          {q && (
            <button type="button" onClick={() => setQ('')} aria-label="Pastro kërkimin">
              <X size={15} />
            </button>
          )}
        </label>
      </div>

      {groups.length === 0 && (
        <p className="help__empty">Nuk u gjet asnjë pyetje. Provoni një fjalë tjetër ose na kontaktoni.</p>
      )}
      {groups.map((g) => (
        <section key={g.title} className="help__group">
          <h3 className="section-label">{g.title}</h3>
          <div className="help__list">
            {g.items.map((f) => (
              <details key={f.q} className="help__item" open={!!q.trim() || undefined}>
                <summary>
                  <span>{f.q}</span>
                  <ChevronDown size={18} aria-hidden />
                </summary>
                <div className="help__answer">
                  {f.a.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      ))}

      <div className="help__cta">
        <span>Gati për të filluar?</span>
        <Link className="btn btn--primary btn--sm" to="/regjistrim">
          Hapni një llogari
        </Link>
        <Link className="btn btn--secondary btn--sm" to="/hyrje">
          Hyni në llogari
        </Link>
      </div>
    </div>
  );
}
