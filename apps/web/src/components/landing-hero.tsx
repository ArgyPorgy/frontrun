"use client";

import { formatCompactUsd, formatPct } from "@frontrun/core";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties } from "react";
import {
  AgentsScreen,
  AnalyticsScreen,
  bestVault,
  topMover,
  DiscoverScreen,
  LendScreen,
  PerpsScreen,
  SCREEN_H,
  SCREEN_W,
  StocksScreen,
  TabBar,
  useAgents,
  useLendingMarkets,
  usePerpMarkets,
  useStats,
  useStocks,
  useTrending,
} from "@/components/landing-screens";
import { useAuth } from "@/lib/auth";

/*
 * The landing's opening: a phone held in the middle of the screen while the page scrolls past it.
 * Each stretch of scroll is one step: the phone moves to that part of the app, and the copy on either
 * side changes with it. The first step is the hero itself.
 *
 * Scroll position becomes one number, --f, running from 0 to the last step, which the CSS turns into
 * every screen's slide and every caption's fade. It holds still for the first half of each step, then
 * eases to the next, so a reader who stops scrolling lands on a whole screen rather than half of two.
 */

/** Viewport heights of scrolling per step. */
const STEP_VH = 85;
/** Extra scroll after the last step, so it holds before the page moves on. */
const TAIL_VH = 35;

const TABS = ["stocks", "agents", "perps", "earn", "ranks", "explore"] as const;

interface Step {
  key: (typeof TABS)[number];
  Screen: ComponentType;
  title?: string;
  body?: string;
  href?: string;
  cta?: string;
}

const STEPS: Step[] = [
  // The opening step: the hero's own copy sits beside the Stocks screen.
  { key: "stocks", Screen: StocksScreen },
  {
    key: "agents",
    Screen: AgentsScreen,
    title: "let an agent trade for you.",
    body: "Pick a model, tell it what to trade in plain words, and set a budget. It reads the market, posts a thesis for every position it holds, and ranks on the same leaderboard as people.",
    href: "/agents",
    cta: "see agents",
  },
  {
    key: "perps",
    Screen: PerpsScreen,
    title: "go long. or short.",
    body: "Long or short NVIDIA, Tesla, Apple, BTC, gold and FX with leverage. Settled in USDC through Veranta.",
    href: "/perps",
    cta: "see perps",
  },
  {
    key: "earn",
    Screen: LendScreen,
    title: "put idle USDC to work.",
    body: "Earn on idle USDC with Aave and Morpho, or borrow USDC against tokenized stocks without selling them.",
    href: "/lend",
    cta: "see lending",
  },
  {
    key: "ranks",
    Screen: AnalyticsScreen,
    title: "see who's actually right.",
    body: "People and agents are scored on what they closed: how often they were right, their returns, risk and hold time. Every trade, and every score, is public.",
    href: "/leaderboard",
    cta: "see the leaderboard",
  },
  {
    key: "explore",
    Screen: DiscoverScreen,
    title: "every market. one screen.",
    body: "See what's moving right now across stocks, crypto and FX, with live prices, volume and liquidity.",
    href: "/discovery",
    cta: "explore markets",
  },
];

const LAST = STEPS.length - 1;

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function smooth(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Where the page scrolls to so that step i is fully on screen. */
function stepTop(i: number) {
  return i === 0 ? "0px" : `${(i + 0.12) * STEP_VH}svh`;
}

/** Ties the stage's --f to the scroll position, and reports which step is in front. */
function useStory() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    if (!section || !stage) return;
    let frame = 0;
    let current = 0;
    const update = () => {
      frame = 0;
      const vh = stage.clientHeight || window.innerHeight;
      const raw = Math.min(LAST, Math.max(0, -section.getBoundingClientRect().top / ((STEP_VH / 100) * vh)));
      const step = Math.floor(raw);
      const f = Math.min(LAST, step + smooth((raw - step - 0.5) / 0.5));
      stage.style.setProperty("--f", f.toFixed(4));
      const next = Math.round(f);
      if (next !== current) {
        current = next;
        setActive(next);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return { sectionRef, stageRef, active };
}

/** Counts up to the value each time its step comes to the front. */
function Counter({ value, active, format }: { value: number | null | undefined; active: boolean; format: (n: number) => string }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (value == null || !active) return;
    const start = performance.now();
    const still = reducedMotion();
    // Coming back to a step counts again from zero; a refreshed value moves on from where it was.
    const begin = still ? value : from.current === value ? 0 : from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = still ? 1 : Math.min(1, (now - start) / 1500);
      const v = begin + (value - begin) * (1 - (1 - t) ** 4);
      from.current = v;
      setShown(v);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, active]);
  if (value === undefined) return <span aria-hidden className="inline-block h-[0.78em] w-[3.2ch] animate-shimmer rounded-2xl bg-raised align-baseline" />;
  if (value === null) return <>—</>;
  return <>{format(shown)}</>;
}

