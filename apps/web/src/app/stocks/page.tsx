"use client";

import { D, formatUsd, stockToken } from "@frontrun/core";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { DesksSwitch } from "@/components/lending";
import { StockRow, useStocks } from "@/components/stocks";
import { PageTitle, RowSkeletons, Stat } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function StocksPage() {
  const { status } = useAuth();
  const stocks = useStocks();
  const [query, setQuery] = useState("");
  const portfolio = useQuery({ queryKey: ["portfolio"], queryFn: () => api.portfolio(), enabled: status === "in", refetchInterval: 30_000 });

  const holdings = (portfolio.data?.open ?? []).filter((p) => p.token.chain === "base" && stockToken(p.token.address));
  const heldBy = new Map(holdings.map((p) => [p.token.address.toLowerCase(), p]));
  const value = holdings.reduce((a, p) => a.add(p.valueUsd ?? 0), D(0));
  const unrealized = holdings.reduce((a, p) => a.add(p.unrealizedPnlUsd ?? 0), D(0));

  const q = query.trim().toLowerCase();
  const matching = (stocks.data?.stocks ?? []).filter((s) => !q || s.ticker.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
  const trading = matching.filter((s) => s.tradable);

  return (
    <div>
      <PageTitle>Stocks</PageTitle>
      <div className="px-4 pb-8">
        <DesksSwitch current="stocks" />
        <p className="mb-4 text-sm text-muted">
          Tokenized shares from Coinbase, on Base. Each token tracks one share. Buy with USDC from your own wallet, hold them like any token, or borrow USDC against them on{" "}
          <Link href="/lend" className="font-medium text-signal">
            Lend
          </Link>
          .
        </p>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search stocks"
          aria-label="Search stocks"
          className="mb-4 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
        />

        {holdings.length > 0 && (
          <div className="mb-5 grid grid-cols-2 gap-3">
            <Stat label="Your stocks" value={formatUsd(value.toFixed(2))} sub={`${holdings.length} ${holdings.length === 1 ? "stock" : "stocks"}`} />
            <Stat label="Unrealized" value={<span className={unrealized.lt(0) ? "text-down" : "text-up"}>{formatUsd(unrealized.toFixed(2), { sign: true })}</span>} />
          </div>
        )}

        {stocks.isLoading ? (
          <RowSkeletons count={8} />
        ) : stocks.isError || !stocks.data ? (
          <p className="py-8 text-center text-sm text-muted">Couldn&apos;t load stocks. Try again in a moment.</p>
        ) : (
          <>
            <div className="divide-y divide-line">
              <div className="grid grid-cols-[1fr_auto_auto] gap-3 pb-2 text-xs text-faint">
                <span>Stock</span>
                <span className="w-28 text-right">Price</span>
                <span className="w-16 text-right">24h</span>
              </div>
              {trading.map((s) => {
                const p = heldBy.get(s.address.toLowerCase());
                return <StockRow key={s.address} s={s} held={p ? { qty: p.qty, valueUsd: p.valueUsd } : undefined} />;
              })}
              {!trading.length && <p className="py-6 text-center text-sm text-muted">No trading stock matches that.</p>}
            </div>
          </>
        )}

      </div>
    </div>
  );
}
