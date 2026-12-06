/** 06.12.2026: shfletuesit nuk e njohin njësoj formatin shqip, ndaj e ndërtojmë vetë */
export const formatDate = (iso: string) => {
  const d = new Date(iso);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
};

/** 06.12.2026 14:05 */
export const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${formatDate(iso)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
