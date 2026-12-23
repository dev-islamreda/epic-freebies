'use strict';

const { API_URL, DEFAULT_COUNTRY, DEFAULT_LOCALE } = require('./constants.cjs');
const { EpicApiError } = require('./errors.cjs');
const { createLog } = require('./logger.cjs');
const { normalizeCountry, normalizeGame, normalizeLocale } = require('./normalize.cjs');


// Largest delay a Node timer accepts; anything bigger fires after 1 ms.
const MAX_DELAY = 2_147_483_647;

/** Wait `ms`, but reject as soon as `signal` aborts. */
function sleep(ms, signal) {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason);
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal.reason);
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort);
			resolve();
		}, Math.min(ms, MAX_DELAY));
		signal?.addEventListener('abort', onAbort, { once: true });
	});
}

/** Use `fallback` when the value is missing or not a number. */
const numberOr = (value, fallback) => (value === undefined || value === null || Number.isNaN(Number(value)) ? fallback : Number(value));

function resolveOptions(options = {}) {
	const log = createLog(options);
	try {
		const config = {
			country: normalizeCountry(options.country ?? DEFAULT_COUNTRY),
			locale: normalizeLocale(options.locale ?? DEFAULT_LOCALE),
			retries: Math.max(1, numberOr(options.retries, 3)),
			retryDelay: Math.max(0, numberOr(options.retryDelay, 2000)),
			timeout: Math.min(MAX_DELAY, Math.max(1, numberOr(options.timeout, 10_000))),
			fetch: options.fetch ?? globalThis.fetch,
			userAgent: options.userAgent,
			signal: options.signal,
			now: options.now,
			log,
		};
		if (typeof config.fetch !== 'function') {
			throw new TypeError('No fetch implementation found. Use Node 18+ or pass `options.fetch`.');
		}
		return config;
	} catch (error) {
		log('error', 'failed', error.message, {});
		throw error;
	}
}

function createSignal(timeout, userSignal) {
	const controller = new AbortController();
	const state = { timedOut: false };
	const timer = setTimeout(() => {
		state.timedOut = true;
		controller.abort();
	}, timeout);
	const onAbort = () => controller.abort(userSignal.reason);
	if (userSignal) {
		if (userSignal.aborted) onAbort();
		else userSignal.addEventListener('abort', onAbort, { once: true });
	}
	return {
		signal: controller.signal,
		state,
		cleanup() {
			clearTimeout(timer);
			userSignal?.removeEventListener('abort', onAbort);
		},
	};
}

function shouldRetry(status) {
	return status === 429 || status >= 500;
}

/**
 * Low level: returns the raw `elements` array exactly as Epic sends it.
 *
 * @param {import('../types/index.cjs').FreeGamesOptions} [options]
 */
async function getRawFreeGames(options = {}) {
	const config = resolveOptions(options);
	const elements = await fetchElements(config);
	config.log('info', 'success', `Fetched ${elements.length} elements`, {
		country: config.country,
		locale: config.locale,
		count: elements.length,
	});
	return elements;
}

