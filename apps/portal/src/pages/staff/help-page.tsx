import { ChevronDown, FileDown, PlayCircle } from 'lucide-react';
import { staffRoleDescriptions, staffRoleLabels, type StaffRole } from '@arkiva/shared';
import { useStaffMe } from '../../lib/staff-api';

/** Materialet e panelit, në portal/public/udhezime-stafi: një manual dhe një video për çdo rol */
const BASE = '/udhezime-stafi';

const MATERIALS: { role: StaffRole; file: string; title: string; topics: string[] }[] = [
  {
    role: 'INFORMACION',
    file: 'informacioni',
    title: 'Pagesat, printimi, dërgimi te specialistët dhe ankimet',
    topics: [
      'Kontrolli i mandatit dhe i dokumentacionit',
      'Pranimi, kthimi për plotësim ose refuzimi',
      'Printimi i kërkesës për protokoll',
      'Dërgimi te specialistët e AQSH, ASHV, FA, MB',
      'Verifikimi i pagesës për fletët e përgjigjes',
      'Shqyrtimi i ankimeve',
    ],
  },
  {
    role: 'SPECIALIST',
    file: 'specialisti',
    title: 'Zgjidhja e kërkesave',
    topics: [
      'Kërkesat për zgjidhje të institucionit tuaj',
      'Ngarkimi i përgjigjes (PDF)',
      'Numri i fletëve të përgjigjes',
      'Specialisti i fundit dhe fatura e përbashkët',
      'Rihapja e përgjigjes',
    ],
  },
  {
    role: 'NENSHKRUES',
    file: 'nenshkruesi',
    title: 'Nënshkrimi dhe dërgimi i përgjigjes',
    topics: [
      'Kërkesat për nënshkrim',
      'Shkarkimi i përgjigjeve të specialistëve',
      'Ngarkimi i shkresës së nënshkruar',
      'Dërgimi te qytetari',
    ],
  },
  {
    role: 'ADMIN',
    file: 'superadmini',
    title: 'Punonjësit, auditimi dhe përkthimet',
    topics: [
      'Shtimi i punonjësve, rolet dhe institucioni',
      'Fjalëkalimi i përkohshëm dhe çaktivizimi',
      'Auditimi i veprimeve',
      'Përkthimet në anglisht',
    ],
  },
];

const ALL: StaffRole[] = ['INFORMACION', 'SPECIALIST', 'NENSHKRUES', 'ADMIN'];
const STAFF: StaffRole[] = ['INFORMACION', 'SPECIALIST', 'NENSHKRUES'];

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
    a: 'Sistemi vetëm printon kërkesën („Printo kërkesën (PDF)”). Numrin e protokollit e shkruani në kërkesën e printuar; nuk hidhet në sistem.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Kujt ia dërgoj kërkesën?',
    a: 'Te „Dërgo te specialistët” zgjidhni një ose më shumë institucione (AQSH, ASHV, FA, MB), sipas asaj që kërkohet. Specialistët e secilit institucion e shohin menjëherë te „Për zgjidhje”.',
    roles: ['INFORMACION'],
  },
  {
    q: 'Kush e dërgon faturën e fletëve?',
    a: 'Specialisti i fundit që dërgon përgjigjen. Sistemi mbledh fletët e të gjitha institucioneve dhe i dërgon qytetarit një faturë të përbashkët. Ju verifikoni mandatin e pagesës.',
    roles: ['INFORMACION', 'SPECIALIST'],
  },
  {
    q: 'Çfarë skedari ngarkoj si përgjigje?',
    a: 'Dokumentet që vërtetojnë përgjigjen, vetëm në PDF, deri në 20 MB për skedar. Mund të ngarkoni më shumë se një skedar. Qytetari i merr bashkë me shkresën e Nënshkruesit; specialistët e institucioneve të tjera nuk i shohin.',
    roles: ['SPECIALIST'],
  },
  {
    q: 'Gabova numrin e fletëve.',
    a: 'Derisa të mos kenë dërguar përgjigjen të gjithë specialistët, shtypni „Rihape për ta ndryshuar” dhe dërgojeni sërish. Pasi del fatura, numri nuk ndryshohet më.',
    roles: ['SPECIALIST'],
  },
  {
    q: 'Përgjigjja nuk ka fletë për pagesë.',
    a: 'Shkruani 0 te numri i fletëve. Nëse të gjitha institucionet kanë 0 fletë, qytetari nuk paguan dhe kërkesa kalon direkt te Nënshkruesi.',
    roles: ['SPECIALIST'],
  },
  {
    q: 'Çfarë ngarkoj si Nënshkrues?',
    a: 'Vetëm një shkresë PDF me përmbledhjen e përgjigjes, të nënshkruar elektronikisht me mjetin tuaj. Dokumentet që vërtetojnë përgjigjen i ngarkojnë specialistët; kur dërgoni, qytetari merr shkresën tuaj bashkë me to.',
    roles: ['NENSHKRUES'],
  },
  {
    q: 'Pse nuk aktivizohet „Dërgo te qytetari”?',
    a: 'Butoni aktivizohet pasi Informacioni të konfirmojë pagesën për fletët dhe pasi të keni ngarkuar shkresën e nënshkruar.',
    roles: ['NENSHKRUES'],
  },
  {
    q: 'Deri kur mund të ankohet qytetari?',
    a: 'Brenda 14 ditëve kalendarike nga dërgimi i përgjigjes, një herë për çdo përgjigje. Përgjigjja e rishikuar dërgohet pa pagesë të re.',
    roles: ALL,
  },
  {
    q: 'Si trajtohet ankimi?',
    a: 'Informacioni e refuzon me arsye ose ua kthen specialistëve. Specialistët ngarkojnë dokumentet e rishikuara, Nënshkruesi ngarkon shkresën e re të nënshkruar dhe ia dërgon qytetarit pa pagesë të re.',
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

/** Manualet dhe videot po ribëhen për rrjedhën e re; deri atëherë shfaqet një njoftim në vend të tyre */
const MATERIALS_READY = false;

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

      {MATERIALS_READY ? (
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
                  Udhëzues hap pas hapi me pamje nga ekrani: hyrja në panel, menutë dhe çdo veprim që bëni në rolin
                  tuaj.
                </p>
                <div className="staff-help__manuals">
                  {mine.map((m) => (
                    <a
                      key={m.role}
                      className="btn btn--primary"
                      href={manualUrl(m.file)}
                      target="_blank"
                      rel="noopener"
                    >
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
        </>
      ) : (
        <div className="help__top">
          <section className="panel help__manual" aria-labelledby="staff-manual-title">
            <div className="help__manual-icon" aria-hidden>
              <FileDown size={26} />
            </div>
            <div>
              <h2 className="panel__title" id="staff-manual-title">
                Manuali dhe videoja po përditësohen
              </h2>
              <p className="panel__desc">
                Materialet udhëzuese po ribëhen sipas rrjedhës së re të punës. Ndërkohë, pyetjet më poshtë shpjegojnë
                çdo veprim të rolit tuaj.
              </p>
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
      )}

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
