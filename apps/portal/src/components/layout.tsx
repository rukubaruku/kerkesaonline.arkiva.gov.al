import { useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FileDown, HelpCircle, LogOut } from 'lucide-react';
import { api, setMe, useMe } from '../lib/api';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../config';
import { Logo, ThemeToggle, LangToggle } from './brand';
import { PrivacyDialog } from './privacy-dialog';
import { CitizenBell } from './citizen-bell';

export function Layout({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const privacyRef = useRef<HTMLDialogElement>(null);

  const logout = async () => {
    await api.logout().catch(() => undefined);
    setMe(null);
    navigate('/hyrje');
  };

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <Link to="/" className="brand" aria-label="Arkiva Online, faqja kryesore">
            <Logo />
            <span className="brand__text">
              <span className="brand__name">Drejtoria e Përgjithshme e Arkivave</span>
              <span className="brand__sub">Arkiva Online · Kërkesat për të dhëna biografike dhe pronësore</span>
            </span>
          </Link>
          <div className="header-actions">
            <Link to="/ndihme" className="header-help" aria-current={pathname === '/ndihme' ? 'page' : undefined} data-slot="help">
              <HelpCircle size={16} aria-hidden />
              <span>Ndihmë</span>
            </Link>
            <LangToggle />
            <ThemeToggle />
            {me && (
              <>
                {me.emailVerified && <CitizenBell unread={me.unreadNotifications} />}
                {me.emailVerified ? (
                  <Link
                    to="/profili"
                    className="header-user header-user--link hide-sm"
                    title="Profili im"
                    aria-current={pathname === '/profili' ? 'page' : undefined}
                  >
                    {me.firstName} {me.lastName}
                  </Link>
                ) : (
                  <span className="header-user hide-sm">
                    {me.firstName} {me.lastName}
                  </span>
                )}
                <button className="btn btn--secondary btn--sm" onClick={logout}>
                  <LogOut size={15} aria-hidden />
                  Dilni
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main>
        <div className="route-enter" key={pathname}>
          {children}
        </div>
      </main>
      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__org">
            <Logo />
            <div>
              <h2>Drejtoria e Përgjithshme e Arkivave</h2>
              <p>Shërbim elektronik për kërkesat për të dhëna biografike dhe pronësore.</p>
            </div>
          </div>
          <div>
            <h2>Ndihmë për kërkesat</h2>
            <p>
              <Link to="/ndihme">Pyetje të shpeshta</Link>
            </p>
            <p>
              <a href="/manuali-i-perdorimit.pdf" target="_blank" rel="noopener" className="footer-manual">
                <FileDown size={14} aria-hidden />
                Manuali i përdorimit (PDF)
              </a>
            </p>
            <p>
              <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
            </p>
            <p>
              <a href={`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`}>{SUPPORT_PHONE}</a>
            </p>
          </div>
          <div>
            <h2>Informacion</h2>
            <p>
              <a href="https://arkiva.gov.al" rel="noopener">
                arkiva.gov.al
              </a>
            </p>
            <p>
              <button type="button" className="linklike" style={{ color: 'var(--ink-2)' }} onClick={() => privacyRef.current?.showModal()}>
                Njoftimi për privatësinë
              </button>
            </p>
          </div>
        </div>
        <div className="site-footer__legal">
          <div>
            <span>© {new Date().getFullYear()} Drejtoria e Përgjithshme e Arkivave</span>
            <span>Të dhënat tuaja përpunohen sipas ligjit për mbrojtjen e të dhënave personale.</span>
          </div>
        </div>
        <PrivacyDialog ref={privacyRef} />
      </footer>
    </>
  );
}
