'use strict';

const { STORE_URL } = require('./constants.cjs');

/**
 * Accepts "US" / "us". Returns upper-case ISO 3166-1 alpha-2 code.
 * @param {string} country
 */
function normalizeCountry(country) {
	if (typeof country !== 'string' || !/^[A-Za-z]{2}$/.test(country.trim())) {
		throw new TypeError(`Invalid country "${country}". Expected a 2-letter country code like "US" or "EG".`);
	}
	return country.trim().toUpperCase();
}

/**
 * Accepts "en-US", "en_US", "en_us", "ar" ... and returns the form Epic expects: "en-US".
 * @param {string} locale
 */
function normalizeLocale(locale) {
	if (typeof locale !== 'string' || !/^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,4}){0,2}$/.test(locale.trim())) {
		throw new TypeError(`Invalid locale "${locale}". Expected something like "en-US", "ar" or "pt-BR".`);
	}
	const [language, ...rest] = locale.trim().split(/[-_]/);
	return [
		language.toLowerCase(),
		...rest.map(part => {
			if (part.length === 2) return part.toUpperCase();
			if (part.length === 4) return part[0].toUpperCase() + part.slice(1).toLowerCase();
			return part;
		}),
	].join('-');
}

/**
 * Build the public store URL of a game.
 * @param {string | null | undefined} slug
 * @param {string} [locale]
 */
function buildStoreUrl(slug, locale = 'en-US') {
	if (!slug) return null;
	return `${STORE_URL}/${normalizeLocale(locale)}/p/${slug}`;
}

function cleanSlug(slug) {
	if (typeof slug !== 'string' || !slug.trim()) return null;
	const cleaned = slug.trim().replace(/^\/+/, '').replace(/\/home$/, '');
	// Epic sends the string "[]" for games that have no store page yet.
	return cleaned === '[]' ? null : cleaned || null;
}

function pickSlug(element) {
	const fromOffer = element.offerMappings?.find(mapping => mapping?.pageSlug)?.pageSlug;
	const fromCatalog = element.catalogNs?.mappings?.find(mapping => mapping?.pageType === 'productHome')?.pageSlug;
	return cleanSlug(fromOffer ?? fromCatalog ?? element.productSlug ?? element.urlSlug);
}

function flattenOffers(groups) {
	return (groups ?? []).flatMap(group => group?.promotionalOffers ?? []);
}

// Epic reports discountSetting.discountPercentage as the percentage you still PAY (0 = free), so we invert it.
function toOffer(offer) {
	const pay = offer.discountSetting?.discountPercentage;
	return {
		startDate: new Date(offer.startDate),
		endDate: new Date(offer.endDate),
		percentOff: typeof pay === 'number' ? 100 - pay : null,
	};
}

function customAttribute(element, key) {
	return element.customAttributes?.find(attribute => attribute?.key === key)?.value ?? null;
}

function buildImages(element) {
	const all = (element.keyImages ?? []).filter(image => image?.url);
	const byType = type => all.find(image => image.type === type)?.url ?? null;
	const images = {
		wide: byType('OfferImageWide') ?? byType('DieselStoreFrontWide'),
		tall: byType('OfferImageTall') ?? byType('DieselStoreFrontTall'),
		thumbnail: byType('Thumbnail'),
		logo: byType('ProductLogo') ?? byType('DieselGameBoxLogo'),
		all,
	};
	return { images, image: images.wide ?? images.thumbnail ?? images.tall ?? all[0]?.url ?? null };
}

function buildPrice(element, percentOff) {
	const total = element.price?.totalPrice;
	if (!total) return null;
	const original = total.originalPrice ?? 0;
	const discount = total.discountPrice ?? original;
	let computed = percentOff;
	if (computed === null || computed === undefined) {
		computed = original > 0 ? Math.round((1 - discount / original) * 100) : 0;
	}
	return {
		currencyCode: total.currencyCode ?? null,
		decimals: total.currencyInfo?.decimals ?? 2,
		original,
		discount,
		originalFormatted: total.fmtPrice?.originalPrice ?? null,
		discountFormatted: total.fmtPrice?.discountPrice ?? null,
		percentOff: computed,
	};
}

/**
 * Convert one raw element of the Epic API into a clean game object.
 * Returns `null` when the element has no current or upcoming promotion.
 *
 * @param {any} element raw element from data.Catalog.searchStore.elements
 * @param {{ locale?: string, now?: Date }} [options]
 */
function normalizeGame(element, { locale = 'en-US', now = new Date() } = {}) {
	if (!element || typeof element !== 'object') return null;

	const currentOffers = flattenOffers(element.promotions?.promotionalOffers).map(toOffer);
	const upcomingOffers = flattenOffers(element.promotions?.upcomingPromotionalOffers).map(toOffer);

	const isActive = offer => offer.startDate <= now && offer.endDate >= now;
	const actives = currentOffers.filter(isActive);
	const upcomings = upcomingOffers
		.filter(offer => offer.startDate > now)
		.sort((a, b) => a.startDate - b.startDate);

	// A free offer always wins over a plain discount, even when the free one starts later.
	const isFull = offer => offer.percentOff === 100;
	const total = element.price?.totalPrice;
	const pricedFree = total?.discountPrice === 0 && total?.originalPrice > 0;
	const activeFree = actives.find(isFull) ?? (pricedFree ? actives[0] : undefined);
	const upcomingFree = upcomings.find(isFull);

	const promotion = activeFree ?? upcomingFree ?? actives[0] ?? upcomings[0];
	if (!promotion) return null;

	const status = actives.includes(promotion) ? 'current' : 'upcoming';
	const price = buildPrice(element, promotion.percentOff);
	const isFree = promotion === activeFree || promotion.percentOff === 100;
	const slug = pickSlug(element);
	const { images, image } = buildImages(element);

	return {
		id: element.id,
		namespace: element.namespace ?? null,
		title: element.title ?? null,
		description: element.description ?? null,
		status,
		isFree,
		isMystery: /mystery/i.test(slug ?? '') || (!slug && /mystery-?game/i.test(element.urlSlug ?? '')) || /^mystery game/i.test(element.title ?? ''),
		seller: element.seller?.name ?? null,
		developer: customAttribute(element, 'developerName'),
		publisher: customAttribute(element, 'publisherName'),
		slug,
		url: buildStoreUrl(slug, locale),
		effectiveDate: element.effectiveDate ? new Date(element.effectiveDate) : null,
		image,
		images,
		price,
		promotion: {
			startDate: promotion.startDate,
			endDate: promotion.endDate,
			percentOff: promotion.percentOff,
		},
		raw: element,
	};
}

module.exports = { normalizeCountry, normalizeLocale, buildStoreUrl, normalizeGame };
