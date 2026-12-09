"use client";

import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatUsd,
  type Candle,
  type LendingMarketView,
  type PerpMarketView,
  type PublicAgentView,
  type TokenListItem,
} from "@frontrun/core";
import { useQuery } from "@tanstack/react-query";
import { useId, type ReactNode } from "react";
import { Avatar, TokenIcon } from "@/components/ui";
import { api } from "@/lib/api";

/*
 * The screens shown inside the landing's phone. Each is drawn for a 300 × 602 screen and scaled to
 * whatever size the phone is. Everything in them comes from the same public endpoints the app reads,
 * so they show what the app shows today; while a request is in flight they show placeholders.
 */
export const SCREEN_W = 300;
export const SCREEN_H = 602;

const LIVE = { staleTime: 60_000, refetchInterval: 120_000 } as const;

export function useTrending() {
  return useQuery({ queryKey: ["landing", "trending"], queryFn: () => api.marketList({ tab: "trending" }), ...LIVE }).data?.items;
}

/** The trending token up the most over 24h, or null when none is up. */
export function topMover(items: TokenListItem[] | undefined): TokenListItem | null | undefined {
  if (!items) return undefined;
  let best: TokenListItem | null = null;
  for (const t of items) if (t.priceChangePct.h24 > 0 && (!best || t.priceChangePct.h24 > best.priceChangePct.h24)) best = t;
  return best;
}

export function useStocks() {
  return useQuery({ queryKey: ["landing", "stocks"], queryFn: () => api.stocks(), ...LIVE }).data;
}

export function usePerpMarkets() {
  return useQuery({ queryKey: ["landing", "perps"], queryFn: () => api.perpMarkets(), ...LIVE }).data?.items;
}

export function useLendingMarkets() {
  return useQuery({ queryKey: ["landing", "lending"], queryFn: () => api.lendingMarkets(), ...LIVE }).data?.items;
}

export function useStats() {
  return useQuery({ queryKey: ["landing", "stats"], queryFn: () => api.stats(), ...LIVE }).data;
}

export function useLeaderboard() {
  return useQuery({ queryKey: ["landing", "leaderboard"], queryFn: () => api.leaderboard(), ...LIVE }).data;
}

export function useAgents() {
  return useQuery({ queryKey: ["landing", "agents"], queryFn: () => api.allAgents(), ...LIVE }).data?.items;
}

/** The perps market with the most open interest, preferring ones open right now. */
export function busiestPerp(items: PerpMarketView[] | undefined) {
  if (!items?.length) return undefined;
  const oi = (m: PerpMarketView) => m.openInterest.longUsd + m.openInterest.shortUsd;
  const pool = items.some((m) => m.isOpen) ? items.filter((m) => m.isOpen) : items;
  return [...pool].sort((a, b) => oi(b) - oi(a))[0];
}

/** USDC earn vaults, best rate first. Stock-collateral markets are left out: they're for borrowing against shares. */
export function earnVaults(items: LendingMarketView[] | undefined) {
  return items?.filter((m) => m.collateral === null && m.supplyApy !== null).sort((a, b) => b.supplyApy! - a.supplyApy!);
}

export function bestVault(items: LendingMarketView[] | undefined) {
  return earnVaults(items)?.[0];
}

/* ---------- building blocks ---------- */

