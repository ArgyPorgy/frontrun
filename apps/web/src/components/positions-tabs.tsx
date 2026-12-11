"use client";

import { D, formatQty, formatUsd, type AgentView, type ChainKey, type LendingActionView, type LendingPositionView, type PerpPositionView, type PositionView } from "@frontrun/core";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AssetIcon } from "./asset-icon";
import { buildHistory, HistoryRow, LIVE_PERP } from "./profile-activity";
import { Button, ChainLogo, EmptyState, LinkButton, Pct, PillFilter, RowSkeletons, Segmented, TokenIcon } from "./ui";

export function TokenWithChain({ symbol, imageUrl, chain, size = 34 }: { symbol: string; imageUrl: string | null; chain: ChainKey; size?: number }) {
  return (
    <span className="relative shrink-0">
      <TokenIcon symbol={symbol} imageUrl={imageUrl} size={size} />
      <span className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-surface">
        <ChainLogo chain={chain} size={Math.round(size * 0.42)} />
      </span>
    </span>
  );
}

function PositionRow({ p }: { p: PositionView }) {
  const closed = !!p.closedAt;
  const value = closed ? p.realizedPnlUsd : p.valueUsd;
  const realizedUp = D(p.realizedPnlUsd).gte(0);
  return (
    <Link href={`/token/${p.token.chain}/${p.token.address}`} className="flex items-center gap-2.5 px-4 py-2.5 transition-colors active:bg-raised/60 md:hover:bg-raised/60">
      <TokenWithChain symbol={p.token.symbol} imageUrl={p.token.imageUrl} chain={p.token.chain} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{p.token.symbol}</span>
        <span className="num block truncate text-xs text-muted">{closed ? "Closed" : `${formatQty(p.qty)} ${p.token.symbol}`}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`num block text-sm font-medium ${closed ? (realizedUp ? "text-up" : "text-down") : ""}`}>{formatUsd(value, closed ? { sign: true } : {})}</span>
        {!closed && <Pct value={p.returnPct} className="block text-xs" />}
      </span>
    </Link>
  );
}

function PanelSection({ title, count }: { title: string; count: number }) {
  return (
    <p className="num flex items-center gap-2 px-4 pt-3 pb-1 text-[10px] tracking-[0.12em] text-muted uppercase">
      {title}
      <span className="rounded-full bg-raised px-1.5 py-px text-[10px] text-faint">{count}</span>
    </p>
  );
}

function PerpRow({ p }: { p: PerpPositionView }) {
  const pnl = p.pnlUsd === null ? null : Number(p.pnlUsd);
  const closed = p.status === "closed" || p.status === "liquidated";
  return (
    <Link href={`/perps/${p.market.pairIndex}`} className="flex items-center gap-2.5 px-4 py-2.5 transition-colors active:bg-raised/60 md:hover:bg-raised/60">
      <AssetIcon base={p.market.base} assetClass={p.market.assetClass} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{p.market.symbol}</span>
        <span className="num block truncate text-xs">
          <span className={p.side === "long" ? "text-up" : "text-down"}>
            {p.side === "long" ? "Long" : "Short"} {p.leverage.toFixed(p.leverage % 1 ? 1 : 0)}x
          </span>
          <span className="text-muted"> · {p.status === "liquidated" ? "Liquidated" : closed ? "Closed" : formatUsd(p.sizeUsd)}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        {pnl === null ? (
          <span className="num block text-sm text-muted">{p.status === "open" ? "—" : "Pending"}</span>
        ) : (
          <span className={`num block text-sm font-medium ${pnl > 0 ? "text-up" : pnl < 0 ? "text-down" : "text-muted"}`}>{formatUsd(pnl, { sign: true })}</span>
        )}
        {!closed && p.pnlPct !== null && <Pct value={p.pnlPct} className="block text-xs" />}
      </span>
    </Link>
  );
}