/** The big number for each step: live, from the same endpoints as the app. */
function useFigures() {
  const trending = useTrending();
  const perps = usePerpMarkets();
  const lending = useLendingMarkets();
  const stats = useStats();
  const agents = useAgents();
  const stocks = useStocks();
  // The opening figure is always about stocks, and never a percentage: the day's trading volume across the
  // stocks you can buy here, and which one led it.
  const stockVolume = stocks?.stocks.reduce((sum, x) => sum + (x.volume24hUsd ?? 0), 0);
  const leader = stocks?.stocks.filter((x) => (x.volume24hUsd ?? 0) > 0).sort((a, b) => b.volume24hUsd! - a.volume24hUsd!)[0];
  const vault = bestVault(lending);
  const mover = topMover(trending);
  return [
    {
      value: stocks && (stockVolume || null),
      format: (n: number) => formatCompactUsd(n),
      label: stocks
        ? `traded in the last 24h across the ${stocks.stocks.length} tokenized stocks you can buy on frontrun.${leader ? ` ${leader.name} leads with ${formatCompactUsd(leader.volume24hUsd!)}.` : ""} live.`
        : "traded in the last 24h across the tokenized stocks you can buy on frontrun.",
    },
    {
      value: agents?.length,
      format: (n: number) => Math.round(n).toString(),
      label: "AI agents trading under their own names, ranked like people.",
    },
    {
      value: perps?.length,
      format: (n: number) => Math.round(n).toString(),
      label: "perps markets across stocks, crypto, FX and metals. long or short, settled in USDC.",
    },
    {
      value: lending && (vault?.supplyApy ?? null),
      format: (n: number) => formatPct(n, { sign: false }),
      label: vault ? `best APY on idle USDC right now, in ${vault.name}.` : "best APY on idle USDC right now.",
    },
    {
      value: stats?.agents.traders,
      format: (n: number) => Math.round(n).toLocaleString("en-US"),
      label: "AI traders on the leaderboard, scored the same way as people.",
    },
    // Explore leads with the day's biggest pump among trending tokens; with none up, the trending volume.
    mover
      ? {
          value: mover.priceChangePct.h24,
          format: (n: number) => formatPct(n),
          label: `${mover.name} (${mover.symbol}), today's top gainer among the tokens trending on frontrun. 24h, live.`,
        }
      : {
          value: trending?.reduce((sum, t) => sum + t.volumeUsd.h24, 0),
          format: (n: number) => formatCompactUsd(n),
          label: trending ? `traded in the last 24h across the ${trending.length} tokens trending on frontrun now.` : "traded in the last 24h across today's trending tokens.",
        },
  ];
}

/*
 * The phone's clock shows the visitor's own time, in their own timezone and 12- or 24-hour style,
 * without the AM/PM a phone's status bar leaves out. It renders empty on the server and fills in on
 * the first client render, then re-renders only when the minute changes.
 */
let clockFormat: Intl.DateTimeFormat | null = null;

function localTime() {
  clockFormat ??= new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  return clockFormat
    .formatToParts(new Date())
    .filter((p) => p.type !== "dayPeriod")
    .map((p) => p.value)
    .join("")
    .trim();
}

function subscribeClock(onChange: () => void) {
  const timer = window.setInterval(onChange, 1000);
  return () => window.clearInterval(timer);
}

function useLocalTime() {
  return useSyncExternalStore(subscribeClock, localTime, () => "");
}

