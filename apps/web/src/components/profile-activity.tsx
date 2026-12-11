"use client";

import { formatPrice, formatQty, formatUsd, timeAgo, type LendingActionView, type LendingPositionView, type PerpPositionView, type PositionView, type TradeView } from "@frontrun/core";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AssetIcon } from "./asset-icon";
import { actionSentence, LendingActionRow, PositionCard } from "./lending";
import { PerpPositionRow } from "./perps";
import { ChainBadge, EmptyState, Pct, RowSkeletons, TokenIcon } from "./ui";

/*
 * A profile's Positions and History tabs. Both are built only from what the profile already reads:
 * spot positions, perps and lending, plus the owner's own trade list when it's their page.
 */

export interface ActivityData {
  spot: { open: PositionView[]; closed: PositionView[] } | undefined;
  perps: PerpPositionView[] | undefined;
  lending: { positions: LendingPositionView[]; actions: LendingActionView[] } | undefined;
  /** Every spot buy and sell. Only on the owner's own page; others see opens and closes from positions. */
  trades: TradeView[] | undefined;
  loading: boolean;
}

export const LIVE_PERP = new Set(["pending", "open", "closing"]);

function SectionTitle({ children, count }: { children: ReactNode; count: number }) {
  return (
    <p className="num flex items-center gap-2 px-4 pt-5 pb-1 text-[11px] tracking-[0.12em] text-muted uppercase">
      {children}
      <span className="rounded-full bg-raised px-1.5 py-px text-[10px] text-faint">{count}</span>
    </p>
  );
}

