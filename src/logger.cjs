'use strict';

const PREFIX = '[epic-freebies]';

/**
 * Turn the `logger` and `debug` options into one `log(level, event, message, data)` function.
 * - `logger: false` silences everything.
 * - `logger: true`, or `debug: true` with no logger, uses `console`.
 * - A function receives a structured entry, so you can format it your own way.
 * - An object is called as `logger[level](message, data)` (console, winston ...).
 *
 * @param {import('../types/index.cjs').FreeGamesOptions} options
 */
function createLog({ logger, debug = false } = {}) {
	const target = logger === true || (logger === undefined && debug) ? console : logger;
	if (!target) return () => {};

	return (level, event, message, data = {}) => {
		if (level === 'debug' && !debug) return;
		// A broken logger must never break the request.
		try {
			let result;
			if (typeof target === 'function') {
				result = target({ level, event, message, data, time: new Date() });
			} else {
				const method = target[level] ?? target.log ?? target.info;
				result = method?.call(target, `${PREFIX} ${message}`, data);
			}
			result?.then?.(undefined, () => {});
		} catch {
			// ignored on purpose
		}
	};
}

module.exports = { createLog };
