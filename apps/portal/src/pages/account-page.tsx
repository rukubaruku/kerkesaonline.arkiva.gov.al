import { Navigate } from 'react-router-dom';
import { BookUser, CheckCircle2, Clock, Landmark } from 'lucide-react';
import { formatMobile } from '@arkiva/shared';
import { useMe } from '../lib/api';

/** Faqja e llogarisë. Kërkesat do të shtohen këtu në hapin tjetër. */
export function AccountPage() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return null;
  if (!me) return <Navigate to="/hyrje" replace />;
  if (!me.emailVerified || (me.idStatus !== 'E_VERIFIKUAR' && me.idStatus !== 'PER_KONTROLL_MANUAL')) {
    return <Navigate to="/regjistrim" replace />;
  }

  const verified = me.idStatus === 'E_VERIFIKUAR';

  return (
    <div className="page">
      <div className="page__head">
        <p className="eyebrow">Llogaria ime</p>
        <h1 className="page__title">Mirë se vini, {me.firstName}</h1>
        <p className="page__lead">Këtu do të bëni dhe do të ndiqni kërkesat tuaja në arkiv.</p>
      </div>

      <div className="account">
        <section className="panel">
          <div className="panel__body">
            <h2 className="panel__title">Kërkesë e re</h2>
            <p className="panel__desc">Zgjidhni llojin e të dhënave që kërkoni.</p>
            <div className="services">
              <article className="service">
                <BookUser size={22} className="service__icon" aria-hidden />
                <h3 className="service__title">Të dhëna biografike</h3>
                <p className="service__desc">Dokumente personale, shkollore, vite pune, të përndjekur politikë, veteranë.</p>
                <p className="service__fee">
                  500 lekë · normal <span>23 ditë pune</span>
                  <br />
                  4.000 lekë · i përshpejtuar <span>deri në 3 ditë pune</span>
                </p>
                <button className="btn btn--secondary btn--sm" disabled>
                  Së shpejti
                </button>
              </article>
              <article className="service">
                <Landmark size={22} className="service__icon" aria-hidden />
                <h3 className="service__title">Të dhëna pronësore</h3>
                <p className="service__desc">Origjina e pronës, leje ndërtimi, akte noteriale, shpronësime, privatizime.</p>
                <p className="service__fee">
                  1.500 lekë · normal <span>23 ditë pune</span>
                  <br />
                  10.000 lekë · i përshpejtuar <span>deri në 5 ditë pune</span>
                </p>
                <button className="btn btn--secondary btn--sm" disabled>
                  Së shpejti
                </button>
              </article>
            </div>
          </div>
        </section>

        <aside className="panel">
          <div className="panel__body">
            <h2 className="panel__title" style={{ fontSize: 16 }}>
              Të dhënat e llogarisë
            </h2>
            <dl className="facts">
              <dt>Emri</dt>
              <dd>
                {me.firstName} {me.lastName}
              </dd>
              <dt>Atësia</dt>
              <dd>{me.fatherName}</dd>
              <dt>Email</dt>
              <dd style={{ wordBreak: 'break-all' }}>{me.email}</dd>
              <dt>Celulari</dt>
              <dd>{formatMobile(me.phone)}</dd>
            </dl>
            <ul className="status-list">
              <li data-ok>
                <CheckCircle2 size={16} aria-hidden /> Email-i i konfirmuar
              </li>
              {verified ? (
                <li data-ok>
                  <CheckCircle2 size={16} aria-hidden /> Karta e identitetit e verifikuar
                </li>
              ) : (
                <li>
                  <Clock size={16} aria-hidden /> Karta në kontroll nga një punonjës
                </li>
              )}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
