"use client";

import { D, formatUsd, stockToken } from "@frontrun/core";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { DesksSwitch } from "@/components/lending";
import { StockRow, useStocks } from "@/components/stocks";
import { PageTitle, RowSkeletons, Stat, TokenIcon } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function StocksPage() {
  const { status } = useAuth();
  const stocks = useStocks();
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const portfolio = useQuery({ queryKey: ["portfolio"], queryFn: () => api.portfolio(), enabled: status === "in", refetchInterval: 30_000 });

  const holdings = (portfolio.data?.open ?? []).filter((p) => p.token.chain === "base" && stockToken(p.token.address));
  const heldBy = new Map(holdings.map((p) => [p.token.address.toLowerCase(), p]));
  const value = holdings.reduce((a, p) => a.add(p.valueUsd ?? 0), D(0));
  const unrealized = holdings.reduce((a, p) => a.add(p.unrealizedPnlUsd ?? 0), D(0));

  const q = query.trim().toLowerCase();
  const matching = (stocks.data?.stocks ?? []).filter((s) => !q || s.ticker.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
  const trading = matching.filter((s) => s.tradable);
  const waiting = matching.filter((s) => !s.tradable);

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
          placeholder={`Search ${stocks.data?.stocks.length ?? ""} stocks, like NVDA or Netflix`.replace("  ", " ")}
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
                <span>Trading on Base · {trading.length}</span>
                <span className="w-28 text-right">Price</span>
                <span className="w-16 text-right">24h</span>
              </div>
              {trading.map((s) => {
                const p = heldBy.get(s.address.toLowerCase());
                return <StockRow key={s.address} s={s} held={p ? { qty: p.qty, valueUsd: p.valueUsd } : undefined} />;
              })}
              {!trading.length && <p className="py-6 text-center text-sm text-muted">No trading stock matches that.</p>}
            </div>
            {waiting.length > 0 && (
              <section className="mt-6">
                <button type="button" onClick={() => setShowAll((v) => !v)} className="flex w-full items-center justify-between text-left text-sm font-semibold text-muted">
                  <span>Issued, little or no market on Base yet · {waiting.length}</span>
                  <span className="text-xs font-normal text-signal">{showAll || q ? "Hide" : "Show"}</span>
                </button>
                <p className="mt-1 text-xs text-faint">Coinbase has issued these, but their pools on Base hold under $1,000 or none at all, so they can&apos;t be bought here until a real market forms.</p>
                {(showAll || q) && (
                  <ul className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                    {waiting.map((s) => (
                      <li key={s.address} className="flex items-center gap-3 py-2">
                        <TokenIcon symbol={s.symbol} imageUrl={s.imageUrl} size={28} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{s.name}</span>
                          <span className="block text-xs text-muted">{s.ticker}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}

        <p className="mt-5 text-xs leading-snug text-faint">
          Price is what the token trades at in its pools on Aerodrome and Uniswap. Share is Chainlink&apos;s Coinbase price for the stock itself. A buy more than 3% above the share price is refused. The tokens trade around the clock. The share price doesn&apos;t move on weekends, so a token can drift from it then. Not for US persons.
        </p>
      </div>
    </div>
  );
}
