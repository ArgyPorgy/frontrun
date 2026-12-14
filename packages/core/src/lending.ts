import { z } from "zod";
import { BASE_USDC } from "./chains";
import { GENERATED_PERP_ICONS, GENERATED_STOCK_MARKETS, GENERATED_STOCKS, GENERATED_USDC_VAULTS } from "./generated/assets";

/**
 * Lending on Base: earn on USDC through Aave and Morpho, and borrow USDC against Coinbase's tokenized stocks
 * in Morpho markets. Every address here was read from the chain, and they're all public.
 */

export const AAVE_BASE = {
  pool: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5",
  aUsdc: "0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB",
} as const;

export const MORPHO_BASE = {
  blue: "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb",
  adaptiveCurveIrm: "0x46415998764C29aB2a25CbeA6254146D50D22687",
  chainlinkOracleFactory: "0x2DC205F24BCb6B311E5cdf0745B0741648Aebd3d",
} as const;

/**
 * Coinbase's tokenized stocks on Base, every live one, from packages/core/src/generated/assets.ts (refreshed by
 * scripts/sync-assets.ts from Coinbase's Tokenized Stocks API). Each has 8 decimals and tracks one share, adjusted
 * for dividends and splits through a multiplier.
 */
export interface StockToken {
  ticker: string;
  symbol: string;
  name: string;
  address: string;
  decimals: number;
  /** Chainlink "Coinbase <TICKER>" NAV feed, 8 decimals, where Coinbase runs one. Only some stocks have it. */
  feed: string | null;
  /** Coinbase's own logo for it. */
  icon: string | null;
}

export const STOCK_TOKENS: readonly StockToken[] = GENERATED_STOCKS;

const STOCK_LOOKUP = new Map<string, StockToken>();
for (const t of STOCK_TOKENS) {
  for (const key of [t.address, t.symbol, t.ticker]) if (!STOCK_LOOKUP.has(key.toLowerCase())) STOCK_LOOKUP.set(key.toLowerCase(), t);
}

export function stockToken(tickerOrAddress: string): StockToken | undefined {
  return STOCK_LOOKUP.get(tickerOrAddress.toLowerCase());
}

/** Coinbase's logo for a stock token on Base, or null for anything else. */
export function stockIcon(chain: string, address: string): string | null {
  return chain === "base" ? (stockToken(address)?.icon ?? null) : null;
}

/** Morpho vaults that lend USDC on Base: the larger ones, with a curator and a sane yield. */
export const MORPHO_USDC_VAULTS: ReadonlyArray<{ address: string; name: string; curator: string }> = GENERATED_USDC_VAULTS;

/** A Morpho market that lends USDC against one stock token. Its id is the hash of these params. */
export interface StockMarketDef {
  id: string;
  ticker: string;
  oracle: string;
  lltv: string;
  /** Front Run created it (TSLA, AMZN and MSFT, on 2026-11-27). The others were made by other people. */
  ours: boolean;
}

/** Every Morpho market against a stock whose oracle was checked against Coinbase's own feed for it. */
export const STOCK_MARKETS: readonly StockMarketDef[] = GENERATED_STOCK_MARKETS;

/** Icons for perp markets' assets, by symbol. */
export const PERP_ICONS: Readonly<Record<string, string>> = GENERATED_PERP_ICONS;

/** The params Morpho hashes into a market's id. */
export function stockMarketParams(m: StockMarketDef) {
  const token = stockToken(m.ticker);
  if (!token) throw new Error(`Unknown stock ${m.ticker}`);
  return {
    loanToken: BASE_USDC,
    collateralToken: token.address,
    oracle: m.oracle,
    irm: MORPHO_BASE.adaptiveCurveIrm,
    lltv: m.lltv,
  };
}

export type LendingVenue = "aave" | "morpho_vault" | "morpho_market";
export const AAVE_USDC_ID = "aave-usdc";

export interface LendingMarketView {
  /** "aave-usdc", a vault's address, or a Morpho market id. */
  id: string;
  venue: LendingVenue;
  name: string;
  curator: string;
  /** Front Run created this market. */
  ours: boolean;
  /** For stock markets: what's borrowed against, with its oracle price. */
  collateral: { ticker: string; symbol: string; name: string; address: string; decimals: number; priceUsd: number | null } | null;
  /** Borrows are liquidated when debt reaches this share of the collateral's value. */
  lltv: number | null;
  /** Yearly rates, in percent. */
  supplyApy: number | null;
  borrowApy: number | null;
  totalSupplyUsd: number | null;
  totalBorrowUsd: number | null;
  /** What can be borrowed or withdrawn right now. */
  liquidityUsd: number | null;
  utilization: number | null;
}

