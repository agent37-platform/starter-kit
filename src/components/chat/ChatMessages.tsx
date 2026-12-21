"use client";

import { namesNote } from "@/lib/expert-renames";
import { forTheMember } from "@/lib/narration";
import { useSafeDashboard } from "@/components/experts/DashboardProvider";
import { EXPERT_DASHBOARD } from "@/lib/features";

import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, ClipboardCheck, Clock, Copy, CornerDownLeft, FileText, Image as ImageIcon, Loader2, PhoneCall, Sparkles } from "lucide-react";
import { turnDocs, type DriveFile, type TurnDoc } from "@/lib/drive-links";
import { kanbanNotice, kanbanTask, kanbanWork } from "@/lib/kanban-notice";
import { TaskCard } from "./TaskCard";
import { TaskStates } from "./TaskStates";
import { autoRequest } from "@/lib/auto-request";
import { isRoutineRun, isSilentRun, routinePlainText, SILENT_RUN_LABEL, withoutSilentMarker } from "@/lib/routines";
import { isCallFollowUp, isCallTranscript } from "@/lib/voice";
import { callEcho } from "@/lib/call-conversation";
import { isResumeSeed } from "@/lib/conversation-resume";
import { dayLines, messageTime } from "@/lib/message-times";
import { isHiddenReply } from "@/lib/hidden-reply";
import { cn } from "@/lib/utils";
import { copyLater } from "@/lib/clipboard";
import { toast } from "sonner";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { UpdateSpinner, useDeployPhase } from "@/components/app/DeployStatus";
import type { Expert } from "@/lib/types";
import { useChatContext } from "./ChatProvider";
import { DocumentCards, useDriveListing } from "./DocumentCards";
import { CallCard } from "./CallCard";
import { ListenReply } from "./ListenReply";
import { GoogleDocCards } from "./GoogleDocs";
import { googleDocs, usedGoogleDocs, withoutGoogleActions, type GoogleDoc } from "@/lib/google-docs";
import { Markdown } from "./Markdown";
import { ReplyWithCards } from "./ChatCards";
import { FilePreview, ReducedImage } from "@/components/files/FilePreview";
import { contentUrl, thumbUrl, type FileEntry } from "@/components/files/types";
import { cleanReply } from "@/lib/chat-errors";
import { mediaTags } from "@/lib/media-tags";
import { LiveWait, StepsList, TurnStatusLine } from "./ChatSteps";
import { ReplyChoices } from "./ReplyActions";
import { NextAction } from "./NextAction";
import { citedPerson, isSendRequest } from "@/lib/next-action";
import { ApprovalCard } from "./ApprovalCard";
import { groupApprovals, type ApprovalChoice } from "@/lib/approval";
import { PendingSendCard } from "./PendingSendCard";
import { replacedBySend, type PendingSend, type SendChoice } from "@/lib/pending-sends";
import type { PendingSends } from "./usePendingSends";
import { replyParts } from "@/lib/reply-parts";
import { hasCards } from "@/lib/chat-cards";
import type { ChatMessage, MessageAttachment } from "./types";
import { commandText } from "@/lib/session-title";
import { isDialogSend, sentFileLine } from "@/lib/send-accounts";

const PAGE = 80;

