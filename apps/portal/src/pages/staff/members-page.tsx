import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, CheckCircle2, Copy, KeyRound, Pencil, UserPlus, X } from 'lucide-react';
import {
  INSTITUTIONS,
  institutionLabel,
  institutionLabels,
  STAFF_ROLES,
  staffMemberSchema,
  staffRoleDescriptions,
  staffRoleLabels,
  type StaffMember,
  type StaffMemberInput,
  type StaffMemberSaved,
} from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { ApiError, queryClient } from '../../lib/api';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';
import { formatDateTime } from '../request/format';

/** Fjalëkalimi i përkohshëm: shfaqet një herë, me buton kopjimi */
function TempPassword({ saved, onClose }: { saved: StaffMemberSaved; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const m = saved.member;
  return (
    <div className="temp-pass" role="status">
      <div className="temp-pass__head">
        <CheckCircle2 size={18} aria-hidden />
        <strong>
          Fjalëkalimi i përkohshëm për {m.firstName} {m.lastName}
        </strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Mbyll">
          <X size={16} />
        </button>
      </div>
      <div className="temp-pass__value">
        <code className="mono">{saved.tempPassword}</code>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => navigator.clipboard?.writeText(saved.tempPassword ?? '').then(() => setCopied(true))}
        >
          <Copy size={15} aria-hidden /> {copied ? 'U kopjua' : 'Kopjo'}
        </Button>
      </div>
      <p>
        Jepjani punonjësit personalisht, bashkë me email-in <strong>{m.email}</strong> dhe adresën e panelit{' '}
        <span className="mono">{location.origin}/staf</span>. Në hyrjen e parë do ta zëvendësojë me një fjalëkalim të
        vetin. Ky fjalëkalim nuk shfaqet më pasi ta mbyllni.
      </p>
    </div>
  );
}

function MemberDialog({
  member,
  me,
  onClose,
  onSaved,
}: {
  member: StaffMember | null;
  me: { id: string };
  onClose: () => void;
  onSaved: (s: StaffMemberSaved) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<StaffMemberInput>({
    resolver: zodResolver(staffMemberSchema),
    defaultValues: member
      ? {
          email: member.email,
          firstName: member.firstName,
          lastName: member.lastName,
          roles: member.roles,
          institution: member.institution,
        }
      : { email: '', firstName: '', lastName: '', roles: [], institution: null },
  });
  const roles = watch('roles');
  const institution = watch('institution');

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      onSaved(member ? await staffApi.updateMember(member.id, data) : await staffApi.createMember(data));
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) {
        for (const [k, v] of Object.entries(e.fieldErrors)) setFieldError(k as keyof StaffMemberInput, { message: v });
      } else setError(errorText(e));
    }
  });

  const self = member?.id === me.id;
  return (
    <dialog ref={ref} className="dialog member-dialog" onClose={onClose} aria-labelledby="member-title">
      <form onSubmit={onSubmit} noValidate>
        <div className="dialog__head">
          <h2 id="member-title" style={{ margin: 0, fontSize: 18 }}>
            {member ? `${member.firstName} ${member.lastName}` : 'Punonjës i ri'}
          </h2>
          <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label="Mbyll">
            <X size={18} />
          </button>
        </div>
        <div className="dialog__body">
          {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
          <div className="grid grid--2">
            <Field label="Emri" error={errors.firstName?.message}>
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  invalid={p.invalid}
                  autoComplete="off"
                  {...register('firstName')}
                />
              )}
            </Field>
            <Field label="Mbiemri" error={errors.lastName?.message}>
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  invalid={p.invalid}
                  autoComplete="off"
                  {...register('lastName')}
                />
              )}
            </Field>
          </div>
          <Field label="Email-i i punës" error={errors.email?.message} hint="Me këtë email hyn në panel.">
            {(p) => (
              <Input
                id={p.id}
                type="email"
                aria-describedby={p.describedBy}
                invalid={p.invalid}
                autoComplete="off"
                {...register('email')}
              />
            )}
          </Field>
          <fieldset className="role-picker" aria-invalid={!!errors.roles || undefined}>
            <legend>Rolet</legend>
            {STAFF_ROLES.map((r) => {
              const checked = roles.includes(r);
              const locked = self && r === 'ADMIN';
              return (
                <Fragment key={r}>
                  <label className="role-option" data-checked={checked || undefined}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() =>
                        setValue('roles', checked ? roles.filter((x) => x !== r) : [...roles, r], {
                          shouldValidate: !!errors.roles,
                        })
                      }
                    />
                    <span>
                      <strong>{staffRoleLabels[r]}</strong>
                      <small>{locked ? 'Nuk mund t’ia hiqni vetes këtë rol.' : staffRoleDescriptions[r]}</small>
                    </span>
                  </label>
                  {r === 'SPECIALIST' && checked && (
                    <div
                      className="role-sub enter"
                      role="radiogroup"
                      aria-label="Institucioni"
                      aria-invalid={!!errors.institution || undefined}
                    >
                      <div className="chips__list">
                        {INSTITUTIONS.map((i) => (
                          <label key={i} className="chip" data-checked={institution === i || undefined}>
                            <input
                              type="radio"
                              name="institution"
                              checked={institution === i}
                              onChange={() => setValue('institution', i, { shouldValidate: !!errors.institution })}
                            />
                            <Check size={14} aria-hidden className="chip__tick" />
                            {institutionLabels[i]}
                          </label>
                        ))}
                      </div>
                      {errors.institution && (
                        <p className="field__error" role="alert">
                          <AlertCircle size={14} aria-hidden />
                          {errors.institution.message}
                        </p>
                      )}
                    </div>
                  )}
                </Fragment>
              );
            })}
            {errors.roles && (
              <p className="field__error" role="alert">
                <AlertCircle size={14} aria-hidden />
                {errors.roles.message}
              </p>
            )}
          </fieldset>
          {!member && (
            <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
              Sistemi krijon një fjalëkalim të përkohshëm që e shihni vetëm ju, një herë.
            </p>
          )}
        </div>
        <div className="dialog__foot" style={{ gap: 8 }}>
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
            Anulo
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {member ? 'Ruaj ndryshimet' : 'Krijo punonjësin'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

/** Konfirmimi i veprimeve që prekin hyrjen e punonjësit */
function ConfirmDialog({
  title,
  children,
  action,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  action: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose}>
      <div className="dialog__head">
        <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
      </div>
      <div className="dialog__body">
        {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
        {children}
      </div>
      <div className="dialog__foot" style={{ gap: 8 }}>
        <Button variant="ghost" onClick={() => ref.current?.close()}>
          Anulo
        </Button>
        <Button
          loading={busy}
          className={danger ? 'btn--danger' : undefined}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
              ref.current?.close();
            } catch (e) {
              setError(errorText(e));
              setBusy(false);
            }
          }}
        >
          {action}
        </Button>
      </div>
    </dialog>
  );
}

