'use strict';

const {
	createClient,
	getCurrentFreeGames,
	getFreeGames,
	getRawFreeGames,
	getUpcomingFreeGames,
} = require('./client.cjs');
const { EpicApiError } = require('./errors.cjs');
const { buildStoreUrl, normalizeCountry, normalizeGame, normalizeLocale } = require('./normalize.cjs');

module.exports = {
	createClient,
	getCurrentFreeGames,
	getFreeGames,
	getRawFreeGames,
	getUpcomingFreeGames,
	EpicApiError,
	buildStoreUrl,
	normalizeCountry,
	normalizeGame,
	normalizeLocale,
};
