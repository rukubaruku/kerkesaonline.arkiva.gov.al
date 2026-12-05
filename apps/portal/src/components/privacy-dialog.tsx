import { forwardRef } from 'react';
import { X } from 'lucide-react';

/** Njoftimi për privatësinë. Teksti përfundimtar miratohet nga zyra juridike. */
export const PrivacyDialog = forwardRef<HTMLDialogElement>(function PrivacyDialog(_, ref) {
  const close = () => (ref as React.RefObject<HTMLDialogElement>).current?.close();
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="privacy-title" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog__head">
        <h2 id="privacy-title" className="panel__title">
          Njoftimi për privatësinë
        </h2>
        <button type="button" className="icon-btn" onClick={close} aria-label="Mbyll">
          <X size={18} />
        </button>
      </div>
      <div className="dialog__body">
        <p>
          Drejtoria e Përgjithshme e Arkivave përpunon të dhënat tuaja vetëm për të shqyrtuar kërkesat që bëni për të dhëna
          biografike dhe pronësore.
        </p>
        <p>
          <strong>Çfarë mbledhim:</strong>
        </p>
        <ul>
          <li>emrin, atësinë, mbiemrin, email-in dhe numrin e celularit;</li>
          <li>fotot e kartës së identitetit dhe numrat e saj, për të vërtetuar identitetin tuaj;</li>
          <li>dokumentet që ngarkoni me kërkesat.</li>
        </ul>
        <p>
          Fotot e kartës lexohen në serverat e institucionit dhe nuk u jepen palëve të treta. Dokumentet ruhen të enkriptuara
          dhe fshihen sipas afateve ligjore të ruajtjes.
        </p>
        <p>
          Keni të drejtë të kërkoni të shihni, të korrigjoni ose të fshini të dhënat tuaja, sipas ligjit për mbrojtjen e të
          dhënave personale.
        </p>
      </div>
      <div className="dialog__foot">
        <button type="button" className="btn btn--primary btn--sm" onClick={close}>
          E kuptova
        </button>
      </div>
    </dialog>
  );
});
