import { ChevronDown, FileDown, PlayCircle } from 'lucide-react';
import { staffRoleDescriptions, staffRoleLabels, type StaffRole } from '@arkiva/shared';
import { useStaffMe } from '../../lib/staff-api';

/** Materialet e panelit, në portal/public/udhezime-stafi */
const BASE = '/udhezime-stafi';
export const STAFF_MANUAL_URL = `${BASE}/manuali-i-panelit.pdf`;

const VIDEOS: { role: StaffRole; file: string; title: string; topics: string[] }[] = [
  {
    role: 'INFORMACION',
    file: 'informacioni',
    title: 'Verifikimi i profilit dhe i pagesës',
    topics: [
      'Hyrja në panel me kodin në email',
      'Krahasimi i kartës së identitetit me selfien',
      'Kontrolli i mandatit dhe pranimi i kërkesës',
      'Printimi i kërkesës (PDF)',
    ],
  },
  {
    role: 'SEKTORI',
    file: 'sektori',
    title: 'Shqyrtimi i kërkesës dhe përgjigjja',
    topics: [
      'Radhët e kërkesave dhe afatet',
      'Marrja në shqyrtim dhe materialet shtesë',
      'Fletët dhe fatura për përgjigjen',
      'Ngarkimi i përgjigjes dhe dërgimi për miratim',
    ],
  },
  {
    role: 'PERGJEGJES',
    file: 'pergjegjesi',
    title: 'Caktimi i punonjësve dhe miratimi',
    topics: [
      'Pamja e të gjitha kërkesave',
      'Caktimi i punonjësit për çdo kërkesë',
      'Kontrolli i përgjigjes, kthimi me arsye',
      'Miratimi dhe njoftimi i qytetarit',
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

const FLOW: { who: string; text: string }[] = [
  { who: 'Qytetari', text: 'Hap llogarinë me kartë identiteti dhe selfie.' },
  { who: 'Informacioni', text: 'Verifikon profilin. Pas pagesës, verifikon mandatin dhe pranon kërkesën.' },
  { who: 'Përgjegjësi i Sektorit', text: 'Cakton punonjësin, ose punonjësi e merr vetë nga „Të reja”.' },
  { who: 'Sektori', text: 'Shqyrton, lëshon faturën për përgjigjen dhe ngarkon shkresën me materialet.' },
  { who: 'Përgjegjësi i Sektorit', text: 'Miraton përgjigjen ose ia kthen punonjësit me arsye.' },
  { who: 'Qytetari', text: 'Merr email dhe e shkarkon përgjigjen nga llogaria.' },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: 'Nuk më vjen kodi i hyrjes në email.',
    a: 'Kontrolloni dosjen Spam dhe prisni një minutë para se të kërkoni kod të ri. Kodi vlen pak minuta dhe vetëm kodi i fundit është i vlefshëm.',
  },
  {
    q: 'Harrova fjalëkalimin.',
    a: 'Superadmini krijon një fjalëkalim të përkohshëm te Punonjësit. Në hyrjen e parë sistemi ju kërkon të vendosni fjalëkalimin tuaj.',
  },
  {
    q: 'Si e ndryshoj fjalëkalimin?',
    a: 'Klikoni emrin tuaj lart djathtas dhe plotësoni formularin e fjalëkalimit.',
  },
  {
    q: 'Ku i shoh njoftimet?',
    a: 'Te zilja lart. Numri tregon njoftimet e palexuara: mandate të reja, caktime, përgjigje për miratim ose të kthyera. Klikimi mbi njoftim hap kërkesën.',
  },
  {
    q: 'Kur fillon afati i kërkesës?',
    a: 'Kur Informacioni konfirmon pagesën. Kërkesat afër afatit ose me afat të kaluar dalin me ngjyrë në radhë.',
  },
  {
    q: 'Mora një kërkesë gabimisht. Çfarë bëj?',
    a: 'Brenda kërkesës shtypni „Ktheje në radhën e sektorit”. Kërkesa del sërish te „Të reja” për një koleg.',
  },
  {
    q: 'Qytetari ngarkoi mandat të gabuar.',
    a: 'Shtypni „Pagesa nuk është në rregull”, shkruani arsyen dhe refuzoni mandatin. Qytetari merr email dhe ngarkon një mandat tjetër.',
  },
  {
    q: 'A e sheh qytetari arsyen kur përgjegjësi kthen përgjigjen?',
    a: 'Jo. Arsyeja është vetëm për punonjësin. Qytetari sheh vetëm përgjigjen e miratuar.',
  },
  {
    q: 'A regjistrohen veprimet e mia?',
    a: 'Po. Çdo hyrje dhe çdo veprim mbi kërkesat dhe punonjësit regjistrohet te Auditimi, me emrin dhe orën.',
  },
];

export function StaffHelpPage() {
  const { data: me } = useStaffMe();
  const roles = me?.roles ?? [];
  const admin = roles.includes('ADMIN');
  const videos = VIDEOS.filter((v) => admin || roles.includes(v.role));

  return (
    <div className="staff-page help staff-help">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">Ndihmë për panelin</h1>
          <p className="page__lead">Manuali i panelit dhe videot udhëzuese sipas rolit tuaj.</p>
        </div>
      </div>

      <div className="help__top">
        <section className="panel help__manual" aria-labelledby="staff-manual-title">
          <div className="help__manual-icon" aria-hidden>
            <FileDown size={26} />
          </div>
          <div>
            <h2 className="panel__title" id="staff-manual-title">
              Manuali i panelit
            </h2>
            <p className="panel__desc">
              Udhëzues hap pas hapi me pamje nga ekrani për çdo rol: hyrja, radhët e kërkesave, verifikimi, shqyrtimi,
              miratimi dhe menaxhimi i punonjësve.
            </p>
            <a className="btn btn--primary" href={STAFF_MANUAL_URL} target="_blank" rel="noopener">
              <FileDown size={16} aria-hidden />
              Hap manualin (PDF)
            </a>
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

      <h2 className="help__h2">Videot udhëzuese</h2>
      {admin && <p className="staff-help__note">Si Superadmin shihni videot e të gjitha roleve.</p>}
      <div className="staff-help__videos">
        {videos.map((v) => (
          <article key={v.role} className="panel staff-help__video">
            <video
              controls
              preload="none"
              poster={`${BASE}/video-${v.file}.jpg`}
              src={`${BASE}/video-${v.file}.mp4`}
              aria-label={`Video: ${staffRoleLabels[v.role]}`}
            />
            <div className="staff-help__video-body">
              <span className="staff-help__kicker">
                <PlayCircle size={15} aria-hidden />
                {staffRoleLabels[v.role]}
              </span>
              <h3>{v.title}</h3>
              <ul>
                {v.topics.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>

      <h2 className="help__h2">Rrjedha e kërkesës</h2>
      <ol className="help__steps staff-help__flow">
        {FLOW.map((s, i) => (
          <li key={i}>
            <span className="help__step-n">{i + 1}</span>
            <strong>{s.who}</strong>
            <span>{s.text}</span>
          </li>
        ))}
      </ol>

      <h2 className="help__h2">Pyetje të shpeshta</h2>
      <div className="help__list">
        {FAQ.map((f) => (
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