/** The request loop. The public functions report their own `success`. */
async function fetchElements(config) {
	const url = `${API_URL}?${new URLSearchParams({ country: config.country, locale: config.locale })}`;
	const headers = { Accept: 'application/json' };
	if (config.userAgent) headers['User-Agent'] = config.userAgent;

	const { log } = config;
	let lastError;
	for (let attempt = 1; attempt <= config.retries; attempt++) {
		const { signal, state, cleanup } = createSignal(config.timeout, config.signal);
		const startedAt = Date.now();
		try {
			log('debug', 'request', `Request attempt ${attempt}/${config.retries}`, { url, attempt, timeout: config.timeout });
			const response = await config.fetch(url, { headers, signal });
			log('debug', 'response', `HTTP ${response.status} in ${Date.now() - startedAt}ms`, { url, status: response.status });

			if (!response.ok) {
				const error = new EpicApiError(`Epic API responded with HTTP ${response.status}`, { status: response.status, url });
				if (!shouldRetry(response.status)) throw Object.assign(error, { fatal: true });
				lastError = error;
			} else {
				let body;
				try {
					body = await response.json();
				} catch (cause) {
					// Not a parse error: the timeout, an abort or the network cut the body off.
					if (cause?.name !== 'SyntaxError') throw cause;
					throw Object.assign(new EpicApiError('Epic API returned invalid JSON', { status: response.status, url, cause }), { fatal: true });
				}
				const elements = body?.data?.Catalog?.searchStore?.elements;
				if (!Array.isArray(elements)) {
					throw Object.assign(new EpicApiError('Unexpected response shape from Epic API (data.Catalog.searchStore.elements is missing)', { status: response.status, url }), { fatal: true });
				}
				log('debug', 'received', `Received ${elements.length} elements`, { count: elements.length });
				return elements;
			}
		} catch (error) {
			if (error?.fatal) {
				log('error', 'failed', error.message, { url, status: error.status, attempt });
				throw error;
			}
			if (config.signal?.aborted) {
				log('warn', 'aborted', 'Request aborted by caller', { url, attempt });
				throw error;
			}
			lastError = new EpicApiError(
				state.timedOut ? `Request to Epic API timed out after ${config.timeout}ms` : `Request to Epic API failed: ${error?.message ?? error}`,
				{ url, cause: error },
			);
		} finally {
			cleanup();
		}

		if (attempt < config.retries) {
			const delay = config.retryDelay * attempt;
			log('warn', 'retry', `${lastError.message}. Retrying in ${delay}ms`, { url, status: lastError.status, attempt, delay });
			try {
				await sleep(delay, config.signal);
			} catch (error) {
				log('warn', 'aborted', 'Request aborted by caller', { url, attempt });
				throw error;
			}
		}
	}
	log('error', 'failed', lastError.message, { url, status: lastError.status, attempt: config.retries });
	throw lastError;
}

/**
 * Fetch and normalize the free games.
 * - `current`: games that are free right now, soonest-ending first.
 * - `upcoming`: games that will be free later, soonest-starting first.
 *
 * @param {import('../types/index.cjs').FreeGamesOptions} [options]
 * @returns {Promise<import('../types/index.cjs').FreeGamesResult>}
 */
async function getFreeGames(options = {}) {
	const config = resolveOptions(options);
	const elements = await fetchElements(config);
	const now = config.now ?? new Date();

	const seen = new Set();
	const games = [];
	for (const element of elements) {
		const game = normalizeGame(element, { locale: config.locale, now });
		if (!game || !game.isFree || seen.has(game.id)) {
			const reason = !game ? 'no active or upcoming offer' : !game.isFree ? 'not free' : 'duplicate';
			config.log('debug', 'skipped', `Skipped "${element?.title ?? 'unknown'}": ${reason}`, { id: element?.id, reason });
			continue;
		}
		seen.add(game.id);
		games.push(game);
	}

	const current = games.filter(game => game.status === 'current').sort((a, b) => a.promotion.endDate - b.promotion.endDate);
	const upcoming = games.filter(game => game.status === 'upcoming').sort((a, b) => a.promotion.startDate - b.promotion.startDate);
	config.log('info', 'success', `Found ${current.length} current and ${upcoming.length} upcoming free games`, {
		country: config.country,
		locale: config.locale,
		current: current.length,
		upcoming: upcoming.length,
	});

	return { country: config.country, locale: config.locale, fetchedAt: now, current, upcoming };
}

/** Shortcut: only the games that are free right now. */
async function getCurrentFreeGames(options) {
	return (await getFreeGames(options)).current;
}

/** Shortcut: only the games that will be free soon. */
async function getUpcomingFreeGames(options) {
	return (await getFreeGames(options)).upcoming;
}

/**
 * Create a client with default options so you don't repeat country/locale on every call.
 * @param {import('../types/index.cjs').FreeGamesOptions} [defaults]
 */
function createClient(defaults = {}) {
	const merge = options => ({ ...defaults, ...options });
	return {
		getFreeGames: options => getFreeGames(merge(options)),
		getCurrentFreeGames: options => getCurrentFreeGames(merge(options)),
		getUpcomingFreeGames: options => getUpcomingFreeGames(merge(options)),
		getRawFreeGames: options => getRawFreeGames(merge(options)),
	};
}

module.exports = { getRawFreeGames, getFreeGames, getCurrentFreeGames, getUpcomingFreeGames, createClient };
