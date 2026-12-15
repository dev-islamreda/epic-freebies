'use strict';

/**
 * Thrown for every failure of the Epic API (HTTP errors, bad JSON, unexpected shape, timeouts).
 */
class EpicApiError extends Error {
	/**
	 * @param {string} message
	 * @param {{ status?: number, url?: string, cause?: unknown }} [details]
	 */
	constructor(message, { status, url, cause } = {}) {
		super(message, cause === undefined ? undefined : { cause });
		this.name = 'EpicApiError';
		this.status = status ?? null;
		this.url = url ?? null;
	}
}

module.exports = { EpicApiError };