function LendRow({ p }: { p: LendingPositionView }) {
  const borrowed = Number(p.borrowedUsd) > 0;
  const supplied = Number(p.suppliedUsd) > 0;
  const detail = [supplied && "Lent", p.collateralUsd && Number(p.collateralQty) > 0 && `${formatQty(p.collateralQty)} ${p.market.collateral?.symbol ?? ""} collateral`, borrowed && `${formatUsd(p.borrowedUsd)} borrowed`].filter(Boolean).join(" · ");
  const apy = borrowed ? p.market.borrowApy : p.market.supplyApy;
  return (
    <Link href="/lend" className="flex items-center gap-2.5 px-4 py-2.5 transition-colors active:bg-raised/60 md:hover:bg-raised/60">
      <AssetIcon base={p.market.collateral?.symbol ?? "USDC"} assetClass={p.market.collateral ? "stock" : "usdc"} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{p.market.name}</span>
        <span className="num block truncate text-xs text-muted">{detail || "Lending"}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="num block text-sm font-medium">{formatUsd(supplied ? p.suppliedUsd : (p.collateralUsd ?? p.borrowedUsd))}</span>
        {apy !== null && (
          <span className={`num block text-xs ${borrowed && !supplied ? "text-muted" : "text-up"}`}>
            {apy.toFixed(2)}% {borrowed && !supplied ? "borrow" : "APY"}
          </span>
        )}
      </span>
    </Link>
  );
}

type ClosedKind = "all" | "spot" | "perps" | "lending";

/** The API returns at most this many lending moves; past it, an older deposit may be missing. */
const LENDING_ACTION_CAP = 50;

interface ClosedLend {
  marketId: string;
  name: string;
  withdrawnUsd: number;
  /** Interest earned: withdrawn minus deposited. Null when older deposits may be missing from the list. */
  pnl: number | null;
  at: string;
}

/** Lending markets you've fully withdrawn from, with what came out and the interest it earned. */
function closedLending(actions: LendingActionView[], positions: LendingPositionView[]): ClosedLend[] {
  const stillIn = new Set(positions.filter((p) => Number(p.suppliedUsd) > 0).map((p) => p.market.id));
  const capped = actions.length >= LENDING_ACTION_CAP;
  const byMarket = new Map<string, { name: string; supplied: number; withdrawn: number; at: string | null }>();
  for (const a of actions) {
    if (a.status !== "done" || a.asset !== "USDC" || (a.action !== "supply" && a.action !== "withdraw")) continue;
    const m = byMarket.get(a.marketId) ?? { name: a.marketName, supplied: 0, withdrawn: 0, at: null };
    if (a.action === "supply") m.supplied += Number(a.amount);
    else {
      m.withdrawn += Number(a.amount);
      if (!m.at || Date.parse(a.createdAt) > Date.parse(m.at)) m.at = a.createdAt;
    }
    byMarket.set(a.marketId, m);
  }
  return [...byMarket.entries()]
    .filter(([id, m]) => !stillIn.has(id) && m.withdrawn > 0 && m.at)
    .map(([id, m]) => {
      const pnl = m.withdrawn - m.supplied;
      return { marketId: id, name: m.name, withdrawnUsd: m.withdrawn, pnl: capped || m.supplied === 0 ? null : Math.abs(pnl) < 0.00005 ? 0 : pnl, at: m.at! };
    });
}

