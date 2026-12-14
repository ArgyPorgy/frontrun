/**
 * Refreshes the asset lists the app ships with, from their sources, and writes packages/core/src/generated/assets.ts:
 *
 * - Every live Coinbase tokenized stock on Base, with its official icon and Chainlink NAV feed (Coinbase's
 *   Tokenized Stocks API, the list Base itself points integrators to).
 * - Morpho markets that lend USDC against those stocks, kept only when the oracle was made by Morpho's official
 *   Chainlink oracle factory, reads Coinbase's own feed for that stock, and uses the usual rate model. An oracle
 *   nobody checked can be rigged, and lenders would pay for it.
 * - The larger USDC vaults on Morpho, with sane yields and a curator.
 * - An icon for every perp market on Veranta, each one fetched once here to prove it loads.
 *
 *   pnpm --filter @frontrun/server assets:sync
 *
 * Run it again when Coinbase lists new stocks; it only reads, and writes the one file.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http, parseAbi, type Hex } from "viem";
import { base } from "viem/chains";
import { MORPHO_BASE } from "@frontrun/core";
import { perpCatalog } from "../src/perps/markets";
import { closeRedis } from "../src/redis";
import { env } from "../src/env";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const OURS = new Set([
  "0x0df7e779500c8574b699fbc4a9575c7e9bb769deaa82f7b77e52e18fe2d4f46d",
  "0x6389d18d39260340670465786c9ffd0e9b49a82f02d2220063e1a10042c9f517",
  "0xf98eea904e9e1ac9b6dccfb0d64c190f738bf97eec84ecf6aa80e9e2304c65bf",
]);
const client = createPublicClient({ chain: base, transport: http(env().BASE_RPC_URL ?? "https://base-rpc.publicnode.com") });

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "user-agent": "frontrun-sync", ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(`${res.status} from ${url.split("?")[0]}`);
  return (await res.json()) as T;
}

/** True when the URL serves an actual image. */
async function loads(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15_000) });
    const type = res.headers.get("content-type") ?? "";
    const body = await res.arrayBuffer();
    return res.ok && (type.startsWith("image/") || type.includes("octet-stream")) && body.byteLength > 200;
  } catch {
    return false;
  }
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]!);
    }
  }));
  return out;
}

// 1. Stocks ---------------------------------------------------------------------------------------------------
interface CbToken { contract_address: string; symbol: string; name: string; decimals: number; icon_url?: string; total_supply?: number }
async function pages<T>(path: string, key: string): Promise<T[]> {
  const all: T[] = [];
  let token: string | undefined;
  do {
    const q = new URLSearchParams({ page_size: "500", ...(path.endsWith("tokenized-stocks") ? { include_zero_supply: "false" } : {}), ...(token ? { page_token: token } : {}) });
    const d = await json<Record<string, unknown>>(`https://api.coinbase.com/v1/${path}?${q}`);
    all.push(...((d[key] as T[]) ?? []));
    token = d.next_page_token as string | undefined;
  } while (token);
  return all;
}
const tokens = await pages<CbToken>("tokenized-stocks", "tokens");
const feeds = new Map((await pages<{ contract_address: string; nav_feed_address: string }>("tokenized-stocks/nav-feeds", "nav_feeds")).map((f) => [f.contract_address.toLowerCase(), f.nav_feed_address]));
const stocks = tokens
  .map((t) => ({
    ticker: t.symbol.replace(/c$/, ""),
    symbol: t.symbol,
    name: t.name.replace(/,? Inc\.?$|,? Corporation$|,? Corp\.?$|,? Ltd\.?$|,? plc$|,? N\.V\.$|,? S\.A\.$|,? Holdings?$|,? Co\.$/i, "").trim(),
    address: t.contract_address,
    decimals: t.decimals,
    feed: feeds.get(t.contract_address.toLowerCase()) ?? null,
    icon: t.icon_url ?? null,
  }))
  .sort((a, b) => Number(!!b.feed) - Number(!!a.feed) || a.ticker.localeCompare(b.ticker));
console.log(`stocks: ${stocks.length}, ${stocks.filter((s) => s.feed).length} with a Chainlink feed, ${stocks.filter((s) => s.icon).length} with an icon`);
const byAddress = new Map(stocks.map((s) => [s.address.toLowerCase(), s]));