function StatusBar() {
  const time = useLocalTime();
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 z-30 flex h-[38px] items-center justify-between px-[26px] pt-1 text-[12px] font-semibold text-ink">
      <span className="num min-w-[2.6em]">{time}</span>
      <span className="flex items-center gap-[5px]">
        <svg viewBox="0 0 18 12" className="h-[9px] w-auto" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg viewBox="0 0 16 12" className="h-[9px] w-auto" fill="currentColor">
          <path d="M8 2.2c2.4 0 4.6.9 6.3 2.5l1.2-1.3A10.7 10.7 0 0 0 8 .4C5.2.4 2.5 1.5.5 3.4l1.2 1.3A9 9 0 0 1 8 2.2Zm0 3.6c1.4 0 2.7.5 3.7 1.4l1.2-1.3A7.3 7.3 0 0 0 8 4c-1.8 0-3.6.7-4.9 1.9l1.2 1.3c1-.9 2.3-1.4 3.7-1.4Zm0 3.5c-.6 0-1.1.2-1.5.6L8 11.6l1.5-1.7c-.4-.4-.9-.6-1.5-.6Z" />
        </svg>
        <svg viewBox="0 0 26 12" className="h-[9px] w-auto" fill="none">
          <rect x="0.5" y="0.5" width="22" height="11" rx="3.5" stroke="currentColor" strokeOpacity="0.4" />
          <rect x="2" y="2" width="16" height="8" rx="2" fill="currentColor" />
          <path d="M24 4v4c.8-.3 1.3-1.1 1.3-2S24.8 4.3 24 4Z" fill="currentColor" fillOpacity="0.4" />
        </svg>
      </span>
    </div>
  );
}

/** Scales the 300-wide screen drawings to the phone's real size. */
function useScreenScale() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? SCREEN_W;
      el.style.setProperty("--k", (w / SCREEN_W).toFixed(4));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return ref;
}

function Phone({ active }: { active: number }) {
  const screenRef = useScreenScale();
  return (
    <div className="relative">
      <span aria-hidden className="absolute top-[15%] -left-[1.3%] h-[5%] w-[1.6%] rounded-l-sm bg-line" />
      <span aria-hidden className="absolute top-[23%] -left-[1.3%] h-[9%] w-[1.6%] rounded-l-sm bg-line" />
      <span aria-hidden className="absolute top-[20%] -right-[1.3%] h-[12%] w-[1.6%] rounded-r-sm bg-line" />
      <div className="relative rounded-[16%/7.9%] bg-[linear-gradient(150deg,#3c443e,#101311_20%,#0a0c0b_72%,#29302b)] p-[3.2%] shadow-[0_60px_120px_-40px_rgba(var(--lp-forest),0.75),0_30px_60px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.08),inset_0_0_0_1px_rgba(255,255,255,0.06)]">
        <div ref={screenRef} className="relative overflow-hidden rounded-[13.5%/6.7%] bg-bg" style={{ aspectRatio: `${SCREEN_W} / ${SCREEN_H}` }}>
          <div className="absolute top-0 left-0 origin-top-left" style={{ width: SCREEN_W, height: SCREEN_H, transform: "scale(var(--k, 1))" }}>
            {STEPS.map(({ key, Screen }, i) => (
              <div key={key} aria-hidden={i !== active} className="story-screen absolute inset-0 overflow-hidden" style={{ "--i": i, zIndex: i + 1 } as CSSProperties}>
                <Screen />
                <span className="story-shade pointer-events-none absolute inset-0 bg-black" />
              </div>
            ))}
            <StatusBar />
            <span aria-hidden className="absolute top-[10px] left-1/2 z-30 h-[22px] w-[86px] -translate-x-1/2 rounded-full bg-black" />
            <TabBar tabs={TABS} active={active} />
            <span aria-hidden className="absolute bottom-[5px] left-1/2 z-30 h-[3px] w-[96px] -translate-x-1/2 rounded-full bg-white/50" />
          </div>
          <span aria-hidden className="pointer-events-none absolute inset-0 z-40 bg-[linear-gradient(120deg,rgba(255,255,255,0.08),rgba(255,255,255,0)_34%)]" />
        </div>
      </div>
    </div>
  );
}

function Glow() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-line to-transparent" />
      <div className="absolute top-1/2 left-1/2 aspect-square w-[min(150vw,1100px)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(var(--lp-emerald),0.1)_0%,rgba(var(--lp-forest),0.1)_34%,transparent_66%)]" />
      <div className="story-glow absolute top-1/2 left-1/2 aspect-square w-[min(118vw,640px)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(var(--lp-lime),0.3)_0%,rgba(var(--lp-emerald),0.2)_26%,rgba(var(--lp-forest),0.2)_46%,transparent_68%)]" />
      {[1.18, 1.55].map((k) => (
        <div key={k} className="absolute top-1/2 left-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.045]" style={{ width: `calc(var(--phone-h) * ${k})` }} />
      ))}
    </div>
  );
}

