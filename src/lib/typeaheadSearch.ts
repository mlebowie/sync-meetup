import type { TypeaheadOption } from '@/components/TypeaheadSelect';

// Case- and accent-insensitive: "sao tome" matches "São Tomé", "campanha" matches "Campanhã".
export const foldForSearch = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const matchesTypeahead = (opt: TypeaheadOption, query: string) => {
  const q = foldForSearch(query.trim());
  if (!q) return true;
  return foldForSearch(`${opt.label} ${opt.sub ?? ''} ${opt.searchText ?? ''}`).includes(q);
};