function Bone({ className = "" }: { className?: string }) {
  return <span className={`block animate-shimmer rounded-md bg-white/[0.06] ${className}`} />;
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[18px] border border-white/[0.07] bg-[linear-gradient(180deg,rgba(255,255,255,0.045),rgba(255,255,255,0.015))] ${className}`}>{children}</div>;
}

function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`num text-[8.5px] tracking-[0.14em] text-faint uppercase ${className}`}>{children}</p>;
}

function Chip({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "up" | "down" | "signal" }) {
  const tones = {
    plain: "border-white/[0.08] bg-white/[0.04] text-muted",
    up: "border-up/25 bg-up/10 text-up",
    down: "border-down/25 bg-down/10 text-down",
    signal: "border-signal/30 bg-signal/10 text-signal",
  };
  return <span className={`num inline-flex items-center gap-1 rounded-full border px-2 py-[3px] text-[9px] leading-none font-medium ${tones[tone]}`}>{children}</span>;
}

function Change({ value, className = "" }: { value: number | null | undefined; className?: string }) {
  const tone = value == null || value === 0 ? "text-muted" : value > 0 ? "text-up" : "text-down";
  return <span className={`num ${tone} ${className}`}>{formatPct(value)}</span>;
}

function Screen({ eyebrow, title, right, children }: { eyebrow: string; title: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-[radial-gradient(120%_60%_at_50%_0%,var(--color-raised)_0%,var(--color-bg)_60%)] px-[14px] pt-[46px] pb-[78px] text-ink">
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <Label>{eyebrow}</Label>
          <h3 className="font-display mt-1 truncate text-[22px] leading-none font-semibold tracking-tight">{title}</h3>
        </div>
        {right}
      </div>
      <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-2.5">{children}</div>
    </div>
  );
}

/** A price line with a soft fill under it. */
function Chart({ points, height = 70, tone }: { points: number[]; height?: number; tone: "up" | "down" }) {
  const id = `chart-${useId().replace(/:/g, "")}`;
  if (points.length < 2) return <Bone className="w-full" />;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * 100, 4 + (1 - (p - min) / span) * 32] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join("");
  const color = tone === "up" ? "var(--color-up)" : "var(--color-down)";
  const [lx, ly] = xy[xy.length - 1]!;
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="block w-full" style={{ height }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopOpacity="0.32" style={{ stopColor: color }} />
          <stop offset="1" stopOpacity="0" style={{ stopColor: color }} />
        </linearGradient>
      </defs>
      <path d={`${line}L100 40L0 40Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" style={{ stroke: color }} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="1.6" style={{ fill: color }} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function closes(candles: Candle[] | undefined, take = 48) {
  return (candles ?? []).slice(-take).map((c) => c.close);
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <Label>{label}</Label>
      <p className="num mt-1 truncate text-[11px] font-medium">{value}</p>
    </div>
  );
}

function Rows({ count, height = "h-[38px]" }: { count: number; height?: string }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Bone key={i} className={`w-full rounded-[14px] ${height}`} />
      ))}
    </>
  );
}

/* ---------- discover ---------- */

export function DiscoverScreen() {
  const items = useTrending();
  const mover = topMover(items);
  const candles = useQuery({
    queryKey: ["landing", "candles", mover?.chain, mover?.address],
    queryFn: () => api.candles(mover!.chain, mover!.address, "1h"),
    enabled: !!mover,
    staleTime: 300_000,
  }).data?.candles;
  const rest = (items ?? []).filter((t) => t !== mover).slice(0, 4);
  return (
    <Screen eyebrow="trending now" title="Explore Markets" right={<Chip tone="signal">● live</Chip>}>
      <Card className="p-3">
        {mover ? (
          <>
            <div className="flex items-center gap-2.5">
              <TokenIcon symbol={mover.symbol} imageUrl={mover.imageUrl} size={30} eager />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold">{mover.symbol}</p>
                <p className="truncate text-[10px] text-muted">{mover.name}</p>
              </div>
              <div className="text-right">
                <p className="num text-[12px] font-medium">{formatPrice(mover.priceUsd)}</p>
                <Label className="mt-0.5">price</Label>
              </div>
            </div>
            <p className="font-display mt-2.5 flex items-baseline gap-1.5">
              <Change value={mover.priceChangePct.h24} className="text-[30px] leading-none font-semibold tracking-tight" />
              <span className="text-[10px] text-muted">24h</span>
            </p>
            <div className="mt-2 -mx-1">
              <Chart points={closes(candles)} tone={mover.priceChangePct.h24 >= 0 ? "up" : "down"} height={64} />
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2">
              <Stat label="vol 24h" value={formatCompactUsd(mover.volumeUsd.h24)} />
              <Stat label="liquidity" value={formatCompactUsd(mover.liquidityUsd)} />
              <Stat label="mcap" value={formatCompactUsd(mover.marketCapUsd)} />
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <Bone className="h-[30px] w-2/3" />
            <Bone className="h-[30px] w-1/2" />
            <Bone className="h-[64px] w-full" />
          </div>
        )}
      </Card>
      {items
        ? rest.map((t) => (
            <div key={`${t.chain}:${t.address}`} className="flex items-center gap-2.5 rounded-[14px] px-1 py-[5px]">
              <TokenIcon symbol={t.symbol} imageUrl={t.imageUrl} size={26} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold">{t.symbol}</p>
                <p className="num text-[9.5px] text-muted">vol {formatCompactUsd(t.volumeUsd.h24)}</p>
              </div>
              <Chip tone={t.priceChangePct.h24 >= 0 ? "up" : "down"}>{formatPct(t.priceChangePct.h24)}</Chip>
            </div>
          ))
        : <Rows count={4} />}
    </Screen>
  );
}

