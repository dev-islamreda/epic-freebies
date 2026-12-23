'use strict';

const assert = require('node:assert/strict');
const { test, mock } = require('node:test');
const epic = require('../src/index.cjs');
const fixture = require('./fixtures/promotions.json');

const ok = async () => new Response(JSON.stringify(fixture));
const status = code => async () => new Response('{}', { status: code });
const collect = () => {
	const entries = [];
	return { entries, logger: entry => entries.push(entry), events: () => entries.map(e => `${e.level}:${e.event}`) };
};

test('logs success, and debug entries only in debug mode', async () => {
	const quiet = collect();
	await epic.getFreeGames({ fetch: ok, logger: quiet.logger });
	assert.deepEqual(quiet.events(), ['info:success']);

	const loud = collect();
	await epic.getFreeGames({ fetch: ok, logger: loud.logger, debug: true });
	assert.ok(loud.events().includes('debug:request'));
	assert.ok(loud.events().includes('debug:response'));
});

test('logs retry, failure and abort', async () => {
	const retry = collect();
	await assert.rejects(epic.getFreeGames({ fetch: status(503), retries: 2, retryDelay: 0, logger: retry.logger }));
	assert.deepEqual(retry.events(), ['warn:retry', 'error:failed']);

	const fatal = collect();
	await assert.rejects(epic.getFreeGames({ fetch: status(404), logger: fatal.logger }));
	assert.deepEqual(fatal.events(), ['error:failed']);

	const aborted = collect();
	const controller = new AbortController();
	setTimeout(() => controller.abort(), 10);
	await assert.rejects(epic.getFreeGames({ fetch: status(503), signal: controller.signal, logger: aborted.logger }));
	assert.deepEqual(aborted.events(), ['warn:retry', 'warn:aborted']);
});

test('object loggers work, false silences, a broken logger is harmless', async () => {
	const info = mock.fn();
	await epic.getFreeGames({ fetch: ok, logger: { info } });
	assert.match(info.mock.calls[0].arguments[0], /^\[epic-freebies\] Found/);

	const spy = mock.method(console, 'info', () => {});
	await epic.getFreeGames({ fetch: ok });
	await epic.getFreeGames({ fetch: ok, logger: false, debug: true });
	assert.equal(spy.mock.callCount(), 0);
	await epic.getFreeGames({ fetch: ok, logger: true });
	assert.equal(spy.mock.callCount(), 1);
	spy.mock.restore();

	const boom = () => { throw new Error('logger broke'); };
	await epic.getFreeGames({ fetch: ok, logger: boom });
	await epic.getFreeGames({ fetch: ok, logger: async () => boom() });
});

test('logs invalid options and raw success', async () => {
	const invalid = collect();
	await assert.rejects(epic.getFreeGames({ country: 'nope', logger: invalid.logger }), TypeError);
	assert.deepEqual(invalid.events(), ['error:failed']);

	const raw = collect();
	await epic.getRawFreeGames({ fetch: ok, logger: raw.logger });
	assert.deepEqual(raw.events(), ['info:success']);
});
