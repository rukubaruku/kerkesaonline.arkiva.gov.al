import { AlertCircle, Clock } from 'lucide-react';
import {
  FEES,
  REVIEW_WINDOW_WORK_DAYS,
  biographicRelations,
  deadlineText,
  formatLek,
  onlySchool,
  personalDocLabels,
  persecutionLabels,
  requestDocLabels,
  schoolLevelLabels,
  veteranLabels,
} from '@arkiva/shared';
import { Alert } from '../../components/form';
import { ChoiceCards } from '../../components/choice';
import { setter, type DocsProps } from './types';

const names = <T extends string>(list: T[], labels: Record<T, string>) => list.map((k) => labels[k]).join(', ');

function Block({ title, onEdit, rows }: { title: string; onEdit: () => void; rows: [string, string][] }) {
  return (
    <div className="review">
      <div className="review__head">
        <h3 className="review__title">{title}</h3>
        <button type="button" className="linklike" onClick={onEdit}>
          Ndrysho
        </button>
      </div>
      <dl className="facts facts--tight">
        {rows.map(([k, v]) => (
          <div key={k} className="facts__row">
            <dt>{k}</dt>
            <dd>{v || '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function StepSummary({ form, values: v, err, detail, docs, goTo }: DocsProps & { goTo: (step: number) => void }) {
  const set = setter(form);
  const a = detail.account;
  const school = onlySchool(v);
  const proxy = v.applicantRole === 'I_AUTORIZUAR';
  const applicant = proxy
    ? `${v.applicantFirstName} ${v.applicantFatherName} ${v.applicantLastName}`
    : `${a.firstName} ${a.fatherName} ${a.lastName}`;
  const subject =
    v.relation === 'VETE_PERSONI' ? applicant : `${v.subjectFirstName} ${v.subjectFatherName} ${v.subjectLastName}`;

  const objects: [string, string][] = [];
  if (v.personalDocs.length)
    objects.push(['Dokumente personale', names(v.personalDocs, personalDocLabels) + (v.personalDocsPeriod ? ` (${v.personalDocsPeriod})` : '')]);
  if (v.schoolLevels.length)
    objects.push([
      'Dokumente shkollore',
      [names(v.schoolLevels, schoolLevelLabels), v.schoolName, v.schoolPeriod].filter(Boolean).join(' · ') +
        (v.studyRightGrant ? ' · e drejtë studimi' : ''),
    ]);
  if (v.workPeriods.length)
    objects.push([
      'Vite pune',
      v.workPeriods.map((w) => `${w.institution} (${w.fromYear ?? '?'}–${w.toYear ?? '…'})`).join('; '),
    ]);
  if (v.appointmentDismissal)
    objects.push([
      'Emërim / largim / pushim',
      v.appointmentExactDate ? v.appointmentDate.split('-').reverse().join('.') : `${v.appointmentFromYear ?? '?'}–${v.appointmentToYear ?? '?'}`,
    ]);
  if (v.persecution.length)
    objects.push(['Ish të përndjekur', names(v.persecution, persecutionLabels) + (v.persecutionPeriod ? ` (${v.persecutionPeriod})` : '')]);
  if (v.veteran.length) objects.push(['Veteranë', names(v.veteran, veteranLabels)]);
  if (v.notes) objects.push(['Shënime', v.notes.length > 140 ? `${v.notes.slice(0, 140)}…` : v.notes]);

  return (
    <>
      <ChoiceCards
        name="priority"
        legend="Lloji i shërbimit"
        columns={2}
        value={v.priority}
        error={err('priority')}
        onChange={(p) => set('priority', p)}
        options={[
          {
            value: 'NORMAL',
            label: 'Normal',
            desc: `Përgjigjja brenda ${deadlineText('BIOGRAFIKE', 'NORMAL')}`,
            aside: formatLek(FEES.BIOGRAFIKE.NORMAL),
          },
          {
            value: 'PERSHPEJTUAR',
            label: 'I përshpejtuar',
            desc: `Përgjigjja brenda ${deadlineText('BIOGRAFIKE', 'PERSHPEJTUAR', school)}${school ? ' për dokumentet shkollore' : ''}`,
            aside: formatLek(FEES.BIOGRAFIKE.PERSHPEJTUAR),
          },
        ]}
      />
      <p className="note" style={{ marginTop: 12 }}>
        <Clock size={15} aria-hidden />
        Afati fillon kur konfirmohet pagesa. Nëse gjenden dokumente, fotokopjet paguhen më vete:{' '}
        {formatLek(FEES.BIOGRAFIKE.copy)} për fletë.
      </p>

      <h3 className="section-label">Kontrolloni kërkesën</h3>
      <div className="reviews">
        <Block
          title="Kërkuesi dhe lidhja"
          onEdit={() => goTo(0)}
          rows={[
            ['Kërkuesi', applicant],
            ...(proxy ? ([['I autorizuari', `${a.firstName} ${a.lastName} (me prokurë)`]] as [string, string][]) : []),
            ['Lidhja', biographicRelations.find((r) => r.value === v.relation)?.label ?? ''],
            ['Personi', subject.replace(/\s+/g, ' ').trim()],
            ['Ndryshime gjeneralitetesh', v.hasNameChange ? 'Po' : 'Jo'],
          ]}
        />
        <Block
          title="Të dhënat që kërkoni"
          onEdit={() => goTo(1)}
          rows={[['Vendi', [v.cityOrVillage, v.county].filter(Boolean).join(', ')], ...objects]}
        />
        <Block
          title="Dokumentet"
          onEdit={() => goTo(2)}
          rows={
            docs.length
              ? docs.map((d) => [requestDocLabels[d.type], d.originalName] as [string, string])
              : [['Të ngarkuara', 'Asnjë']]
          }
        />
      </div>

      <h3 className="section-label">Para se ta dërgoni</h3>
      <ul className="rules-list">
        <li>Pas dërgimit, kërkesa merr një kod. Paguani tarifën në çdo bankë dhe shkruani kodin në përshkrimin e pagesës.</li>
        <li>Ngarkoni mandatin e pagesës në llogari. Afati i përgjigjes fillon kur punonjësi e konfirmon pagesën.</li>
        <li>Nëse mungon diçka, kërkesa ju kthehet për plotësim me shpjegim, pa humbur pagesën.</li>
        <li>Përgjigjja vjen me vulë elektronike në llogarinë tuaj. Brenda {REVIEW_WINDOW_WORK_DAYS} ditëve pune mund të kërkoni rishikim.</li>
      </ul>
      <label className="check" data-invalid={!!err('acceptedRules') || undefined} style={{ marginTop: 18 }}>
        <input type="checkbox" {...form.register('acceptedRules')} />
        <span>Konfirmoj që të dhënat janë të sakta dhe se kam lexuar rregullat e mësipërme.</span>
      </label>
      {err('acceptedRules') && (
        <p className="field__error" role="alert">
          <AlertCircle size={14} aria-hidden />
          {err('acceptedRules')}
        </p>
      )}

      {!a.idVerified && (
        <div style={{ marginTop: 20 }}>
          <Alert tone="warn" icon={<Clock size={18} />} title="Karta juaj është ende në kontroll">
            Kërkesa mund të dërgohet sapo një punonjës të verifikojë kartën e identitetit. Gjithçka që keni plotësuar
            mbetet e ruajtur.
          </Alert>
        </div>
      )}
    </>
  );
}
