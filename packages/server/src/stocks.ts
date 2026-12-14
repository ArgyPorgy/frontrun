import { HOME_CHAIN, STOCK_MARKETS, STOCK_TOKENS, normalizeAddress, stockMarketStatus, stockToken, type StockView, type StocksView, type TokenSnapshot } from "@frontrun/core";
import { parseAbi, type Address } from "viem";
import { logger } from "./logger";
import { DEX_BATCH_SIZE, fetchTokens } from "./market/dexscreener";
import { cachedJson, redis } from "./redis";
import { evmClient } from "./onchain";

const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
]);

export interface SharePrice {
  priceUsd: string;
  updatedAt: string;
}

/** Chainlink's "Coinbase <TICKER>" price for every stock token that has a feed, keyed by ticker. Cached briefly. */
export async function sharePrices(): Promise<Record<string, SharePrice>> {
  return cachedJson("stocks:share-prices", 30, async () => {
    const client = evmClient(HOME_CHAIN);
    const withFeed = STOCK_TOKENS.filter((t) => t.feed);
    const calls = withFeed.flatMap((t) => [
      { address: t.feed as Address, abi: FEED_ABI, functionName: "latestRoundData" as const },
      { address: t.feed as Address, abi: FEED_ABI, functionName: "decimals" as const },
    ]);
    const results = await client.multicall({ contracts: calls, allowFailure: true });
    const out: Record<string, SharePrice> = {};
    withFeed.forEach((t, i) => {
      const round = results[i * 2];
      const decimals = results[i * 2 + 1];
      if (round?.status !== "success" || decimals?.status !== "success") return;
      const [, answer, , updatedAt] = round.result as readonly [bigint, bigint, bigint, bigint, bigint];
      if (answer <= 0n) return;
      const d = Number(decimals.result);
      const whole = answer / 10n ** BigInt(d);
      const frac = (answer % 10n ** BigInt(d)).toString().padStart(d, "0");
      out[t.ticker] = { priceUsd: `${whole}.${frac}`, updatedAt: new Date(Number(updatedAt) * 1000).toISOString() };
    });
    return out;
  });
}

/** The share price for a stock token on the home chain, or null for anything else or one without a feed. */
export async function sharePriceFor(chain: string, address: string): Promise<SharePrice | null> {
  if (chain !== HOME_CHAIN) return null;
  const token = stockToken(address);
  if (!token?.feed) return null;
  const prices = await sharePrices().catch((err) => {
    logger.warn({ err }, "couldn't read stock share prices");
    return {} as Record<string, SharePrice>;
  });
  return prices[token.ticker] ?? null;
}

const LENDABLE = new Set(STOCK_MARKETS.map((m) => m.ticker));
/** Stocks with real pools: the price feed follows these every second, so their charts stay live. */
const LIQUID_KEY = "stocks:liquid";
const LIQUID_MIN_USD = 1_000;
/** Below this a pool can't take even a small buy without a ruinous price, so the stock is listed as not trading yet. */
const TRADABLE_MIN_LIQUIDITY_USD = 1_000;
const MAX_PLAUSIBLE_SHARE_USD = 25_000;

const LAST_GOOD_KEY = "stocks:snapshots:last";

/**
 * Pool data for every stock token, 30 to a DexScreener call, cached a minute since there are over two hundred.
 * DexScreener sometimes refuses a burst; then the stocks it skipped keep their last known data, and an empty
 * pass is never cached, so the landing page and Stocks page don't go blank for a minute.
 */
async function stockSnapshots(): Promise<Record<string, TokenSnapshot>> {
  return cachedJson("stocks:snapshots", 60, async () => {
    const addresses = STOCK_TOKENS.map((t) => normalizeAddress(HOME_CHAIN, t.address));
    const fresh: Record<string, TokenSnapshot> = {};
    for (let i = 0; i < addresses.length; i += DEX_BATCH_SIZE) {
      const snaps = await fetchTokens(HOME_CHAIN, addresses.slice(i, i + DEX_BATCH_SIZE), "interactive").catch(() => new Map<string, TokenSnapshot>());
      for (const [address, snap] of snaps) fresh[address] = snap;
    }
    const lastRaw = await redis().get(LAST_GOOD_KEY);
    const last = lastRaw ? (JSON.parse(lastRaw) as Record<string, TokenSnapshot>) : {};
    if (!Object.keys(fresh).length && !Object.keys(last).length) throw new Error("No stock pool data yet; DexScreener didn't answer.");
    const out = { ...last, ...fresh };
    await redis().set(LAST_GOOD_KEY, JSON.stringify(out), "EX", 86_400);
    const liquid = Object.values(out).filter((s) => Number(s.liquidityUsd ?? 0) >= LIQUID_MIN_USD).map((s) => s.address);
    await redis().set(LIQUID_KEY, JSON.stringify(liquid), "EX", 3600);
    return out;
  });
}

/** Stock tokens worth following every second: the ones with pools. */
export async function liquidStockAddresses(): Promise<string[]> {
  const cached = await redis().get(LIQUID_KEY);
  if (cached) return JSON.parse(cached) as string[];
  return STOCK_TOKENS.filter((t) => t.feed).map((t) => normalizeAddress(HOME_CHAIN, t.address));
}

/** Every Coinbase stock token: share price where there's a feed, pool price and liquidity, and whether it trades. */
export async function stocksView(): Promise<StocksView> {
  const [prices, snaps] = await Promise.all([
    sharePrices().catch((err) => {
      logger.warn({ err }, "couldn't read stock share prices");
      return {} as Record<string, SharePrice>;
    }),
    stockSnapshots().catch(() => ({}) as Record<string, TokenSnapshot>),
  ]);
  const stocks: StockView[] = STOCK_TOKENS.map((t) => {
    const address = normalizeAddress(HOME_CHAIN, t.address);
    const share = prices[t.ticker];
    // A pool can price a token absurdly (one showed Hertz at $21 million). No listed share costs anywhere near
    // that, so such a pool is treated as no market rather than shown.
    const raw = snaps[address];
    const snap = raw && Number(raw.priceUsd ?? 0) > 0 && Number(raw.priceUsd) < MAX_PLAUSIBLE_SHARE_USD ? raw : undefined;
    return {
      ticker: t.ticker,
      symbol: t.symbol,
      name: t.name,
      address,
      decimals: t.decimals,
      imageUrl: t.icon ?? snap?.imageUrl ?? null,
      sharePriceUsd: share?.priceUsd ?? null,
      sharePriceUpdatedAt: share?.updatedAt ?? null,
      priceUsd: snap?.priceUsd ?? null,
      priceChange24hPct: snap?.priceChangePct?.h24 ?? null,
      liquidityUsd: snap?.liquidityUsd ?? null,
      volume24hUsd: snap?.volumeUsd?.h24 ?? null,
      lendable: LENDABLE.has(t.ticker),
      tradable: !!snap?.priceUsd && Number(snap.liquidityUsd ?? 0) >= TRADABLE_MIN_LIQUIDITY_USD,
    };
  });
  // Deepest pools first: that's where a buy gets the best price. Ones with no pool go last, by name.
  stocks.sort((a, b) => Number(b.liquidityUsd ?? 0) - Number(a.liquidityUsd ?? 0) || a.ticker.localeCompare(b.ticker));
  return { market: stockMarketStatus(), stocks };
}
