'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const epic = require('../src/index.cjs');
const fixture = require('./fixtures/promotions.json');

const NOW = new Date('2026-12-15T12:00:00.000Z');
const okFetch = async () => new Response(JSON.stringify(fixture), { status: 200 });

test('require() exposes the full API', () => {
	for (const name of [
		'getFreeGames', 'getCurrentFreeGames', 'getUpcomingFreeGames', 'getRawFreeGames',
		'createClient', 'EpicApiError', 'buildStoreUrl', 'normalizeCountry', 'normalizeGame', 'normalizeLocale',
	]) {
		assert.ok(epic[name], `${name} is missing`);
	}
});

test('works from CommonJS', async () => {
	const { current, upcoming } = await epic.getFreeGames({ fetch: okFetch, now: NOW });
	assert.deepEqual(current.map(game => game.id), ['bbb', 'aaa']);
	assert.deepEqual(upcoming.map(game => game.id), ['ccc']);
	assert.equal(epic.normalizeLocale('en_US'), 'en-US');
});

test('CommonJS and ESM share the same EpicApiError class', async () => {
	const esm = await import('../src/index.mjs');
	assert.strictEqual(esm.EpicApiError, epic.EpicApiError);
	assert.strictEqual(esm.getFreeGames, epic.getFreeGames);

	// An error thrown through the ESM entry must pass `instanceof` against the CJS class and vice versa.
	await assert.rejects(esm.getFreeGames({ fetch: async () => new Response('{}', { status: 404 }), retries: 1 }), error => {
		assert.ok(error instanceof epic.EpicApiError);
		return true;
	});
});

test('exports map resolves for both module systems (by package name)', async () => {
	const { createRequire } = require('node:module');
	const path = require('node:path');
	const root = path.join(__dirname, '..');
	const requireFromRoot = createRequire(path.join(root, 'noop.cjs'));
	const viaSelfCjs = requireFromRoot('epic-free-games');
	const viaSelfEsm = await import('epic-free-games');
	assert.strictEqual(viaSelfEsm.EpicApiError, viaSelfCjs.EpicApiError);
});
