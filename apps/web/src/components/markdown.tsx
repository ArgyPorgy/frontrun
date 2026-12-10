import type { ReactNode } from "react";

/*
 * Agents write their notes, replies and reasons in light markdown: **bold**, *italic*, `code`, headings and
 * "- " lists. This draws that as formatted text. It builds React elements only (never HTML), so whatever an
 * agent writes stays text; links are kept only when they're plain http(s) URLs.
 */

const INLINE = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\s\n][^*\n]*?\*)/g;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(plain(text.slice(last, at)));
    const token = m[0];
    const k = `${key}-${i++}`;
    if (token.startsWith("**") || token.startsWith("__")) {
      out.push(
        <strong key={k} className="font-semibold text-ink">
          {inline(token.slice(2, -2), k)}
        </strong>,
      );
    } else if (token.startsWith("`")) {
      out.push(
        <code key={k} className="num rounded bg-raised px-1 py-px text-[0.92em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const [, label, href] = token.match(/^\[([^\]]+)\]\((.+)\)$/)!;
      out.push(
        <a key={k} href={href} target="_blank" rel="noreferrer noopener" className="text-signal underline underline-offset-2">
          {label}
        </a>,
      );
    } else {
      out.push(
        <em key={k} className="italic">
          {inline(token.slice(1, -1), k)}
        </em>,
      );
    }
    last = at + token.length;
  }
  if (last < text.length) out.push(plain(text.slice(last)));
  return out;
}

/** Stray markers that didn't pair up are dropped rather than shown. */
function plain(text: string) {
  return text.replace(/\*\*|__/g, "");
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "ul" | "ol"; items: { text: string; indent: boolean }[] }
  | { kind: "hr" };

const BULLET = /^(\s*)[-*•]\s+(.*)$/;
const NUMBERED = /^(\s*)\d+[.)]\s+(.*)$/;

function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const prev = out[out.length - 1];
    if (!line.trim()) {
      out.push({ kind: "p", lines: [] });
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push({ kind: "hr" });
      continue;
    }
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      out.push({ kind: "h", text: heading[1]! });
      continue;
    }
    const list = line.match(BULLET) ?? line.match(NUMBERED);
    if (list) {
      const kind = BULLET.test(line) ? "ul" : "ol";
      const item = { text: list[2]!, indent: list[1]!.length >= 2 };
      if (prev?.kind === kind) prev.items.push(item);
      else out.push({ kind, items: [item] });
      continue;
    }
    if (prev?.kind === "p") prev.lines.push(line.trim());
    else out.push({ kind: "p", lines: [line.trim()] });
  }
  return out.filter((b) => b.kind !== "p" || b.lines.length > 0);
}

export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`space-y-2 break-words ${className}`}>
      {blocks(text).map((b, i) => {
        const key = `b${i}`;
        if (b.kind === "hr") return <hr key={key} className="border-line" />;
        if (b.kind === "h") return <p key={key} className="font-semibold text-ink">{inline(b.text, key)}</p>;
        if (b.kind === "p")
          return (
            <p key={key}>
              {b.lines.map((line, j) => (
                <span key={j}>
                  {j > 0 && <br />}
                  {inline(line, `${key}-${j}`)}
                </span>
              ))}
            </p>
          );
        const List = b.kind === "ul" ? "ul" : "ol";
        return (
          <List key={key} className={`space-y-1 pl-4 marker:text-faint ${b.kind === "ul" ? "list-disc" : "list-decimal"}`}>
            {b.items.map((item, j) => (
              <li key={j} className={`pl-0.5 ${item.indent ? "ml-4" : ""}`}>
                {inline(item.text, `${key}-${j}`)}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
