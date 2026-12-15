"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Paperclip, Send } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { channelLabel, type GrantView } from "@/lib/routine-sends";
import { aboutRoutine } from "@/lib/routine-about";
import { nextRunChip, frequencyLabel, type Routine } from "@/lib/routines";
import { cn } from "@/lib/utils";

type Choice = { target: string; label: string; on: boolean };

// A routine unfolded as a sheet (Leslie, 13/12): what it does, when, where the member receives it (the app always,
// each other channel ticked by default and untickable), whom it may write to on its own, its skills and file.
export function RoutineSheet({
  routine: r,
  agentId,
  expertKey,
  grant,
  onSends,
  onChanged,
}: {
  routine: Routine;
  agentId: string;
  expertKey: string;
  grant: GrantView | null | undefined;
  onSends?: (r: Routine) => void;
  onChanged: (r: Routine) => void;
}) {
  const [choices, setChoices] = useState<Choice[] | null | "unsupported">(null);
  const [busy, setBusy] = useState<string | null>(null);
  const path = `/api/agents/${agentId}/routines/${encodeURIComponent(r.id)}/delivery`;

  useEffect(() => {
    let live = true;
    apiFetch<{ choices: Choice[] }>(`${path}?expert=${encodeURIComponent(expertKey)}`)
      .then((res) => live && setChoices(res.choices))
      .catch(() => live && setChoices("unsupported"));
    return () => {
      live = false;
    };
  }, [path, expertKey]);

  async function tick(target: string) {
    if (!Array.isArray(choices)) return;
    const next = choices.map((c) => (c.target === target ? { ...c, on: !c.on } : c));
    setBusy(target);
    try {
      const res = await apiFetch<{ routine: Routine }>(path, {
        method: "PUT",
        body: JSON.stringify({ expert: expertKey, targets: next.filter((c) => c.on).map((c) => c.target) }),
      });
      setChoices(next);
      onChanged(res.routine);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const at = r.nextRunAt ? Date.parse(r.nextRunAt) : Number.NaN;
  const row = "grid gap-1 py-2.5 sm:grid-cols-[8.5rem_1fr] sm:gap-4";
  const label = "text-[12px] font-semibold uppercase tracking-wide text-ink-3 sm:pt-0.5";
  const chip = "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium";

  return (
    <div className="mx-4 mb-3.5 rounded-xl bg-soft px-4 py-1.5 text-[13.5px] leading-relaxed text-ink sm:ml-[4.25rem]">
      <div className={row}>
        <span className={label}>Ce qu’elle fait</span>
        <div>
          <p className="whitespace-pre-line">{aboutRoutine(r)}</p>
        </div>
      </div>
      <div className={cn(row, "border-t border-line/70")}>
        <span className={label}>Quand</span>
        <p>
          {frequencyLabel(r.schedule)}
          {r.enabled && !Number.isNaN(at) && <span className="text-ink-3">. {nextRunChip(at)}</span>}
          {!r.enabled && <span className="text-ink-3">. En pause</span>}
        </p>
      </div>
      <div className={cn(row, "border-t border-line/70")}>
        <span className={label}>Vous le recevez</span>
        <div className="flex flex-wrap gap-1.5">
          <span className={cn(chip, "border-brand/30 bg-tint text-brand-ink")}>
            <Check className="size-3.5" /> Dans l’app
          </span>
          {choices === null ? (
            <Loader2 className="size-4 animate-spin text-ink-3" />
          ) : choices === "unsupported" ? null : (
            choices.map((c) => (
              <button
                key={c.target}
                type="button"
                aria-pressed={c.on}
                disabled={busy !== null}
                onClick={() => void tick(c.target)}
                className={cn(chip, c.on ? "border-brand/30 bg-tint text-brand-ink" : "border-line bg-surface text-ink-3 line-through decoration-ink-3/50")}
              >
                {busy === c.target ? <Loader2 className="size-3.5 animate-spin" /> : c.on ? <Check className="size-3.5" /> : null}
                {c.label}
              </button>
            ))
          )}
        </div>
      </div>
      {grant && (
        <div className={cn(row, "border-t border-line/70")}>
          <span className={label}>Envoie seule</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {grant.portee === "destinataires" ? (
              grant.destinataires.map((d) => (
                <span key={d} className={cn(chip, "border-line bg-surface text-ink-2")}>
                  {d}
                </span>
              ))
            ) : (
              <span className="text-ink-2">{grant.portee === "tous" ? "À tout destinataire" : "Aux personnes qui lui écrivent"}</span>
            )}
            {grant.canaux.length > 0 && <span className="text-xs text-ink-3">par {grant.canaux.map(channelLabel).join(", ")}</span>}
            {onSends && (
              <button type="button" onClick={() => onSends(r)} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-ink">
                <Send className="size-3" /> Modifier
              </button>
            )}
          </div>
        </div>
      )}
      {r.skills.length > 0 && (
        <div className={cn(row, "border-t border-line/70")}>
          <span className={label}>Compétences</span>
          <p className="flex flex-wrap items-center gap-1.5">
            {r.skills.map((sk) => (
              <span key={sk} className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-ink-2">
                {sk}
              </span>
            ))}
          </p>
        </div>
      )}
      {r.attachment && (
        <div className={cn(row, "border-t border-line/70")}>
          <span className={label}>Fichier</span>
          <p className="flex items-center gap-1.5 text-xs text-ink-2">
            <Paperclip className="size-3.5" /> {r.attachment.split("/").pop()}
          </p>
        </div>
      )}
    </div>
  );
}
