import type { ReactNode } from 'react';
import { Contrast, Crop, Lightbulb } from 'lucide-react';
import { IdUpload } from '../../components/id-upload';

/** Fotoja e kartës së identitetit (ana e përparme), me këshillat për foton */
export function CardPhoto({
  file,
  onChange,
  error,
  onError,
  children,
}: {
  file: File | null;
  onChange: (f: File | null) => void;
  error?: string;
  onError: (m: string | undefined) => void;
  /** Fusha e numrit të kartës, pranë fotos */
  children: ReactNode;
}) {
  return (
    <div className="card-fields">
      <IdUpload
        side="front"
        label="Fotoja e kartës"
        note="ana e përparme, me foton tuaj"
        file={file}
        onChange={onChange}
        error={error}
        onError={onError}
      />
      <div className="card-fields__side">
        {children}
        <div className="tips tips--stack" aria-label="Këshilla për foton">
          <p className="tip">
            <Crop size={16} aria-hidden />E gjithë karta brenda fotos
          </p>
          <p className="tip">
            <Lightbulb size={16} aria-hidden />
            Dritë e mirë, pa reflektim
          </p>
          <p className="tip">
            <Contrast size={16} aria-hidden />
            Mbi një sipërfaqe të errët
          </p>
        </div>
      </div>
    </div>
  );
}
