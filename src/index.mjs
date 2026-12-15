// ESM entry. It re-exports the CommonJS implementation, so `require()` and `import`
// share the exact same code (and the same EpicApiError class for `instanceof`).
import cjs from './index.cjs';

export const createClient = cjs.createClient;
export const getCurrentFreeGames = cjs.getCurrentFreeGames;
export const getFreeGames = cjs.getFreeGames;
export const getRawFreeGames = cjs.getRawFreeGames;
export const getUpcomingFreeGames = cjs.getUpcomingFreeGames;
export const EpicApiError = cjs.EpicApiError;
export const buildStoreUrl = cjs.buildStoreUrl;
export const normalizeCountry = cjs.normalizeCountry;
export const normalizeGame = cjs.normalizeGame;
export const normalizeLocale = cjs.normalizeLocale;
