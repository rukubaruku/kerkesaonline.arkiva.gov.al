import { ChevronDown, FileDown, PlayCircle } from 'lucide-react';
import { staffRoleDescriptions, staffRoleLabels, type StaffRole } from '@arkiva/shared';
import { useStaffMe } from '../../lib/staff-api';

/** Materialet e panelit, në portal/public/udhezime-stafi: një manual dhe një video për çdo rol */
const BASE = '/udhezime-stafi';

const MATERIALS: { role: StaffRole; file: string; title: string; topics: string[] }[] = [
  {
    role: 'INFORMACION',
    file: 'informacioni',
    title: 'Pagesat, protokolli, fletët dhe përgjigjja',
    topics: [
      'Verifikimi i mandatit të tarifës',
      'Printimi i kërkesës për protokoll',
      'Fletët e përgjigjes dhe fatura',
      'Ngarkimi i përgjigjes së nënshkruar',
      'Pagesa e fletëve dhe dërgimi automatik',
      'Kartela e rishikimit',
    ],
  },
  {
    role: 'SEKTORI',
    file: 'sektori',
    title: 'Marrja, shkarkimi dhe dërgimi për zgjidhje',
    topics: ['Kërkesat për trajtim', 'Shkarkimi i kërkesës', 'Kërkimi i dokumenteve shtesë', 'Rishikimet'],
  },
  {
    role: 'ADMIN',
    file: 'superadmini',
    title: 'Punonjësit, auditimi dhe përkthimet',
    topics: [
      'Shtimi i punonjësve dhe rolet',
      'Fjalëkalimi i përkohshëm dhe çaktivizimi',
      'Auditimi i veprimeve',
      'Përkthimet në anglisht',
    ],
  },
];

const ALL: StaffRole[] = ['INFORMACION', 'SEKTORI', 'ADMIN'];
const STAFF: StaffRole[] = ['INFORMACION', 'SEKTORI'];

/** Pyetjet e shpeshta; secili sheh vetëm ato të roleve të veta */
const FAQ: { q: string; a: string; roles: StaffRole[] }[] = [
  {
    q: 'Nuk më vjen kodi i hyrjes në email.',
    a: 'Kontrolloni dosjen Spam dhe prisni një minutë para se të kërkoni kod të ri. Kodi vlen pak minuta dhe vetëm kodi i fundit është i vlefshëm.',
    roles: ALL,
  },
  {
    q: 'Harrova fjalëkalimin.',
    a: 'Superadmini krijon një fjalëkalim të përkohshëm te Punonjësit. Në hyrjen e parë sistemi ju kërkon të vendosni fjalëkalimin tuaj.',
    roles: STAFF,
  },
  {
    q: 'Si e ndryshoj fjalëkalimin?',
    a: 'Klikoni emrin tuaj lart djathtas dhe plotësoni formularin e fjalëkalimit.',
    roles: ALL,
  },
  {
    q: 'Ku i shoh njoftimet?',
    a: 'Te zilja lart. Numri tregon njoftimet e palexuara për kërkesat që presin punën tuaj. Klikimi mbi njoftim hap kërkesën.',
    roles: ALL,
  },
  {
    q: 'Kur fillon afati i kërkesës?',
    a: 'Kur konfirmohet pagesa e tarifës. Kërkesat afër afatit ose me afat të kaluar dalin me ngjyrë në listë.',
    roles: ALL,
  },
  {
    q: 'Si kalon kërkesa nga një rol te tjetri?',
    a: 'Informacioni verifikon pagesën dhe e pranon kërkesën; kërkesa i kalon automatikisht Sektorit. Informacioni e printon, merr numrin e protokollit dhe ia dorëzon Sektorit. Sektori e shkarkon dhe ua dërgon me email atyre që e zgjidhin. Përgjigjja kthehet me protokoll te Informacioni, që vendos fletët, ngarkon përgjigjen e nënshkruar dhe e shënon gati.',
    roles: ALL,
  },
  {
    q: 'Si e verifikoj kërkuesin?',
    a: 'Te „Llogaria e qytetarit” shihni numrin dhe foton e kartës së identitetit nga regjistrimi. Krahasojini me të dhënat e kërkuesit para se të konfirmoni pagesën.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Qytetari ngarkoi mandat të gabuar.',
    a: 'Shtypni „Pagesa nuk është në rregull”, shkruani arsyen dhe refuzoni mandatin. Qytetari merr email dhe ngarkon një mandat tjetër. E njëjta vlen për mandatin e fletëve.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Ku vendoset numri i protokollit?',
    a: 'Sistemi vetëm printon kërkesën („Printo kërkesën”). Numrin e protokollit e shkruani në kërkesën e printuar; nuk hidhet në sistem.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Si e shkarkoj kërkesën?',
    a: 'Hapni kërkesën te „Për trajtim” dhe shtypni „Shkarko kërkesën”. Skedari PDF shkarkohet në kompjuter dhe ua dërgoni me email atyre që e zgjidhin. Sistemi shënon kur e keni shkarkuar.',
    roles: ['SEKTORI'],
  },
  {
    q: 'Mungojnë dokumente te kërkesa.',
    a: 'Shtypni „Kërko dokumente shtesë” dhe shkruani çfarë mungon. Qytetari i plotëson pa paguar sërish dhe kërkesa kthehet te Sektori.',
    roles: ['INFORMACION', 'SEKTORI'],
  },
  {
    q: 'Si vendosen fletët e përgjigjes?',
    a: 'Kur përgjigjja vjen me protokoll, hapni kërkesën te „Te Sektori” dhe te „Përgjigjja për qytetarin” shkruani numrin e fletëve. Qytetarit i shkon fatura me email. Me 0 fletë, qytetari nuk paguan. Derisa qytetari të mos ketë ngarkuar mandatin, numrin mund ta ndryshoni.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Kur e merr qytetari përgjigjen?',
    a: 'Skanoni përgjigjen, dërgojeni me email për nënshkrim elektronik dhe ngarkoni PDF-në e nënshkruar. Shtypni „Përgjigjja është gati”. Qytetari e merr automatikisht sapo të konfirmohet pagesa e fletëve; nëse pagesa është konfirmuar më parë, e merr menjëherë.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Deri kur mund të kërkojë rishikim qytetari?',
    a: 'Brenda 14 ditëve kalendarike nga dërgimi i përgjigjes, një herë për çdo përgjigje, duke plotësuar kartelën e rishikimit.',
    roles: ALL,
  },
  {
    q: 'Si trajtohet kartela e rishikimit?',
    a: 'Informacioni e printon kartelën për protokoll dhe ia kalon Sektorit, ose e refuzon me arsye. Rishikimi trajtohet si kërkesa: Sektori e zgjidh, Informacioni vendos fletët dhe qytetari i paguan. Kur ngarkoni përgjigjen e rishikuar, shënoni rezultatin: pozitive ose negative.',
    roles: ALL,
  },
  {
    q: 'A i sheh qytetari shënimet e brendshme?',
    a: 'Jo. Shënimet në kërkesë janë vetëm për punonjësit.',
    roles: ALL,
  },
  {
    q: 'A regjistrohen veprimet e mia?',
    a: 'Po. Çdo hyrje dhe çdo veprim mbi kërkesat dhe punonjësit regjistrohet te Auditimi, me emrin dhe orën.',
    roles: ALL,
  },
];