export interface LendingPositionView {
  market: LendingMarketView;
  suppliedUsd: string;
  collateralQty: string;
  collateralUsd: string | null;
  borrowedUsd: string;
  /** How much more can be borrowed while staying above the app's safety margin. */
  maxBorrowUsd: string | null;
  /** How much collateral can come out while staying above that margin. */
  maxWithdrawCollateral: string | null;
  healthFactor: number | null;
  liquidationPrice: number | null;
}

export interface LendingSummaryView {
  positions: LendingPositionView[];
  totalSuppliedUsd: string;
  totalBorrowedUsd: string;
  totalCollateralUsd: string;
  walletUsdc: string;
  /** Stock tokens in the wallet that could be posted as collateral. */
  stocks: Array<{ ticker: string; symbol: string; qty: string; usd: string | null }>;
}

export const LENDING_ACTIONS = ["supply", "withdraw", "supply_collateral", "withdraw_collateral", "borrow", "repay"] as const;
export type LendingAction = (typeof LENDING_ACTIONS)[number];

export interface LendingActionView {
  id: string;
  action: LendingAction;
  venue: LendingVenue;
  marketId: string;
  marketName: string;
  /** USDC, or the stock token's symbol for collateral moves. */
  asset: string;
  amount: string;
  status: "pending" | "done" | "failed";
  txHash: string | null;
  /** An agent's public reason for it. */
  reason: string | null;
  error: string | null;
  createdAt: string;
}

const decimalString = z.string().regex(/^\d+(\.\d+)?$/, "Enter an amount.");
export const lendingActionSchema = z
  .object({
    marketId: z.string().min(3).max(80),
    action: z.enum(LENDING_ACTIONS),
    /** USDC for supply, withdraw, borrow and repay; the stock token for collateral moves. */
    amount: decimalString.optional(),
    /** Everything: the whole balance, deposit or debt. */
    max: z.boolean().optional(),
  })
  .refine((v) => v.max || (v.amount && Number(v.amount) > 0), { message: "Enter an amount." });
export type LendingActionInput = z.infer<typeof lendingActionSchema>;

/**
 * Borrows and collateral withdrawals stop at this health factor. Morpho liquidates at 1.0, and stocks can gap
 * when markets open, so the app keeps a cushion that a normal day's move won't eat through.
 */
export const LENDING_MIN_HEALTH = 1.25;

/** Collateral value times the liquidation LTV, over the debt. Below 1, the position can be liquidated. */
export function lendingHealthFactor(collateralUsd: number, borrowedUsd: number, lltv: number): number | null {
  if (borrowedUsd <= 0) return null;
  return (collateralUsd * lltv) / borrowedUsd;
}

/** The stock price at which this borrow can be liquidated. */
export function lendingLiquidationPrice(collateralQty: number, borrowedUsd: number, lltv: number): number | null {
  if (borrowedUsd <= 0 || collateralQty <= 0 || lltv <= 0) return null;
  return borrowedUsd / (collateralQty * lltv);
}

/** More USDC that can be borrowed while the health factor stays at or above the minimum. */
export function lendingMaxBorrow(collateralUsd: number, borrowedUsd: number, lltv: number, minHealth = LENDING_MIN_HEALTH): number {
  return Math.max(0, (collateralUsd * lltv) / minHealth - borrowedUsd);
}

/** Collateral that can come out while the health factor stays at or above the minimum. */
export function lendingMaxCollateralOut(collateralQty: number, priceUsd: number, borrowedUsd: number, lltv: number, minHealth = LENDING_MIN_HEALTH): number {
  if (borrowedUsd <= 0) return collateralQty;
  if (priceUsd <= 0 || lltv <= 0) return 0;
  const needed = (borrowedUsd * minHealth) / (lltv * priceUsd);
  return Math.max(0, collateralQty - needed);
}

/** Morpho's per-second borrow rate, as a yearly percentage with continuous compounding. */
export function ratePerSecondToApy(ratePerSecondWad: bigint): number {
  const perSecond = Number(ratePerSecondWad) / 1e18;
  return (Math.exp(perSecond * 31_536_000) - 1) * 100;
}

/** Aave's yearly rate in ray, compounded per second, as a percentage. */
export function aaveRayToApy(rateRay: bigint): number {
  const apr = Number(rateRay) / 1e27;
  return (Math.pow(1 + apr / 31_536_000, 31_536_000) - 1) * 100;
}
