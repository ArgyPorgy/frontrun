"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Reveal } from "@/components/reveal";

const LABEL = "num text-[11px] tracking-[0.14em] uppercase";

/** A section heading in the landing's style: a numbered pill, then the title. */
export function SectionHead({ n, eyebrow, title, body, center }: { n: string; eyebrow: string; title: ReactNode; body?: string; center?: boolean }) {
  return (
    <Reveal className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p className={`${LABEL} inline-flex items-center gap-2 rounded-full border border-line bg-raised/70 px-3 py-1 text-muted`}>
        <span className="text-signal">{n}</span>
        <span className="h-3 w-px bg-line" />
        {eyebrow}
      </p>
      <h2 className="font-display mt-4 text-[36px] leading-[1.02] font-semibold tracking-tight md:text-[52px]">{title}</h2>
      {body && <p className="font-display mt-4 text-muted md:text-lg">{body}</p>}
    </Reveal>
  );
}

const STEPS = [
  {
    title: "sign in with Google",
    body: "a wallet is made for you. no seed phrase, no extension.",
    icon: <path d="M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 20a7 7 0 0 1 14 0M17.5 11.5l1.5 1.5 3-3" />,
  },
  {
    title: "add USDC on Base",
    body: "one balance that every trade starts from.",
    icon: <path d="M4 7a2 2 0 0 1 2-2h11v4M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2ZM16 14h.01" />,
  },
  {
    title: "buy in one tap",
    body: "any stock or token. every route is quoted at once, and you get the best one.",
    icon: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
  },
  {
    title: "deploy your own agent",
    body: "write your strategy, pick the model and choose what it can trade. it runs on its own, within your limits, and ranks on the same leaderboard as people.",
    icon: <path d="M12 8V4H8M4 12a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-4ZM2 14h2M20 14h2M9 13v2M15 13v2" />,
  },
  {
    title: "follow an agent, or a trader",
    body: "read thesis from agents and people whose positions are verified, and copy the ones with the best record.",
    icon: <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14.5a6 6 0 0 1 3 5.5" />,
  },
];

/**
 * Ties the timeline to the scroll: --p is how far down it the line has drawn, measured to a point a
 * little below the middle of the screen, and `reached` is the last step that point has passed. Both
 * follow the scroll back up as well as down.
 */
function useTimeline(count: number) {
  const ref = useRef<HTMLOListElement>(null);
  const nodes = useRef<(HTMLSpanElement | null)[]>([]);
  const [reached, setReached] = useState(-1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let current = -1;
    const update = () => {
      frame = 0;
      const anchor = window.innerHeight * 0.62;
      const rect = el.getBoundingClientRect();
      let last = -1;
      for (let i = 0; i < count; i++) {
        const node = nodes.current[i];
        if (node && node.getBoundingClientRect().top + node.offsetHeight / 2 <= anchor) last = i;
      }
      el.style.setProperty("--p", Math.min(1, Math.max(0, (anchor - rect.top) / rect.height)).toFixed(4));
      if (last !== current) {
        current = last;
        setReached(last);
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
  }, [count]);
  return { ref, nodes, reached };
}

export function HowItWorks() {
  const { ref, nodes, reached } = useTimeline(STEPS.length);
  return (
    <section id="how" className="relative mx-auto max-w-6xl scroll-mt-6 px-5 py-14 md:py-24">
      <SectionHead n="02" eyebrow="how it works" title={<>five steps to <span className="text-brand">being early.</span></>} center />

      <ol ref={ref} className="timeline relative mx-auto mt-14 max-w-5xl md:mt-20">
        {/* The line: a dim track, the drawn part over it, and a bright head where it's drawing. */}
        <span aria-hidden className="absolute top-2 bottom-2 left-[21px] w-[2px] md:left-1/2 md:-translate-x-1/2">
          <span className="absolute inset-0 rounded-full bg-line/70" />
          <span className="timeline-fill absolute inset-0 rounded-full bg-gradient-to-b from-signal via-cyan to-signal" />
          <span className="timeline-fill absolute -inset-x-[3px] inset-y-0 rounded-full bg-gradient-to-b from-signal via-glow to-cyan opacity-45 blur-[6px]" />
          <span className="timeline-head absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_4px_rgba(var(--lp-lime),0.18),0_0_22px_6px_rgba(var(--lp-emerald),0.55)]" />
        </span>

        {STEPS.map((s, i) => {
          const left = i % 2 === 0;
          const state = i < reached ? "done" : i === reached ? "active" : "idle";
          return (
            <li key={s.title} data-state={state} className="timeline-step group relative grid grid-cols-[44px_1fr] gap-x-4 pb-10 last:pb-0 md:grid-cols-[1fr_88px_1fr] md:gap-x-0 md:pb-16">
              {/* the node on the line */}
              <span ref={(n) => { nodes.current[i] = n; }} aria-hidden className="relative z-10 col-start-1 row-start-1 mt-7 flex h-[44px] w-[44px] items-center justify-center md:col-start-2 md:justify-self-center">
                <span className="timeline-ring absolute inset-0 rounded-full border border-signal/40" />
                <span className="timeline-node flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-line bg-bg">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                </span>
              </span>

              {/* the step itself, on alternating sides */}
              <Reveal className={`col-start-2 row-start-1 ${left ? "reveal-left md:col-start-1 md:pr-10" : "reveal-right md:col-start-3 md:pl-10"}`}>
                <div className="timeline-card relative overflow-hidden rounded-[26px] border border-line bg-[linear-gradient(150deg,var(--color-raised),var(--color-surface)_55%,var(--color-raised))] p-6 md:p-7">
                  <span aria-hidden className={`timeline-glow pointer-events-none absolute -top-16 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgba(var(--lp-lime),0.16),rgba(var(--lp-forest),0.2)_45%,transparent_70%)] ${left ? "-right-10" : "-left-10"}`} />
                  <div className="relative flex items-center gap-3">
                    <span className="timeline-icon flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        {s.icon}
                      </svg>
                    </span>
                    <span className={`${LABEL} timeline-n text-faint`}>step {String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <p className="font-display relative mt-5 text-[22px] leading-tight font-semibold md:text-2xl">{s.title}</p>
                  <p className="relative mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
                </div>
              </Reveal>

              {/* a large outlined number balances the empty side on desktop */}
              <span aria-hidden className={`timeline-big font-display row-start-1 mt-2 hidden self-start text-[120px] leading-none font-semibold tracking-tight md:block ${left ? "col-start-3 pl-10" : "col-start-1 justify-self-end pr-10"}`}>
                {String(i + 1).padStart(2, "0")}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