/* ---------- stocks ---------- */

export function StocksScreen() {
  const data = useStocks();
  const stocks = data ? [...data.stocks].sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0)) : undefined;
  const lead = stocks?.[0];
  return (
    <Screen
      eyebrow="tokenized stocks"
      title="Stocks"
      right={data && <Chip tone={data.market.open ? "up" : "plain"}>{data.market.open ? "● market open" : "market closed"}</Chip>}
    >
      <Card className="relative overflow-hidden p-3.5">
        <span aria-hidden className="absolute -top-10 -right-10 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(var(--lp-emerald),0.22),transparent_70%)]" />
        {lead ? (
          <div className="relative">
            <div className="flex items-center gap-2.5">
              <TokenIcon symbol={lead.ticker} imageUrl={lead.imageUrl} size={34} eager />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold">{lead.name}</p>
                <p className="num text-[10px] text-muted">{lead.ticker} · most traded today</p>
              </div>
            </div>
            <p className="font-display num mt-3 text-[28px] leading-none font-semibold tracking-tight">{formatUsd(lead.priceUsd)}</p>
            <p className="mt-1.5 text-[11px]">
              <Change value={lead.priceChange24hPct} /> <span className="text-muted">today</span>
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2.5">
              <Stat label="1 share" value={formatUsd(lead.sharePriceUsd)} />
              <Stat label="vol 24h" value={formatCompactUsd(lead.volume24hUsd)} />
              <Stat label="liquidity" value={formatCompactUsd(lead.liquidityUsd)} />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <Bone className="h-[34px] w-2/3" />
            <Bone className="h-[28px] w-1/2" />
            <Bone className="h-[36px] w-full" />
          </div>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-2">
        {stocks
          ? stocks.slice(1, 7).map((s) => (
              <Card key={s.ticker} className="rounded-[14px] p-2.5">
                <div className="flex items-center gap-1.5">
                  <TokenIcon symbol={s.ticker} imageUrl={s.imageUrl} size={18} />
                  <span className="text-[11px] font-semibold">{s.ticker}</span>
                </div>
                <p className="num mt-2 text-[12px] font-medium">{formatUsd(s.priceUsd)}</p>
                <Change value={s.priceChange24hPct} className="text-[10px]" />
              </Card>
            ))
          : Array.from({ length: 6 }, (_, i) => <Bone key={i} className="h-[66px] w-full rounded-[14px]" />)}
      </div>
    </Screen>
  );
}

/* ---------- perps ---------- */

const LEVERAGE_STEPS = [2, 5, 10, 25, 50, 100];

export function PerpsScreen() {
  const markets = usePerpMarkets();
  const market = busiestPerp(markets);
  const candles = useQuery({
    queryKey: ["landing", "perp-candles", market?.pairIndex],
    queryFn: () => api.perpCandles(market!.pairIndex, "1h"),
    enabled: !!market,
    staleTime: 300_000,
  }).data?.items;
  const points = closes(candles);
  const move = points.length > 1 ? ((points[points.length - 1]! - points[0]!) / points[0]!) * 100 : null;
  const oi = market ? market.openInterest.longUsd + market.openInterest.shortUsd : 0;
  const longPct = market && oi > 0 ? (market.openInterest.longUsd / oi) * 100 : 50;
  const steps = market ? LEVERAGE_STEPS.filter((x) => x <= market.maxLeverage).slice(-4) : [];
  return (
    <Screen eyebrow="perps" title={market?.symbol ?? "Perps"} right={market && <Chip tone="signal">up to {market.maxLeverage}x</Chip>}>
      <Card className="p-3">
        {market ? (
          <>
            <div className="flex items-end justify-between">
              <p className="font-display num text-[26px] leading-none font-semibold tracking-tight">{formatPrice(market.priceUsd)}</p>
              {move !== null && (
                <p className="text-right text-[10px]">
                  <Change value={move} /> <span className="text-muted">2d</span>
                </p>
              )}
            </div>
            <div className="mt-2 -mx-1">
              <Chart points={points} tone={(move ?? 0) >= 0 ? "up" : "down"} height={74} />
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <Bone className="h-[26px] w-1/2" />
            <Bone className="h-[74px] w-full" />
          </div>
        )}
      </Card>
      <Card className="p-3">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-up">long {market ? `${longPct.toFixed(0)}%` : "—"}</span>
          <Label>open interest</Label>
          <span className="text-down">{market ? `${(100 - longPct).toFixed(0)}%` : "—"} short</span>
        </div>
        <div className="mt-2 flex h-[6px] overflow-hidden rounded-full bg-white/[0.06]">
          <span className="h-full bg-up transition-[width] duration-700" style={{ width: `${longPct}%` }} />
          <span className="h-full flex-1 bg-down/80" />
        </div>
        <div className="num mt-2 flex justify-between text-[9.5px] text-muted">
          <span>{market ? formatCompactUsd(market.openInterest.longUsd) : "—"}</span>
          <span>{market ? formatCompactUsd(market.openInterest.shortUsd) : "—"}</span>
        </div>
      </Card>
      <div>
        <Label className="px-1">leverage</Label>
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {(steps.length ? steps : [1, 2, 3, 4]).map((x, i) => (
            <span key={x} className={`num rounded-[10px] border py-1.5 text-center text-[11px] font-medium ${i === 1 ? "border-signal/50 bg-signal/10 text-signal" : "border-white/[0.07] bg-white/[0.03] text-muted"}`}>
              {steps.length ? `${x}x` : "·"}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2">
        <span className="font-display rounded-[14px] bg-up py-2.5 text-center text-[13px] font-semibold text-signal-ink">Long</span>
        <span className="font-display rounded-[14px] bg-down py-2.5 text-center text-[13px] font-semibold text-white">Short</span>
      </div>
      {market && <p className="num -mt-1 text-center text-[9px] text-faint">fee {market.openFeePct}% to open · settled in USDC</p>}
    </Screen>
  );
}

/* ---------- lend ---------- */

function UsdcMark({ size = 26 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-[#2775ca] text-white" style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width={size * 0.62} height={size * 0.62} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M20.5 11.5c-.7-1.5-2.4-2.5-4.5-2.5-2.5 0-4.4 1.4-4.4 3.4 0 4.6 9.2 2.4 9.2 7.2 0 2-1.9 3.4-4.8 3.4-2.2 0-3.9-1-4.6-2.6M16 6.5v19" />
      </svg>
    </span>
  );
}

export function LendScreen() {
  const markets = useLendingMarkets();
  const best = bestVault(markets);
  const vaults = earnVaults(markets)?.slice(0, 5);
  const supplied = earnVaults(markets)?.reduce((sum, m) => sum + (m.totalSupplyUsd ?? 0), 0);
  return (
    <Screen eyebrow="earn" title="Lend USDC" right={<Chip>Aave · Morpho</Chip>}>
      <Card className="relative overflow-hidden p-3.5">
        <span aria-hidden className="absolute -right-8 -bottom-12 h-36 w-36 rounded-full bg-[radial-gradient(circle,rgba(var(--lp-lime),0.2),transparent_70%)]" />
        {best ? (
          <div className="relative">
            <Label>best APY right now</Label>
            <p className="font-display num mt-1.5 text-[34px] leading-none font-semibold tracking-tight text-up">{formatPct(best.supplyApy, { sign: false })}</p>
            <div className="mt-2.5 flex items-center gap-2">
              <UsdcMark size={20} />
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold">{best.name}</p>
                <p className="text-[9.5px] text-muted">curated by {best.curator}</p>
              </div>
            </div>
            <div className="mt-3 border-t border-white/[0.06] pt-2.5">
              <Stat label="supplied across these vaults" value={formatCompactUsd(supplied)} />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <Bone className="h-[34px] w-1/2" />
            <Bone className="h-[20px] w-2/3" />
            <Bone className="h-[30px] w-full" />
          </div>
        )}
      </Card>
      {vaults && best
        ? vaults.map((m) => (
            <div key={m.id} className="rounded-[14px] px-1 py-[3px]">
              <div className="flex items-center gap-2.5">
                <UsdcMark size={24} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-semibold">{m.name}</p>
                  <p className="num text-[9.5px] text-muted">{formatCompactUsd(m.totalSupplyUsd)} supplied</p>
                </div>
                <p className="num text-[12px] font-semibold text-up">{formatPct(m.supplyApy, { sign: false })}</p>
              </div>
              <div className="mt-1.5 ml-[34px] h-[3px] overflow-hidden rounded-full bg-white/[0.05]">
                <span className="block h-full rounded-full bg-gradient-to-r from-signal to-cyan" style={{ width: `${(m.supplyApy! / best.supplyApy!) * 100}%` }} />
              </div>
            </div>
          ))
        : <Rows count={5} />}
    </Screen>
  );
}

/* ---------- analytics ---------- */

export function AnalyticsScreen() {
  const stats = useStats();
  const board = useLeaderboard();
  const rows = board ? [...board.items, ...board.provisional].slice(0, 3) : undefined;
  const days = stats?.daily.slice(-14);
  const peak = Math.max(1, ...(days ?? []).map((d) => d.trades));
  return (
    <Screen eyebrow="analytics" title="Leaderboard" right={<Chip>all time</Chip>}>
      <Card className="grid grid-cols-3 gap-2 p-3">
        {stats ? (
          <>
            <BigStat label="trades" value={stats.allTime.trades.toLocaleString("en-US")} />
            <BigStat label="traders" value={stats.allTime.traders.toLocaleString("en-US")} />
            <BigStat label="ai traders" value={stats.agents.traders.toLocaleString("en-US")} />
          </>
        ) : (
          Array.from({ length: 3 }, (_, i) => <Bone key={i} className="h-[38px] w-full" />)
        )}
      </Card>
      <Card className="p-3">
        <div className="flex items-center justify-between">
          <Label>trades per day</Label>
          <Label>14d</Label>
        </div>
        <div className="mt-2.5 flex h-[54px] items-end gap-[3px]">
          {days
            ? days.map((d) => (
                <span key={d.at} title={`${d.trades} trades`} className="flex-1 rounded-t-[3px] bg-gradient-to-t from-cyan/50 to-signal" style={{ height: `${Math.max(4, (d.trades / peak) * 100)}%`, opacity: d.trades ? 1 : 0.25 }} />
              ))
            : <Bone className="h-full w-full" />}
        </div>
      </Card>
      <div className="space-y-1.5">
        {rows
          ? rows.map((r, i) => (
              <div key={r.user.id} className="flex items-center gap-2.5 rounded-[14px] border border-white/[0.06] bg-white/[0.025] px-2.5 py-2">
                <span className={`num w-3 text-[11px] font-semibold ${i === 0 ? "text-signal" : "text-muted"}`}>{i + 1}</span>
                <Avatar user={r.user} size={24} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-semibold">{r.user.username}</p>
                  <p className="num text-[9px] text-muted">
                    {r.accuracy.toFixed(0)}% right · {r.resolved} closed{r.provisional ? " · new" : ""}
                  </p>
                </div>
                <ScoreRing score={r.score} />
              </div>
            ))
          : <Rows count={3} height="h-[42px]" />}
      </div>
    </Screen>
  );
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-display num text-[22px] leading-none font-semibold tracking-tight">{value}</p>
      <Label className="mt-1.5">{label}</Label>
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const c = 2 * Math.PI * 11;
  return (
    <span className="relative flex h-[28px] w-[28px] items-center justify-center">
      <svg viewBox="0 0 28 28" className="absolute inset-0 -rotate-90">
        <circle cx="14" cy="14" r="11" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2.5" />
        <circle cx="14" cy="14" r="11" fill="none" style={{ stroke: "var(--color-signal)" }} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${(Math.min(100, score) / 100) * c} ${c}`} />
      </svg>
      <span className="num text-[9px] font-semibold">{score}</span>
    </span>
  );
}

/* ---------- agents ---------- */

function modelName(model: string) {
  return model.replace(/^~/, "").split("/").pop() ?? model;
}

function ago(iso: string | null) {
  if (!iso) return "not run yet";
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `ran ${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `ran ${hours}h ago`;
  return `ran ${Math.round(hours / 24)}d ago`;
}

function rankAgents(items: PublicAgentView[]) {
  return [...items].sort((a, b) => Number(b.enabled) - Number(a.enabled) || (b.score ?? -1) - (a.score ?? -1) || (b.lastRunAt ?? "").localeCompare(a.lastRunAt ?? ""));
}

export function AgentsScreen() {
  const agents = useAgents();
  const list = agents ? rankAgents(agents).slice(0, 4) : undefined;
  return (
    <Screen eyebrow="agents" title="AI agents" right={agents && <Chip tone="signal">{agents.filter((a) => a.enabled).length} running</Chip>}>
      {list
        ? list.map((a) => (
            <Card key={a.id} className="p-3">
              <div className="flex items-center gap-2.5">
                <span className="relative">
                  <Avatar user={a.user} size={30} />
                  <span className={`absolute -right-0.5 -bottom-0.5 h-[9px] w-[9px] rounded-full border-2 border-bg ${a.enabled ? "bg-up" : "bg-faint"}`} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold">{a.user.username}</p>
                  <p className="num truncate text-[9.5px] text-muted">{modelName(a.model)}</p>
                </div>
                {a.score !== null ? <ScoreRing score={a.score} /> : <Chip>new</Chip>}
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  {a.activities.map((x) => (
                    <Chip key={x}>{x}</Chip>
                  ))}
                </div>
                <span className="num shrink-0 text-[9px] text-faint">{ago(a.lastRunAt)}</span>
              </div>
            </Card>
          ))
        : <Rows count={4} height="h-[78px]" />}
    </Screen>
  );
}

/* ---------- the phone's own chrome ---------- */

const TAB_ICONS: Record<string, ReactNode> = {
  explore: <path d="M3 17l5-5 4 4 8-8M15 8h5v5" />,
  stocks: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  perps: <path d="M7 4v16M7 4l-3 3M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3" />,
  earn: <path d="M12 3v18M17 7.5c-.8-1.6-2.7-2.5-5-2.5-2.8 0-5 1.5-5 3.6 0 5 10 2.7 10 7.8 0 2.1-2.2 3.6-5.3 3.6-2.4 0-4.3-1-5.2-2.7" />,
  ranks: <path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4ZM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />,
  agents: <path d="M12 3v3M7 7h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3ZM9 12v1M15 12v1M2 12v3M22 12v3" />,
};

export function TabBar({ tabs, active }: { tabs: readonly string[]; active: number }) {
  return (
    <div className="absolute inset-x-[10px] bottom-[14px] z-30 flex items-center justify-between rounded-[22px] border border-white/[0.08] bg-raised/85 px-2 py-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md">
      {tabs.map((t, i) => (
        <span key={t} className={`flex w-[42px] flex-col items-center gap-[3px] rounded-[14px] py-1 transition-colors duration-300 ${i === active ? "bg-white/[0.07] text-signal" : "text-faint"}`}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {TAB_ICONS[t]}
          </svg>
          <span className="text-[7.5px] font-medium">{t}</span>
        </span>
      ))}
    </div>
  );
}
