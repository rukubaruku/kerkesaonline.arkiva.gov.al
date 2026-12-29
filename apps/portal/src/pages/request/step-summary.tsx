import { AlertCircle, Clock } from 'lucide-react';
import {
  FEES,
  APPEAL_DAYS,
  objectRows,
  relationLabel,
  deadlineText,
  formatLek,
  onlySchool,
  requestDocLabels,
} from '@arkiva/shared';
import { Alert } from '../../components/form';
import { ChoiceCards } from '../../components/choice';
import { setter, type DocsProps } from './types';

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

export function StepSummary({
  form,
  values: v,
  err,
  detail,
  docs,
  goTo,
}: DocsProps & { goTo: (step: number) => void }) {
  const set = setter(form);
  const a = detail.account;
  const school = onlySchool(v);
  const proxy = v.applicantRole === 'I_AUTORIZUAR';
  const applicant = proxy
    ? `${v.applicantFirstName} ${v.applicantFatherName} ${v.applicantLastName}`
    : `${a.firstName} ${a.fatherName} ${a.lastName}`;
  const subject =
    v.relation === 'VETE_PERSONI' ? applicant : `${v.subjectFirstName} ${v.subjectFatherName} ${v.subjectLastName}`;

  const service = detail.serviceType;
  const property = service === 'PRONESORE';
  const fees = FEES[service];
  const objects = objectRows(service, v);

  return (
    <>
      {detail.status === 'PER_PLOTESIM' ? (
        <dl className="facts facts--tight" style={{ marginTop: 0 }}>
          <div className="facts__row">
            <dt>Shërbimi</dt>
            <dd>
              {v.priority === 'PERSHPEJTUAR' ? 'I përshpejtuar' : 'Normal'} ·{' '}
              {v.priority && formatLek(fees[v.priority])}
            </dd>
          </div>
        </dl>
      ) : (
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
              desc: `Përgjigjja brenda ${deadlineText(service, 'NORMAL')}`,
              aside: formatLek(fees.NORMAL),
            },
            {
              value: 'PERSHPEJTUAR',
              label: 'I përshpejtuar',
              desc: `Përgjigjja brenda ${deadlineText(service, 'PERSHPEJTUAR', school && !property)}${school && !property ? ' për dokumentet shkollore' : ''}`,
              aside: formatLek(fees.PERSHPEJTUAR),
            },
          ]}
        />
      )}
      <p className="note" style={{ marginTop: 12 }}>
        <Clock size={15} aria-hidden />
        Afati fillon kur konfirmohet pagesa. Nëse gjenden dokumente, fotokopjet paguhen më vete: {formatLek(
          fees.copy,
        )}{' '}
        për fletë.
      </p>

      <h3 className="section-label">Kontrolloni kërkesën</h3>
      <div className="reviews">
        <Block
          title="Kërkuesi dhe lidhja"
          onEdit={() => goTo(0)}
          rows={[
            ['Kërkuesi', applicant],
            ...(proxy
              ? ([['I autorizuari', `${a.firstName} ${a.lastName} (me prokurë / autorizim)`]] as [string, string][])
              : []),
            ['Lidhja', relationLabel(v.relation)],
            [property ? 'Pronari' : 'Personi', subject.replace(/\s+/g, ' ').trim()],
            ['Ndryshime gjeneralitetesh', v.hasNameChange ? 'Po' : 'Jo'],
          ]}
        />
        <Block
          title={property ? 'Prona dhe dokumentet' : 'Të dhënat që kërkoni'}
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
        <li>
          Pas dërgimit, kërkesa merr një kod. Paguani tarifën në çdo bankë dhe shkruani kodin në përshkrimin e pagesës.
        </li>
        <li>Ngarkoni mandatin e pagesës në llogari. Afati i përgjigjes fillon kur punonjësi e konfirmon pagesën.</li>
        <li>Nëse mungon diçka, kërkesa ju kthehet për plotësim me shpjegim, pa humbur pagesën.</li>
        {property && (
          <>
            <li>
              Dokumentet e pronësisë u shërbehen trashëgimtarëve të pronës, përfaqësuesve të tyre ligjorë dhe
              institucioneve shtetërore që kanë kompetenca vendimmarrëse për trashëgiminë e pronave (neni 64 i ligjit
              nr. 9154, „Për arkivat”).
            </li>
            <li>
              Nuk lejohet të aplikojnë personat që janë në konflikt gjyqësor me trashëgimtarët e pronarëve. Në këtë rast
              të dhënat merren nëpërmjet gjykatës ose institucionit përkatës. Nuk aplikohet për të dhëna pronësie për
              kufitarët.
            </li>
          </>
        )}
        <li>Përgjigjja vjen në llogarinë tuaj. Brenda {APPEAL_DAYS} ditëve kalendarike mund të kërkoni rishikim.</li>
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

      {a.idCheckRequired && !a.idVerified && (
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