const manualUrl = (file: string) => `${BASE}/manuali-${file}.pdf`;

export function StaffHelpPage() {
  const { data: me } = useStaffMe();
  const roles = me?.roles ?? [];
  const admin = roles.includes('ADMIN');
  // Superadmini ndihmon të gjithë kolegët, prandaj sheh materialet e çdo roli, të vetat të parat
  const mine = MATERIALS.filter((m) => roles.includes(m.role));
  const materials = admin ? [...mine, ...MATERIALS.filter((m) => !roles.includes(m.role))] : mine;
  const faq = FAQ.filter((f) => f.roles.some((r) => roles.includes(r)));

  return (
    <div className="staff-page help staff-help">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">Ndihmë për panelin</h1>
          <p className="page__lead">Manuali dhe videoja udhëzuese për rolin tuaj.</p>
        </div>
      </div>

      <>
        <div className="help__top">
          <section className="panel help__manual" aria-labelledby="staff-manual-title">
            <div className="help__manual-icon" aria-hidden>
              <FileDown size={26} />
            </div>
            <div>
              <h2 className="panel__title" id="staff-manual-title">
                {mine.length > 1 ? 'Manualet tuaja' : 'Manuali juaj'}
              </h2>
              <p className="panel__desc">
                Udhëzues hap pas hapi me pamje nga ekrani: hyrja në panel, menutë dhe çdo veprim që bëni në rolin tuaj.
              </p>
              <div className="staff-help__manuals">
                {mine.length === 0 && <p className="muted">Manuali për rolin tuaj po përgatitet.</p>}
                {mine.map((m) => (
                  <a key={m.role} className="btn btn--primary" href={manualUrl(m.file)} target="_blank" rel="noopener">
                    <FileDown size={16} aria-hidden />
                    {mine.length > 1 ? `Manuali: ${staffRoleLabels[m.role]}` : 'Hap manualin (PDF)'}
                  </a>
                ))}
              </div>
            </div>
          </section>
          <section className="panel help__contact" aria-labelledby="staff-roles-title">
            <h2 className="panel__title" id="staff-roles-title">
              {roles.length > 1 ? 'Rolet tuaja' : 'Roli juaj'}
            </h2>
            {roles.map((r) => (
              <div key={r} className="staff-help__role">
                <strong>{staffRoleLabels[r]}</strong>
                <span>{staffRoleDescriptions[r]}</span>
              </div>
            ))}
          </section>
        </div>

        <h2 className="help__h2">{materials.length > 1 ? 'Videot udhëzuese' : 'Videoja udhëzuese'}</h2>
        {materials.length === 0 && <p className="staff-help__note">Videoja për rolin tuaj po përgatitet.</p>}
        {admin && (
          <p className="staff-help__note">
            Si Superadmin shihni edhe materialet e roleve të tjera, që të ndihmoni kolegët.
          </p>
        )}
        <div className="staff-help__videos">
          {materials.map((m) => (
            <article key={m.role} className="panel staff-help__video">
              <video
                controls
                preload="none"
                poster={`${BASE}/video-${m.file}.jpg`}
                src={`${BASE}/video-${m.file}.mp4`}
                aria-label={`Video: ${staffRoleLabels[m.role]}`}
              />
              <div className="staff-help__video-body">
                <span className="staff-help__kicker">
                  <PlayCircle size={15} aria-hidden />
                  {staffRoleLabels[m.role]}
                </span>
                <h3>{m.title}</h3>
                <ul>
                  {m.topics.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                {admin && !roles.includes(m.role) && (
                  <a className="staff-help__pdf" href={manualUrl(m.file)} target="_blank" rel="noopener">
                    <FileDown size={14} aria-hidden /> Manuali (PDF)
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </>

      <h2 className="help__h2">Pyetje të shpeshta</h2>
      <div className="help__list">
        {faq.map((f) => (
          <details key={f.q} className="help__item">
            <summary>
              <span>{f.q}</span>
              <ChevronDown size={18} aria-hidden />
            </summary>
            <div className="help__answer">
              <p>{f.a}</p>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
