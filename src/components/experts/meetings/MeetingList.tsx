"use client";

import { useState } from "react";
import { Eye, Loader2, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { meetingTitle } from "@/lib/meetings/labels";
import { meetingStart, statusLine, whenOf, type Tone } from "@/lib/meetings/groups";
import type { MeetingView } from "@/lib/meetings/view";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface RowActions {
  /** Where the member reads the minutes of a meeting, in the app. */
  pageOf: (id: string) => string;
  onSend: (meeting: MeetingView) => void;
  onRewrite: (id: string) => Promise<unknown>;
}

const DOTS: Record<Tone, string> = { warn: "bg-coral", ready: "bg-brand", ok: "bg-ok", live: "bg-ok animate-pulse", muted: "hidden" };

function RowContent({ meeting, now }: { meeting: MeetingView; now: Date }) {
  const when = whenOf(meetingStart(meeting), now);
  const line = statusLine(meeting, now);
  const muted = line.tone === "muted";
  return (
    <>
      <span className={cn("w-[4.5rem] shrink-0 text-[12.5px] leading-tight", muted ? "text-ink-3" : "text-ink-2")}>
        <span className={cn("block text-[14px] font-semibold", muted ? "text-ink-2" : "text-ink")}>{when.main}</span>
        {when.sub}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate text-[15px] leading-snug max-sm:line-clamp-2 max-sm:whitespace-normal", muted ? "font-medium text-ink-2" : "font-semibold text-ink")}>{meetingTitle(meeting)}</span>
          {meeting.origin && (
            <span title={`Appel du salon « ${meeting.origin.name} »`} className="max-w-[45%] shrink-0 truncate rounded-full bg-tint px-2 py-0.5 text-[11.5px] font-semibold text-brand-ink">
              Salon · {meeting.origin.name}
            </span>
          )}
        </span>
        {line.text && (
          <span className={cn("mt-0.5 flex items-start gap-1.5 text-[13px]", muted ? "text-ink-3" : "text-ink-2")}>
            <span className={cn("mt-[6px] size-2 shrink-0 rounded-full", DOTS[line.tone])} aria-hidden />
            <span className="min-w-0">{line.text}</span>
          </span>
        )}
      </span>
    </>
  );
}

function RewriteButton({ id, onRewrite }: { id: string; onRewrite: (id: string) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      disabled={busy}
      aria-label="Rédiger le compte rendu"
      className="shrink-0 rounded-full"
      onClick={async () => {
        setBusy(true);
        try {
          await onRewrite(id);
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />} Rédiger
    </Button>
  );
}

export function MeetingRow({ meeting, now, pageOf, onSend, onRewrite }: { meeting: MeetingView; now: Date } & RowActions) {
  const title = meetingTitle(meeting);
  return (
    <li className="flex items-center gap-3 border-t border-line px-4 py-3.5 first:border-t-0 max-sm:flex-wrap max-sm:gap-2.5 max-sm:px-3.5">
      <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:basis-full">
        <RowContent meeting={meeting} now={now} />
      </div>
      <div className="flex shrink-0 items-center gap-2 empty:hidden max-sm:ml-[5.25rem]">
        {meeting.status === "to_send" && (
          <Button size="sm" onClick={() => onSend(meeting)} aria-label={`Envoyer ${title}`} className="rounded-full">
            <Send /> Envoyer
          </Button>
        )}
        {meeting.status === "stalled" && <RewriteButton id={meeting.id} onRewrite={onRewrite} />}
        {(meeting.status === "to_send" || meeting.status === "sent") && (
          <Button size="sm" variant="outline" asChild className="rounded-full">
            <a href={pageOf(meeting.id)} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir le compte rendu ${title}`}>
              <Eye /> Voir
            </a>
          </Button>
        )}
        {meeting.status === "sent" && (
          <Button size="sm" variant="ghost" onClick={() => onSend(meeting)} aria-label={`Envoyer à nouveau ${title}`} title="Envoyer à nouveau" className="rounded-full text-ink-3">
            <Send />
          </Button>
        )}
      </div>
    </li>
  );
}

export function MeetingRows({ items, bare, ...actions }: { items: MeetingView[]; bare?: boolean } & RowActions) {
  const now = new Date();
  return (
    <ul className={bare ? "" : "overflow-hidden rounded-2xl border border-line bg-surface"}>
      {items.map((m) => (
        <MeetingRow key={m.id} meeting={m} now={now} {...actions} />
      ))}
    </ul>
  );
}
