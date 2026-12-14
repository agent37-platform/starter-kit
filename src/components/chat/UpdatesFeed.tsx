"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Clock, CornerDownRight, Folder, Sparkles } from "lucide-react";
import { useConversationStatus } from "@/components/activity/hooks";
import { useNotifications } from "@/components/activity/ActivityProvider";
import { useChatMarks } from "@/components/conversations/useChatMarks";
import { convKey, expertKey, toMs } from "@/lib/activity";
import { projectsOf, type ChatProject } from "@/lib/chat-marks";
import { cleanReply } from "@/lib/chat-errors";
import { isProposal, proposalLabel } from "@/lib/proposals";
import { DocumentCards } from "@/components/chat/DocumentCards";
import { turnDocs } from "@/lib/drive-links";
import { dayLabel, dig, factBody, factKey, projectNamed, setLater, splitAvis, updateFacts, updateSummary } from "@/lib/updates";
import { cn } from "@/lib/utils";
import { frenchSpacing } from "@/lib/voice";
import { useChatContext } from "./ChatProvider";
import { passText } from "./thread-peek";
import type { ChatSession } from "./types";

// « Updates »: the Expert's proposals as cards, newest first, by day. « Oui, vas-y » and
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

export function UpdatesFeed() {
  const { agentId, profile, sessions, selectSession } = useChatContext();
  const statusOf = useConversationStatus(agentId, profile);
  const { markRead } = useNotifications();
  const { marks, update } = useChatMarks();
  const keyOf = (s: ChatSession) => convKey(agentId, profile, s.session_id);
  const projects = projectsOf(marks, expertKey(agentId, profile));
  const rows = useMemo(() => {
    const archived = new Set(marks.archived);
    return sessions
      .filter((s) => isProposal(s) && !archived.has(convKey(agentId, profile, s.session_id)))
      .sort((a, b) => toMs(b.last_active) - toMs(a.last_active))
      .slice(0, MAX_CARDS);
  }, [sessions, marks.archived, agentId, profile]);

  // Each card's text, read one after the other (the rail already lists them; only the words are missing).
  const [, setRead] = useState(0);
  const ids = rows.map((s) => s.session_id).join(",");
  useEffect(() => {
    let off = false;
    void (async () => {
      for (const sid of ids.split(",").filter(Boolean)) {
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
  }, [ids, agentId, profile]);

  // Opening Updates reads what is new, as a conversation does; the cards keep their « new » look for this visit.
  const fresh = useRef<Set<string> | null>(null);
  if (fresh.current === null && rows.length) fresh.current = new Set(rows.filter((s) => statusOf(s.session_id) === "unread").map((s) => s.session_id));
  useEffect(() => {
    const keys = rows.filter((s) => statusOf(s.session_id) === "unread").map(keyOf);
    if (!keys.length) return;
    const t = setTimeout(() => markRead(keys), 1_200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const dug = new Set(marks.dug ?? []);
  const later = new Set(marks.later ?? []);
  const projectOf = (s: ChatSession, text: string): ChatProject | null => {
    const placed = marks.inProject?.[keyOf(s)];
    return (placed && projects.find((p) => p.id === placed)) || projectNamed(proposalLabel(s), text, projects);
  };
  // One card per fact of a pass (`---` between them), one per proposal otherwise; a fact has its own key for
  // « Plus tard » and « Oui, vas-y », its conversation stays the pass's.
  type Item = { s: ChatSession; index: number; key: string; title: string; text: string | undefined };
  const items: Item[] = rows.flatMap((s) => {
    const text = texts.get(`${agentId}|${s.session_id}`);
    const facts = text === undefined ? [] : updateFacts(text);
    if (facts.length < 2) return [{ s, index: -1, key: keyOf(s), title: proposalLabel(s), text }];
    return facts.map((f, i) => ({ s, index: i, key: factKey(keyOf(s), i), title: f.title, text: f.text }));
  });
  const open = (it: Item, project: ChatProject | null, reply?: string) => {
    update((m) => {
      const next = dig(m, keyOf(it.s), project?.id);
      return it.index < 0 ? next : dig(next, it.key);
    });
    if (reply) queued.set(it.s.session_id, reply);
    selectSession(it.s.session_id);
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
    const project = projectOf(s, text ?? "");
    const taken = dug.has(it.key);
    const many = it.index >= 0;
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
          taken ? "border-line bg-soft/60" : fresh.current?.has(s.session_id) ? "border-brand/40 shadow-[0_1px_6px_rgba(20,10,60,0.06)]" : "border-line"
        )}
      >
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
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
        {docs.length > 0 && <DocumentCards agentId={agentId} docs={docs} />}
        {taken ? (
          <button
            type="button"
            onClick={() => selectSession(s.session_id)}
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
            <button type="button" onClick={() => open(it, project, many ? `Creusons ce point : « ${title} »` : undefined)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-4 text-[13.5px] font-semibold text-ink hover:bg-soft">
              <CornerDownRight className="size-4" aria-hidden /> Creuser
            </button>
            <button
              type="button"
              onClick={() => {
                update((m) => setLater(m, it.key, true));
                markRead([keyOf(s)]);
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
