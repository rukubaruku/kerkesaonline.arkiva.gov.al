import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, AlertTriangle, UserCheck } from 'lucide-react';
import { idDetailsSchema, type IdDetailsInput, type MeResponse } from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { ApiError, api, setMe } from '../../lib/api';
import { CardPhoto } from './card-fields';

/** Hapi i tretë: profili te Informacioni, ose ngarkimi i kartës pas refuzimit */
export function StepId({ me, total }: { me: MeResponse; total: number }) {
  const latest = useQuery({ queryKey: ['id-latest', me.idStatus], queryFn: () => api.latestId() });
  if (me.idStatus === 'PER_KONTROLL_MANUAL') return <InReview />;
  if (latest.isLoading) return <div className="panel__body" style={{ minHeight: 240 }} />;
  return <Reupload note={latest.data?.reviewNote ?? null} total={total} />;
}

function InReview() {
  const navigate = useNavigate();
  return (
    <div className="enter">
      <div className="panel__body result">
        <div className="result__badge result__badge--info">
          <UserCheck size={26} />
        </div>
        <h2 className="panel__title">Profili juaj po verifikohet</h2>
        <p className="panel__desc">
          Një punonjës i Informacionit do të krahasojë kartën e identitetit me të dhënat tuaja dhe do t'ju njoftojë me
          email. Ndërkohë mund të filloni të plotësoni kërkesën; ajo dërgohet pasi të verifikohet profili juaj.
        </p>
      </div>
      <div className="panel__footer">
        <span />
        <Button
          variant="secondary"
          onClick={async () => {
            setMe(await api.me());
            navigate('/llogaria');
          }}
        >
          Shko te llogaria
        </Button>
      </div>
    </div>
  );
}

function Reupload({ note, total }: { note: string | null; total: number }) {
  const queryClient = useQueryClient();
  const [front, setFront] = useState<File | null>(null);
  const [frontError, setFrontError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<IdDetailsInput>({
    resolver: zodResolver(idDetailsSchema),
    mode: 'onTouched',
    defaultValues: { documentNumber: '' },
  });

  const missing = () => (front ? undefined : 'Fotoja e kartës së identitetit nuk mund të mungojë');

  const onSubmit = handleSubmit(
    async (data) => {
      const m = missing();
      if (m) return setFrontError(m);
      setFormError(null);
      const form = new FormData();
      form.append('documentNumber', data.documentNumber);
      form.append('front', front!);
      try {
        await api.submitId(form);
        setMe(await api.me());
        queryClient.invalidateQueries({ queryKey: ['me'] });
      } catch (e) {
        if (e instanceof ApiError) {
          const { front: fe, ...rest } = e.fieldErrors;
          if (fe) setFrontError(fe);
          Object.entries(rest).forEach(([k, msg]) => setError(k as keyof IdDetailsInput, { message: msg }));
          if (!fe && !Object.keys(rest).length) setFormError(e.message);
        } else setFormError('Ndodhi një gabim. Provoni përsëri.');
      }
    },
    () => setFrontError(missing()),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="enter">
      <div className="panel__body">
        <div className="step-head">
          <div>
            <h2 className="panel__title">Karta e identitetit</h2>
            <p className="panel__desc">
              Ngarkoni foton e anës së përparme të kartës dhe shkruani numrin e dokumentit. Profili shkon për verifikim
              te punonjësi i Informacionit.
            </p>
          </div>
          <span className="step-head__count">
            {total} / {total}
          </span>
        </div>

        {formError && (
          <div style={{ marginBottom: 20 }}>
            <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
          </div>
        )}
        {note && (
          <div style={{ marginBottom: 20 }}>
            <Alert
              tone="warn"
              icon={<AlertTriangle size={18} />}
              title="Punonjësi i arkivit nuk e verifikoi dot kartën"
            >
              <p style={{ whiteSpace: 'pre-line' }}>{note}</p>
              <p style={{ marginTop: 6 }}>Ngarkoni një foto të re të kartës.</p>
            </Alert>
          </div>
        )}

        <CardPhoto
          file={front}
          onChange={(f) => {
            setFront(f);
            if (f) setFrontError(undefined);
          }}
          error={frontError}
          onError={setFrontError}
        >
          <Field
            label="Numri i dokumentit"
            error={errors.documentNumber?.message}
            hint="Numri i kartës, p.sh. AA1234567"
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                mono
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="AA1234567"
                aria-describedby={describedBy}
                invalid={invalid}
                {...register('documentNumber')}
              />
            )}
          </Field>
        </CardPhoto>
      </div>

      <div className="panel__footer">
        <span />
        <Button type="submit" loading={isSubmitting}>
          Dërgo për verifikim
        </Button>
      </div>
    </form>
  );
}
