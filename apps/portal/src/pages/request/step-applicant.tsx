import { useState } from 'react';
import { Ban, ShieldCheck, UserRound } from 'lucide-react';
import { biographicRelations, propertyRelations, type RequestRelation } from '@arkiva/shared';
import { Alert, Field, Input } from '../../components/form';
import { ChoiceCards, YesNo } from '../../components/choice';
import { setter, type StepProps } from './types';

type RelationChoice = RequestRelation | 'TJETER';

export function StepApplicant({ form, values, err, detail }: StepProps) {
  const { register } = form;
  const set = setter(form);
  const [other, setOther] = useState(false);
  const a = detail.account;
  const proxy = values.applicantRole === 'I_AUTORIZUAR';
  const property = detail.serviceType === 'PRONESORE';
  const applicantName = proxy
    ? `${values.applicantFirstName} ${values.applicantLastName}`.trim() || 'kërkuesi'
    : `${a.firstName} ${a.lastName}`;

  return (
    <>
      <ChoiceCards
        name="applicantRole"
        legend="Si aplikoni?"
        columns={2}
        value={values.applicantRole}
        onChange={(v) => set('applicantRole', v)}
        options={[
          {
            value: 'KERKUES',
            label: 'Për veten ose për një paraardhës',
            desc: 'Ju jeni kërkuesi. Të dhënat tuaja merren nga karta e verifikuar.',
          },
          {
            value: 'I_AUTORIZUAR',
            label: 'Me prokurë',
            desc: 'Aplikoni në emër të një personi tjetër. Prokura është e detyrueshme.',
          },
        ]}
      />

      {proxy ? (
        <>
          <h3 className="section-label">Kërkuesi: personi që ju ka dhënë prokurën</h3>
          <div className="grid grid--3">
            <Field label="Emri" error={err('applicantFirstName')}>
              {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={60} autoComplete="off" {...register('applicantFirstName')} />}
            </Field>
            <Field label="Atësia" error={err('applicantFatherName')}>
              {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={60} autoComplete="off" {...register('applicantFatherName')} />}
            </Field>
            <Field label="Mbiemri" error={err('applicantLastName')}>
              {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={60} autoComplete="off" {...register('applicantLastName')} />}
            </Field>
            <Field label="Celulari" optional>
              {(p) => <Input id={p.id} aria-describedby={p.describedBy} inputMode="tel" maxLength={30} autoComplete="off" {...register('applicantPhone')} />}
            </Field>
            <div className="span-2">
              <Field label="Adresa" optional>
                {(p) => <Input id={p.id} aria-describedby={p.describedBy} maxLength={190} autoComplete="off" {...register('applicantAddress')} />}
              </Field>
            </div>
          </div>
          <p className="note">
            <UserRound size={15} aria-hidden />I autorizuari jeni ju: {a.firstName} {a.fatherName} {a.lastName}.
          </p>
        </>
      ) : (
        <div className="identity">
          <ShieldCheck size={20} aria-hidden />
          <div>
            <p className="identity__name">
              {a.firstName} {a.fatherName} {a.lastName}
            </p>
            <p className="identity__meta">
              Kërkuesi{a.idVerified ? ', sipas kartës së identitetit të verifikuar' : ''}
            </p>
          </div>
        </div>
      )}

      <h3 className="section-label">{property ? 'Pronari: në emër të kujt ka qenë prona?' : 'Për kë kërkoni të dhëna?'}</h3>
      <ChoiceCards<RelationChoice>
        name="relation"
        legend={property ? `Lidhja e ${proxy ? 'kërkuesit' : 'juaj'} me pronarin` : `Lidhja e personit me ${proxy ? 'kërkuesin' : 'ju'}`}
        columns={2}
        value={other ? 'TJETER' : values.relation}
        error={other ? undefined : err('relation')}
        onChange={(v) => {
          if (v === 'TJETER') {
            setOther(true);
            set('relation', null);
          } else {
            setOther(false);
            set('relation', v);
          }
        }}
        options={[
          ...(property ? propertyRelations : biographicRelations).map((r) => ({
            value: r.value as RelationChoice,
            label: r.value === 'VETE_PERSONI' && property ? 'Vetë pronari' : r.label,
            desc: 'desc' in r ? r.desc : undefined,
          })),
          { value: 'TJETER', label: 'Tjetër (xhaxha, dajë, teze, hallë…)' },
        ]}
      />

      {other && (
        <div style={{ marginTop: 16 }}>
          <Alert tone="warn" icon={<Ban size={18} />} title="Kjo lidhje nuk pranohet">
            {property ? (
              <>
                Të dhënat pronësore u jepen trashëgimtarëve të pronës dhe përfaqësuesve të tyre ligjorë. Nipat dhe mbesat
                nuk mund të aplikojnë për pronën e xhaxhait, dajës, tezes ose hallës, përveçse kur janë trashëgimtarë me akt
                trashëgimie: atëherë zgjidhni „Trashëgimtar tjetër”.
              </>
            ) : (
              <>
                Të dhënat biografike jepen vetëm për vetë personin dhe për paraardhësit e tij në vijë të drejtë: prindër,
                gjyshër, stërgjyshër, katragjyshër. Nipat dhe mbesat nuk mund të aplikojnë për xhaxhain, dajën, tezen ose
                hallën. Mund të aplikojë një pasardhës në vijë të drejtë i personit, ose ju me prokurë prej tij.
              </>
            )}
          </Alert>
        </div>
      )}

      {values.relation && values.relation !== 'VETE_PERSONI' && (
        <div className="grid grid--3" style={{ marginTop: 22 }}>
          <Field label={property ? 'Emri i pronarit' : 'Emri i personit'} error={err('subjectFirstName')}>
            {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={60} autoComplete="off" {...register('subjectFirstName')} />}
          </Field>
          <Field label="Atësia" optional>
            {(p) => <Input id={p.id} aria-describedby={p.describedBy} maxLength={60} autoComplete="off" {...register('subjectFatherName')} />}
          </Field>
          <Field label="Mbiemri" error={err('subjectLastName')}>
            {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={60} autoComplete="off" {...register('subjectLastName')} />}
          </Field>
        </div>
      )}

      {values.relation === 'VETE_PERSONI' && (
        <p className="note" style={{ marginTop: 16 }}>
          <UserRound size={15} aria-hidden />
          {property ? `Pronari është ${applicantName}.` : `Të dhënat kërkohen për ${applicantName}.`}
        </p>
      )}

      {values.relation && (
        <div style={{ marginTop: 24 }}>
          <YesNo
            name="hasNameChange"
            legend={`A ka ndryshime gjeneraliteti (emër, atësi, mbiemër) të kërkuesit apo ${property ? 'pronarit' : 'personit'}?`}
            hint={
              values.hasNameChange
                ? 'Do t’ju kërkohet vendimi i gjykatës, i bashkisë ose certifikata që e vërteton ndryshimin.'
                : 'P.sh. mbiemri pas martesës, ndryshim emri me vendim gjykate.'
            }
            value={values.hasNameChange}
            onChange={(v) => set('hasNameChange', v)}
          />
        </div>
      )}
    </>
  );
}
