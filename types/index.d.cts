export interface FreeGamesOptions {
	/** 2-letter country code. Default: "US". */
	country?: string;
	/** Locale such as "en-US", "en_US", "ar". Default: "en-US". */
	locale?: string;
	/** Total attempts before giving up (network errors, 429 and 5xx are retried). Default: 3. */
	retries?: number;
	/** Base delay in ms between attempts (multiplied by the attempt number). Default: 2000. */
	retryDelay?: number;
	/** Per-request timeout in ms. Default: 10000. */
	timeout?: number;
	/** Custom fetch implementation (useful for proxies or tests). Default: global fetch. */
	fetch?: typeof fetch;
	/** Optional User-Agent header. */
	userAgent?: string;
	/** Abort the whole call. */
	signal?: AbortSignal;
	/** Override "now" (mainly for tests). */
	now?: Date;
}

export interface GameImages {
	wide: string | null;
	tall: string | null;
	thumbnail: string | null;
	logo: string | null;
	/** Every key image exactly as Epic returned it. */
	all: Array<{ type: string; url: string }>;
}

export interface GamePrice {
	currencyCode: string | null;
	/** Number of decimals of the currency (2 for USD). Prices below are in minor units (cents). */
	decimals: number;
	original: number;
	discount: number;
	originalFormatted: string | null;
	discountFormatted: string | null;
	percentOff: number;
}

export interface GamePromotion {
	startDate: Date;
	endDate: Date;
	/** 100 means free. */
	percentOff: number | null;
}

export interface FreeGame {
	id: string;
	namespace: string | null;
	title: string | null;
	description: string | null;
	/** "current" = free right now, "upcoming" = will be free later. */
	status: 'current' | 'upcoming';
	isFree: boolean;
	/** True for the hidden "Mystery Game" placeholders Epic shows during holiday sales. */
	isMystery: boolean;
	seller: string | null;
	developer: string | null;
	publisher: string | null;
	slug: string | null;
	/** Public store page, or null when Epic did not provide a slug. */
	url: string | null;
	effectiveDate: Date | null;
	/** Best available image (wide, then thumbnail, then tall). */
	image: string | null;
	images: GameImages;
	price: GamePrice | null;
	promotion: GamePromotion;
	/** The untouched element from Epic's API. */
	raw: unknown;
}

export interface FreeGamesResult {
	country: string;
	locale: string;
	fetchedAt: Date;
	current: FreeGame[];
	upcoming: FreeGame[];
}

export interface EpicClient {
	getFreeGames(options?: FreeGamesOptions): Promise<FreeGamesResult>;
	getCurrentFreeGames(options?: FreeGamesOptions): Promise<FreeGame[]>;
	getUpcomingFreeGames(options?: FreeGamesOptions): Promise<FreeGame[]>;
	getRawFreeGames(options?: FreeGamesOptions): Promise<unknown[]>;
}

export class EpicApiError extends Error {
	name: 'EpicApiError';
	/** HTTP status when the failure came from a response, otherwise null. */
	status: number | null;
	url: string | null;
	cause?: unknown;
}

export function getFreeGames(options?: FreeGamesOptions): Promise<FreeGamesResult>;
export function getCurrentFreeGames(options?: FreeGamesOptions): Promise<FreeGame[]>;
export function getUpcomingFreeGames(options?: FreeGamesOptions): Promise<FreeGame[]>;
export function getRawFreeGames(options?: FreeGamesOptions): Promise<unknown[]>;
export function createClient(defaults?: FreeGamesOptions): EpicClient;

export function normalizeGame(element: unknown, options?: { locale?: string; now?: Date }): FreeGame | null;
export function normalizeCountry(country: string): string;
export function normalizeLocale(locale: string): string;
export function buildStoreUrl(slug: string | null | undefined, locale?: string): string | null;