type Pending = { kind: 'toggle' | 'reset'; member: StaffMember };

export function MembersPage() {
  const { data: me } = useStaffMe();
  const q = useQuery({
    queryKey: ['staff-members'],
    queryFn: staffApi.members,
    enabled: !!me?.roles.includes('ADMIN'),
  });
  const [editing, setEditing] = useState<StaffMember | 'new' | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [saved, setSaved] = useState<StaffMemberSaved | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['staff-members'] });
  const done = (s: StaffMemberSaved, text?: string) => {
    refresh();
    setSaved(s.tempPassword ? s : null);
    setNotice(s.tempPassword ? null : (text ?? null));
  };

  if (me && !me.roles.includes('ADMIN')) return <Navigate to="/staf" replace />;
  const all = q.data ?? [];
  const inactive = all.filter((m) => !m.active).length;
  const rows = showInactive ? all : all.filter((m) => m.active);

  return (
    <div className="staff-page">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">Punonjësit</h1>
          <p className="page__lead">Llogaritë e panelit dhe rolet. Çdo ndryshim shkon në regjistër.</p>
        </div>
        <Button onClick={() => setEditing('new')}>
          <UserPlus size={16} aria-hidden /> Shto punonjës
        </Button>
      </div>

      {saved && (
        <div style={{ marginBottom: 18 }}>
          <TempPassword saved={saved} onClose={() => setSaved(null)} />
        </div>
      )}
      {notice && (
        <div style={{ marginBottom: 18 }}>
          <Alert tone="ok" icon={<CheckCircle2 size={18} />} title={notice} />
        </div>
      )}

      {q.error ? (
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(q.error)} />
      ) : (
        <div className="table-wrap" aria-busy={q.isFetching || undefined}>
          <table className="table members">
            <thead>
              <tr>
                <th>Punonjësi</th>
                <th>Rolet</th>
                <th className="hide-md">Hyrja e fundit</th>
                <th>
                  <span className="sr-only">Veprimet</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} data-inactive={!m.active || undefined}>
                  <td>
                    <strong className="members__name">
                      {m.firstName} {m.lastName}
                      {m.id === me?.id && <span className="muted"> (ju)</span>}
                    </strong>
                    <span className="members__email">{m.email}</span>
                    {!m.active && <span className="tag tag--off">Joaktiv</span>}
                    {m.active && m.mustChangePassword && <span className="tag tag--warn">Pret hyrjen e parë</span>}
                  </td>
                  <td>
                    <div className="role-tags">
                      {m.roles.map((r) => (
                        <span key={r} className="role-tag" data-role={r}>
                          {staffRoleLabels[r]}
                          {r === 'SPECIALIST' && m.institution && ` · ${institutionLabel(m.institution)}`}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="hide-md muted">{m.lastLoginAt ? formatDateTime(m.lastLoginAt) : 'Asnjëherë'}</td>
                  <td>
                    <div className="members__actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Ndrysho"
                        aria-label={`Ndrysho ${m.firstName} ${m.lastName}`}
                        onClick={() => setEditing(m)}
                      >
                        <Pencil size={16} />
                      </button>
                      {m.id !== me?.id && m.active && (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Fjalëkalim i ri i përkohshëm"
                          aria-label={`Fjalëkalim i ri për ${m.firstName} ${m.lastName}`}
                          onClick={() => setPending({ kind: 'reset', member: m })}
                        >
                          <KeyRound size={16} />
                        </button>
                      )}
                      {m.id !== me?.id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className={m.active ? 'btn--danger-text' : undefined}
                          onClick={() => setPending({ kind: 'toggle', member: m })}
                        >
                          {m.active ? 'Çaktivizo' : 'Aktivizo'}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {q.data && rows.length === 0 && <p className="table__empty">Nuk ka punonjës.</p>}
        </div>
      )}
      {inactive > 0 && (
        <button type="button" className="linklike" style={{ marginTop: 14 }} onClick={() => setShowInactive((v) => !v)}>
          {showInactive ? 'Fshih punonjësit joaktivë' : `Shfaq punonjësit joaktivë (${inactive})`}
        </button>
      )}

      {editing && me && (
        <MemberDialog
          member={editing === 'new' ? null : editing}
          me={me}
          onClose={() => setEditing(null)}
          onSaved={(s) => {
            setEditing(null);
            done(s, `Ndryshimet për ${s.member.firstName} ${s.member.lastName} u ruajtën.`);
            if (s.member.id === me.id) queryClient.invalidateQueries({ queryKey: ['staff-me'] });
          }}
        />
      )}

      {pending?.kind === 'reset' && (
        <ConfirmDialog
          title="Fjalëkalim i ri i përkohshëm"
          action="Krijo fjalëkalimin"
          onClose={() => setPending(null)}
          onConfirm={async () => done(await staffApi.resetMemberPassword(pending.member.id))}
        >
          <p style={{ margin: 0 }}>
            {pending.member.firstName} {pending.member.lastName} del menjëherë nga paneli. Fjalëkalimi i vjetër nuk vlen
            më; me të riun duhet të vendosë një fjalëkalim të vetin.
          </p>
        </ConfirmDialog>
      )}
      {pending?.kind === 'toggle' && (
        <ConfirmDialog
          title={pending.member.active ? 'Çaktivizo punonjësin' : 'Aktivizo punonjësin'}
          action={pending.member.active ? 'Çaktivizo' : 'Aktivizo'}
          danger={pending.member.active}
          onClose={() => setPending(null)}
          onConfirm={async () => {
            const m = pending.member;
            done(
              await staffApi.setMemberActive(m.id, !m.active),
              m.active ? `${m.firstName} ${m.lastName} u çaktivizua.` : `${m.firstName} ${m.lastName} u aktivizua.`,
            );
          }}
        >
          {pending.member.active ? (
            <>
              <p style={{ margin: 0 }}>
                {pending.member.firstName} {pending.member.lastName} del menjëherë nga paneli dhe nuk hyn dot më.
                Historiku i veprimeve ruhet.
              </p>
            </>
          ) : (
            <p style={{ margin: 0 }}>
              {pending.member.firstName} {pending.member.lastName} mund të hyjë përsëri me fjalëkalimin e vet. Nëse e ka
              harruar, krijoni një fjalëkalim të ri pas aktivizimit.
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
