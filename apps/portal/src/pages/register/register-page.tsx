import { PageSkeleton } from '../../components/loading';
import { useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Check, IdCard, Lock, Mail, Smartphone } from 'lucide-react';
import { useMe, usePublicConfig } from '../../lib/api';
import { StepAccount } from './step-account';
import { StepEmail } from './step-email';
import { StepId } from './step-id';
import '../../styles/register.css';

const allSteps = [
  { title: 'Të dhënat dhe karta e identitetit', meta: 'Emri, kontakti, karta, fjalëkalimi' },
  { title: 'Konfirmimi i email-it', meta: 'Kod me 6 shifra' },
  { title: 'Verifikimi i profilit', meta: 'Nga punonjësi i Informacionit' },
];

export function RegisterPage() {
  const { data: me, isLoading } = useMe();
  const config = usePublicConfig();
  const [editingAccount, setEditingAccount] = useState(false);
  // Ridrejtojmë vetëm nëse qytetari erdhi këtu i verifikuar; ndryshe i tregojmë ekranin e suksesit
  const arrivedVerified = useRef<boolean | null>(null);

  if (isLoading || config.isLoading) return <PageSkeleton kind="form" />;
  arrivedVerified.current ??= !!me?.emailVerified && me.idStatus === 'E_VERIFIKUAR';
  if (arrivedVerified.current) return <Navigate to="/llogaria" replace />;

  // Pa verifikim karte: regjistrimi mbaron me konfirmimin e email-it
  const idStep = me ? me.idCheckRequired : (config.data?.idCheckRequired ?? true);
  if (me && !editingAccount && me.emailVerified && !idStep) return <Navigate to="/llogaria" replace />;
  const steps = idStep ? allSteps : allSteps.slice(0, 2);

  const current = !me || editingAccount ? 0 : !me.emailVerified ? 1 : me.idStatus === 'E_VERIFIKUAR' ? 3 : 2;

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Regjistrohuni për të aplikuar për kërkesa pronësore/biografike</h1>
        <p className="page__lead">
          Aplikoni për të dhëna biografike kudo që jeni, kryeni pagesën në bankë dhe merrni përgjigjen të nënshkruar
          elektronikisht.
        </p>
      </div>

      <div className="register">
        <aside className="register__aside">
          <ol className="steps" aria-label="Hapat e regjistrimit">
            {steps.map((s, i) => {
              const state = i < current ? 'done' : i === current ? 'current' : 'upcoming';
              return (
                <li
                  key={s.title}
                  className="step"
                  data-state={state}
                  aria-current={state === 'current' ? 'step' : undefined}
                >
                  <span className="step__dot" aria-hidden>
                    {state === 'done' ? <Check size={16} strokeWidth={2.5} /> : i + 1}
                  </span>
                  <span className="step__bar" aria-hidden />
                  <div>
                    <p className="step__title">{s.title}</p>
                    <p className="step__meta">{s.meta}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="aside-note">
            <p className="aside-note__title">Çfarë ju duhet</p>
            <ul className="aside-list">
              <li>
                <Mail size={15} aria-hidden /> Një adresë email-i
              </li>
              <li>
                <Smartphone size={15} aria-hidden /> Numri i celularit
              </li>
              <li>
                <IdCard size={15} aria-hidden /> Foto e kartës së identitetit
              </li>
            </ul>
          </div>
          <div className="aside-note" style={{ marginTop: 12 }}>
            <p className="aside-note__title">
              <Lock size={15} aria-hidden /> Të dhënat tuaja
            </p>
            Përdoren vetëm për kërkesat tuaja në arkiv dhe ruhen të enkriptuara.
          </div>
        </aside>

        <section className="panel" aria-live="polite">
          {current === 0 && (
            <StepAccount
              key={me?.email ?? 'new'}
              hasCard={!!me}
              onSaved={() => setEditingAccount(false)}
              total={steps.length}
              defaults={
                me
                  ? {
                      firstName: me.firstName,
                      fatherName: me.fatherName,
                      lastName: me.lastName,
                      email: me.email,
                      phone: me.phone,
                    }
                  : undefined
              }
            />
          )}
          {current === 1 && me && (
            <StepEmail me={me} onChangeEmail={() => setEditingAccount(true)} total={steps.length} />
          )}
          {current >= 2 && me && idStep && <StepId me={me} total={steps.length} />}
        </section>
      </div>
    </div>
  );
}
