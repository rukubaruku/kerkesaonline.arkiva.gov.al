import { useState, type ReactNode } from 'react';
import { useFieldArray, type UseFormRegisterReturn } from 'react-hook-form';
import { AlertCircle, Briefcase, FileText, GraduationCap, Medal, NotebookPen, Plus, Scale, Trash2 } from 'lucide-react';
import {
  APPOINTMENT_MAX_YEARS,
  COUNTIES,
  SEARCH_PERIOD_MAX_YEARS,
  personalDocOptions,
  persecutionLabels,
  schoolLevelLabels,
  schoolModeLabels,
  veteranLabels,
  type BiographicForm,
} from '@arkiva/shared';
import { Field, Input } from '../../components/form';
import { Chips, Select, Textarea } from '../../components/choice';
import { setter, yearInput, type StepProps } from './types';

type SectionKey = 'personal' | 'school' | 'work' | 'persecution' | 'veteran' | 'notes';

/** Vlerat që fshihen kur qytetari mbyll një seksion */
const cleared: Record<SectionKey, Partial<BiographicForm>> = {
  personal: { personalDocs: [], personalDocsPeriod: '', personalDocsFromYear: null, personalDocsToYear: null },
  school: {
    schoolLevels: [],
    schoolMode: null,
    schoolName: '',
    schoolBranch: '',
    schoolPeriod: '',
    schoolFromYear: null,
    schoolToYear: null,
    registryNumber: '',
    studyRightGrant: false,
  },
  work: {
    workPeriods: [],
    appointmentDismissal: false,
    appointmentDate: '',
    appointmentFromYear: null,
    appointmentToYear: null,
  },
  persecution: {
    persecution: [],
    persecutionPeriod: '',
    persecutionFromYear: null,
    persecutionToYear: null,
    persecutionCity: '',
  },
  veteran: { veteran: [], veteranFromYear: null, veteranToYear: null, veteranDecree: '' },
  notes: { notes: '' },
};

const hasData = (v: BiographicForm): Record<SectionKey, boolean> => ({
  personal: v.personalDocs.length > 0 || v.personalDocsFromYear !== null,
  school: v.schoolLevels.length > 0 || !!v.schoolName,
  work: v.workPeriods.length > 0 || v.appointmentDismissal,
  persecution: v.persecution.length > 0 || !!v.persecutionCity,
  veteran: v.veteran.length > 0 || !!v.veteranDecree,
  notes: !!v.notes,
});

export function YearInput({
  reg,
  invalid,
  describedBy,
  id,
}: {
  reg: UseFormRegisterReturn;
  invalid?: boolean;
  describedBy?: string;
  id?: string;
}) {
  return (
    <Input
      id={id}
      aria-describedby={describedBy}
      invalid={invalid}
      inputMode="numeric"
      maxLength={4}
      placeholder="vvvv"
      autoComplete="off"
      onInput={(e) => {
        e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '');
      }}
      {...reg}
    />
  );
}

const EMPTY_WORK = { institution: '', appointedBy: '', place: '', fromYear: null, toYear: null };

/** Periudha e kërkimit me dy vite: nga … deri, jo më shumë se 5 vjet */
function YearRange({
  form,
  err,
  from,
  to,
  max = SEARCH_PERIOD_MAX_YEARS,
}: Pick<StepProps, 'form' | 'err'> & {
  from: 'personalDocsFromYear' | 'schoolFromYear' | 'persecutionFromYear' | 'veteranFromYear' | 'appointmentFromYear';
  to: 'personalDocsToYear' | 'schoolToYear' | 'persecutionToYear' | 'veteranToYear' | 'appointmentToYear';
  max?: number;
}) {
  return (
    <>
      <Field label="Periudha: nga viti" error={err(from)}>
        {(p) => (
          <YearInput id={p.id} describedBy={p.describedBy} invalid={p.invalid} reg={form.register(from, yearInput)} />
        )}
      </Field>
      <Field label="Deri në vitin" error={err(to)} hint={`Jo më shumë se ${max} vjet`}>
        {(p) => (
          <YearInput id={p.id} describedBy={p.describedBy} invalid={p.invalid} reg={form.register(to, yearInput)} />
        )}
      </Field>
    </>
  );
}

