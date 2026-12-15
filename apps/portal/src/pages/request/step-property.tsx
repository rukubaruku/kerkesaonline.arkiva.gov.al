import { useState } from 'react';
import { useFieldArray } from 'react-hook-form';
import { AlertCircle, History, Plus, Trash2 } from 'lucide-react';
import {
  COUNTIES,
  PROPERTY_PERIOD_MAX_YEARS,
  previousIndicationLabels,
  propertyDocLabels,
  propertyPeriodLabels,
  type PreviousIndications,
  type PropertyPeriod,
} from '@arkiva/shared';
import { Field, Input } from '../../components/form';
import { ChoiceCards, Chips, Select, Textarea } from '../../components/choice';
import { YearInput } from './step-details';
import { setter, yearInput, type StepProps } from './types';

/** Hapi 2 i kërkesës pronësore: vendndodhja, periudha, dokumentet dhe kërkesa e mëparshme në AQSH */
export function StepProperty({ form, values, err }: StepProps) {
  const { register, control } = form;
  const set = setter(form);
  const rows = useFieldArray({ control, name: 'indications' });
  const emptyRow = { fond: '', year: '', file: '', sheet: '' };
  // „Tjetër” është buton si të tjerët; kur zgjidhet shfaqet fusha e tekstit
  const [other, setOther] = useState(() => !!values.propertyOther.trim());
  const docOptions = { ...propertyDocLabels, TJETER: 'Tjetër' };
  type DocChoice = keyof typeof docOptions;

  return (
    <>
      <h3 className="section-label" style={{ marginTop: 0 }}>
        Vendndodhja e pronës
      </h3>
      <div className="grid grid--2">
        <Field label="Qarku" error={err('county')}>
          {(p) => (
            <Select id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} {...register('county')}>
              <option value="">Zgjidhni qarkun</option>
              {COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Qyteti dhe/ose lagjja, fshati" error={err('cityOrVillage')} hint="Si quhej në kohën e pronës, nëse e dini.">
          {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={120} autoComplete="off" {...register('cityOrVillage')} />}
        </Field>
      </div>

      <h3 className="section-label">Periudha kohore</h3>
      <ChoiceCards<PropertyPeriod>
        name="propertyPeriod"
        legend="Kur janë krijuar dokumentet e pronës?"
        columns={3}
        value={values.propertyPeriod}
        error={err('propertyPeriod')}
        onChange={(v) => {
          set('propertyPeriod', v);
          if (v !== 'PAS_1945') {
            set('propertyFromYear', null);
            set('propertyToYear', null);
          }
        }}
        options={Object.entries(propertyPeriodLabels).map(([value, label]) => ({ value: value as PropertyPeriod, label }))}
      />
      {values.propertyPeriod === 'PAS_1945' && (
        <div className="grid grid--3 enter" style={{ marginTop: 16 }}>
          <Field label="Nga viti" error={err('propertyFromYear')}>
            {(p) => <YearInput id={p.id} describedBy={p.describedBy} invalid={p.invalid} reg={register('propertyFromYear', yearInput)} />}
          </Field>
          <Field label="Deri në vitin" error={err('propertyToYear')} hint={`Jo më shumë se ${PROPERTY_PERIOD_MAX_YEARS} vjet`}>
            {(p) => <YearInput id={p.id} describedBy={p.describedBy} invalid={p.invalid} reg={register('propertyToYear', yearInput)} />}
          </Field>
        </div>
      )}

      <h3 className="section-label">Çfarë dokumentacioni kërkoni?</h3>
      {err('objects') && (
        <p className="field__error" role="alert" data-field="objects" style={{ marginTop: -8, marginBottom: 14 }}>
          <AlertCircle size={14} aria-hidden />
          {err('objects')}
        </p>
      )}
      <Chips<DocChoice>
        legend="Zgjidhni një ose më shumë"
        options={docOptions}
        value={[...values.propertyDocs, ...(other ? (['TJETER'] as const) : [])]}
        onChange={(v) => {
          const on = v.includes('TJETER');
          setOther(on);
          if (!on) set('propertyOther', '');
          set(
            'propertyDocs',
            v.filter((x): x is Exclude<DocChoice, 'TJETER'> => x !== 'TJETER'),
          );
        }}
      />
      {other && (
        <div style={{ marginTop: 18 }}>
          <Field label="Specifikoni dokumentacionin" hint="Çdo hollësi ndihmon kërkimin: numri i pasurisë, emri i ndërtesës, viti i aktit.">
            {(p) => <Textarea id={p.id} aria-describedby={p.describedBy} rows={3} maxLength={2000} autoFocus {...register('propertyOther')} />}
          </Field>
        </div>
      )}

      <h3 className="section-label">Kërkesa të mëparshme</h3>
      <ChoiceCards<'PO' | 'JO'>
        name="previousRequest"
        legend="A janë marrë më parë të dhëna për këtë pronë në Arkivin Qendror Shtetëror (AQSH)?"
        columns={2}
        value={values.previousRequest === null ? null : values.previousRequest ? 'PO' : 'JO'}
        error={err('previousRequest')}
        onChange={(v) => set('previousRequest', v === 'PO')}
        options={[
          { value: 'JO', label: 'Jo' },
          { value: 'PO', label: 'Po', desc: 'Shënoni të dhënat e kërkesës së mëparshme.' },
        ]}
      />

      {values.previousRequest && (
        <div className="subtopic enter">
          <div className="grid grid--3">
            <Field label="Nr. i protokollit" error={err('previousProtNumber')}>
              {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={40} autoComplete="off" {...register('previousProtNumber')} />}
            </Field>
            <Field label="Data" optional error={err('previousDate')}>
              {(p) => <Input id={p.id} aria-describedby={p.describedBy} type="date" min="1945-01-01" max={new Date().toISOString().slice(0, 10)} {...register('previousDate')} />}
            </Field>
          </div>

          <div style={{ marginTop: 18 }}>
            <ChoiceCards<PreviousIndications>
              name="previousIndications"
              legend="Nga kërkesa e mëparshme dëshiroj të rimarr këto indikacione"
              columns={3}
              value={values.previousIndications}
              error={err('previousIndications')}
              onChange={(v) => {
                set('previousIndications', v);
                if (v === 'DISA' && rows.fields.length === 0) rows.append(emptyRow);
              }}
              options={Object.entries(previousIndicationLabels).map(([value, label]) => ({ value: value as PreviousIndications, label }))}
            />
          </div>

          {values.previousIndications === 'DISA' && (
            <div className="enter" style={{ marginTop: 18 }}>
              <p className="note" style={{ marginBottom: 12 }}>
                <History size={15} aria-hidden />
                Indikacionet janë në përgjigjen e mëparshme: Fondi (F.), Viti (V.), Dosja (D.), fleta (fl.).
              </p>
              {err('indications') && (
                <p className="field__error" role="alert" data-field="indications" style={{ marginBottom: 12 }}>
                  <AlertCircle size={14} aria-hidden />
                  {err('indications')}
                </p>
              )}
              <div className="rows">
                {rows.fields.map((f, i) => (
                  <div className="row" key={f.id}>
                    <span className="row__n" aria-hidden>
                      {i + 1}
                    </span>
                    <div className="row__grid row__grid--4">
                      <Field label="F." error={err(`indications.${i}.fond`)}>
                        {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} maxLength={20} autoComplete="off" mono {...register(`indications.${i}.fond`)} />}
                      </Field>
                      <Field label="V.">
                        {(p) => <Input id={p.id} maxLength={20} autoComplete="off" mono {...register(`indications.${i}.year`)} />}
                      </Field>
                      <Field label="D.">
                        {(p) => <Input id={p.id} maxLength={20} autoComplete="off" mono {...register(`indications.${i}.file`)} />}
                      </Field>
                      <Field label="fl.">
                        {(p) => <Input id={p.id} maxLength={20} autoComplete="off" mono {...register(`indications.${i}.sheet`)} />}
                      </Field>
                    </div>
                    <button
                      type="button"
                      className="icon-btn row__del"
                      onClick={() => rows.remove(i)}
                      aria-label={`Hiq indikacionin ${i + 1}`}
                      title="Hiq rreshtin"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
              {rows.fields.length < 30 && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => rows.append(emptyRow)}>
                  <Plus size={16} aria-hidden /> Shto indikacion
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
