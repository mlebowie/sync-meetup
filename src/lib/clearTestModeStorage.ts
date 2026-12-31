const OLD_KEYS = /^sync\.(testMode|testTags|sampleChats)\./;

/** Removes what the retired admin test mode kept in this browser (sample people only, nothing real). */
export const clearTestModeStorage = () => {
  try {
    Object.keys(window.localStorage).filter(k => OLD_KEYS.test(k)).forEach(k => window.localStorage.removeItem(k));
  } catch {
    // Storage blocked: nothing was kept.
  }
};
