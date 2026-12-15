import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
	EpicApiError,
	buildStoreUrl,
	createClient,
	getCurrentFreeGames,
	getFreeGames,
	getRawFreeGames,
	getUpcomingFreeGames,
	normalizeCountry,
	normalizeLocale,
} from '../src/index.mjs';

const fixture = JSON.parse(await readFile(new URL('./fixtures/promotions.json', import.meta.url), 'utf8'));
const NOW = new Date('2026-12-15T12:00:00.000Z');

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const okFetch = (calls = []) => async (url, init) => {
	calls.push({ url, init });
	return jsonResponse(fixture);
};

test('normalizeLocale / normalizeCountry', () => {
	assert.equal(normalizeLocale('en_US'), 'en-US');
	assert.equal(normalizeLocale('EN-us'), 'en-US');
	assert.equal(normalizeLocale('ar'), 'ar');
	assert.equal(normalizeLocale('zh_hant'), 'zh-Hant');
	assert.equal(normalizeCountry('eg'), 'EG');
	assert.throws(() => normalizeCountry('USA'), TypeError);
	assert.throws(() => normalizeLocale('not a locale'), TypeError);
});

test('buildStoreUrl', () => {
	assert.equal(buildStoreUrl('my-game', 'en_US'), 'https://store.epicgames.com/en-US/p/my-game');
	assert.equal(buildStoreUrl(null), null);
});

test('requests the right URL with country and locale', async () => {
	const calls = [];
	await getFreeGames({ country: 'eg', locale: 'ar', fetch: okFetch(calls), now: NOW });
	assert.equal(calls.length, 1);
	const url = new URL(calls[0].url);
	assert.equal(url.origin + url.pathname, 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions');
	assert.equal(url.searchParams.get('country'), 'EG');
	assert.equal(url.searchParams.get('locale'), 'ar');
});

test('splits current and upcoming, keeps only really free games, dedupes', async () => {
	const result = await getFreeGames({ fetch: okFetch(), now: NOW });

	assert.equal(result.country, 'US');
	assert.equal(result.locale, 'en-US');
	assert.deepEqual(result.current.map(game => game.id), ['bbb', 'aaa']); // soonest ending first
	assert.deepEqual(result.upcoming.map(game => game.id), ['ccc']);
});

test('normalizes a game', async () => {
	const { current } = await getFreeGames({ fetch: okFetch(), now: NOW });
	const game = current.find(entry => entry.id === 'aaa');

	assert.equal(game.title, 'Free Now Game');
	assert.equal(game.status, 'current');
	assert.equal(game.isFree, true);
	assert.equal(game.isMystery, false);
	assert.equal(game.seller, 'Studio A');
	assert.equal(game.developer, 'Dev A');
	assert.equal(game.publisher, 'Pub A');
	assert.equal(game.slug, 'free-now-game');
	assert.equal(game.url, 'https://store.epicgames.com/en-US/p/free-now-game');
	assert.equal(game.image, 'https://img.example/a-wide.jpg');
	assert.equal(game.images.thumbnail, 'https://img.example/a-thumb.jpg');
	assert.equal(game.price.original, 1999);
	assert.equal(game.price.originalFormatted, '$19.99');
	assert.equal(game.price.percentOff, 100);
	assert.ok(game.promotion.startDate instanceof Date);
	assert.equal(game.promotion.endDate.toISOString(), '2026-12-18T16:00:00.000Z');
	assert.ok(game.raw);
});

test('cleans "/home" from slugs and falls back to thumbnail', async () => {
	const { current } = await getFreeGames({ fetch: okFetch(), now: NOW });
	const game = current.find(entry => entry.id === 'bbb');
	assert.equal(game.slug, 'ends-sooner');
	assert.equal(game.image, 'https://img.example/b-thumb.jpg');
});

test('upcoming games use the promotion for the discount', async () => {
	const [game] = await getUpcomingFreeGames({ fetch: okFetch(), now: NOW });
	assert.equal(game.status, 'upcoming');
	assert.equal(game.slug, 'upcoming-game');
	assert.equal(game.price.percentOff, 100);
	assert.equal(game.promotion.startDate.toISOString(), '2026-12-18T16:00:00.000Z');
});

test('getCurrentFreeGames and createClient', async () => {
	const current = await getCurrentFreeGames({ fetch: okFetch(), now: NOW });
	assert.equal(current.length, 2);

	const calls = [];
	const client = createClient({ country: 'DE', locale: 'de', fetch: okFetch(calls), now: NOW });
	await client.getFreeGames();
	await client.getFreeGames({ country: 'FR' });
	assert.equal(new URL(calls[0].url).searchParams.get('country'), 'DE');
	assert.equal(new URL(calls[1].url).searchParams.get('country'), 'FR');
});

test('getRawFreeGames returns the untouched elements', async () => {
	const elements = await getRawFreeGames({ fetch: okFetch() });
	assert.equal(elements.length, fixture.data.Catalog.searchStore.elements.length);
});

test('retries on 5xx then succeeds', async () => {
	let calls = 0;
	const flaky = async () => (++calls < 3 ? jsonResponse({}, 503) : jsonResponse(fixture));
	const result = await getFreeGames({ fetch: flaky, retries: 3, retryDelay: 0, now: NOW });
	assert.equal(calls, 3);
	assert.equal(result.current.length, 2);
});

test('retries on network errors, then throws EpicApiError', async () => {
	let calls = 0;
	const down = async () => {
		calls++;
		throw new Error('socket hang up');
	};
	await assert.rejects(getFreeGames({ fetch: down, retries: 2, retryDelay: 0 }), error => {
		assert.ok(error instanceof EpicApiError);
		assert.match(error.message, /socket hang up/);
		return true;
	});
	assert.equal(calls, 2);
});

test('does not retry on 4xx', async () => {
	let calls = 0;
	const notFound = async () => (calls++, jsonResponse({}, 404));
	await assert.rejects(getFreeGames({ fetch: notFound, retries: 3, retryDelay: 0 }), error => {
		assert.ok(error instanceof EpicApiError);
		assert.equal(error.status, 404);
		return true;
	});
	assert.equal(calls, 1);
});

test('throws on unexpected response shape and invalid JSON', async () => {
	await assert.rejects(getFreeGames({ fetch: async () => jsonResponse({ nope: true }), retries: 1 }), EpicApiError);
	await assert.rejects(getFreeGames({ fetch: async () => new Response('<html>', { status: 200 }), retries: 1 }), /invalid JSON/);
});

test('times out slow requests', async () => {
	const slow = (url, { signal }) => new Promise((resolve, reject) => {
		signal.addEventListener('abort', () => reject(new Error('aborted')));
	});
	await assert.rejects(getFreeGames({ fetch: slow, timeout: 20, retries: 1 }), /timed out after 20ms/);
});

test('respects a user abort signal without retrying', async () => {
	const controller = new AbortController();
	let calls = 0;
	const hang = (url, { signal }) => new Promise((resolve, reject) => {
		calls++;
		signal.addEventListener('abort', () => reject(new Error('aborted by user')));
	});
	const promise = getFreeGames({ fetch: hang, signal: controller.signal, retries: 3, retryDelay: 0 });
	setTimeout(() => controller.abort(), 10);
	await assert.rejects(promise);
	assert.equal(calls, 1);
});
