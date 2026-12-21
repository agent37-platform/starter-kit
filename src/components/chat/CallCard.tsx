"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, FileText, Image as ImageIcon, PhoneCall, Presentation, Sheet } from "lucide-react";
import { FilePreview } from "@/components/files/FilePreview";
import type { FileEntry } from "@/components/files/types";
import { formatBytes } from "@/components/files/types";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { callFiles, pickCall, plausibleDuration, summaryLines } from "@/lib/call-conversation";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import type { Expert } from "@/lib/types";
import { turnDocs } from "@/lib/drive-links";
import { agentTabPath } from "@/lib/expert-tabs";
import { callDuration, frenchSpacing, summarySections, type CallRecord } from "@/lib/voice";
import { callStartOf } from "@/lib/voice-sessions";
import { useChatContext } from "./ChatProvider";
import { useDriveListing } from "./DocumentCards";
import type { TurnDoc } from "@/lib/drive-links";

/**
 * The head of a call's conversation, in place of the transcript handed to the expert (Leslie, 20/11,
 * option A): the call, its summary, the files delivered during it, and the way to its full page.
 * Without the back office's record (not written yet, no voice), the call's date alone.
 */
export function CallCard({
  content,
  at,
  driveFolder,
  face = null,
  echo = null,
  lastAt = null,
}: {
  content: string;
  at: number | null;
  driveFolder: string | null;
  face?: Pick<Expert, "displayName" | "photoUrl" | "gateway"> | null;
  /** The expert's « Sujet, Résumé » reply of an older call: used when the back office has no summary. */
  echo?: { subject: string | null; summary: string[] } | null;
  /** The conversation's last reply: what the expert delivered after the call is the call's too. */
  lastAt?: number | null;
}) {
  const { agentId, profile, activeSessionId } = useChatContext();
  const expertKey = profile ? (profile.split("__").pop() ?? null) : null;
  const written = callStartOf(content);
  const [call, setCall] = useState<CallRecord | null>(null);
  useEffect(() => {
    if (!expertKey) return;
    let live = true;
    apiFetch<{ items: CallRecord[] }>(`/api/voice/calls?expert=${encodeURIComponent(expertKey)}`)
      .then((r) => live && setCall(pickCall(r.items ?? [], activeSessionId, written ?? at)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [expertKey, activeSessionId, written, at]);

  const start = call ? Date.parse(call.startedAt) : (written ?? at);
  const end = call?.endedAt ? Date.parse(call.endedAt) : null;
  const listing = useDriveListing(agentId, driveFolder, start == null ? null : Math.floor((start - 60_000) / 60_000) * 60_000, activeSessionId ?? "");
  const docs = useMemo(() => (start == null ? [] : turnDocs("", listing, callFiles(listing, start, end, lastAt))), [listing, start, end, lastAt]);

  const when =
    start == null
      ? ""
      : `${new Date(start).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} à ${new Date(start).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
  const seconds = plausibleDuration(call?.durationSeconds);
  const length = seconds != null ? callDuration(seconds) : "";
  // One summary, whichever wrote it: the three sections, else the back office's lines, else the expert's old reply.
  const sections = call ? summarySections(call) : null;
  const flat = summaryLines(call?.summary ?? []);
  const groups = sections ?? (flat.length ? [{ title: "", items: flat }] : echo?.summary.length ? [{ title: "", items: echo.summary }] : []);
  const subject = call?.subject || echo?.subject || null;
  const name = face?.displayName ?? null;

  return (
    <section aria-label="Appel" data-call-card="" className="mx-auto w-full max-w-[min(100%,70ch)] overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line bg-soft/60 px-4 py-3 sm:px-5">
        {face ? (
          <span className="relative shrink-0">
            <ExpertAvatar expert={face} size="sm" />
            <span className="absolute -bottom-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full border-2 border-surface bg-brand text-on-brand">
              <PhoneCall className="size-2.5" />
            </span>
          </span>
        ) : (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-on-brand">
            <PhoneCall className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-ink">{name ? `Appel avec ${name}` : "Appel"}</p>
          <p className="truncate text-[13px] text-ink-3">{[when, length].filter(Boolean).join(" · ")}</p>
        </div>
      </header>
      <div className="px-4 py-4 sm:px-5">
        {subject && <h3 className="text-[16px] font-semibold leading-snug text-ink">{frenchSpacing(subject)}</h3>}
        {groups.length > 0 ? (
          <div className={cn("space-y-3", subject && "mt-2.5")}>
            {groups.map((g) => (
              <div key={g.title || "resume"}>
                {g.title && <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-ink-3">{g.title}</p>}
                <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink marker:text-ink-3">
                  {g.items.slice(0, 6).map((line, k) => (
                    <li key={k}>{frenchSpacing(line)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : call?.subjectPending ? (
          <p className="text-sm text-ink-3">Le résumé arrive…</p>
        ) : (
          !subject && <p className="text-sm text-ink-3">Pas de résumé pour cet appel.</p>
        )}
        {docs.length > 0 && <CallFiles agentId={agentId} docs={docs} />}
        {call && profile && (
          <Link
            href={`${agentTabPath(agentId, "calls", profile)}?appel=${encodeURIComponent(call.id)}`}
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold text-brand-ink transition-colors hover:bg-soft"
          >
            Compte rendu et transcription <ChevronRight className="size-4" />
          </Link>
        )}
      </div>
    </section>
  );
}

// The call's files in short rows, not in large previews: the card stays a summary (one row opens the file).
function CallFiles({ agentId, docs }: { agentId: string; docs: TurnDoc[] }) {
  const [open, setOpen] = useState<FileEntry | null>(null);
  const Icon = (d: TurnDoc) => (d.kind === "image" ? ImageIcon : d.kind === "powerpoint" ? Presentation : d.kind === "excel" ? Sheet : FileText);
  return (
    <>
      <p className="mb-1.5 mt-4 text-[12px] font-semibold uppercase tracking-wide text-ink-3">Livrables</p>
      <ul aria-label="Livrables de l’appel" className="flex flex-col gap-1.5">
        {docs.slice(0, 5).map((d) => {
          const I = Icon(d);
          return (
            <li key={d.path}>
              <button
                type="button"
                onClick={() => setOpen({ name: d.name, path: d.path, type: "file", size: d.size, modified: d.modified ?? 0, hidden: false })}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-background px-3 py-2 text-left transition-colors hover:bg-soft"
              >
                <I className="size-4 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{d.name}</span>
                {d.size != null && <span className="shrink-0 text-xs text-ink-3">{formatBytes(d.size)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <FilePreview agentId={agentId} entry={open} onClose={() => setOpen(null)} />
    </>
  );
}
