import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, LogOut } from 'lucide-react';
import { api, setMe, useMe } from '../lib/api';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../config';

export function Layout({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const navigate = useNavigate();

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
            <span className="brand__seal" aria-hidden>
              <Archive size={20} strokeWidth={1.75} />
            </span>
            <span>
              <span className="brand__name">Drejtoria e Përgjithshme e Arkivave</span>
              <span className="brand__sub" style={{ display: 'block' }}>
                Arkiva Online<span className="hide-sm"> · Kërkesa për të dhëna biografike dhe pronësore</span>
              </span>
            </span>
          </Link>
          <div className="header-actions">
            {me ? (
              <>
                <span className="hide-sm">
                  {me.firstName} {me.lastName}
                </span>
                <button className="btn btn--ghost btn--sm" onClick={logout}>
                  <LogOut size={16} aria-hidden />
                  Dilni
                </button>
              </>
            ) : null}
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>© {new Date().getFullYear()} Drejtoria e Përgjithshme e Arkivave</span>
          <span>
            Ndihmë: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> · {SUPPORT_PHONE}
          </span>
        </div>
      </footer>
    </>
  );
}
