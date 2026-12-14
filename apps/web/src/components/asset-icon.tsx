"use client";

import { PERP_ICONS, stockToken, type PerpAssetClass } from "@frontrun/core";
import { TokenIcon } from "./ui";

const usdcUrl = "/brand/tokens/usdc.svg";

/**
 * An image for an asset, from lists checked to load when they were generated (scripts/sync-assets.ts): Coinbase's
 * own logos for its stock tokens, then an icon per perp market (stock logos, coin images, flags, and the app's own
 * for metals, oil and indices). Anything without one, or a link that breaks later, shows its initials.
 */
export function assetImage(base: string, assetClass?: PerpAssetClass | "stock" | "usdc"): string | null {
  const sym = base.toUpperCase();
  if (assetClass === "usdc" || sym === "USDC") return usdcUrl;
  if (assetClass !== "crypto" && assetClass !== "fx") {
    const stock = stockToken(base) ?? stockToken(base.replace(/c$/, "")) ?? (sym === "GOOG" ? stockToken("GOOGL") : undefined);
    if (stock?.icon) return stock.icon;
  }
  return PERP_ICONS[sym] ?? PERP_ICONS[sym.replace(/C$/, "")] ?? null;
}

/** Kept for callers that used the hook form. */
export function useAssetImage(): typeof assetImage {
  return assetImage;
}

export function AssetIcon({ base, assetClass, size = 32 }: { base: string; assetClass?: PerpAssetClass | "stock" | "usdc"; size?: number }) {
  return <TokenIcon symbol={base} imageUrl={assetImage(base, assetClass)} size={size} />;
}

/** A stock market's pair: the collateral with a small USDC coin tucked behind it. */
export function PairIcon({ base, size = 32 }: { base: string; size?: number }) {
  const small = Math.round(size * 0.55);
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size + small * 0.45, height: size }}>
      <TokenIcon symbol={base} imageUrl={assetImage(base, "stock")} size={size} />
      <span className="absolute right-0 bottom-0 rounded-full ring-2 ring-bg">
        <TokenIcon symbol="USDC" imageUrl={usdcUrl} size={small} />
      </span>
    </span>
  );
}
