"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Clock, CornerDownRight, Folder, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { useActivityState, useNotifications } from "@/components/activity/ActivityProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { useChatMarks } from "@/components/conversations/useChatMarks";
import { conversationStatus, expertKey, toMs } from "@/lib/activity";
import { projectsOf, type ChatProject } from "@/lib/chat-marks";
import { cleanReply } from "@/lib/chat-errors";
import { proposalLabel } from "@/lib/proposals";
import { agentTabPath } from "@/lib/expert-tabs";
import { digHome, digMessage, teamProposals, updatesHost } from "@/lib/team-updates";
import type { Expert } from "@/lib/types";
import { DocumentCards } from "@/components/chat/DocumentCards";
import { turnDocs } from "@/lib/drive-links";
import { dayLabel, dig, factBody, factKey, projectNamed, setLater, splitAvis, updateFacts, updateSummary } from "@/lib/updates";
import { cn } from "@/lib/utils";
import { frenchSpacing } from "@/lib/voice";
import { useChatContext } from "./ChatProvider";
import { passText } from "./thread-peek";
import type { ChatSession } from "./types";
import { useTeamUpdates } from "./useTeamUpdates";

// « Updates »: the proposals as cards, newest first, by day. In Djénéba's space, every Expert's, each card with the
// face and first name of who proposes it, and taking one up opens it in that Expert's space (Leslie, 14/12). « Oui, vas-y » and
// « Creuser » open the proposal's own conversation (filed in the project it names), which joins the list; the card
// stays here as a link to it. « Plus tard » puts it aside at the bottom.

const MAX_CARDS = 40;
// A proposal's text, read once per visit.
const texts = new Map<string, string>();
// A reply chosen on a card, sent once its conversation is open (ChatView takes it).
const queued = new Map<string, string>();
export function takeQueuedReply(sessionId: string): string | null {
  const t = queued.get(sessionId) ?? null;
  queued.delete(sessionId);
  return t;
}
// « Creuser avec Djénéba »: the first message of a new conversation in her space, and the project it goes in.
let queuedNew: { text: string; projectId: string | null } | null = null;
export function takeQueuedNewChat(): { text: string; projectId: string | null } | null {
  const t = queuedNew;
  queuedNew = null;
  return t;
}

