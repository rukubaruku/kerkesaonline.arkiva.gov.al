import { ChevronDown, FileDown, PlayCircle } from 'lucide-react';
import { staffRoleDescriptions, staffRoleLabels, type StaffRole } from '@arkiva/shared';
import { useStaffMe } from '../../lib/staff-api';

/** Materialet e panelit, në portal/public/udhezime-stafi: një manual dhe një video për çdo rol */
const BASE = '/udhezime-stafi';

const MATERIALS: { role: StaffRole; file: string; title: string; topics: string[] }[] = [
  {
    role: 'INFORMACION',
    file: 'informacioni',
    title: 'Verifikimi, pagesat, dërgimi i përgjigjes dhe ankimet',
    topics: [
      'Verifikimi i profilit të qytetarit',
      'Kontrolli i mandatit dhe pranimi i kërkesës',
      'Fletët e përgjigjes, fatura dhe pagesa',
      'Ngarkimi i përgjigjes dhe dërgimi te qytetari',
      'Shqyrtimi i ankimeve',
    ],
  },
  {
    role: 'PERGJEGJES',
    file: 'pergjegjesi',
    title: 'Trajtimi i kërkesave të pranuara',
    topics: [
      'Kërkesat në trajtim dhe printimi',
      'Kërkesa për dokumente shtesë',
      'Refuzimi i kërkesës me arsye',
      'Njoftimi „Përgjigjja është gati”',
      'Rishqyrtimi i ankimeve',
    ],
  },
  {
    role: 'SEKTORI',
    file: 'sektori',
    title: 'Ndjekja e kërkesave',
    topics: [
      'Menutë e kërkesave dhe kërkimi',
      'Formulari, dokumentet dhe printimi',
      'Shënimet e brendshme',
      'Historiku i veprimeve',
    ],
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

const ALL: StaffRole[] = ['INFORMACION', 'PERGJEGJES', 'SEKTORI', 'ADMIN'];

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
    roles: ['INFORMACION', 'PERGJEGJES', 'SEKTORI'],
  },
  {
    q: 'Si e ndryshoj fjalëkalimin?',
    a: 'Klikoni emrin tuaj lart djathtas dhe plotësoni formularin e fjalëkalimit.',
    roles: ALL,
  },
  {
    q: 'Ku i shoh njoftimet?',
    a: 'Te zilja lart. Numri tregon njoftimet e palexuara për kërkesat që presin punën tuaj. Klikimi mbi njoftim hap kërkesën.',
    roles: ['INFORMACION', 'PERGJEGJES', 'ADMIN'],
  },
  {
    q: 'Kur fillon afati i kërkesës?',
    a: 'Kur konfirmohet pagesa e tarifës. Kërkesat afër afatit ose me afat të kaluar dalin me ngjyrë në listë.',
    roles: ALL,
  },
  {
    q: 'Qytetari ngarkoi mandat të gabuar.',
    a: 'Shtypni „Pagesa nuk është në rregull”, shkruani arsyen dhe refuzoni mandatin. Qytetari merr email dhe ngarkon një mandat tjetër. E njëjta vlen për mandatin e fletëve.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Përgjigjja nuk ka fletë për pagesë.',
    a: 'Te „Fletët dhe fatura” zgjidhni „Përgjigjja nuk ka fletë për pagesë”. Kërkesa kalon direkt te „Për dërgim” dhe qytetari nuk paguan.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Çfarë skedari ngarkoj si përgjigje?',
    a: 'Përgjigjen e skanuar dhe të vulosur elektronikisht, vetëm në PDF. Mund të ngarkoni më shumë se një skedar; dërgimi aktivizohet pasi të ngarkohet të paktën një.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Deri kur mund të ankohet qytetari?',
    a: 'Brenda 14 ditëve kalendarike nga dërgimi i përgjigjes, një herë për çdo përgjigje. Përgjigjja e rishikuar dërgohet pa pagesë të re.',
    roles: ['INFORMACION', 'PERGJEGJES'],
  },
  {
    q: 'Kur ia kaloj ankimin përgjegjësit?',
    a: 'Kur ankimi kërkon kërkim të ri në arkiv. Nëse e ndreqni vetë përgjigjen, zgjidhni „Rishiko përgjigjen”; nëse ankimi nuk qëndron, „Refuzo ankimin” me arsye.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Kërkova dokumente shtesë. Kur kthehet kërkesa?',
    a: 'Kur qytetari i ngarkon dhe e ridërgon kërkesën. Ju vjen njoftim dhe kërkesa del sërish te „Në trajtim”. Qytetari nuk paguan sërish.',
    roles: ['PERGJEGJES'],
  },
  {
    q: 'Si e njoh një ankim?',
    a: 'Te „Në trajtim” ankimi ka shenjën e peshores. Brenda kërkesës shihni arsyen e qytetarit dhe përgjigjen e dërguar më parë. Kur e rishikuara është gati, shtypni „Përgjigjja është gati”.',
    roles: ['PERGJEGJES'],
  },
  {
    q: 'Pse nuk shoh butona veprimi?',
    a: 'Roli i Sektorit është për ndjekjen e kërkesave: i shihni, i printoni dhe shkruani shënime të brendshme. Veprimet i kryejnë Informacioni dhe përgjegjësi i Sektorit.',
    roles: ['SEKTORI'],
  },
  {
    q: 'Pse nuk shoh kartën e identitetit të qytetarit?',
    a: 'Karta e identitetit u shfaqet vetëm Informacionit, që verifikon profilin.',
    roles: ['PERGJEGJES', 'SEKTORI'],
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
