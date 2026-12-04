export type FilterTourState = 'unseen' | 'completed' | 'skipped';

const KEY = 'sync.filterTour.v1';
export const START_FILTER_TOUR_EVENT = 'sync:start-filter-tour';

export const getFilterTourState = (): FilterTourState => {
  if (typeof window === 'undefined') return 'unseen';
  const raw = window.localStorage.getItem(KEY);
  return raw === 'completed' || raw === 'skipped' ? raw : 'unseen';
};

export const setFilterTourState = (state: FilterTourState) => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY, state);
};

export const startFilterTour = () => {
  window.dispatchEvent(new CustomEvent(START_FILTER_TOUR_EVENT));
};

const AUTO_KEY = 'sync.filterTour.autoStart';

/**
 * A new account starts with the homepage tour unseen, even on a device that dismissed it before.
 * Called as onboarding finishes: the home feed then opens at the top, shows the feed banner and
 * starts the tour on its own.
 */
export const resetFilterTour = () => {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(KEY);
  try {
    window.sessionStorage.setItem(AUTO_KEY, '1');
  } catch {
    // Private mode: the banner's "Show me" still starts the tour.
  }
};

/** Whether the tour should start on its own (only straight after onboarding). */
export const shouldAutoStartTour = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
};

export const clearAutoStartTour = () => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(AUTO_KEY);
  } catch {
    // ignore
  }
};
