import { useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { api, setMe, useMe } from '../lib/api';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../config';
import { Logo, ThemeToggle } from './brand';
import { PrivacyDialog } from './privacy-dialog';

export function Layout({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const privacyRef = useRef<HTMLDialogElement>(null);

  const logout = async () => {
    await api.logout().catch(() => undefined);
    setMe(null);
    navigate('/hyrje');
  };

  return (
    <>
      <div className="gov-bar">
        <div className="gov-bar__inner">
          <span>Republika e Shqipërisë</span>
          <ThemeToggle />
        </div>
      </div>
      <header className="site-header">
        <div className="site-header__inner">
          <Link to="/" className="brand" aria-label="Arkiva Online, faqja kryesore">
            <Logo />
            <span className="brand__text">
              <span className="brand__name">Drejtoria e Përgjithshme e Arkivave</span>
              <span className="brand__sub">Arkiva Online · Kërkesat për të dhëna biografike dhe pronësore</span>
            </span>
          </Link>
          {me ? (
            <div className="header-actions">
              <span className="header-user hide-sm">
                {me.firstName} {me.lastName}
              </span>
              <button className="btn btn--secondary btn--sm" onClick={logout}>
                <LogOut size={15} aria-hidden />
                Dilni
              </button>
            </div>
          ) : null}
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__org">
            <Logo />
            <div>
              <h2>Drejtoria e Përgjithshme e Arkivave</h2>
              <p>Arkiva Online është shërbimi elektronik për kërkesat e qytetarëve për të dhëna biografike dhe pronësore.</p>
            </div>
          </div>
          <div>
            <h2>Ndihmë për kërkesat</h2>
            <p>
              <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
            </p>
            <p>{SUPPORT_PHONE}</p>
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
