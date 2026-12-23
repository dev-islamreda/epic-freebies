'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const epic = require('../src/index.cjs');

const NOW = new Date('2026-12-15T12:00:00.000Z');
const offer = (startDate, endDate, discountPercentage) => ({ startDate, endDate, discountSetting: { discountPercentage } });
const half = offer('2026-12-10T00:00:00Z', '2026-12-18T00:00:00Z', 50);
const freeNow = offer('2026-12-10T00:00:00Z', '2026-12-18T00:00:00Z', 0);
const freeLater = offer('2026-12-18T00:00:00Z', '2026-12-25T00:00:00Z', 0);
const element = (current, upcoming = [], extra = {}) => ({
	id: 'x',
	promotions: { promotionalOffers: [{ promotionalOffers: current }], upcomingPromotionalOffers: [{ promotionalOffers: upcoming }] },
	...extra,
});
const emptyBody = JSON.stringify({ data: { Catalog: { searchStore: { elements: [] } } } });

// A response whose body never finishes until the request is aborted.
const stalledBody = signal => new Response(new ReadableStream({
	start(controller) {
		signal.addEventListener('abort', () => controller.error(signal.reason));
	},
}));

test('"[]" slug gives no URL and the mystery flag stays', () => {
	const game = epic.normalizeGame(element([freeNow], [], { productSlug: '[]', urlSlug: 'holidaysale-mysterygame7-2026' }), { now: NOW });
	assert.equal(game.url, null);
	assert.equal(game.isMystery, true);
});

test('a discount now does not hide a free offer later', () => {
	const game = epic.normalizeGame(element([half], [freeLater]), { now: NOW });
	assert.equal(game.status, 'upcoming');
	assert.equal(game.isFree, true);
});

test('the free offer wins when two offers are active', () => {
	const game = epic.normalizeGame(element([half, freeNow]), { now: NOW });
	assert.equal(game.status, 'current');
	assert.equal(game.isFree, true);
});

test('a timeout while reading the body is retried and reported as a timeout', async () => {
	let calls = 0;
	const fetch = async (url, { signal }) => (++calls, stalledBody(signal));
	const keepAlive = setInterval(() => {}, 1000);
	await assert.rejects(epic.getFreeGames({ fetch, timeout: 20, retries: 2, retryDelay: 0 }), /timed out after 20ms/);
	clearInterval(keepAlive);
	assert.equal(calls, 2);
});

test('a user abort while reading the body is not reported as invalid JSON', async () => {
	const controller = new AbortController();
	const fetch = async (url, { signal }) => stalledBody(signal);
	setTimeout(() => controller.abort(), 10);
	await assert.rejects(epic.getFreeGames({ fetch, signal: controller.signal }), { name: 'AbortError' });
});

test('abort interrupts the retry wait', async () => {
	const controller = new AbortController();
	const fetch = async () => new Response('', { status: 503 });
	setTimeout(() => controller.abort(), 10);
	const started = Date.now();
	await assert.rejects(epic.getFreeGames({ fetch, signal: controller.signal, retryDelay: 5000 }), { name: 'AbortError' });
	assert.ok(Date.now() - started < 1000);
});

test('Infinity timeout and NaN retries are handled', async () => {
	const slow = () => new Promise(resolve => setTimeout(() => resolve(new Response(emptyBody)), 20));
	await epic.getFreeGames({ fetch: slow, timeout: Infinity, retries: 1 });
	await epic.getFreeGames({ fetch: async () => new Response(emptyBody), retries: NaN });
});

test('a revealed game is not a mystery just because of its urlSlug', () => {
	const game = epic.normalizeGame(element([freeNow], [], { productSlug: 'demonic-mahjong-b2778d', urlSlug: 'holidaysale-mysterygame6-2026' }), { now: NOW });
	assert.equal(game.isMystery, false);
});