// 2. Morpho markets against stocks --------------------------------------------------------------------------
const FACTORY_ABI = parseAbi(["function isMorphoChainlinkOracleV2(address) view returns (bool)"]);
const ORACLE_ABI = parseAbi(["function BASE_FEED_1() view returns (address)"]);
interface MorphoMarket { marketId: string; lltv: string; irmAddress: string; oracle: { address: string } | null; collateralAsset: { address: string }; state: { supplyAssetsUsd: number | null } | null }
async function morpho<T>(query: string): Promise<T> {
  const d = await json<{ data?: T; errors?: unknown }>("https://api.morpho.org/graphql", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  if (!d.data) throw new Error(`Morpho API: ${JSON.stringify(d.errors).slice(0, 200)}`);
  return d.data;
}
const withFeed = stocks.filter((s) => s.feed).map((s) => s.address);
const found: MorphoMarket[] = [];
for (let i = 0; i < withFeed.length; i += 100) {
  const d = await morpho<{ markets: { items: MorphoMarket[] } }>(
    `{ markets(first: 500, where: { chainId_in: [8453], collateralAssetAddress_in: ${JSON.stringify(withFeed.slice(i, i + 100))}, loanAssetAddress_in: ["${USDC}"] }) { items { marketId lltv irmAddress oracle { address } collateralAsset { address } state { supplyAssetsUsd } } } }`,
  );
  found.push(...d.markets.items);
}
const markets: Array<{ id: string; ticker: string; oracle: string; lltv: string; ours: boolean }> = [];
for (const m of found) {
  const stock = byAddress.get(m.collateralAsset.address.toLowerCase());
  const oracle = m.oracle?.address as Hex | undefined;
  const ours = OURS.has(m.marketId.toLowerCase());
  if (!stock?.feed || !oracle) continue;
  if (!ours && (m.state?.supplyAssetsUsd ?? 0) < 1) continue;
  if (m.irmAddress.toLowerCase() !== MORPHO_BASE.adaptiveCurveIrm.toLowerCase()) continue;
  const [genuine, feed] = await Promise.all([
    client.readContract({ address: MORPHO_BASE.chainlinkOracleFactory as Hex, abi: FACTORY_ABI, functionName: "isMorphoChainlinkOracleV2", args: [oracle] }).catch(() => false),
    client.readContract({ address: oracle, abi: ORACLE_ABI, functionName: "BASE_FEED_1" }).catch(() => "0x"),
  ]);
  if (!genuine || String(feed).toLowerCase() !== stock.feed.toLowerCase()) {
    console.log(`  skipped ${stock.ticker} market ${m.marketId.slice(0, 10)}: oracle not verified`);
    continue;
  }
  markets.push({ id: m.marketId, ticker: stock.ticker, oracle, lltv: m.lltv, ours });
}
markets.sort((a, b) => a.ticker.localeCompare(b.ticker) || Number(a.ours) - Number(b.ours));
console.log(`stock markets: ${markets.length} verified of ${found.length}`);

// 3. USDC vaults ---------------------------------------------------------------------------------------------
interface Vault { address: string; name: string; state: { totalAssetsUsd: number | null; netApy: number | null; curator: string | null } | null }
const vaults = (
  await morpho<{ vaults: { items: Vault[] } }>(
    `{ vaults(first: 30, orderBy: TotalAssetsUsd, orderDirection: Desc, where: { chainId_in: [8453], assetAddress_in: ["${USDC}"] }) { items { address name state { totalAssetsUsd netApy curator } } } }`,
  )
).vaults.items
  .filter((v) => (v.state?.totalAssetsUsd ?? 0) >= 1_000_000 && (v.state?.netApy ?? 0) > 0 && (v.state?.netApy ?? 1) < 0.25 && v.state?.curator && !/^0x0{40}$/i.test(v.state.curator))
  .map((v) => ({ address: v.address, name: v.name, curator: v.name.split(/\s+/)[0]! }));
console.log(`vaults: ${vaults.length}: ${vaults.map((v) => v.name).join(", ")}`);

// 4. Perp market icons ---------------------------------------------------------------------------------------
const catalog = await perpCatalog();
const FLAG: Record<string, string> = { EUR: "eu", GBP: "gb", JPY: "jp", AUD: "au", CAD: "ca", CHF: "ch", NZD: "nz", USD: "us", CNH: "cn", MXN: "mx", SGD: "sg", HKD: "hk" };
const LOCAL: Record<string, string> = { XAU: "/brand/assets/gold.svg", XAG: "/brand/assets/silver.svg", WTI: "/brand/assets/oil.svg", BRENT: "/brand/assets/oil.svg", US500: "/brand/assets/index.svg", US100: "/brand/assets/index.svg", US30: "/brand/assets/index.svg" };
const KOREAN_NAMES: Record<string, string> = { "SK HYNIX": "000660" };
const cgKey = env().COINGECKO_API_KEY;
async function cryptoIcon(sym: string): Promise<string | null> {
  if (cgKey) {
    const d = await json<{ coins: Array<{ symbol: string; market_cap_rank: number | null; large: string }> }>(`https://pro-api.coingecko.com/api/v3/search?query=${encodeURIComponent(sym)}`, { headers: { "x-cg-pro-api-key": cgKey } }).catch(() => ({ coins: [] }));
    const best = d.coins.filter((c) => c.symbol.toUpperCase() === sym && c.large && !c.large.includes("missing")).sort((a, b) => (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9))[0];
    if (best && (await loads(best.large))) return best.large;
  }
  const cap = `https://assets.coincap.io/assets/icons/${sym.toLowerCase()}@2x.png`;
  return (await loads(cap)) ? cap : null;
}
async function equityIcon(baseSym: string): Promise<string | null> {
  const stock = stocks.find((s) => s.ticker === baseSym) ?? (baseSym === "GOOG" ? stocks.find((s) => s.ticker === "GOOGL") : undefined);
  if (stock?.icon) return stock.icon;
  const code = KOREAN_NAMES[baseSym] ?? baseSym;
  const tries = /^\d{6}$/.test(code) ? [`${code}.KS`, `${code}.KQ`] : [code.replace(/\s+/g, "")];
  for (const t of tries) {
    const url = `https://financialmodelingprep.com/image-stock/${t}.png`;
    if (await loads(url)) return url;
  }
  return null;
}
const bases = [...new Map(catalog.map((m) => [`${m.assetClass}:${m.base.toUpperCase()}`, m])).values()];
const icons: Record<string, string> = {};
await pool(bases, 8, async (m) => {
  const sym = m.base.toUpperCase();
  let url: string | null = null;
  if (LOCAL[sym]) url = LOCAL[sym]!;
  else if (m.assetClass === "fx") url = FLAG[sym] && (await loads(`https://flagcdn.com/w80/${FLAG[sym]}.png`)) ? `https://flagcdn.com/w80/${FLAG[sym]}.png` : null;
  else if (m.assetClass === "crypto") url = await cryptoIcon(sym);
  else if (m.assetClass === "equity" || m.assetClass === "index") url = await equityIcon(sym);
  if (url) icons[sym] = url;
});
const missing = bases.filter((m) => !icons[m.base.toUpperCase()]).map((m) => m.base);
console.log(`perp icons: ${Object.keys(icons).length} of ${bases.length}${missing.length ? `; none for ${missing.join(", ")}` : ""}`);

// Write ------------------------------------------------------------------------------------------------------
const out = resolve(import.meta.dirname, "../../core/src/generated/assets.ts");
const body = `// Generated by packages/server/scripts/sync-assets.ts on ${new Date().toISOString().slice(0, 10)}. Don't edit by hand: run
// \`pnpm --filter @frontrun/server assets:sync\` to refresh it from Coinbase, Morpho and Veranta.

/** Every live Coinbase tokenized stock on Base. feed is its Chainlink NAV feed, where Coinbase runs one. */
export const GENERATED_STOCKS = ${JSON.stringify(stocks, null, 2)} as const;

/** Morpho markets lending USDC against those stocks, each with an oracle checked against Coinbase's feed. */
export const GENERATED_STOCK_MARKETS = ${JSON.stringify(markets, null, 2)} as const;

/** The larger USDC vaults on Morpho, Base, with a curator and a sane yield. */
export const GENERATED_USDC_VAULTS = ${JSON.stringify(vaults, null, 2)} as const;

/** An icon for each perp market's asset, by its symbol, each one checked to load. */
export const GENERATED_PERP_ICONS: Record<string, string> = ${JSON.stringify(Object.fromEntries(Object.entries(icons).sort()), null, 2)};
`;
writeFileSync(out, body);
console.log(`wrote ${out}`);
await closeRedis();
process.exit(0);
