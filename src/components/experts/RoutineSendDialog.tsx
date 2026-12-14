"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { channelLabel, DEFAULT_CAP, MAX_CAP, MIN_CAP, parseRecipients, type GrantView, type PermissionChoice, type Portee } from "@/lib/routine-sends";
import { cn } from "@/lib/utils";
import { useSendAccounts } from "./useSendAccounts";

type Scope = "entreprise" | Portee;

const SCOPES: { id: Scope; label: string; hint: string; tag?: string }[] = [
  { id: "entreprise", label: "À moi et à mon entreprise", hint: "Pour tout autre destinataire, elle vous demande votre accord." },
  { id: "repondre", label: "Répondre à qui lui écrit", hint: "Elle répond seule à la personne dont elle traite le message.", tag: "Service client" },
  { id: "destinataires", label: "À ces destinataires", hint: "Les adresses, @domaines ou numéros que vous donnez." },
  { id: "tous", label: "À tout le monde", hint: "Relances, campagnes : elle peut écrire à n’importe qui." },
];

// « Cette routine peut-elle envoyer seule ? » : asked when a routine is turned on, or from its mark. The default
// sets nothing (the instance already lets it write to the member and the company); any other scope is signed.
export function RoutineSendDialog({
  agentId,
  profileId,
  routineName,
  routineTask,
  grant,
  activating,
  onClose,
  onConfirm,
}: {
  agentId: string;
  profileId: string;
  routineName: string;
  /** The prompt as written: what the member agrees to is signed with it (a prompt changed since is refused). */
  routineTask: string;
  /** The agreement held today, if any. */
  grant: GrantView | null;
  /** Opened by the switch: the main button turns the routine on. */
  activating: boolean;
  onClose: () => void;
  /** `null`: no agreement beyond the company (withdraws one that is held). */
  onConfirm: (choice: PermissionChoice | null) => Promise<void>;
}) {
  const [scope, setScope] = useState<Scope>(grant?.portee ?? "entreprise");
  const [text, setText] = useState((grant?.destinataires ?? []).join("\n"));
  // Read only once the window opens: the tab itself never pays for it.
  const { toolkits: channels, loaded } = useSendAccounts(agentId, profileId);
  // `null`: what the agreement held, else every tool connected.
  const [chosen, setPicked] = useState<string[] | null>(null);
  const held = (grant?.canaux ?? []).filter((c) => channels.includes(c));
  const picked = chosen ?? (held.length ? held : channels);
  const [cap, setCap] = useState(String(grant?.plafondJour ?? DEFAULT_CAP));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recipients = useMemo(() => parseRecipients(text), [text]);
  const capN = Number(cap);
  const open = scope !== "entreprise";
  const problem = !open
    ? null
    : !loaded
      ? "Lecture de vos outils connectés…"
      : !channels.length
      ? "Connectez d’abord un outil d’envoi (Intégrations → Connecteurs)."
      : !picked.length
        ? "Choisissez au moins un outil."
        : !Number.isInteger(capN) || capN < MIN_CAP || capN > MAX_CAP
          ? `Le plafond va de ${MIN_CAP} à ${MAX_CAP} envois par jour.`
          : scope === "destinataires" && (recipients.errors[0] ?? (recipients.values.length ? null : "Ajoutez au moins un destinataire."));

  const withdraws = !open && Boolean(grant) && !activating;
  const action = activating ? "Activer" : withdraws ? "Retirer l’accord" : "Enregistrer";

  async function confirm() {
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(open ? { portee: scope as Portee, canaux: picked, destinataires: scope === "destinataires" ? recipients.values : [], plafondJour: capN } : null);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const togglePick = (c: string) => setPicked(picked.includes(c) ? picked.filter((x) => x !== c) : [...picked, c]);

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cette routine peut-elle envoyer seule ?</DialogTitle>
          <DialogDescription>
            « {routineName} ». Sans votre accord ici, elle vous demande avant d’écrire hors de votre entreprise.
          </DialogDescription>
        </DialogHeader>

        {routineTask.trim() && (
          <p aria-label="Consigne" className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[13px] leading-snug text-ink-2">
            {routineTask}
          </p>
        )}

        <div role="radiogroup" aria-label="À qui" className="grid gap-2">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={scope === s.id}
              onClick={() => setScope(s.id)}
              className={cn(
                "flex items-start gap-3 rounded-2xl border px-4 py-3 text-left",
                scope === s.id ? "border-brand bg-tint/50" : "border-line bg-card hover:border-brand/30"
              )}
            >
              <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", scope === s.id ? "border-brand" : "border-line")}>
                {scope === s.id && <span className="size-2 rounded-full bg-brand" />}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-ink">
                  {s.label}
                  {s.tag && <span className="rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-brand-ink">{s.tag}</span>}
                </span>
                <span className="mt-0.5 block text-[12.5px] text-ink-3">{s.hint}</span>
              </span>
            </button>
          ))}
        </div>

        {scope === "destinataires" && (
          <textarea
            aria-label="Destinataires"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="client@societe.com, @societe.com, +2250700000000 (un numéro par ligne)"
            className="w-full resize-y rounded-xl border bg-card px-3.5 py-2.5 text-[14px] text-ink placeholder:text-ink-3 focus-visible:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/15"
          />
        )}

        {open && channels.length > 0 && (
          <div className="grid gap-2.5 text-[13px] text-ink-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Par">
              <span className="mr-1 font-semibold text-ink-3">Par</span>
              {channels.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={picked.includes(c)}
                  onClick={() => togglePick(c)}
                  className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", picked.includes(c) ? "border-brand bg-tint text-brand-ink" : "border-line bg-surface text-ink-3")}
                >
                  {channelLabel(c)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <span className="font-semibold text-ink-3">Au plus</span>
              <input
                type="number"
                inputMode="numeric"
                min={MIN_CAP}
                max={MAX_CAP}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                className="w-20 rounded-lg border bg-card px-2 py-1 text-[13px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/15"
              />
              envois par jour
            </label>
          </div>
        )}

        {(problem || error) && (
          <p role={error ? "alert" : "status"} className={cn("text-[13px]", error ? "text-ko" : "text-ink-3")}>
            {error ?? problem}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Annuler
          </Button>
          <Button variant={withdraws ? "outline" : "default"} disabled={busy || Boolean(problem)} onClick={() => void confirm()}>
            {busy && <Loader2 className="animate-spin" />} {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