// The name the client gave the Expert, its first word: « Aminata », never « Aminata Koné ».
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export function UpdatesFeed() {
  const { agentId, profile, sessions, selectSession, startNewChat } = useChatContext();
  const { experts } = useExpertsContext();
  const router = useRouter();
  const activity = useActivityState();
  const { markRead } = useNotifications();
  const { marks, update } = useChatMarks();
  const team = useTeamUpdates(agentId, profile, sessions);
  type Row = { expert: Expert; session: ChatSession; key: string };
  const rows: Row[] = useMemo(() => teamProposals(team.spaces, marks).slice(0, MAX_CARDS), [team.spaces, marks]);
  const statusOf = (r: Row) => conversationStatus(activity, r.key);
  const here = (e: Expert) => e.agentId === agentId && e.profileId === profile;
  // A proposal opens in its own Expert's space: here, the rail's; another's, its chat on that conversation.
  const goTo = (r: Row) => {
    if (here(r.expert)) selectSession(r.session.session_id);
    else router.push(`${agentTabPath(r.expert.agentId, "chat", r.expert.profileId)}?session=${encodeURIComponent(r.session.session_id)}`);
  };

  // Each card's text, read one after the other (the rail already lists them; only the words are missing).
  const [, setRead] = useState(0);
  const ids = rows.map((r) => r.key).join(",");
  useEffect(() => {
    let off = false;
    const wanted = rows.map((r) => ({ agentId: r.expert.agentId, profile: r.expert.profileId, sid: r.session.session_id }));
    void (async () => {
      for (const { agentId, profile, sid } of wanted) {
        if (off) return;
        if (texts.has(`${agentId}|${sid}`)) continue;
        try {
          const text = await passText(agentId, profile, sid);
          texts.set(`${agentId}|${sid}`, cleanReply(text));
        } catch {
          // Not kept: the next opening reads it again.
          continue;
        }
        if (!off) setRead((n) => n + 1);
      }
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  // Opening Updates reads what is new, as a conversation does; the cards keep their « new » look for this visit.
  const fresh = useRef<Set<string> | null>(null);
  if (fresh.current === null && rows.length) fresh.current = new Set(rows.filter((r) => statusOf(r) === "unread").map((r) => r.key));
  useEffect(() => {
    const keys = rows.filter((r) => statusOf(r) === "unread").map((r) => r.key);
    if (!keys.length) return;
    const t = setTimeout(() => markRead(keys), 1_200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const dug = new Set(marks.dug ?? []);
  const later = new Set(marks.later ?? []);
  // The projects of the proposing Expert's space: a proposal is filed there.
  const projectOf = (r: Row, text: string): ChatProject | null => {
    const projects = projectsOf(marks, expertKey(r.expert.agentId, r.expert.profileId));
    const placed = marks.inProject?.[r.key];
    return (placed && projects.find((p) => p.id === placed)) || projectNamed(proposalLabel(r.session), text, projects);
  };
  // One card per fact of a pass (`---` between them), one per proposal otherwise; a fact has its own key for
  // « Plus tard » and « Oui, vas-y », its conversation stays the pass's.
  type Item = { r: Row; s: ChatSession; index: number; key: string; title: string; text: string | undefined };
  const items: Item[] = rows.flatMap((r) => {
    const s = r.session;
    const text = texts.get(`${r.expert.agentId}|${s.session_id}`);
    const facts = text === undefined ? [] : updateFacts(text);
    if (facts.length < 2) return [{ r, s, index: -1, key: r.key, title: proposalLabel(s), text }];
    return facts.map((f, i) => ({ r, s, index: i, key: factKey(r.key, i), title: f.title, text: f.text }));
  });
  // Taken up with the proposing Expert's key, then opened in its space.
  const take = (it: Item, project: ChatProject | null) =>
    update((m) => {
      const next = dig(m, it.r.key, project?.id);
      return it.index < 0 ? next : dig(next, it.key);
    });
  const open = (it: Item, project: ChatProject | null, reply?: string) => {
    take(it, project);
    if (reply) queued.set(it.s.session_id, reply);
    goTo(it.r);
  };
  // In the team's Updates, a card that names another Expert is dug with Djénéba (Leslie, 14/12): a new conversation
  // here, opened by who proposed what, filed in her project of the same name. Her own cards open as before.
  const host = team.team ? updatesHost(experts) : null;
  const digsHere = (it: Item) => !!host && !here(it.r.expert) && here(host) && digHome(`${it.title}\n${it.text ?? ""}`, it.r.expert, experts, host) === "host";
  const digWithHost = (it: Item, project: ChatProject | null) => {
    take(it, project);
    const mine = project ? projectsOf(marks, expertKey(agentId, profile ?? "")).find((p) => fold(p.name) === fold(project.name)) : undefined;
    queuedNew = { text: digMessage(it.r.expert.displayName, it.title, it.text ?? ""), projectId: mine?.id ?? null };
    startNewChat();
  };

  const shown = items.filter((it) => !later.has(it.key));
  const aside = items.filter((it) => later.has(it.key));
  const days: { label: string; items: Item[] }[] = [];
  for (const it of shown) {
    const label = dayLabel(toMs(it.s.last_active));
    const last = days[days.length - 1];
    if (last?.label === label) last.items.push(it);
    else days.push({ label, items: [it] });
  }

  if (!rows.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-ink-3">
        <span className="grid size-11 place-items-center rounded-[13px] bg-tint text-brand-ink">
          <Sparkles className="size-5" />
        </span>
        <p className="text-[14px]">Rien de nouveau pour l’instant.</p>
      </div>
    );

  const card = (it: Item) => {
    const { s, text, title } = it;
    const project = projectOf(it.r, text ?? "");
    const taken = dug.has(it.key);
    const many = it.index >= 0;
    const withHost = digsHere(it);
    // The work already done shows itself (Leslie, 10/12 : « le livrable quasi prêt, que ça soit plus visuel ») : its first page, then Télécharger.
    const docs = text ? turnDocs(text, []) : [];
    const summary = text === undefined ? null : frenchSpacing(many ? factBody(text, title) : updateSummary(text));
    const when = new Date(toMs(s.last_active)).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    return (
      <article
        key={it.key}
        data-update={many ? `${s.session_id}#${it.index}` : s.session_id}
        className={cn(
          "rounded-2xl border bg-surface px-4 py-3.5 sm:px-5",
          taken ? "border-line bg-soft/60" : fresh.current?.has(it.r.key) ? "border-brand/40 shadow-[0_1px_6px_rgba(20,10,60,0.06)]" : "border-line"
        )}
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
          {team.team && (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-ink" data-update-expert={it.r.expert.profileId}>
              <ExpertAvatar expert={{ ...it.r.expert, gateway: null }} size="xs" />
              <span className="truncate">{firstName(it.r.expert.displayName)}</span>
            </span>
          )}
          <span className="tabular-nums">{when}</span>
          {project && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-soft py-0.5 pl-1 pr-2.5 text-[12px] font-semibold text-ink-2">
              <span className="grid size-4 place-items-center rounded-[5px] text-white" style={{ background: project.color }} aria-hidden>
                <Folder className="size-2.5" />
              </span>
              {project.name}
            </span>
          )}
        </div>
        <h3 className="text-[15px] font-bold leading-snug text-ink">{frenchSpacing(title)}</h3>
        {summary === null ? (
          <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-soft" aria-hidden />
        ) : (
          summary && (() => {
            const { fact, avis } = splitAvis(summary);
            return (
              <>
                {fact && <p className="mt-1 text-[14.5px] leading-relaxed text-ink-2">{fact}</p>}
                {avis && (
                  <p className="mt-2 rounded-[10px] bg-soft px-3 py-2 text-[14px] leading-relaxed text-ink-2">
                    <span className="font-semibold text-ink">Mon avis :</span> {avis}
                  </p>
                )}
              </>
            );
          })()
        )}
        {docs.length > 0 && <DocumentCards agentId={it.r.expert.agentId} docs={docs} />}
        {taken ? (
          <button
            type="button"
            onClick={() => goTo(it.r)}
            className="mt-3 flex w-full items-center gap-2 rounded-[10px] bg-soft px-3 py-2 text-left text-[13.5px] text-ink-2 hover:bg-soft-2"
          >
            <CornerDownRight className="size-4 shrink-0 text-brand-ink" aria-hidden />
            Suite dans <span className="min-w-0 truncate font-semibold text-brand-ink">{title}</span>
            <ArrowUpRight className="size-4 shrink-0 text-brand-ink" aria-hidden />
          </button>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => open(it, project, many ? `Oui, vas-y pour : « ${title} »` : "Oui, vas-y.")} className="inline-flex min-h-9 items-center rounded-full bg-brand px-4 text-[13.5px] font-semibold text-on-brand hover:bg-brand/90">
              Oui, vas-y
            </button>
            <button
              type="button"
              data-dig={withHost ? "host" : "proposer"}
              onClick={() => (withHost ? digWithHost(it, project) : open(it, project, many ? `Creusons ce point : « ${title} »` : undefined))}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-4 text-[13.5px] font-semibold text-ink hover:bg-soft"
            >
              <CornerDownRight className="size-4" aria-hidden /> {withHost && host ? `Creuser avec ${firstName(host.displayName)}` : "Creuser"}
            </button>
            <button
              type="button"
              onClick={() => {
                update((m) => setLater(m, it.key, true));
                markRead([it.r.key]);
              }}
              className="inline-flex min-h-9 items-center rounded-full px-3 text-[13.5px] font-semibold text-ink-3 hover:bg-soft hover:text-ink"
            >
              Plus tard
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-5 sm:px-6">
      {days.map((d) => (
        <section key={d.label} className="flex flex-col gap-3">
          <p className="flex items-center gap-3 text-[12px] text-ink-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{d.label}</p>
          {d.items.map(card)}
        </section>
      ))}
      {aside.length > 0 && (
        <section className="mt-2 flex flex-col gap-1.5">
          <p className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            <Clock className="size-3.5" aria-hidden /> Pour plus tard
          </p>
          {aside.map((it) => (
            <div key={it.key} className="flex min-h-10 items-center gap-2 rounded-[10px] px-2.5 text-[13.5px] text-ink-2 hover:bg-soft">
              <span className="min-w-0 flex-1 truncate">{frenchSpacing(it.title)}</span>
              <button type="button" onClick={() => update((m) => setLater(m, it.key, false))} className="shrink-0 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-brand-ink hover:bg-soft-2">
                Reprendre
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