function SpotRow({ p }: { p: PositionView }) {
  return (
    <Link href={`/token/${p.token.chain}/${p.token.address}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface">
      <TokenIcon symbol={p.token.symbol} imageUrl={p.token.imageUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-semibold">{p.token.symbol}</span>
          <ChainBadge chain={p.token.chain} />
        </div>
        <p className="num text-xs text-muted">
          {formatQty(p.qty)} @ {formatPrice(p.avgEntryUsd)}
        </p>
      </div>
      <div className="text-right">
        <p className="num font-medium">{formatUsd(p.valueUsd)}</p>
        <Pct value={p.returnPct} className="text-xs" />
      </div>
    </Link>
  );
}

/** How many things are open: spot holdings, live perps and lending positions. */
export function openCount(data: Pick<ActivityData, "spot" | "perps" | "lending">): number {
  return (data.spot?.open.length ?? 0) + (data.perps ?? []).filter((p) => LIVE_PERP.has(p.status)).length + (data.lending?.positions.length ?? 0);
}

/** Everything open right now: spot holdings, live perps and lending positions, in one list. `orders` adds pending orders under them. */
export function ProfilePositions({ data, orders }: { data: ActivityData; orders?: { count: number; node: ReactNode } }) {
  if (data.loading) return <RowSkeletons count={3} />;
  const spot = data.spot?.open ?? [];
  const perps = (data.perps ?? []).filter((p) => LIVE_PERP.has(p.status));
  const lending = data.lending?.positions ?? [];
  if (!spot.length && !perps.length && !lending.length && !orders?.count) return <EmptyState title="No open positions" body="Spot holdings, open perps, lending and borrowing all show up here." />;
  return (
    <div className="pb-4">
      {spot.length > 0 && (
        <section>
          <SectionTitle count={spot.length}>Spot</SectionTitle>
          <div className="divide-y divide-line/60">
            {spot.map((p) => (
              <SpotRow key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}
      {perps.length > 0 && (
        <section>
          <SectionTitle count={perps.length}>Perps</SectionTitle>
          <div className="px-4">
            {perps.map((p) => (
              <PerpPositionRow key={p.id} p={p} actions={false} />
            ))}
          </div>
        </section>
      )}
      {lending.length > 0 && (
        <section>
          <SectionTitle count={lending.length}>Lending</SectionTitle>
          <div className="space-y-2 px-4 pt-1">
            {lending.map((p) => (
              <PositionCard key={p.market.id} p={p} />
            ))}
          </div>
        </section>
      )}
      {!!orders?.count && (
        <section>
          <SectionTitle count={orders.count}>Orders</SectionTitle>
          {orders.node}
        </section>
      )}
    </div>
  );
}

/** Lending positions (lent, collateral, borrowed), then every lending move. */
export function ProfileLending({ lending, loading }: { lending: ActivityData["lending"]; loading: boolean }) {
  if (loading) return <RowSkeletons count={3} />;
  if (!lending || (!lending.positions.length && !lending.actions.length)) return <EmptyState title="No lending yet" body="Lending, collateral and borrowing show up here." />;
  return (
    <div className="px-4">
      <div className="space-y-2 pt-2">
        {lending.positions.map((p) => (
          <PositionCard key={p.market.id} p={p} />
        ))}
      </div>
      <div className="divide-y divide-line/60">
        {lending.actions.map((a) => (
          <LendingActionRow key={a.id} a={a} />
        ))}
      </div>
    </div>
  );
}

export type Kind = "spot" | "perps" | "lending";

export interface Entry {
  id: string;
  at: string;
  kind: Kind;
  icon: ReactNode;
  title: ReactNode;
  detail: string;
  /** Realized profit or loss, on entries that closed something. */
  pnl: number | null;
  href?: string;
  muted?: boolean;
}

const num = (v: string | null | undefined) => (v == null ? null : Number(v));

function spotFromTrades(trades: TradeView[]): Entry[] {
  return trades
    .filter((t) => t.status === "filled")
    .map((t) => {
      const usd = t.side === "buy" ? t.usdIn : t.usdOut;
      return {
        id: `trade:${t.id}`,
        at: t.filledAt ?? t.createdAt,
        kind: "spot" as const,
        icon: <TokenIcon symbol={t.token.symbol} imageUrl={t.token.imageUrl} size={34} />,
        title: (
          <>
            <span className={t.side === "buy" ? "text-up" : "text-down"}>{t.side === "buy" ? "Bought" : "Sold"}</span> {t.token.symbol}
          </>
        ),
        detail: [usd && formatUsd(usd), t.qty && t.priceUsd && `${formatQty(t.qty)} @ ${formatPrice(t.priceUsd)}`, t.closedPosition && "closed the position", t.isPaper && "paper"].filter(Boolean).join(" · "),
        pnl: t.side === "sell" ? num(t.pnlUsd) : null,
        href: `/token/${t.token.chain}/${t.token.address}`,
      };
    });
}

function spotFromPositions(spot: NonNullable<ActivityData["spot"]>): Entry[] {
  const all = [...spot.open, ...spot.closed];
  const opens: Entry[] = all.map((p) => ({
    id: `open:${p.id}`,
    at: p.openedAt,
    kind: "spot",
    icon: <TokenIcon symbol={p.token.symbol} imageUrl={p.token.imageUrl} size={34} />,
    title: (
      <>
        <span className="text-up">Bought</span> {p.token.symbol}
      </>
    ),
    detail: p.closedAt ? (Number(p.avgEntryUsd) > 0 ? `entry ${formatPrice(p.avgEntryUsd)}` : "") : [Number(p.costBasisUsd) > 0 && `${formatUsd(p.costBasisUsd)} in`, `${formatQty(p.qty)} @ ${formatPrice(p.avgEntryUsd)}`, "still held"].filter(Boolean).join(" · "),
    pnl: null,
    href: `/token/${p.token.chain}/${p.token.address}`,
  }));
  const closes: Entry[] = spot.closed
    .filter((p) => p.closedAt)
    .map((p) => ({
      id: `close:${p.id}`,
      at: p.closedAt!,
      kind: "spot",
      icon: <TokenIcon symbol={p.token.symbol} imageUrl={p.token.imageUrl} size={34} />,
      title: (
        <>
          <span className="text-down">Sold</span> {p.token.symbol}
        </>
      ),
      detail: ["closed the position", Number(p.avgEntryUsd) > 0 && `entry ${formatPrice(p.avgEntryUsd)}`].filter(Boolean).join(" · "),
      pnl: num(p.realizedPnlUsd),
      href: `/token/${p.token.chain}/${p.token.address}`,
    }));
  return [...opens, ...closes];
}

function perpEntries(perps: PerpPositionView[]): Entry[] {
  return perps.flatMap((p) => {
    if (p.status === "failed" || p.status === "cancelled") return [];
    const icon = <AssetIcon base={p.market.base} assetClass={p.market.assetClass} size={34} />;
    const side = `${p.side === "long" ? "Long" : "Short"} ${p.leverage.toFixed(p.leverage % 1 ? 1 : 0)}x`;
    const href = `/perps/${p.market.pairIndex}`;
    const out: Entry[] = [
      {
        id: `perp-open:${p.id}`,
        at: p.openedAt ?? p.createdAt,
        kind: "perps",
        icon,
        title: (
          <>
            Opened <span className={p.side === "long" ? "text-up" : "text-down"}>{side}</span> {p.market.symbol}
          </>
        ),
        detail: [`${formatUsd(p.sizeUsd)} size`, `${formatUsd(p.collateralUsd)} margin`, p.entryPrice && `entry ${formatPrice(p.entryPrice)}`, p.isPaper && "paper"].filter(Boolean).join(" · "),
        pnl: null,
        href,
      },
    ];
    if ((p.status === "closed" || p.status === "liquidated") && p.closedAt) {
      out.push({
        id: `perp-close:${p.id}`,
        at: p.closedAt,
        kind: "perps",
        icon,
        title: (
          <>
            {p.status === "liquidated" ? "Liquidated" : "Closed"} <span className={p.side === "long" ? "text-up" : "text-down"}>{side}</span> {p.market.symbol}
          </>
        ),
        detail: [p.entryPrice && `entry ${formatPrice(p.entryPrice)}`, p.closePrice && `exit ${formatPrice(p.closePrice)}`].filter(Boolean).join(" · "),
        pnl: num(p.pnlUsd),
        href,
      });
    }
    return out;
  });
}

function lendingEntries(actions: LendingActionView[]): Entry[] {
  return actions.map((a) => ({
    id: `lend:${a.id}`,
    at: a.createdAt,
    kind: "lending",
    icon: <AssetIcon base={a.asset === "USDC" ? "USDC" : a.asset} assetClass={a.asset === "USDC" ? "usdc" : "stock"} size={34} />,
    title: actionSentence(a),
    detail: a.status === "failed" ? "failed" : a.status === "pending" ? "pending" : "",
    pnl: null,
    muted: a.status === "failed",
  }));
}

const KIND_LABEL: Record<Kind, string> = { spot: "Spot", perps: "Perps", lending: "Lending" };

function PnlText({ value, className = "" }: { value: number; className?: string }) {
  return <span className={`num ${value < 0 ? "text-down" : value > 0 ? "text-up" : "text-muted"} ${className}`}>{formatUsd(value, { sign: true })}</span>;
}

export function HistoryRow({ e }: { e: Entry }) {
  const body = (
    <>
      <span className="shrink-0">{e.icon}</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-semibold ${e.muted ? "text-muted line-through" : ""}`}>{e.title}</span>
        <span className="num block truncate text-xs text-muted">
          <span className="text-faint">{KIND_LABEL[e.kind]}</span>
          {e.detail && ` · ${e.detail}`}
        </span>
      </span>
      <span className="shrink-0 text-right">
        {e.pnl !== null && <PnlText value={e.pnl} className="block text-sm font-medium" />}
        <span className="block text-xs text-faint" title={new Date(e.at).toLocaleString()}>
          {timeAgo(e.at)}
        </span>
      </span>
    </>
  );
  const cls = "flex items-center gap-3 px-4 py-3";
  return e.href ? (
    <Link href={e.href} className={`${cls} active:bg-surface md:hover:bg-surface`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Every spot trade, perp open and close, and lending move, newest first. */
export function buildHistory(data: Omit<ActivityData, "loading">): Entry[] {
  return [
    ...(data.trades ? spotFromTrades(data.trades) : data.spot ? spotFromPositions(data.spot) : []),
    ...perpEntries(data.perps ?? []),
    ...lendingEntries(data.lending?.actions ?? []),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** The API returns at most this many lending moves; past it, older deposits may be missing from the sum. */
const LENDING_ACTION_CAP = 50;

/**
 * Interest earned on USDC deposits: what's in the markets now, plus what came out, minus what went in.
 * Null when the move list may be cut off, since a missing deposit would read as profit.
 */
function lendingInterest(lending: ActivityData["lending"]): number | null {
  if (!lending || lending.actions.length >= LENDING_ACTION_CAP) return null;
  let net = lending.positions.reduce((sum, p) => sum + Number(p.suppliedUsd), 0);
  for (const a of lending.actions) {
    if (a.status !== "done" || a.asset !== "USDC") continue;
    if (a.action === "supply") net -= Number(a.amount);
    else if (a.action === "withdraw") net += Number(a.amount);
  }
  return Math.abs(net) < 0.00005 ? 0 : net;
}

/** Every trade, perp and lending move, newest first, with the profit or loss on each one that closed. */
export function ProfileHistory({ data }: { data: ActivityData }) {
  const [kind, setKind] = useState<Kind | "all">("all");
  if (data.loading) return <RowSkeletons count={4} />;
  const entries = buildHistory(data);
  if (!entries.length) return <EmptyState title="No history yet" body="Every spot trade, perp and lending move shows up here." />;

  const realized = (k: Kind) => entries.filter((e) => e.kind === k && e.pnl !== null).reduce((sum, e) => sum + e.pnl!, 0);
  const closedCount = entries.filter((e) => e.pnl !== null).length;
  const interest = lendingInterest(data.lending);
  const shown = kind === "all" ? entries : entries.filter((e) => e.kind === kind);
  const kinds = (["spot", "perps", "lending"] as const).filter((k) => entries.some((e) => e.kind === k));

  return (
    <div className="pb-4">
      <div className="mx-4 mt-3 grid grid-cols-2 gap-3 rounded-2xl bg-surface p-3 sm:grid-cols-4">
        <div>
          <p className="text-xs text-muted">Total PnL</p>
          <p className="mt-0.5 text-base font-semibold">
            <PnlText value={realized("spot") + realized("perps") + (interest ?? 0)} />
          </p>
          <p className="text-[11px] text-faint">
            {closedCount} closed {closedCount === 1 ? "trade" : "trades"}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Spot</p>
          <p className="mt-0.5 text-base font-semibold">
            <PnlText value={realized("spot")} />
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Perps</p>
          <p className="mt-0.5 text-base font-semibold">
            <PnlText value={realized("perps")} />
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Lending</p>
          <p className="mt-0.5 text-base font-semibold">{interest === null ? <span className="num text-muted">—</span> : <PnlText value={interest} />}</p>
          <p className="text-[11px] text-faint">interest earned</p>
        </div>
      </div>
      {kinds.length > 1 && (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pt-3 pb-1">
          {(["all", ...kinds] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${kind === k ? "border-signal/40 bg-signal/10 text-signal" : "border-line text-muted hover:text-ink"}`}
            >
              {k === "all" ? "All" : KIND_LABEL[k]}
              <span className="num ml-1.5 text-faint">{k === "all" ? entries.length : entries.filter((e) => e.kind === k).length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="divide-y divide-line/60">
        {shown.map((e) => (
          <HistoryRow key={e.id} e={e} />
        ))}
      </div>
    </div>
  );
}