function ClosedLendRow({ c }: { c: ClosedLend }) {
  return (
    <Link href="/lend" className="flex items-center gap-2.5 px-4 py-2.5 transition-colors active:bg-raised/60 md:hover:bg-raised/60">
      <AssetIcon base="USDC" assetClass="usdc" size={34} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{c.name}</span>
        <span className="num block truncate text-xs text-muted">Withdrew {formatUsd(c.withdrawnUsd)}</span>
      </span>
      <span className="shrink-0 text-right">
        {c.pnl === null ? (
          <span className="num block text-sm text-muted">—</span>
        ) : (
          <span className={`num block text-sm font-medium ${pnlTone(c.pnl)}`}>{formatUsd(c.pnl, { sign: true })}</span>
        )}
        <span className="block text-xs text-faint">interest</span>
      </span>
    </Link>
  );
}
const CLOSED_LABEL: Record<ClosedKind, string> = { all: "All", spot: "Spot", perps: "Perps", lending: "Lending" };
const CLOSED_EMPTY: Record<ClosedKind, string> = {
  all: "Spot sells, closed perps and lending you've withdrawn show up here with their profit or loss.",
  spot: "Tokens you've sold show up here with their profit or loss.",
  perps: "Perps you've closed show up here with their profit or loss.",
  lending: "Lending you've fully withdrawn shows up here with the interest it earned.",
};
type ClosedSort = "recent" | "profit" | "loss";

const pnlTone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");

function Stat({ label, value, pnl = false }: { label: string; value: number; pnl?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] text-muted">{label}</p>
      <p className={`num truncate text-sm font-semibold ${pnl ? pnlTone(value) : ""}`}>{formatUsd(value, pnl ? { sign: true } : {})}</p>
    </div>
  );
}

const AGENT_ACTIVITY_ROWS = 8;