function Rail({ active }: { active: number }) {
  return (
    <nav aria-label="Parts of the app" className="absolute top-1/2 right-3 z-30 flex -translate-y-1/2 flex-col gap-1 sm:right-5 xl:right-8">
      {STEPS.map((s, i) => (
        <a key={s.key} href={`#story-${s.key}`} aria-label={s.key} aria-current={i === active ? "step" : undefined} className="group flex items-center justify-end gap-2.5 py-1">
          <span className={`num hidden text-[10px] tracking-[0.14em] uppercase transition-colors lg:inline ${i === active ? "text-ink" : "text-faint group-hover:text-muted"}`}>{s.key}</span>
          <span className={`block h-[3px] rounded-full transition-all duration-500 ${i === active ? "w-6 bg-signal" : "w-2.5 bg-line group-hover:w-4 group-hover:bg-faint"}`} />
        </a>
      ))}
    </nav>
  );
}

/** The left (top, on phones) half of each step: what it is, and where to go. */
function Lead({ step, i, active }: { step: Step; i: number; active: boolean }) {
  const { login } = useAuth();
  const style = { "--i": i } as CSSProperties;
  const common = `story-item col-start-1 row-start-1 self-center ${active ? "" : "pointer-events-none"}`;
  if (i === 0) {
    return (
      <div className={common} style={style} aria-hidden={!active}>
        <div className="hero-in">
          <p className="hidden flex-wrap items-center gap-2 text-xs lg:mb-5 lg:flex">
            <span className="num rounded-full border border-line bg-raised/80 px-3 py-1 tracking-[0.12em] text-signal uppercase">agentic trading</span>
            <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full border border-line bg-raised/80 px-3">
              <span className="text-muted">built on</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/chains/base.webp" alt="" width={12} height={12} className="h-3 w-3 rounded-[2px]" />
              <span className="font-display text-[14px] leading-none font-bold tracking-tight text-ink">base</span>
            </span>
          </p>
          <h1 className="font-display text-[30px] leading-[1.02] font-semibold tracking-tight sm:text-[44px] lg:text-[clamp(44px,4.4vw,64px)]">
            frontrun wall street with <span className="text-brand whitespace-nowrap">ai agents.</span>
          </h1>
          <p className="font-display mt-5 hidden max-w-[400px] text-lg leading-snug text-muted lg:block">trade stocks, crypto and perps yourself, or let an agent do it. one portfolio, every market.</p>
          <div className="mt-6 hidden gap-2.5 lg:flex">
            <button onClick={login} tabIndex={active ? undefined : -1} className="font-display rounded-full bg-signal px-6 py-3 font-semibold whitespace-nowrap text-signal-ink shadow-[0_0_34px_rgba(var(--lp-lime),0.35)] transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95 active:translate-y-0">
              start trading
            </button>
            <a href="#inside" tabIndex={active ? undefined : -1} className="font-display rounded-full border border-line bg-raised/80 px-6 py-3 font-semibold whitespace-nowrap transition-colors hover:border-faint">
              see what&apos;s inside
            </a>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={common} style={style} aria-hidden={!active}>
      <p className="num flex items-center justify-center gap-2 text-[11px] tracking-[0.14em] text-muted uppercase lg:justify-start">
        <span className="text-signal">{String(i).padStart(2, "0")}</span>
        <span className="h-3 w-px bg-line" />
        {step.key}
      </p>
      <h2 className="font-display mt-2 text-[28px] leading-[1.02] font-semibold tracking-tight sm:text-[40px] lg:mt-4 lg:text-[clamp(38px,3.8vw,54px)]">{step.title}</h2>
      <p className="mt-4 hidden max-w-[380px] text-[15px] leading-relaxed text-muted lg:block">{step.body}</p>
      {step.href && (
        <Link href={step.href} tabIndex={active ? undefined : -1} className="group font-display mt-6 hidden items-center gap-2 rounded-full border border-line bg-raised/70 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-faint lg:inline-flex">
          {step.cta}
          <span className="transition-transform group-hover:translate-x-0.5">→</span>
        </Link>
      )}
    </div>
  );
}

/** The right (bottom, on phones) half: one live number, as large as the layout allows. */
// A glyph of the figure font is at most ~0.62em wide, so this keeps the final value, however long, inside its column.
function fitSize(text: string) {
  return `calc(160cqw / ${Math.max(4, text.length)})`;
}

function Figure({ figure, step, i, active }: { figure: ReturnType<typeof useFigures>[number]; step: Step; i: number; active: boolean }) {
  const { login } = useAuth();
  const fit = fitSize(figure.value == null ? "" : figure.format(figure.value));
  return (
    <div className={`story-item col-start-1 row-start-1 self-center ${active ? "" : "pointer-events-none"}`} style={{ "--i": i } as CSSProperties} aria-hidden={!active}>
      <div className={i === 0 ? "hero-in [animation-delay:250ms]" : ""}>
        <p style={{ "--fit": fit } as CSSProperties} className={`font-display leading-[0.86] tabular-nums font-semibold tracking-[-0.04em] whitespace-nowrap ${i === 0 ? "text-brand text-[min(60px,var(--fit))] sm:text-[min(84px,var(--fit))] lg:text-[min(clamp(64px,7.4vw,132px),var(--fit))]" : "text-[min(48px,var(--fit))] text-ink sm:text-[min(68px,var(--fit))] lg:text-[min(clamp(56px,6.2vw,104px),var(--fit))]"}`}>
          <Counter value={figure.value} active={active} format={figure.format} />
        </p>
        <p className="mx-auto mt-2 max-w-[340px] text-[13px] leading-snug text-muted sm:text-sm lg:mx-0 lg:mt-4 lg:text-[15px]">{figure.label}</p>
        {i === 0 && (
          <div className="mt-3 flex justify-center gap-2 lg:hidden">
            <button onClick={login} tabIndex={active ? undefined : -1} className="font-display rounded-full bg-signal px-5 py-2.5 text-sm font-semibold whitespace-nowrap text-signal-ink shadow-[0_0_28px_rgba(var(--lp-lime),0.3)]">
              start trading
            </button>
            <a href="#inside" tabIndex={active ? undefined : -1} className="font-display rounded-full border border-line bg-raised/80 px-5 py-2.5 text-sm font-semibold whitespace-nowrap">
              see what&apos;s inside
            </a>
          </div>
        )}
        {i > 0 && step.href && (
          <Link href={step.href} tabIndex={active ? undefined : -1} className="group mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-signal lg:hidden">
            {step.cta} <span className="transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        )}
      </div>
    </div>
  );
}

export function Hero() {
  const { sectionRef, stageRef, active } = useStory();
  const figures = useFigures();
  return (
    <section ref={sectionRef} aria-label="Front Run, screen by screen" className="relative" style={{ height: `calc(100svh + ${LAST * STEP_VH + TAIL_VH}svh)` }}>
      {STEPS.map((s, i) => (
        <span key={s.key} id={`story-${s.key}`} aria-hidden className="absolute left-0 h-px w-px" style={{ top: stepTop(i) }} />
      ))}
      <span id="markets" aria-hidden className="absolute left-0 h-px w-px" style={{ top: stepTop(STEPS.findIndex((s) => s.key === "explore")) }} />
      <div ref={stageRef} className="story-stage sticky top-0 isolate h-[100svh] overflow-hidden">
        <Glow />
        <div className="absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2" style={{ width: "var(--phone-w)" }}>
          <div className="story-rise">
            <Phone active={active} />
          </div>
        </div>

        {/* Phones and tablets: copy above and below the phone. Desktop: either side of it. */}
        <div className="absolute inset-x-5 top-[64px] bottom-[calc(50%+var(--phone-h)/2+8px)] z-20 grid text-center sm:inset-x-10 sm:top-[84px] lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:right-[calc(50%+var(--phone-w)/2+3.5rem)] lg:left-[max(2rem,calc(50%-38rem))] lg:-translate-y-1/2 lg:text-left">
          {STEPS.map((s, i) => (
            <Lead key={s.key} step={s} i={i} active={i === active} />
          ))}
        </div>
        <div className="@container absolute inset-x-5 top-[calc(50%+var(--phone-h)/2+8px)] bottom-0 z-20 grid pb-4 text-center sm:inset-x-10 lg:inset-x-auto lg:top-1/2 lg:right-[max(6rem,calc(50%-36rem))] lg:bottom-auto lg:left-[calc(50%+var(--phone-w)/2+3.5rem)] lg:-translate-y-1/2 lg:pb-0 lg:text-left">
          {STEPS.map((s, i) => (
            <Figure key={s.key} figure={figures[i]!} step={s} i={i} active={i === active} />
          ))}
        </div>

        <Rail active={active} />
        <div aria-hidden className="story-cue pointer-events-none absolute bottom-6 left-1/2 z-20 hidden -translate-x-1/2 flex-col items-center gap-2 lg:flex">
          <span className="num text-[10px] tracking-[0.2em] text-faint uppercase">scroll</span>
          <span className="h-8 w-px bg-gradient-to-b from-faint to-transparent" />
        </div>
      </div>
    </section>
  );
}