function Section({
  icon,
  title,
  desc,
  open,
  onToggle,
  children,
  name,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
  name: string;
}) {
  return (
    <section className="topic" data-open={open || undefined}>
      <label className="topic__head">
        <span className="topic__icon" aria-hidden>
          {icon}
        </span>
        <span className="topic__text">
          <span className="topic__title">{title}</span>
          <span className="topic__desc">{desc}</span>
        </span>
        <span className="check">
          <input type="checkbox" name={`section-${name}`} checked={open} onChange={(e) => onToggle(e.target.checked)} />
          <span className="sr-only">Kërkoj {title.toLowerCase()}</span>
        </span>
      </label>
      {open && <div className="topic__body enter">{children}</div>}
    </section>
  );
}

export function StepDetails({ form, values, err }: StepProps) {
  const { register, control } = form;
  const set = setter(form);
  const work = useFieldArray({ control, name: 'workPeriods' });
  const [open, setOpen] = useState<Record<SectionKey, boolean>>(() => hasData(values));

  const toggle = (key: SectionKey) => (on: boolean) => {
    setOpen((o) => ({ ...o, [key]: on }));
    if (!on) for (const [k, v] of Object.entries(cleared[key])) set(k as keyof BiographicForm, v as never);
    if (on && key === 'work' && work.fields.length === 0) work.append(EMPTY_WORK);
  };

  return (
    <>
      <h3 className="section-label" style={{ marginTop: 0 }}>
        Ku janë krijuar dokumentet?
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
        <Field
          label="Qyteti ose fshati"
          error={err('cityOrVillage')}
          hint="Si quhej në kohën e dokumenteve, nëse e dini."
        >
          {(p) => (
            <Input
              id={p.id}
              aria-describedby={p.describedBy}
              invalid={p.invalid}
              maxLength={120}
              autoComplete="off"
              {...register('cityOrVillage')}
            />
          )}
        </Field>
      </div>

      <h3 className="section-label">Çfarë kërkoni?</h3>
      {err('objects') && (
        <p className="field__error" role="alert" data-field="objects" style={{ marginTop: -8, marginBottom: 14 }}>
          <AlertCircle size={14} aria-hidden />
          {err('objects')}
        </p>
      )}

      <div className="topics">
        <Section
          name="personal"
          icon={<FileText size={19} />}
          title="Dokumente personale"
          desc="Akte lindjeje, ndryshime emri, trungu familjar, adoptim, e drejtë banimi"
          open={open.personal}
          onToggle={toggle('personal')}
        >
          <Chips
            legend="Cilat dokumente?"
            options={personalDocOptions as Record<keyof typeof personalDocOptions, string> as never}
            value={values.personalDocs}
            onChange={(v) => set('personalDocs', v)}
          />
          <div className="grid grid--2" style={{ marginTop: 18 }}>
            <YearRange form={form} err={err} from="personalDocsFromYear" to="personalDocsToYear" />
          </div>
        </Section>

        <Section
          name="school"
          icon={<GraduationCap size={19} />}
          title="Dokumente shkollore"
          desc="Dëftesa, diploma, amza, e drejtë studimi"
          open={open.school}
          onToggle={toggle('school')}
        >
          <Chips
            legend="Niveli"
            options={schoolLevelLabels}
            value={values.schoolLevels}
            onChange={(v) => {
              set('schoolLevels', v);
              // Forma e studimit vlen vetëm për arsimin e mesëm
              if (!v.includes('I_MESEM')) set('schoolMode', null);
            }}
          />
          <div className="grid grid--2" style={{ marginTop: 18 }}>
            <Field label="Emri i shkollës" error={err('schoolName')}>
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  invalid={p.invalid}
                  maxLength={190}
                  autoComplete="off"
                  {...register('schoolName')}
                />
              )}
            </Field>
            <Field label="Dega / profili" error={err('schoolBranch')}>
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  invalid={p.invalid}
                  maxLength={120}
                  autoComplete="off"
                  {...register('schoolBranch')}
                />
              )}
            </Field>
            <YearRange form={form} err={err} from="schoolFromYear" to="schoolToYear" />
            <Field label="Nr. i amzës" optional hint="Nëse e dini">
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  maxLength={40}
                  autoComplete="off"
                  {...register('registryNumber')}
                />
              )}
            </Field>
            {values.schoolLevels.includes('I_MESEM') && (
              <Field label="Forma e studimit" optional>
                {(p) => (
                  <Select
                    id={p.id}
                    value={values.schoolMode ?? ''}
                    onChange={(e) => set('schoolMode', (e.target.value || null) as BiographicForm['schoolMode'])}
                  >
                    <option value="">Nuk e di</option>
                    {Object.entries(schoolModeLabels).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
          <label className="check" style={{ marginTop: 18 }}>
            <input type="checkbox" {...register('studyRightGrant')} />
            <span>Kërkoj edhe vendimin për dhënien e së drejtës së studimit</span>
          </label>
        </Section>

        <Section
          name="work"
          icon={<Briefcase size={19} />}
          title="Vite pune"
          desc="Institucionet dhe vitet; emërim, largim ose pushim nga puna"
          open={open.work}
          onToggle={toggle('work')}
        >
          <div className="rows">
            {work.fields.map((f, i) => (
              <div className="row" key={f.id}>
                <span className="row__n" aria-hidden>
                  {i + 1}
                </span>
                <div className="row__grid row__grid--work">
                  <Field label="Institucioni / ndërmarrja" error={err(`workPeriods.${i}.institution`)}>
                    {(p) => (
                      <Input
                        id={p.id}
                        aria-describedby={p.describedBy}
                        invalid={p.invalid}
                        maxLength={190}
                        autoComplete="off"
                        {...register(`workPeriods.${i}.institution`)}
                      />
                    )}
                  </Field>
                  <Field label="Institucioni i emërimit" optional hint="Institucioni që ka dhënë emërimin, nëse e dini">
                    {(p) => (
                      <Input
                        id={p.id}
                        aria-describedby={p.describedBy}
                        maxLength={190}
                        autoComplete="off"
                        {...register(`workPeriods.${i}.appointedBy`)}
                      />
                    )}
                  </Field>
                  <Field label="Qyteti ose fshati" error={err(`workPeriods.${i}.place`)}>
                    {(p) => (
                      <Input
                        id={p.id}
                        aria-describedby={p.describedBy}
                        invalid={p.invalid}
                        maxLength={120}
                        autoComplete="off"
                        {...register(`workPeriods.${i}.place`)}
                      />
                    )}
                  </Field>
                  <Field label="Nga viti" error={err(`workPeriods.${i}.fromYear`)}>
                    {(p) => (
                      <YearInput
                        id={p.id}
                        describedBy={p.describedBy}
                        invalid={p.invalid}
                        reg={register(`workPeriods.${i}.fromYear`, yearInput)}
                      />
                    )}
                  </Field>
                  <Field
                    label="Deri në vitin"
                    error={err(`workPeriods.${i}.toYear`)}
                    hint={`Jo më shumë se ${SEARCH_PERIOD_MAX_YEARS} vjet`}
                  >
                    {(p) => (
                      <YearInput
                        id={p.id}
                        describedBy={p.describedBy}
                        invalid={p.invalid}
                        reg={register(`workPeriods.${i}.toYear`, yearInput)}
                      />
                    )}
                  </Field>
                </div>
                <button
                  type="button"
                  className="icon-btn row__del"
                  onClick={() => work.remove(i)}
                  aria-label={`Hiq rreshtin ${i + 1}`}
                  title="Hiq rreshtin"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
          {work.fields.length < 30 && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => work.append(EMPTY_WORK)}>
              <Plus size={16} aria-hidden /> Shto institucion
            </button>
          )}

          <div className="subtopic">
            <label className="check">
              <input type="checkbox" {...register('appointmentDismissal')} />
              <span>Kërkoj edhe urdhrin e emërimit, largimit ose pushimit nga puna</span>
            </label>
            {values.appointmentDismissal && (
              <div className="enter" style={{ marginTop: 16 }}>
                <div className="segmented" role="radiogroup" aria-label="Data e urdhrit">
                  {[
                    { v: true, l: 'E di datën' },
                    { v: false, l: 'Di vetëm periudhën' },
                  ].map((o) => (
                    <label key={o.l} data-checked={values.appointmentExactDate === o.v || undefined}>
                      <input
                        type="radio"
                        name="appointmentExactDate"
                        checked={values.appointmentExactDate === o.v}
                        onChange={() => set('appointmentExactDate', o.v)}
                      />
                      {o.l}
                    </label>
                  ))}
                </div>
                <div className="grid grid--3" style={{ marginTop: 16 }}>
                  {values.appointmentExactDate ? (
                    <Field label="Data" error={err('appointmentDate')}>
                      {(p) => (
                        <Input
                          id={p.id}
                          aria-describedby={p.describedBy}
                          invalid={p.invalid}
                          type="date"
                          max={new Date().toISOString().slice(0, 10)}
                          min="1850-01-01"
                          {...register('appointmentDate')}
                        />
                      )}
                    </Field>
                  ) : (
                    <YearRange
                      form={form}
                      err={err}
                      from="appointmentFromYear"
                      to="appointmentToYear"
                      max={APPOINTMENT_MAX_YEARS}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </Section>

        <Section
          name="persecution"
          icon={<Scale size={19} />}
          title="Ish të përndjekur politikë"
          desc="Burgim, dënim, kulak, falje"
          open={open.persecution}
          onToggle={toggle('persecution')}
        >
          <Chips
            legend="Çfarë kërkoni?"
            options={persecutionLabels}
            value={values.persecution}
            onChange={(v) => set('persecution', v)}
          />
          <div className="grid grid--3" style={{ marginTop: 18 }}>
            <YearRange form={form} err={err} from="persecutionFromYear" to="persecutionToYear" />
            <Field label="Qyteti" error={err('persecutionCity')}>
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  invalid={p.invalid}
                  maxLength={120}
                  autoComplete="off"
                  {...register('persecutionCity')}
                />
              )}
            </Field>
          </div>
        </Section>

        <Section
          name="veteran"
          icon={<Medal size={19} />}
          title="Veteranë"
          desc="Medalje, tituj, dekorata; dëshmorë, partizanë, veteranë"
          open={open.veteran}
          onToggle={toggle('veteran')}
        >
          <Chips
            legend="Çfarë kërkoni?"
            options={veteranLabels}
            value={values.veteran}
            onChange={(v) => set('veteran', v)}
          />
          <div className="grid grid--3" style={{ marginTop: 18 }}>
            <YearRange form={form} err={err} from="veteranFromYear" to="veteranToYear" />
            <Field label="Nr. i dekretit" optional hint="Nëse e dini">
              {(p) => (
                <Input
                  id={p.id}
                  aria-describedby={p.describedBy}
                  maxLength={60}
                  autoComplete="off"
                  {...register('veteranDecree')}
                />
              )}
            </Field>
          </div>
        </Section>

        <Section
          name="notes"
          icon={<NotebookPen size={19} />}
          title="Shënime specifike"
          desc="Diçka tjetër që kërkoni, ose hollësi që ndihmojnë kërkimin"
          open={open.notes}
          onToggle={toggle('notes')}
        >
          <Field label="Shënimet" hint={`${values.notes.length} / 2000`}>
            {(p) => (
              <Textarea id={p.id} aria-describedby={p.describedBy} rows={5} maxLength={2000} {...register('notes')} />
            )}
          </Field>
        </Section>
      </div>
    </>
  );
}
