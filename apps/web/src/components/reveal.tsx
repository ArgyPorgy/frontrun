"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

const DEFAULT_OPTIONS: IntersectionObserverInit = { threshold: 0.15, rootMargin: "0px 0px -8% 0px" };

/** Calls back each time the element scrolls into or out of view, so an animation can replay both ways. */
export function useInView<T extends Element>(onChange: (inView: boolean, el: T) => void, options: IntersectionObserverInit = DEFAULT_OPTIONS) {
  const ref = useRef<T>(null);
  const callback = useRef(onChange);
  useEffect(() => {
    callback.current = onChange;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      callback.current(true, el);
      return;
    }
    const io = new IntersectionObserver(([entry]) => callback.current(!!entry?.isIntersecting, el), options);
    io.observe(el);
    return () => io.disconnect();
  }, [options]);
  return ref;
}

/** Fades its children up when they scroll into view, and back down when they leave. */
export function Reveal({ as: Tag = "div", delay = 0, className = "", style, id, children }: { as?: "div" | "section" | "li"; delay?: number; className?: string; style?: CSSProperties; id?: string; children: ReactNode }) {
  const ref = useInView<HTMLElement>((shown, el) => el.toggleAttribute("data-shown", shown));
  return (
    <Tag ref={ref as never} id={id} className={`reveal ${className}`} style={{ ...style, "--reveal-delay": `${delay}ms` } as CSSProperties}>
      {children}
    </Tag>
  );
}
