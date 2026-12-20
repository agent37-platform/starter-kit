"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { MAX_INSTRUCTION, MAX_NAME, ROUTINE_RE, SOURCE_LABELS, accountChoice, draftOf, hasKey, isMailSource, toolkitOf, triggerAccounts, triggerPayload, type Trigger, type TriggerDraft, type TriggerSource, type TriggerWithKey } from "@/lib/triggers";
import { MODE_LABELS, MODE_NOTES, configOf, slugOfValue, typeGroups, typeValue, type ConfigValues, type TriggerType } from "@/lib/trigger-types";
import type { IntegrationConnection, IntegrationConnectionsResult } from "@/lib/types";
import type { Routine } from "@/lib/routines";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Picker } from "@/components/ui/picker";
import { CopyField } from "./TriggerKeyDialog";
import { TriggerConfigFields } from "./TriggerConfigFields";

const area =
  "w-full resize-y rounded-xl border bg-card px-4 py-3 text-[15px] text-ink placeholder:text-ink-3 focus-visible:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/15";

// Créer ou modifier un déclencheur : l'événement, la consigne ; les conditions et le plafond repliés.
export function TriggerDialog({
  agentId,
  expert,
  sources,
  trigger,
  onClose,
  onSaved,
}: {
  agentId: string;
  expert: { profileId: string; name: string };
  sources: TriggerSource[];
  trigger: Trigger | null;
  onClose: () => void;
  onSaved: (t: TriggerWithKey) => void;
}) {
  const [draft, setDraft] = useState<TriggerDraft>(() => draftOf(trigger, sources.find((s) => s !== "composio")));
  const [advanced, setAdvanced] = useState(() => Boolean(trigger && (trigger.filter.senders.length || trigger.filter.domains.length || trigger.filter.keywords.length)));
  const [busy, setBusy] = useState(false);
  // Comptes connectés du membre (null : en lecture). Illisibles : aucun choix, le back-office prend le défaut.
  const [conns, setConns] = useState<IntegrationConnection[] | null>(trigger ? [] : null);
  const [picked, setPicked] = useState("");
  // Événements des applications connectées (Slack, Notion, Drive…) ; illisibles : seules les sources fixes.
  const [types, setTypes] = useState<TriggerType[]>([]);
  const [values, setValues] = useState<ConfigValues>({});
  const offersApps = !trigger && sources.includes("composio");
  // Les routines Hermes de l'expert, lançables à la place d'une consigne ; illisibles : la consigne seule.
  const [routines, setRoutines] = useState<Routine[]>([]);
  useEffect(() => {
    let live = true;
    apiFetch<{ routines: Routine[] }>(`/api/agents/${agentId}/routines?expert=${encodeURIComponent(expert.profileId)}`)
      .then((r) => live && setRoutines(r.routines.filter((x) => ROUTINE_RE.test(x.id) && !x.suggested)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [agentId, expert.profileId]);
  const routineName = routines.find((r) => r.id === draft.routine)?.name ?? null;
  useEffect(() => {
    if (trigger) return;
    let live = true;
    apiFetch<IntegrationConnectionsResult>(`/api/agents/${agentId}/integrations/connections`)
      .then((r) => live && setConns(r.connections))
      .catch(() => live && setConns([]));
    if (offersApps)
      apiFetch<{ types: TriggerType[] }>("/api/triggers/types")
        .then((r) => live && setTypes(r.types))
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [agentId, trigger, offersApps]);
  const chosen = draft.source === "composio" ? (types.find((t) => t.slug === draft.composioSlug) ?? null) : null;
  const toolkit = chosen ? chosen.toolkit : toolkitOf(draft.source);
  const listening = !trigger && toolkit !== null;
  const accounts = listening && conns ? triggerAccounts(conns, draft.source, toolkit) : [];
  const appName = (slug: string): string => conns?.find((c) => c.toolkitSlug?.toLowerCase() === slug)?.toolkitName || slug;
  const pickerGroups = [
    { options: sources.filter((s) => s !== "composio").map((s) => ({ value: s, label: SOURCE_LABELS[s] })) },
    ...typeGroups(types).map((g) => ({ label: appName(g.toolkit), options: g.types.map((t) => ({ value: typeValue(t.slug), label: `${t.name} (${MODE_LABELS[t.mode]})` })) })),
  ];
  const choose = (v: string) => {
    const slug = slugOfValue(v);
    setValues({});
    set(slug ? { source: "composio", composioSlug: slug } : { source: v as TriggerSource, composioSlug: undefined });
  };
  const accountId = accounts.some((a) => a.id === picked) ? picked : (accounts[0]?.id ?? "");
  const loadingAccounts = listening && conns === null;
  const set = (patch: Partial<TriggerDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const label = "text-[13px] font-semibold text-ink-2";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const out = triggerPayload(draft, chosen?.name ?? null, routineName);
    const cfg = chosen ? configOf(chosen, values) : null;
    if ("error" in out || (cfg && "error" in cfg)) {
      toast.error("error" in out ? out.error : (cfg as { error: string }).error);
      return;
    }
    const app = chosen && cfg ? { composioSlug: chosen.slug, triggerConfig: cfg.config } : {};
    const account = trigger ? {} : accountChoice(accounts, accountId);
    if ("error" in account) {
      toast.error(account.error);
      return;
    }
    setBusy(true);
    try {
      const saved = trigger
        ? await apiFetch<TriggerWithKey>(`/api/triggers/${trigger.id}`, { method: "PATCH", body: JSON.stringify(trigger.options?.routine && !draft.routine ? { ...out.body, options: { routine: null } } : out.body) })
        : await apiFetch<TriggerWithKey>("/api/triggers", { method: "POST", body: JSON.stringify({ ...out.body, ...account, ...app, expert: expert.profileId, source: draft.source }) });
      onSaved(saved);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {expert.name}, {trigger ? "modifier le déclencheur" : "quand un événement arrive"}
          </DialogTitle>
          <DialogDescription>
            {expert.name} s’y met dès que l’événement arrive. Ce qu’il reçoit n’est jamais pris pour un ordre : seule votre consigne compte.
          </DialogDescription>
        </DialogHeader>
        <form id="trigger-form" onSubmit={save} className="grid content-start gap-3">
          <div>
            <p className={label}>Quand</p>
            {trigger ? (
              <>
                <p className="mt-1 text-[15px] text-ink">{SOURCE_LABELS[trigger.source]}</p>
                {trigger.composioSlug && <p className="mt-0.5 text-[12.5px] text-ink-3">Type : {trigger.composioSlug}</p>}
                <p className="mt-0.5 text-[12.5px] text-ink-3">Pour changer l’événement, l’expert ou le délai, supprimez ce déclencheur puis recréez-le.</p>
              </>
            ) : (
              <Picker
                label="Événement"
                placeholder="Choisissez un événement"
                value={draft.source === "composio" && draft.composioSlug ? typeValue(draft.composioSlug) : draft.source}
                onChange={choose}
                groups={pickerGroups}
                className="mt-1.5 w-full sm:h-11 sm:text-[15px]"
              />
            )}
          </div>

          {chosen && (
            <div className="grid gap-2">
              {chosen.description && <p className="text-[12.5px] text-ink-3">{chosen.description}</p>}
              <p className="text-[12.5px] text-ink-2">{MODE_NOTES[chosen.mode]}</p>
              {chosen.requiresSetup && <p className="text-[12.5px] text-ink-3">Cette application doit d’abord être reliée par l’équipe Yelema pour envoyer ses événements.</p>}
              <TriggerConfigFields fields={chosen.fields} values={values} onChange={(key, v) => setValues((cur) => ({ ...cur, [key]: v }))} />
            </div>
          )}

          {listening && conns !== null && accounts.length === 0 && (
            <p className="text-[12.5px] text-ink-3">Aucun compte connecté pour cet événement : connectez-le d’abord dans Intégrations.</p>
          )}
          {listening && conns !== null && accounts.length > 1 && (
            <div>
              <p className={label}>Compte écouté</p>
              <Picker
                label="Compte"
                placeholder="Choisissez un compte"
                value={accountId}
                onChange={setPicked}
                groups={[{ options: accounts.map((a) => ({ value: a.id, label: a.isDefault ? `${a.title} (par défaut)` : a.title })) }]}
                className="mt-1.5 w-full sm:h-11 sm:text-[15px]"
              />
            </div>
          )}

          {draft.source === "calendar" && (
            <label className="flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
              Prévenir
              <Input type="number" min={5} max={240} step={5} disabled={Boolean(trigger)} aria-label="Minutes avant le rendez-vous" value={draft.leadMinutes} onChange={(e) => set({ leadMinutes: Number(e.target.value) })} className="w-24" />
              minutes avant le rendez-vous
            </label>
          )}

          <div>
            <p className={label}>Alors</p>
            {(routines.length > 0 || draft.routine) && (
              <Picker
                label="Ce que fait l’expert"
                placeholder="Choisissez"
                value={draft.routine || "consigne"}
                onChange={(v) => set({ routine: v === "consigne" ? "" : v })}
                groups={[
                  { options: [{ value: "consigne", label: "Suivre une consigne" }] },
                  { label: "Lancer une de ses routines", options: (routines.some((r) => r.id === draft.routine) || !draft.routine ? routines : [...routines, { id: draft.routine, name: "Routine introuvable" } as Routine]).map((r) => ({ value: r.id, label: r.name })) },
                ]}
                className="mt-1.5 w-full sm:h-11 sm:text-[15px]"
              />
            )}
            {draft.routine ? (
              <p className="mt-1.5 text-[12.5px] text-ink-3">La routine part telle qu’elle est réglée (consigne, envois, modèle) ; son horaire continue de tourner, mettez-la en pause dans Routines si l’événement suffit.</p>
            ) : (
            <>
            <textarea
              placeholder="Ce que l’expert doit faire. Exemple : range la facture dans le dossier Comptabilité et préviens-moi."
              aria-label="Consigne"
              rows={5}
              maxLength={MAX_INSTRUCTION}
              value={draft.instruction}
              onChange={(e) => set({ instruction: e.target.value })}
              className={cn(area, "mt-1.5")}
            />
            <p className="mt-0.5 text-right text-[12px] text-ink-3">
              {draft.instruction.length} / {MAX_INSTRUCTION}
            </p>
            </>
            )}
          </div>

          <Input placeholder="Nom (facultatif)" aria-label="Nom du déclencheur" maxLength={MAX_NAME} value={draft.name} onChange={(e) => set({ name: e.target.value })} />

          <button type="button" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)} className="inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-ink-3 hover:text-ink">
            <ChevronDown className={cn("size-3.5 transition-transform", advanced && "rotate-180")} /> Conditions et limite
          </button>
          {advanced && (
            <div className="grid gap-3 rounded-xl bg-soft px-4 py-3">
              {isMailSource(draft.source) && (
                <>
                  <Input placeholder="Seulement ces expéditeurs (adresses, séparées par des virgules)" aria-label="Expéditeurs" value={draft.senders} onChange={(e) => set({ senders: e.target.value })} />
                  <Input placeholder="Seulement ces domaines (exemple : orange.ci)" aria-label="Domaines" value={draft.domains} onChange={(e) => set({ domains: e.target.value })} />
                </>
              )}
              <Input placeholder="Seulement si l’un de ces mots apparaît (séparés par des virgules)" aria-label="Mots-clés" value={draft.keywords} onChange={(e) => set({ keywords: e.target.value })} />
              <label className="flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
                Au plus
                <Input type="number" min={1} max={30} aria-label="Fois par heure au plus" value={draft.maxPerHour} onChange={(e) => set({ maxPerHour: Number(e.target.value) })} className="w-20" />
                fois par heure
              </label>
              <p className="text-[12.5px] text-ink-3">Laissez vide pour tout accepter. Au-delà du plafond, l’événement est noté et ignoré.</p>
            </div>
          )}

          {trigger?.webhookSubscribed && trigger.source === "unipile" && <p className="text-[13px] text-ink-2">Abonnement Unipile actif : rien à configurer chez Unipile.</p>}
          {trigger?.webhookUrl && hasKey(trigger.source) && !trigger.webhookSubscribed && (
            <div>
              <p className={label}>Adresse à donner à l’autre logiciel</p>
              <CopyField value={trigger.webhookUrl} label="Copier l’adresse" />
              <p className="mt-1 text-[12.5px] text-ink-3">La clé ne s’affiche plus. Perdue ? Choisissez « Nouvelle clé » dans Action.</p>
            </div>
          )}
        </form>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button type="submit" form="trigger-form" disabled={busy || loadingAccounts}>
            {busy && <Loader2 className="animate-spin" />}
            {trigger ? "Enregistrer" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
