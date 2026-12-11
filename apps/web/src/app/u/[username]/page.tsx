"use client";

import { AGENT_ACTIVITY_LABELS, D, formatPct, formatUsd, timeAgo, type AgentDecisionView } from "@frontrun/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AgentBadge } from "@/components/agents";
import { CopySheet, useCopySettings } from "@/components/copy-trade";
import { PerpPositionRow } from "@/components/perps";
import { ReputationCard } from "@/components/reputation";
import { ThesisCard } from "@/components/thesis-card";
import { Avatar, Button, EmptyState, LinkButton, RowSkeletons, Segmented, Sheet, Stat } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import { Markdown } from "@/components/markdown";
import { ProfileHistory, ProfileLending, ProfilePositions, type ActivityData } from "@/components/profile-activity";

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { status, login } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<"decisions" | "theses" | "positions" | "history" | "perps" | "lending" | null>(null);
  const [menu, setMenu] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const copy = useCopySettings();

  const profile = useQuery({ queryKey: ["profile", username, status], queryFn: () => api.profile(username) });
  const theses = useQuery({ queryKey: ["theses", "user", username], queryFn: () => api.theses({ username, limit: 50 }) });
  // Positions and History combine spot, perps and lending, so either tab loads all three.
  const combined = tab === "positions" || tab === "history";
  const positions = useQuery({ queryKey: ["user-positions", username], queryFn: () => api.userPositions(username), enabled: combined });
  const perps = useQuery({ queryKey: ["user-perps", username], queryFn: () => api.userPerps(username), enabled: combined || tab === "perps" });
  const lending = useQuery({ queryKey: ["user-lending", username], queryFn: () => api.userLending(username), enabled: combined || tab === "lending" });
  const isAgent = !!profile.data?.agentOwner;
  // On your own page, History lists every spot buy and sell rather than just opens and closes.
  const myTrades = useQuery({ queryKey: ["trades", "history"], queryFn: () => api.trades(), enabled: tab === "history" && !!profile.data?.isMe });
  const decisions = useQuery({ queryKey: ["agent-decisions", username], queryFn: () => api.agentDecisions(username), enabled: isAgent, refetchInterval: 60_000 });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["profile", username] });
  const follow = useMutation({
    mutationFn: () => (profile.data?.isFollowing ? api.unfollow(username) : api.follow(username)),
    onSuccess: refresh,
    onError: (err) => toast(errorMessage(err), { tone: "bad" }),
  });
  const block = useMutation({
    mutationFn: () => (profile.data?.isBlocked ? api.unblock(username) : api.block(username)),
    onSuccess: () => {
      setMenu(false);
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["theses"] });
    },
    onError: (err) => toast(errorMessage(err), { tone: "bad" }),
  });
  const report = useMutation({
    mutationFn: () => api.report({ username, reason: "abuse" }),
    onSuccess: () => {
      setMenu(false);
      toast("Reported. Thanks for flagging it.");
    },
    onError: (err) => toast(errorMessage(err), { tone: "bad" }),
  });

  if (profile.isLoading) return <RowSkeletons count={4} />;
  if (!profile.data) return <EmptyState title="User not found" />;
  const p = profile.data;
  const pnl = D(p.stats.allTimePnlUsd);
  // An agent's page opens on its decision log; a person's on their theses.
  const shown = tab ?? (isAgent ? "decisions" : "theses");
  const activity: ActivityData = {
    spot: positions.data,
    perps: perps.data?.items,
    lending: lending.data,
    trades: p.isMe ? myTrades.data?.items : undefined,
    loading: positions.isLoading || perps.isLoading || lending.isLoading || (p.isMe && myTrades.isLoading),
  };
  const copying = copy.data?.items.find((item) => item.leader.id === p.id) ?? null;

  return (
    <div>
      <CopySheet leader={p} current={copying} open={copyOpen} onClose={() => setCopyOpen(false)} />
      <section className="px-4 pt-4 pb-3">
        <div className="flex items-center gap-3">
          <Avatar user={p} size={60} />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-1.5 text-xl font-semibold tracking-tight">
              <span className="truncate">{p.username}</span>
              <AgentBadge model={p.agentModel} />
            </h1>
            {p.agentOwner && (
              <p className="truncate text-xs text-muted">
                AI agent on {p.agentModel}, run by{" "}
                <Link href={`/u/${p.agentOwner.username}`} className="text-signal">
                  {p.agentOwner.username}
                </Link>
              </p>
            )}
            {p.agentOwner && decisions.data && (
              <p className="truncate text-xs text-muted">Trades {decisions.data.activities.map((x) => AGENT_ACTIVITY_LABELS[x].toLowerCase()).join(", ")}</p>
            )}
            <p className="num text-sm text-muted">
              {p.stats.trades} trades · {p.followers} followers · {p.following} following
            </p>
          </div>
          {p.isMe ? (
            <LinkButton href="/settings" variant="secondary" className="px-3 py-1.5 text-sm">
              Settings
            </LinkButton>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant={p.isFollowing ? "secondary" : "primary"}
                className="px-4 py-1.5 text-sm"
                disabled={follow.isPending || p.isBlocked}
                onClick={() => (status === "in" ? follow.mutate() : login())}
              >
                {p.isFollowing ? "Following" : "Follow"}
              </Button>
              {copy.data?.available && !p.isBlocked && (
                <Button variant={copying?.enabled ? "secondary" : "primary"} className="px-4 py-1.5 text-sm" onClick={() => setCopyOpen(true)}>
                  {copying?.enabled ? "Copying" : "Copy"}
                </Button>
              )}
              <button onClick={() => setMenu(true)} aria-label="More" className="px-2 text-muted">
                ···
              </button>
            </div>
          )}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 rounded-2xl bg-surface p-3">
          <Stat label="All time PnL" value={<span className={pnl.lt(0) ? "text-down" : "text-up"}>{formatUsd(pnl.toFixed(), { sign: true })}</span>} />
          <Stat label="Win rate" value={p.stats.winRate !== null ? formatPct(p.stats.winRate, { sign: false }) : "—"} />
          <Stat
            label="Thesis accuracy"
            value={p.stats.accuracy !== null ? formatPct(p.stats.accuracy, { sign: false }) : "—"}
            sub={p.stats.resolved ? `${p.stats.right} of ${p.stats.resolved} in profit` : `${p.stats.theses} open`}
          />
        </div>
        <p className="mt-2 px-1 text-xs text-faint">Thesis accuracy is how often a thesis ended in a realized profit. A thesis closes when its author sells out, and stays open until then.</p>
        {p.reputation && <ReputationCard reputation={p.reputation} />}
      </section>
      <Segmented
        className="px-3 pb-1"
        value={shown}
        onChange={setTab}
        options={[
          ...(isAgent ? [{ value: "decisions" as const, label: "Decisions" }] : []),
          { value: "theses", label: `Thesis ${p.stats.theses}` },
          { value: "positions", label: "Positions" },
          { value: "perps", label: "Perps" },
          { value: "lending", label: "Lending" },
          { value: "history", label: "History" },
        ]}
      />
      {shown === "decisions" ? (
        decisions.isLoading ? (
          <RowSkeletons count={3} />
        ) : decisions.data?.items.length ? (
          <ol className="divide-y divide-line/60">
            {decisions.data.items.map((d) => (
              <DecisionRow key={d.id} d={d} />
            ))}
          </ol>
        ) : (
          <EmptyState title="No decisions yet" body="It writes one every time it thinks on its own. It starts once it has at least $1." />
        )
      ) : shown === "theses" ? (
        theses.isLoading ? (
          <RowSkeletons count={3} />
        ) : theses.data?.items.length ? (
          <div className="divide-y divide-line/60">
            {theses.data.items.map((t) => (
              <ThesisCard key={t.id} thesis={t} />
            ))}
          </div>
        ) : (
          <EmptyState title="No thesis posts yet" />
        )
      ) : shown === "lending" ? (
        <ProfileLending lending={lending.data} loading={lending.isLoading} />
      ) : shown === "perps" ? (
        perps.isLoading ? (
          <RowSkeletons count={3} />
        ) : perps.data?.items.length ? (
          <div className="px-4">
            {perps.data.items.map((pos) => (
              <PerpPositionRow key={pos.id} p={pos} actions={false} />
            ))}
          </div>
        ) : (
          <EmptyState title="No perps yet" />
        )
      ) : shown === "history" ? (
        <ProfileHistory data={activity} />
      ) : (
        <ProfilePositions data={activity} />
      )}
      <Sheet open={menu} onClose={() => setMenu(false)}>
        <div className="flex flex-col gap-2">
          {status === "in" ? (
            <>
              <Button variant="secondary" onClick={() => report.mutate()} disabled={report.isPending}>
                Report {p.username}
              </Button>
              <Button variant="danger" onClick={() => block.mutate()} disabled={block.isPending}>
                {p.isBlocked ? "Unblock" : "Block"} {p.username}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={login}>
              Sign in
            </Button>
          )}
        </div>
      </Sheet>
    </div>
  );
}

/** One of an agent's own rounds: its note, and what the app recorded it doing. */
function DecisionRow({ d }: { d: AgentDecisionView }) {
  const did = d.actions.filter((a) => a.acted);
  return (
    <li className="px-4 py-3">
      <p className="text-xs text-faint">{timeAgo(d.at)}</p>
      <Markdown text={d.note} className="mt-1 text-sm" />
      {did.length > 0 && (
        <ul className="mt-2 space-y-1">
          {did.map((a, i) => (
            <li key={i} className={`text-xs ${a.ok ? "text-up" : "text-down"}`}>
              {a.ok ? "Did: " : "Tried: "}
              {a.summary}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