// Files that rode along with a user turn, above the message bubble: a picture as itself, a reduced copy
// that opens full size (as in Livrables, Leslie 27/10); any other file as a compact chip. Without an
// instance to read from (Yélé's bubble), every file stays a chip.
export function MessageAttachments({ attachments, agentId }: { attachments: MessageAttachment[]; agentId?: string }) {
  const [open, setOpen] = useState<FileEntry | null>(null);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const pictures = agentId ? attachments.filter((a) => a.isImage && !broken.has(a.path)) : [];
  const chips = attachments.filter((a) => !pictures.includes(a));
  return (
    <>
      {pictures.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {pictures.map((a, k) => (
            <button
              key={`${a.path}-${k}`}
              type="button"
              title={a.name}
              aria-label={`Ouvrir ${a.name}`}
              onClick={() => setOpen({ name: a.name, path: a.path, type: "file", size: null, modified: 0, hidden: false })}
              className="block h-40 max-w-[15rem] overflow-hidden rounded-2xl border border-line bg-soft transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
            >
              <ReducedImage
                thumb={thumbUrl(agentId!, a.path, 480)}
                original={contentUrl(agentId!, a.path, "inline")}
                alt={a.name}
                onFail={() => setBroken((b) => new Set(b).add(a.path))}
                className="h-full w-auto max-w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
      {chips.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {chips.map((a, k) => (
            <span
              key={`${a.path}-${k}`}
              title={a.name}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink"
            >
              {a.isImage ? (
                <ImageIcon className="h-3.5 w-3.5 shrink-0 text-ink-3" />
              ) : (
                <FileText className="h-3.5 w-3.5 shrink-0 text-ink-3" />
              )}
              <span className="max-w-[12rem] truncate">{a.name}</span>
            </span>
          ))}
        </div>
      )}
      {agentId && <FilePreview agentId={agentId} entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// The expert's reasoning, folded by default (it often comes in English, from the model itself):
// the label says it is thinking, the text opens on demand.
function ThinkingBlock({ content, live }: { content: string; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (!content) return null;
  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 py-1 text-xs text-ink-3 transition-colors hover:text-ink"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span>{live ? "Réflexion en cours…" : "Réflexion"}</span>
        {live && <Loader2 className="h-3 w-3 animate-spin" />}
      </button>
      {open && (
        <div className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-line pl-3 text-xs leading-relaxed text-ink-3">
          {content}
        </div>
      )}
    </div>
  );
}

// A proposal (a routine's run) opens with its instructions, sent by the scheduler, not by the member: the routine's
// name and what it asks in plain words, never its commands nor its files (Leslie, 28/10).
function RoutineBrief({ content }: { content: string; name?: string | null }) {
  // Shown as written (« Relance Kouassi » may be a client), with the Expert's new name said under it.
  const text = routinePlainText(content);
  const note = namesNote(text);
  return (
    <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
        {/* Once the engine names the run after its answer (S3), `name` is that subject, already the header's title. */}
        <Sparkles className="h-4 w-4 shrink-0 text-brand-ink" /> Routine
      </p>
      {text && <p className="mt-1 pl-6 text-[13.5px] leading-relaxed text-ink-2">{text}</p>}
      {note && <p className="mt-1 pl-6 text-xs text-ink-3">{note}</p>}
    </div>
  );
}

// Every message but the live reply, the same array while only the live reply changes: what is derived
// from the finished replies (documents, Google files) is not read again on every delta.
function useSettled(messages: ChatMessage[], liveIndex: number): ChatMessage[] {
  const ref = useRef<ChatMessage[]>([]);
  const next = liveIndex < 0 ? messages : messages.filter((_, i) => i !== liveIndex);
  const prev = ref.current;
  if (prev.length !== next.length || next.some((m, i) => m !== prev[i])) ref.current = next;
  return ref.current;
}

// `face` is the expert whose replies these are: its portrait sits beside each one. Null on the
// instance's default home, which has no persona.
export function ChatMessages({
  messages,
  isStreaming,
  face = null,
  driveFolder = null,
  onShowEarlier,
  onUnqueue,
  onDocs,
  onGoogle,
  routine = null,
  pronoun = null,
  onReply,
  onApproval,
  onModifyApproval,
  sends,
}: {
  messages: ChatMessage[];
  isStreaming: boolean;
  /** The sends parked in this conversation: their cards close the thread, and replace the expired card of the turn. */
  sends?: PendingSends;
  face?: Pick<Expert, "displayName" | "photoUrl" | "gateway"> | null;
  /** The expert's folder in the drive: the files written there during a turn get a card. */
  driveFolder?: string | null;
  /** Called before earlier messages are added above, so the view keeps its place. */
  onShowEarlier?: () => void;
  /** Takes back a message still waiting for the reply in progress: it has not been sent. */
  onUnqueue?: (id: string) => void;
  /** Every document of the finished replies, each once: the chat's « Livrables » button lists them. */
  onDocs?: (docs: TurnDoc[]) => void;
  /** The Google documents of the finished replies, each once, the last one used first, with when. */
  onGoogle?: (docs: (GoogleDoc & { usedAt: number | null })[]) => void;
  /** The routine this conversation is a run of, by name. */
  routine?: string | null;
  /** The expert's « elle » or « il »: a command the app sent reads as its button (« Ce qu'elle sait »). */
  pronoun?: "elle" | "il" | null;
  /** Sends a message for the member: a choice clicked. */
  onReply?: (text: string) => void;
  /** Answers an approval card of a live reply. */
  onApproval?: (messageId: string, requestId: string, choice: ApprovalChoice) => void;
  /** « Modifier » on an approval card: refused, and the composer opened to say what to change. */
  onModifyApproval?: (messageId: string, requestId: string) => void;
}) {
  // The instance whose drive the paths in a reply point into (they become download links).
  const { agentId, profile } = useChatContext();
  const updating = useDeployPhase() === "maintenance";
  // The reply being written: the last assistant bubble, even with queued messages below it.
  // A routine's run: its [SILENT] answer reads as "nothing to report".
  const routineThread = messages.some((m) => m.role === "user" && isRoutineRun(m.content));
  const liveIndex = isStreaming ? messages.findLastIndex((m) => m.role === "assistant") : -1;
  // The drive is listed once for all finished replies (from the oldest, to the minute), again after each turn:
  // it gives the cards their size and date, and tells a made-up path from a real one.
  const settled = useSettled(messages, liveIndex);
  const oldest = useMemo(
    () => settled.reduce<number | null>((min, m) => (m.role === "assistant" && m.at != null && (min == null || m.at < min) ? m.at : min), null),
    [settled]
  );
  // A long conversation (the full history, compressions included) opens on its last messages.
  const [shown, setShown] = useState(PAGE);
  const start = Math.max(0, messages.length - shown);
  const since = oldest == null ? null : Math.floor((oldest - 60_000) / 60_000) * 60_000;
  const listing = useDriveListing(agentId, isStreaming ? null : driveFolder, since, String(messages.length));
  const allDocs = useMemo(() => {
    const seen = new Map<string, TurnDoc>();
    settled.forEach((m) => {
      if (m.role !== "assistant" || !m.content) return;
      for (const d of turnDocs(cleanReply(m.content), listing, m.files ?? [], mediaTags(m.content).paths)) seen.set(d.path, d);
    });
    return [...seen.values()];
  }, [settled, listing]);
  useEffect(() => onDocs?.(allDocs), [allDocs, onDocs]);
  const allGoogle = useMemo(
    () => usedGoogleDocs(settled.flatMap((m) => (m.role === "assistant" && m.content ? [{ text: cleanReply(m.content), at: m.at ?? null }] : []))),
    [settled]
  );
  useEffect(() => onGoogle?.(allGoogle), [allGoogle, onGoogle]);
  // Stable across the parent's renders, so the memoized rows stay put while a reply streams.
  const stableFace = useMemo(() => face, [face?.displayName, face?.photoUrl, face?.gateway]); // eslint-disable-line react-hooks/exhaustive-deps
  const handlers = useRef({ onReply, onUnqueue, onApproval, onModifyApproval });
  handlers.current = { onReply, onUnqueue, onApproval, onModifyApproval };
  const approve = useCallback((id: string, rid: string, c: ApprovalChoice) => handlers.current.onApproval?.(id, rid, c), []);
  const modify = useCallback((id: string, rid: string) => handlers.current.onModifyApproval?.(id, rid), []);
  const reply = useCallback((text: string) => handlers.current.onReply?.(text), []);
  const sendsRef = useRef(sends);
  sendsRef.current = sends;
  const answerSend = useCallback((s: PendingSend, c: SendChoice) => sendsRef.current?.answer(s, c), []);
  const recheckSends = useCallback(() => sendsRef.current?.recheck(), []);
  const unqueue = useCallback((id: string) => handlers.current.onUnqueue?.(id), []);
      const dashboard = useSafeDashboard();

  const handleContainerClick = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest("a");
    if (!target) return;
    const href = target.getAttribute("href") || "";
    const text = (target.textContent || "").toLowerCase();
    const isDashboardLink =
      (href.startsWith("https://mstudio-frames.onrender.com/share/frame/") ||
       href.startsWith("https://yelema-dashboards.onrender.com/share/frame/") ||
       href.startsWith("/modeles/")) &&
      (text.includes("ouvrir le tableau de bord") ||
       text.includes("tableau de bord") ||
       text.includes("ouvrir") ||
       href.includes("/modeles/"));

    if (EXPERT_DASHBOARD && isDashboardLink) {
      e.preventDefault();
      e.stopPropagation();
      dashboard?.openDashboard(href);
      void dashboard?.refresh();
    }
  };

  // A call's conversation (Leslie, 01/12): the expert's old « Sujet, Résumé, Transcription » reply feeds the
  // card and is not repeated under it; the card's files run up to the conversation's last reply.
  const call = useMemo(() => {
    const t = messages.findIndex((x) => x.role === "user" && isCallTranscript(x.content));
    if (t < 0) return null;
    const e = messages.findIndex((x, k) => k > t && x.role === "assistant" && !!x.content);
    const echo = e >= 0 ? callEcho(messages[e].content) : null;
    const lastAt = messages.findLast((x) => x.role === "assistant" && x.at != null)?.at ?? null;
    return { echoId: echo ? messages[e].id : null, echo, lastAt };
  }, [messages]);

  // A line for each new day, then each message's time under it.
  // A hidden message (the call's echo, a silent reply) gets no line: it would stand alone.
  const days = useMemo(
    () =>
      dayLines(
        messages.slice(start).map((x, j) => (x.id === call?.echoId || isHiddenReply(x, start + j === liveIndex, routineThread) ? null : x.at)),
        Date.now(),
        LOCAL_TZ
      ),
    [messages, start, call?.echoId, liveIndex, routineThread]
  );

  return (
    <TaskStates agentId={agentId} messages={settled}>
    <div onClick={handleContainerClick} className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6">
      {start > 0 && (
        <div className="flex justify-center">
          <button type="button" onClick={() => {
              onShowEarlier?.();
              setShown((n) => n + PAGE);
            }} className="rounded-full border border-line px-3 py-1 text-xs text-ink-3 hover:bg-surface">
            Afficher les messages précédents ({start})
          </button>
        </div>
      )}
      {messages.slice(start).map((m, j) => {
        const i = start + j;
        const live = i === liveIndex;
        if (call?.echoId === m.id) return null;
        const day = days[j];
        return (
          <Fragment key={m.id}>
          {day && (
            <p className="flex items-center gap-3 text-center text-xs font-medium text-ink-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line" suppressHydrationWarning>
              {day}
            </p>
          )}
          <MessageRow
            m={m}
            live={live}
            last={i === messages.length - 1}
            // When the member asked: read for the live reply only (its wait line).
            since={live ? messages.slice(0, i).findLast((x) => x.role === "user")?.at : undefined}
            // The member's request this reply answers: the last reply's offer to send reads it.
            request={i === messages.length - 1 ? messages.slice(0, i).findLast((x) => x.role === "user")?.content ?? null : null}
            // What the member wrote after a reply with a choice card: the card reads as answered (lib/chat-cards).
            next={m.role === "assistant" && hasCards(m.content) ? (messages.slice(i + 1).find((x) => x.role === "user")?.content ?? null) : null}
            isStreaming={isStreaming}
            routineThread={routineThread}
            updating={updating}
            face={stableFace}
            agentId={agentId}
            profile={profile}
            listing={listing}
            // The first transcript of a call opens its conversation as the call's card.
            first={isCallTranscript(m.content) && !messages.slice(0, i).some((x) => x.role === "user" && isCallTranscript(x.content))}
            driveFolder={driveFolder}
            callEcho={call?.echo ?? null}
            callLastAt={call?.lastAt ?? null}
            routine={routine}
            pronoun={pronoun}
            onReply={onReply ? reply : undefined}
            onUnqueue={onUnqueue ? unqueue : undefined}
            onApproval={onApproval ? approve : undefined}
            onModifyApproval={onModifyApproval ? modify : undefined}
            parked={sends?.known}
          />
          </Fragment>
        );
      })}
      {sends && sends.cards.length > 0 && (
        <div className="flex items-start gap-3">
          {stableFace && <ExpertAvatar expert={stableFace} size="xs" className="mt-0.5" />}
          <div className="min-w-0 max-w-full flex-1">
            {sends.cards.map((c) => (
              <PendingSendCard key={c.send.id} send={c.send} local={c.local} agentId={agentId} onAnswer={answerSend} onRecheck={recheckSends} />
            ))}
          </div>
        </div>
      )}
    </div>
    </TaskStates>
  );
}

// One message. Memoized: while a reply streams only its own row renders again.
const MessageRow = memo(function MessageRow({
  m,
  live,
  last,
  since,
  request = null,
  next = null,
  isStreaming,
  routineThread,
  updating,
  face,
  agentId,
  profile,
  listing,
  first = false,
  driveFolder = null,
  callEcho: echo = null,
  callLastAt = null,
  routine,
  pronoun,
  onReply,
  onUnqueue,
  onApproval,
  onModifyApproval,
  parked,
}: {
  m: ChatMessage;
  live: boolean;
  last: boolean;
  since: number | undefined;
  request?: string | null;
  next?: string | null;
  isStreaming: boolean;
  routineThread: boolean;
  updating: boolean;
  face: Pick<Expert, "displayName" | "photoUrl" | "gateway"> | null;
  agentId: string;
  profile: string | null;
  listing: DriveFile[];
  first?: boolean;
  driveFolder?: string | null;
  callEcho?: { subject: string | null; summary: string[] } | null;
  callLastAt?: number | null;
  routine: string | null;
  pronoun: "elle" | "il" | null;
  onReply?: (text: string) => void;
  onUnqueue?: (id: string) => void;
  onApproval?: (messageId: string, requestId: string, choice: ApprovalChoice) => void;
  onModifyApproval?: (messageId: string, requestId: string) => void;
  /** The conversation's parked sends: an expired card of the turn one of them replaces is not shown. */
  parked?: readonly PendingSend[];
}) {
    // The call's conversation opens on its transcript: the call, its summary and its files instead
    // (Leslie, 20/11). A later part of the same transcript stays one quiet line.
    if (m.role === "user" && isCallTranscript(m.content)) {
      return first ? (
        <CallCard content={m.content} at={m.at ?? null} driveFolder={driveFolder} face={face} echo={echo} lastAt={callLastAt} />
      ) : (
        <p className="flex items-center justify-center gap-2 text-xs text-ink-3">
          <PhoneCall className="h-3.5 w-3.5" /> Suite de la transcription de l’appel transmise à l’Expert
        </p>
      );
    }
    if (m.role === "user" && isCallFollowUp(m.content)) {
      return (
        <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-3">
          <ClipboardCheck className="h-3.5 w-3.5 shrink-0" /> Demandes de l’appel : l’Expert s’en occupe
        </p>
      );
    }
    const auto = m.role === "user" ? autoRequest(m.content) : null;
    if (auto) {
      return (
        <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-3">
          <FileText className="h-3.5 w-3.5 shrink-0" /> {auto.label}
        </p>
      );
    }
    if (m.role === "user" && kanbanWork(m.content)) {
      return (
        <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-3">
          <ClipboardCheck className="h-3.5 w-3.5 shrink-0" /> Tâche de fond confiée : l’Expert y travaille seul
        </p>
      );
    }
    const notice = m.role === "user" ? kanbanNotice(m.content) : null;
    if (notice) {
      return <TaskCard taskId={notice.taskId} title={notice.title} who={notice.who} state={notice.state} detail={notice.result} />;
    }
    // A task sheet pasted as a message (« # Kanban task … Status: running, Workspace: … »): the task card.
    const sheet = kanbanTask(m.content ?? "");
    if (m.role === "user" && sheet) {
      return <TaskCard taskId={sheet.taskId} title={sheet.title} who={sheet.who} state={sheet.state} detail={sheet.detail} />;
    }
    if (m.role === "system") {
      return (
        <p className="flex items-center gap-3 text-center text-xs text-ink-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          {m.content}
        </p>
      );
    }
    if (m.role === "user" && isResumeSeed(m.content)) {
      return (
        <p className="flex items-center justify-center gap-2 text-center text-xs text-ink-3">
          <CornerDownLeft className="h-3.5 w-3.5 shrink-0" /> Conversation partagée reprise ici : l’Expert en a le contexte
        </p>
      );
    }
    if (m.role === "user" && isRoutineRun(m.content)) {
      return <RoutineBrief content={m.content} name={routine} />;
    }
    if (m.role === "user") {
      const attachments = m.attachments ?? [];
      return (
        <div className="flex justify-end">
          <div className="flex min-w-0 max-w-[min(85%,70ch)] flex-col items-end gap-1.5">
            {attachments.length > 0 && <MessageAttachments attachments={attachments} agentId={agentId} />}
            {m.content && (
              <div className={cn("max-w-full whitespace-pre-wrap rounded-[18px] rounded-br-md bg-brand [overflow-wrap:anywhere] px-4 py-2.5 text-[15px] text-on-brand", m.queued && "opacity-60", m.steered && !m.queued && "bg-brand/80")}>
                {isDialogSend(m.content) ? <SentFiles text={m.content} agentId={agentId} /> : commandText(m.content, pronoun)}
              </div>
            )}
            {m.queued && (
              // « En attente » alone read like a stuck message (Leslie, 16/11: « je comprends pas cette queue »):
              // it says when it will be read, and the button says it cancels it.
              <span className="flex items-center gap-2 text-xs text-ink-3">
                <Clock className="h-3 w-3" />
                {pronoun === "elle" ? "Elle le lira" : pronoun === "il" ? "Il le lira" : "Lu"} après sa réponse en cours
                {onUnqueue && (
                  <button type="button" onClick={() => onUnqueue(m.id)} className="-my-2 inline-flex min-h-8 items-center rounded-lg px-1.5 font-semibold text-ink-2 hover:bg-soft hover:text-ink">
                    Annuler
                  </button>
                )}
              </span>
            )}
            {m.steered && !m.queued && (
              <span className="flex items-center gap-1 text-xs text-ink-3">
                <CornerDownLeft className="h-3 w-3" /> Ajouté pendant la réponse, pris en compte dans celle-ci
              </span>
            )}
            {m.at != null && !m.queued && <MessageTime at={m.at} />}
          </div>
        </div>
      );
    }

    const tools = m.tools ?? [];
    if (isHiddenReply(m, live, routineThread)) return null;
    const content = routineThread ? m.content : withoutSilentMarker(m.content ?? "");
    // While a tool runs, one live step line; what the expert has written so far stays above it, and the reply
    // it writes once its tools are done shows as it comes (Leslie, 23/11: the reply seemed to vanish mid-turn).
    const toolRunning = tools.some((t) => t.status === "running");
    const working = live && tools.length > 0 && (toolRunning || !content);
    // Only the latest line, changed in place (Leslie, 20/12 : « Je cherche sur le web… Je rédige le document… »
    // piled up by the dozen on a long turn, « pas ouf »). The earlier ones said nothing the member still needs.
    const said = live ? forTheMember(m.said ?? []).slice(-1) : [];
    const showDots = live && !working && !content && !m.thinking;
    const waitShown = working || (showDots && !updating);
    // Only the conversation's last reply can still be answered in a click; an older question reads as written.
    const finished = !live && content ? replyParts(withoutGoogleActions(cleanReply(content))) : null;
    const answerable = finished && onReply && !isStreaming && !routineThread && last && finished.choices.length > 0;
    const docs = !live && content ? turnDocs(cleanReply(content), listing, m.files ?? [], mediaTags(content).paths) : [];
    // The last reply that delivered a document, not already ending on a question, nor answering a sending.
    const offerSend = !!onReply && last && !isStreaming && !routineThread && !answerable && docs.length > 0 && !isSendRequest(request ?? "");

    return (
      <div className="flex items-start gap-3">
        {face && <ExpertAvatar expert={face} size="xs" className="mt-0.5" />}
        <div className="min-w-0 max-w-full flex-1 text-[15px] text-ink">
          {m.thinking && <ThinkingBlock content={m.thinking} live={live && !content} />}
          {said.length > 0 && <Markdown content={cleanReply(said.join("\n\n"))} agentId={agentId} profileId={profile} />}
          {waitShown && <LiveWait tools={tools} name={face?.displayName ?? null} since={since} compacting={m.compacting} status={m.status?.message} />}
          {onApproval && onModifyApproval && groupApprovals(m.approvals?.filter((a) => !parked || !replacedBySend(a, parked, Date.now()))).map(({ lead: a, ids }) => (
            <ApprovalCard
              key={a.requestId}
              approval={a}
              agentId={agentId}
              onAnswer={(c) => (ids.length ? ids : [a.requestId]).forEach((rid) => onApproval(m.id, rid, c))}
              onModify={() => (ids.length ? ids : [a.requestId]).forEach((rid) => onModifyApproval(m.id, rid))}
              onRetry={request && onReply ? () => onReply(request) : undefined}
            />
          ))}
          {!live && tools.length > 0 && <StepsList tools={tools} />}
          {routineThread && !live && isSilentRun(content) ? (
            <p className="text-sm italic text-ink-3">{SILENT_RUN_LABEL}</p>
          ) : content && !working && hasCards(content) ? (
            <ReplyWithCards
              content={cleanReply(content)}
              agentId={agentId}
              profileId={profile}
              onReply={onReply && last && !isStreaming && !routineThread ? onReply : undefined}
              next={next}
            />
          ) : content && !working ? (
            <Markdown content={!finished ? cleanReply(content) : answerable ? finished.body : finished.text} agentId={agentId} profileId={profile} />
          ) : showDots && updating ? (
            // A reply held by the update: said to be received, so the wait does not read as a bug.
            <p role="status" className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3.5 py-2 text-sm font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              <UpdateSpinner />
              {face ? `${face.displayName} reprend` : "Votre Expert reprend"} dans un instant, votre message est bien reçu.
            </p>
          ) : null}
          {/* A state that comes once the reply has begun (a thought, a sentence): under it, not above. */}
          {live && !waitShown && m.status && <TurnStatusLine text={m.status.message} />}
          {answerable && docs.length === 0 && <ReplyChoices choices={finished.choices} note={finished.choicesNote} multi={finished.choicesMulti} onSend={onReply} />}
          {!live && sheet && <TaskCard className="my-3" taskId={sheet.taskId} title={sheet.title} who={sheet.who} state={sheet.state} detail={sheet.detail} />}
          {!live && content && <GoogleDocCards docs={googleDocs(cleanReply(content))} />}
          {docs.length > 0 && <DocumentCards agentId={agentId} docs={docs} />}
          {/* La question finit la réponse : sous les documents, là où la conversation s'ouvre (robot du coffret, 20/12). */}
          {answerable && docs.length > 0 && <ReplyChoices choices={finished.choices} note={finished.choicesNote} multi={finished.choicesMulti} onSend={onReply} />}
          {!!onReply && !live && !routineThread && docs.length > 0 && (
            <NextAction
              offer={offerSend}
              id={m.id}
              agentId={agentId}
              profile={profile}
              docs={docs}
              expertName={face?.displayName ?? null}
              person={citedPerson(request ?? "", face?.displayName)}
              onSend={onReply!}
            />
          )}
          {!live && (
            <div className="flex items-center gap-1">
              {content && !(routineThread && isSilentRun(content)) && <CopyReply text={cleanReply(content)} />}
              {content && !(routineThread && isSilentRun(content)) && <ListenReply text={cleanReply(content)} agentId={agentId} profile={profile} />}
              {m.at != null && <MessageTime at={m.at} className="mt-0.5" />}
            </div>
          )}
        </div>
      </div>
    );
});

// When a message was written, small and grey under it, in the member's time zone.
const LOCAL_TZ = typeof Intl === "undefined" ? undefined : Intl.DateTimeFormat().resolvedOptions().timeZone;
function MessageTime({ at, className }: { at: number; className?: string }) {
  return (
    <time dateTime={new Date(at).toISOString()} className={cn("text-[11px] tabular-nums text-ink-3", className)} suppressHydrationWarning>
      {messageTime(at, LOCAL_TZ)}
    </time>
  );
}

// Under each finished reply: copies its text, as « Copier » under a ChatGPT answer.
function CopyReply({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await copyLater(Promise.resolve(text));
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error("La réponse n’a pas pu être copiée. Réessayez.");
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label="Copier la réponse"
      title="Copier la réponse"
      className="-mb-2 -ml-3 mt-0.5 flex size-11 items-center justify-center rounded-lg text-ink-3 hover:bg-surface hover:text-ink"
    >
      {done ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
    </button>
  );
}

// The « Envoyer » instruction as the member reads it (Leslie, 20/11): each file by its name, opening the
// document, never the drive's path. The expert still receives the path.
function SentFiles({ text, agentId }: { text: string; agentId: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => {
        const f = sentFileLine(line);
        return (
          <span key={i} className="block min-h-[1lh]">
            {f ? (
              <>
                {"• "}
                <a href={contentUrl(agentId, f.path, "inline")} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2 hover:opacity-80" title={f.name}>
                  {f.name}
                </a>
              </>
            ) : (
              line
            )}
          </span>
        );
      })}
    </>
  );
}
