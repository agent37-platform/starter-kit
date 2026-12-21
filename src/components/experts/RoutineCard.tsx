"use client";

import { Loader2, Pencil, Play } from "lucide-react";
import { aboutRoutine } from "@/lib/routine-about";
import { renamed } from "@/lib/expert-renames";
import { nextRun } from "@/lib/routine-week";
import { deliveryLabel, frequencyLabel, fullRunDate, isOneOff, type Routine } from "@/lib/routines";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Face, type WeekExpert } from "./RoutinesWeek";
import { Switch } from "./RoutinesTable";

// What opens on a click on a routine of the week: what it does, when, when next, where it arrives. Changing it is
// one step further. Another Expert's routine is read here and changed on that Expert's page.
export function RoutineCard({
  expert,
  routine: r,
  busy,
  onClose,
  onEdit,
  onToggle,
  onRunNow,
  onVisit,
}: {
  expert: WeekExpert;
  routine: Routine;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onRunNow: () => void;
  /** Set for another Expert's routine: opens that Expert's Routines. */
  onVisit?: () => void;
}) {
  const at = r.nextRunAt ? Date.parse(r.nextRunAt) : Number.NaN;
  const next = r.enabled ? (at > Date.now() ? at : nextRun(r.schedule, Date.now())) : null;
  const last = r.lastRunAt ? Date.parse(r.lastRunAt) : Number.NaN;
  const row = "grid gap-0.5 border-t border-line py-3 sm:grid-cols-[8rem_1fr] sm:gap-4";
  const label = "text-[13px] text-ink-3";
  const value = "text-[14.5px] font-medium text-ink first-letter:uppercase";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-3.5 pr-8 text-left">
            <Face expert={expert} size={48} />
            <div className="min-w-0">
              <DialogTitle className="break-words leading-snug">{renamed(r.name)}</DialogTitle>
              <p className="mt-0.5 text-[13px] text-ink-3">{expert.name}</p>
            </div>
          </div>
          <DialogDescription className="pt-3 text-left text-[15px] leading-relaxed text-ink">{renamed(aboutRoutine(r))}</DialogDescription>
        </DialogHeader>
        <div>
          <div className={row}>
            <span className={label}>{isOneOff(r.schedule) ? "Date" : "Fréquence"}</span>
            <p className={value}>{frequencyLabel(r.schedule)}</p>
          </div>
          <div className={row}>
            <span className={label}>Prochaine fois</span>
            <p className={value}>{!r.enabled ? "En pause" : next ? fullRunDate(next) : "Pas encore connue"}</p>
          </div>
          <div className={row}>
            <span className={label}>Dernière fois</span>
            <p className={value}>{Number.isNaN(last) ? "Jamais lancée" : fullRunDate(last)}</p>
          </div>
          <div className={row}>
            <span className={label}>Résultat</span>
            <p className={value}>{deliveryLabel(r.deliver).text.replace(/^Reçue /, "Reçu ")}</p>
          </div>
          {!onVisit && (
            <div className="flex items-center justify-between gap-4 border-t border-line py-3">
              <span className="text-[14.5px] font-medium text-ink">{r.enabled ? "Routine active" : "Routine en pause"}</span>
              <Switch on={r.enabled} label={`${r.enabled ? "Mettre en pause" : "Activer"} ${r.name}`} disabled={busy} onChange={onToggle} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {onVisit ? (
            <Button onClick={onVisit}>Voir les routines de {expert.name}</Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={onRunNow}>
                {busy ? <Loader2 className="animate-spin" /> : <Play />} Lancer maintenant
              </Button>
              <Button onClick={onEdit}>
                <Pencil /> Modifier
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
