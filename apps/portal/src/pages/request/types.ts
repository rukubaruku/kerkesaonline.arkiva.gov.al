import type { UseFormReturn } from 'react-hook-form';
import type { BiographicForm, BiographicRequestDetail, RequestDocument } from '@arkiva/shared';

export interface StepProps {
  form: UseFormReturn<BiographicForm>;
  values: BiographicForm;
  /** Gabimi i fushës, i shfaqur pasi qytetari është përpjekur të vazhdojë */
  err: (field: string) => string | undefined;
  detail: BiographicRequestDetail;
}

export interface DocsProps extends StepProps {
  docs: RequestDocument[];
  setDocs: (fn: (d: RequestDocument[]) => RequestDocument[]) => void;
}

/** Vitet: kutia bosh ruhet si null */
export const yearInput = { setValueAs: (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v)) };

/** Vendos një fushë dhe e shënon si të ndryshuar (për ruajtjen automatike) */
export const setter =
  (form: UseFormReturn<BiographicForm>) =>
  <K extends keyof BiographicForm>(k: K, v: BiographicForm[K]) =>
    form.setValue(k, v as never, { shouldDirty: true });
