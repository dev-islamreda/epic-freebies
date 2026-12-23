# epic-freebies

Zero-dependency client for the Epic Games Store **free games** API. It returns the games that are free right now and the ones that will be free next, already cleaned up and typed.

> Unofficial. Not affiliated with or endorsed by Epic Games. The endpoint is undocumented and can change without notice.

- No dependencies (uses the built-in `fetch`, Node 18+)
- Works with both `import` (ESM) and `require()` (CommonJS), with TypeScript types for each
- Retries, timeouts, and `AbortSignal` support
- Only really free games (100% off), not every discounted game
- Accepts `en_US` or `en-US` locales

## Install

### From GitHub Packages

GitHub asks for a token even for public packages: create a personal access token (classic) with `read:packages`, then add this to your `~/.npmrc`:

```ini
@dev-islamreda:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=YOUR_TOKEN
```

The alias keeps the `epic-freebies` import name:

```bash
npm install epic-freebies@npm:@dev-islamreda/epic-freebies
```

## Usage

ESM:

```js
import { getFreeGames } from 'epic-freebies';
```

CommonJS:

```js
const { getFreeGames } = require('epic-freebies');
```

Then:

```js

const { current, upcoming } = await getFreeGames({ country: 'EG', locale: 'ar' });

for (const game of current) {
  console.log(game.title, game.url, game.promotion.endDate);
}
```

Shortcuts:

```js
import { getCurrentFreeGames, getUpcomingFreeGames, createClient } from 'epic-freebies';

const now = await getCurrentFreeGames({ country: 'US' });
const next = await getUpcomingFreeGames({ country: 'US' });

// Reuse defaults
const epic = createClient({ country: 'DE', locale: 'de', timeout: 5000 });
await epic.getFreeGames();
await epic.getFreeGames({ country: 'FR', locale: 'fr' });
```

## Options

| Option | Default | Description |
| --- | --- | --- |
| `country` | `"US"` | 2-letter country code. |
| `locale` | `"en-US"` | `en-US`, `en_US`, `ar`, `pt-BR`... normalized to Epic's format. |
| `retries` | `3` | Total attempts. Network errors, HTTP 429 and 5xx are retried; other 4xx are not. |
| `retryDelay` | `2000` | Base delay in ms, multiplied by the attempt number. |
| `timeout` | `10000` | Per-request timeout in ms. |
| `signal` | none | `AbortSignal` to cancel the call. |
| `fetch` | global `fetch` | Custom fetch (proxy, tests). |
| `userAgent` | none | Optional `User-Agent` header. |

## Logging

Logging is off by default.

```js
await getFreeGames({ logger: true });               // console: info, warn, error
await getFreeGames({ debug: true });                // console, plus debug entries
await getFreeGames({ logger: winstonLogger });      // logger[level](message, data)
await getFreeGames({ logger: false, debug: true }); // silent
```

To use your own format, pass a function. This is also the way to use pino, which expects the data first:

```js
const epic = createClient({
  logger: ({ level, event, message, data, time }) => pino[level]({ event, time, ...data }, message),
});
```

| Level | Events |
| --- | --- |
| `info` | `success` |
| `warn` | `retry`, `aborted` |
| `error` | `failed` |
| `debug` | `request`, `response`, `received`, `skipped` |

Invalid options log `failed` and then throw a `TypeError`. `getRawFreeGames` logs `success` with the number of raw elements.

## Result

`getFreeGames()` resolves to:

```js
{
  country: 'US',
  locale: 'en-US',
  fetchedAt: Date,
  current: FreeGame[],   // free right now, soonest-ending first
  upcoming: FreeGame[],  // free later, soonest-starting first
}
```

Each `FreeGame`:

| Field | Description |
| --- | --- |
| `id`, `namespace`, `title`, `description` | Basic info. |
| `status` | `"current"` or `"upcoming"`. |
| `isFree` | Always `true` in the lists above. |
| `isMystery` | `true` for the hidden "Mystery Game" placeholders of holiday sales. |
| `seller`, `developer`, `publisher` | `null` when Epic doesn't send them. |
| `slug`, `url` | Store page (`https://store.epicgames.com/<locale>/p/<slug>`), or `null`. |
| `effectiveDate` | `Date` or `null`. |
| `image`, `images` | Best image, and `{ wide, tall, thumbnail, logo, all }`. |
| `price` | `{ currencyCode, decimals, original, discount, originalFormatted, discountFormatted, percentOff }`. Amounts are in minor units (cents). |
| `promotion` | `{ startDate, endDate, percentOff }` with real `Date` objects. |
| `raw` | The untouched object from Epic. |

## Errors

Every API failure throws `EpicApiError` with `status` (HTTP status or `null`), `url`, and `cause`. Bad `country` or `locale` values throw a `TypeError` before any request is made.

```js
import { getFreeGames, EpicApiError } from 'epic-freebies';

try {
  await getFreeGames({ country: 'US' });
} catch (error) {
  if (error instanceof EpicApiError) console.error(error.status, error.message);
}
```

## Other exports

`getRawFreeGames(options)` returns Epic's raw `elements` array. `normalizeGame`, `normalizeLocale`, `normalizeCountry`, and `buildStoreUrl` are exported as helpers.

## Module formats

There is a single implementation (CommonJS in `src/*.cjs`) and a thin ESM entry (`src/index.mjs`) that re-exports it. Because of that, `require()` and `import` share the same code, and `error instanceof EpicApiError` works even if one part of your app uses `require` and another uses `import`. TypeScript types ship as `index.d.cts` and `index.d.mts` and are picked automatically through the `exports` map (`moduleResolution: node16 / nodenext / bundler`).

## Development

```bash
npm test
```

Tests run offline with a mocked `fetch` and cover both `require()` and `import`.

## License

ISC