/** One of your agents: what it holds, what it has made or lost, and the trades and moves behind that. */
function AgentActivityCard({ agent }: { agent: AgentView }) {
  const username = agent.user.username;
  const detail = useQuery({ queryKey: ["agents", agent.id], queryFn: () => api.agent(agent.id), refetchInterval: 60_000 });
  const lending = useQuery({ queryKey: ["user-lending", username], queryFn: () => api.userLending(username), refetchInterval: 60_000 });
  const d = detail.data;
  const perps = d?.perps ?? [];
  const livePerps = perps.filter((p) => LIVE_PERP.has(p.status));
  const sum = (xs: Array<string | null | undefined>) => xs.reduce((t, x) => t + (x ? Number(x) : 0), 0);
  const invested =
    sum((d?.portfolio.open ?? []).map((p) => p.costBasisUsd)) + sum(livePerps.map((p) => p.collateralUsd)) + sum((lending.data?.positions ?? []).map((p) => p.suppliedUsd));
  const realized = Number(d?.portfolio.totals.realizedUsd ?? 0) + sum(perps.filter((p) => p.status === "closed" || p.status === "liquidated").map((p) => p.pnlUsd));
  const openPnl = Number(d?.portfolio.totals.unrealizedUsd ?? 0) + sum(livePerps.map((p) => p.pnlUsd));
  const entries = d ? buildHistory({ spot: d.portfolio, perps, lending: lending.data, trades: undefined }) : [];

  return (
    <section className="border-b border-line/60 pb-2 last:border-0">
      <Link href={`/agents/${agent.id}`} className="flex items-center gap-2 px-4 pt-3 pb-2 hover:opacity-80">
        <span className={`size-1.5 shrink-0 rounded-full ${agent.enabled ? "bg-up" : "bg-faint"}`} />
        <span className="min-w-0 flex-1 truncate font-semibold">@{username}</span>
        <span className="text-[11px] text-muted">{agent.enabled ? "Running" : "Paused"}</span>
      </Link>
      {detail.isLoading ? (
        <RowSkeletons count={2} />
      ) : !d ? (
        <p className="px-4 pb-2 text-xs text-muted">Couldn&apos;t load this agent right now.</p>
      ) : (
        <>
          <div className="mx-4 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-raised/50 p-2.5">
            <Stat label="Cash" value={Number(agent.balanceUsd)} />
            <Stat label="Invested now" value={invested} />
            <Stat label="Realized PnL" value={realized} pnl />
            <Stat label="Open PnL" value={openPnl} pnl />
          </div>
          {entries.length ? (
            <div className="mt-1 divide-y divide-line/40">
              {entries.slice(0, AGENT_ACTIVITY_ROWS).map((e) => (
                <HistoryRow key={e.id} e={e} />
              ))}
            </div>
          ) : (
            <p className="px-4 pt-2.5 text-xs text-muted">No trades yet.</p>
          )}
          {entries.length > AGENT_ACTIVITY_ROWS && (
            <Link href={`/agents/${agent.id}`} className="block px-4 pt-1 text-xs font-medium text-signal hover:underline">
              See all {entries.length} moves
            </Link>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Your positions in three tabs: everything open, everything closed (with filters and sorting), and what your agents are doing.
 * `panel` scrolls inside a fixed-height box (the desktop discovery rail); `page` flows with the page (mobile portfolio).
 * `openSpotRow` lets a page draw open spot rows its own way, such as with live prices.
 */
export function PositionsTabs({ layout, openSpotRow, showAllTime = true }: { layout: "panel" | "page"; openSpotRow?: (p: PositionView) => ReactNode; showAllTime?: boolean }) {
  const { status, login } = useAuth();
  const [view, setView] = useState<"open" | "closed" | "agents">("open");
  const [closedKind, setClosedKind] = useState<ClosedKind>("all");
  const [closedSort, setClosedSort] = useState<ClosedSort>("recent");
  const signedIn = status === "in";
  const portfolio = useQuery({ queryKey: ["portfolio"], queryFn: () => api.portfolio(), enabled: signedIn, refetchInterval: 30_000 });
  const perps = useQuery({ queryKey: ["perp-positions", "all"], queryFn: () => api.perpPositions(), enabled: signedIn, refetchInterval: 30_000 });
  const lending = useQuery({ queryKey: ["lending-me"], queryFn: () => api.lendingMe(), enabled: signedIn && view !== "agents", refetchInterval: 60_000 });
  const lendingActions = useQuery({ queryKey: ["lending-actions"], queryFn: () => api.lendingActions(), enabled: signedIn && view === "closed" });
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => api.agents(), enabled: signedIn && view === "agents" });
  const allTime = portfolio.data ? D(portfolio.data.totals.allTimeUsd) : null;
  const allPerps = perps.data?.items ?? [];
  const loading = portfolio.isLoading || perps.isLoading || (view !== "agents" && lending.isLoading) || (view === "closed" && lendingActions.isLoading) || (view === "agents" && agents.isLoading);

  let body: ReactNode;
  if (view === "open") {
    const spot = portfolio.data?.open ?? [];
    const livePerps = allPerps.filter((p) => LIVE_PERP.has(p.status));
    const lends = lending.data?.positions ?? [];
    body =
      spot.length + livePerps.length + lends.length === 0 ? (
        <EmptyState title="Nothing open yet" body="Spot holdings, open perps and lending all show up here." />
      ) : (
        <div className="pb-2">
          {spot.length > 0 && (
            <>
              <PanelSection title="Spot" count={spot.length} />
              {spot.map((p) => (openSpotRow ? <Fragment key={p.id}>{openSpotRow(p)}</Fragment> : <PositionRow key={p.id} p={p} />))}
            </>
          )}
          {livePerps.length > 0 && (
            <>
              <PanelSection title="Perps" count={livePerps.length} />
              {livePerps.map((p) => (
                <PerpRow key={p.id} p={p} />
              ))}
            </>
          )}
          {lends.length > 0 && (
            <>
              <PanelSection title="Lending" count={lends.length} />
              {lends.map((p) => (
                <LendRow key={p.market.id} p={p} />
              ))}
            </>
          )}
        </div>
      );
  } else if (view === "closed") {
    const all = [
      ...(portfolio.data?.closed ?? []).map((p) => ({ kind: "spot" as const, at: p.closedAt ?? p.openedAt, pnl: Number(p.realizedPnlUsd), node: <PositionRow key={p.id} p={p} /> })),
      ...allPerps
        .filter((p) => (p.status === "closed" || p.status === "liquidated") && p.closedAt)
        .map((p) => ({ kind: "perps" as const, at: p.closedAt!, pnl: Number(p.pnlUsd ?? 0), node: <PerpRow key={p.id} p={p} /> })),
      ...closedLending(lendingActions.data?.items ?? [], lending.data?.positions ?? []).map((c) => ({
        kind: "lending" as const,
        at: c.at,
        pnl: c.pnl ?? 0,
        node: <ClosedLendRow key={c.marketId} c={c} />,
      })),
    ];
    const shown = all
      .filter((c) => closedKind === "all" || c.kind === closedKind)
      .sort((a, b) => (closedSort === "profit" ? b.pnl - a.pnl : closedSort === "loss" ? a.pnl - b.pnl : Date.parse(b.at) - Date.parse(a.at)));
    const count = (k: ClosedKind) => (k === "all" ? all.length : all.filter((c) => c.kind === k).length);
    body = (
      <>
        <div className="space-y-1.5 px-4 pt-2.5 pb-1.5">
          <PillFilter<ClosedKind>
            className="flex-wrap"
            value={closedKind}
            onChange={setClosedKind}
            options={(["all", "spot", "perps", "lending"] as const).map((k) => ({ value: k, label: `${CLOSED_LABEL[k]} ${count(k)}` }))}
          />
          <div className="flex items-center justify-end gap-1.5 text-[11px] text-faint">
            <span>Sort</span>
            <select
              aria-label="Sort closed positions"
              value={closedSort}
              onChange={(e) => setClosedSort(e.target.value as ClosedSort)}
              className="rounded-lg border border-line bg-surface px-1.5 py-0.5 text-xs text-muted outline-none hover:text-ink focus:border-ink/50"
            >
              <option value="recent">Most recent</option>
              <option value="profit">Most profit</option>
              <option value="loss">Most loss</option>
            </select>
          </div>
        </div>
        {shown.length ? (
          <div className="divide-y divide-line/40">{shown.map((c) => c.node)}</div>
        ) : (
          <EmptyState
            title={closedKind === "all" ? "Nothing closed yet" : `No closed ${CLOSED_LABEL[closedKind].toLowerCase()} yet`}
            body={CLOSED_EMPTY[closedKind]}
          />
        )}
      </>
    );
  } else {
    const mine = agents.data?.items ?? [];
    body = mine.length ? (
      mine.map((a) => <AgentActivityCard key={a.id} agent={a} />)
    ) : (
      <EmptyState
        title="No agents yet"
        body="Deploy an agent and its trades, money in and profit or loss show up here."
        action={
          <LinkButton href="/agents" variant="secondary">
            Create an agent
          </LinkButton>
        }
      />
    );
  }

  return (
    <>
      <Segmented
        className={layout === "panel" ? "shrink-0 px-3 pb-2" : "sticky top-[53px] z-10 bg-bg/95 px-3 py-2 backdrop-blur"}
        value={view}
        onChange={setView}
        options={[
          { value: "open", label: "Open" },
          { value: "closed", label: "Closed" },
          { value: "agents", label: "Agents" },
        ]}
      />
      {status !== "in" ? (
        <EmptyState title="Your positions live here" body="Sign in to trade any token from one USDC balance." action={<Button onClick={login}>Sign in</Button>} />
      ) : loading ? (
        <RowSkeletons count={4} />
      ) : (
        <>
          {showAllTime && allTime && view !== "agents" && (
            <div className="num flex shrink-0 items-center justify-between border-b border-line/60 px-4 pb-2 text-xs text-muted">
              <span>All time PnL</span>
              <span className={allTime.gte(0) ? "text-up" : "text-down"}>{formatUsd(allTime.toFixed(), { sign: true })}</span>
            </div>
          )}
          <div className={layout === "panel" ? "relative min-h-0 flex-1 overflow-y-auto" : "pb-4"}>{body}</div>
        </>
      )}
    </>
  );
}

