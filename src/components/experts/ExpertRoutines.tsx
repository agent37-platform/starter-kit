"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, List, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, ApiFetchError } from "@/lib/api";
import { routineBulkMessage, runPool } from "@/lib/bulk";
import { cached, cachedFetch } from "@/lib/client-cache";
import { accountState } from "@/lib/connection-accounts";
import { activationOf, connectedNeeds, recipeOffers, type RecipeOffer } from "@/lib/routine-recipes";
import { isUpkeep, type Routine } from "@/lib/routines";
import type { IntegrationConnection, IntegrationConnectionsResult } from "@/lib/types";
import type { GrantView, PermissionChoice } from "@/lib/routine-sends";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { ExpertTriggers } from "./ExpertTriggers";
import { RoutineDialog, type RoutineExpert } from "./RoutineDialog";
import { RoutineHistoryDialog } from "./RoutineHistoryDialog";
import { RoutineSendDialog } from "./RoutineSendDialog";
import { EVENT_TRIGGERS, RoutineKindDialog } from "./RoutineKindDialog";
import { RoutineCard } from "./RoutineCard";
import { RoutineRecipes } from "./RoutineRecipes";
import { RoutinesList } from "./RoutinesList";
import { RoutinesWeek, type WeekExpert } from "./RoutinesWeek";
import { useExpertsContext } from "./ExpertsProvider";
import { SendDialog } from "./SendDialog";
import { useRouter } from "next/navigation";
import { agentTabPath } from "@/lib/expert-tabs";
import { routinePath } from "@/lib/api-paths";

// One screen, two tabs: what runs at a time, what an event sets off. Objectives are gone (Leslie, 16/11:
// nothing the back office does not serve yet); an automatic sending is written to the expert in its chat.
const ALL_VIEWS = [
  { id: "schedule", label: "À une heure" },
  { id: "event", label: "Quand un événement arrive" },
] as const;
type View = (typeof ALL_VIEWS)[number]["id"];
// « Quand un événement arrive » is taken out of the app (Leslie, 01/12: « on supprime ça »); the code stays,
// behind this switch, for the day it comes back.
const VIEWS = ALL_VIEWS.filter((v) => EVENT_TRIGGERS || v.id !== "event");

export function ExpertRoutines({ agentId, expert, active: shown = true }: { agentId: string; expert: RoutineExpert; active?: boolean }) {
  const expertKey = expert.profileId;
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  // `template`: a recipe to create; `activate`: a pack routine turned on once its hour is set.
  const [editing, setEditing] = useState<{ routine: Routine | null; key: number; template?: Pick<Routine, "name" | "task" | "schedule">; activate?: boolean } | null>(null);
  // The instance's connections, as Connecteurs reads them: undefined while read, null when unreadable.
  const [conns, setConns] = useState<IntegrationConnection[] | null | undefined>(() => cached<IntegrationConnection[]>(`conns:${agentId}`));
  const [removing, setRemoving] = useState<Routine | null>(null);
  const [history, setHistory] = useState<Routine | null>(null);
  const [view, setView] = useState<View>("schedule");
  const [choosing, setChoosing] = useState(false);
  const [newTrigger, setNewTrigger] = useState<number | null>(null);
  const [sendingRoutine, setSendingRoutine] = useState(false);
  // Each routine's agreement to send on its own; `null`: nothing to show or ask (an instance without it).
  const [grants, setGrants] = useState<Record<string, GrantView> | null>(null);
  const [asking, setAsking] = useState<{ routine: Routine; activating: boolean } | null>(null);
  // The window shows the prompt as last read: a prompt read again (changed elsewhere) replaces it there too.
  useEffect(() => {
    setAsking((a) => {
      const fresh = a && routines?.find((r) => r.id === a.routine.id);
      return a && fresh && fresh !== a.routine ? { ...a, routine: fresh } : a;
    });
  }, [routines]);
  const router = useRouter();
  // Liste or Semaine (Leslie, 13/12), and in Semaine, this Expert or all of them.
  const [layout, setLayout] = useState<"liste" | "semaine">("liste");
  const [scope, setScope] = useState<"un" | "tous">("un");
  const { experts: team } = useExpertsContext();
  const [others, setOthers] = useState<Record<string, Routine[]>>({});
  // Experts whose routines could not be read: named above the week, read again next time the view opens.
  const [unread, setUnread] = useState<string[]>([]);
  useEffect(() => {
    if (layout !== "semaine" || scope !== "tous") return;
    let live = true;
    setUnread([]);
    for (const e of team) {
      if (e.profileId === expertKey || others[e.profileId]) continue;
      apiFetch<{ routines: Routine[] }>(`/api/agents/${e.agentId}/routines?expert=${encodeURIComponent(e.profileId)}`)
        .then((res) => live && setOthers((o) => ({ ...o, [e.profileId]: res.routines })))
        .catch(() => live && setUnread((u) => (u.includes(e.displayName) ? u : [...u, e.displayName])));
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, scope, team, expertKey]);
  const weekExperts = useMemo<WeekExpert[]>(() => {
    const color = (i: number) => `var(--chart-${(i % 10) + 1})`;
    const at = team.findIndex((e) => e.profileId === expertKey);
    const mine: WeekExpert = { key: expertKey, name: expert.name, photo: team[at]?.photoUrl ?? null, color: color(Math.max(0, at)), routines: routines ?? [] };
    if (scope === "un") return [mine];
    return team.map((e, i) => (e.profileId === expertKey ? mine : { key: e.profileId, name: e.displayName, photo: e.photoUrl ?? null, color: color(i), routines: others[e.profileId] ?? [] }));
  }, [scope, team, others, routines, expertKey, expert.name]);

  // The routine opened from the week, read again from the lists so its switch follows.
  const [card, setCard] = useState<{ key: string; id: string } | null>(null);
  const shownCard = useMemo(() => {
    const e = card && weekExperts.find((x) => x.key === card.key);
    const routine = e?.routines.find((x) => x.id === card?.id);
    return e && routine ? { expert: e, routine } : null;
  }, [card, weekExperts]);
  const cardOwner = card && card.key !== expertKey ? team.find((t) => t.profileId === card.key) : undefined;

  const base = `/api/agents/${agentId}/routines`;

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await apiFetch<{ routines: Routine[] }>(`${base}?expert=${encodeURIComponent(expertKey)}`);
      setRoutines(res.routines);
    } catch {
      setLoadError(true);
    }
  }, [base, expertKey]);

  const loadGrants = useCallback(async () => {
    try {
      const res = await apiFetch<{ grants: Record<string, GrantView> | null }>(`${base}/send-permissions?expert=${encodeURIComponent(expertKey)}`);
      setGrants(res.grants);
    } catch {
      setGrants(null);
    }
  }, [base, expertKey]);

  useEffect(() => {
    void load();
    void loadGrants();
  }, [load, loadGrants]);

  useEffect(() => {
    let live = true;
    cachedFetch(`conns:${agentId}`, () => apiFetch<IntegrationConnectionsResult>(`/api/agents/${agentId}/integrations/connections`).then((d) => d.connections), 60_000).then(
      (list) => live && setConns(list),
      () => live && setConns((prev) => prev ?? null)
    );
    return () => {
      live = false;
    };
  }, [agentId]);

  // The tab stays mounted once opened: read again on each return to it, so a routine the expert set up
  // in the chat or on a call meanwhile is there (Leslie, 29/10).
  const wasShown = useRef(shown);
  useEffect(() => {
    if (shown && !wasShown.current) {
      void load();
      void loadGrants();
    }
    wasShown.current = shown;
  }, [shown, load, loadGrants]);

  const replace = (r: Routine) => setRoutines((list) => list && (list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r]));

  // Turning a routine on asks whether it may send on its own, unless it already holds an agreement.
  function toggle(r: Routine, enabled: boolean) {
    if (enabled && grants && !isUpkeep(r) && !grants[r.id]) setAsking({ routine: r, activating: true });
    else void setEnabled(r, enabled);
  }

  // The agreement is set (or withdrawn) first: a routine is never on with less than the member chose.
  async function answerSends(r: Routine, choice: PermissionChoice | null, activating: boolean) {
    const path = routinePath(agentId, r.id, "send-permission");
    if (choice) {
      // The hash of the prompt this tab shows: a prompt changed since is refused, and read again.
      const res = await apiFetch<{ grant: GrantView }>(path, { method: "POST", body: JSON.stringify({ expert: expertKey, consigneSha256: r.promptSha256, ...choice }) }).catch((e: unknown) => {
        if (e instanceof ApiFetchError && e.code === "consigne_changed") void load();
        throw e;
      });
      setGrants((g) => ({ ...g, [r.id]: res.grant }));
    } else if (grants?.[r.id] && !activating) {
      await apiFetch(`${path}?expert=${encodeURIComponent(expertKey)}`, { method: "DELETE" });
      setGrants((g) => g && Object.fromEntries(Object.entries(g).filter(([k]) => k !== r.id)));
      toast.success(`« ${r.name} » ne peut plus envoyer seule hors de votre entreprise.`);
    }
    if (activating) await setEnabled(r, true);
    else if (choice) toast.success(`« ${r.name} » peut envoyer seule.`);
  }

  async function setEnabled(r: Routine, enabled: boolean) {
    setBusyId(r.id);
    try {
      const res = await apiFetch<{ routine: Routine }>(routinePath(agentId, r.id), {
        method: "PATCH",
        body: JSON.stringify({ expert: expertKey, enabled }),
      });
      replace(res.routine);
      toast.success(`${enabled ? "Routine activée" : "Routine en pause"} : ${r.name}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  // The same PATCH as one switch, three at a time: the instance answers each in turn anyway.
  async function bulk(list: Routine[], enabled: boolean): Promise<boolean> {
    const todo = list.filter((r) => r.suggested || r.enabled !== enabled);
    if (!todo.length) return true;
    setBulkBusy(true);
    try {
      const results = await runPool(todo, 3, (r) =>
        apiFetch<{ routine: Routine }>(routinePath(agentId, r.id), { method: "PATCH", body: JSON.stringify({ expert: expertKey, enabled }) })
      );
      for (const res of results) if (res.status === "fulfilled") replace(res.value.routine);
      const failed = results.filter((res) => res.status === "rejected").length;
      const message = routineBulkMessage(enabled ? "activate" : "pause", todo.length - failed, failed);
      if (failed) toast.error(`${message}.`);
      else toast.success(`${message}.`);
      return failed === 0;
    } finally {
      setBulkBusy(false);
    }
  }

  // One click: the pack routine goes through the usual switch (and its agreement to send); a recipe the
  // expert lacks is created as the form would, with no agreement to send.
  async function activate(offer: RecipeOffer) {
    const act = activationOf(offer, expertKey);
    if (act.kind === "enable") return toggle(act.routine, true);
    setBusyId(offer.recipe.id);
    try {
      const res = await apiFetch<{ routine: Routine }>(base, { method: "POST", body: JSON.stringify(act.body) });
      replace(res.routine);
      toast.success(`Routine activée : ${res.routine.name}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function runNow(r: Routine) {
    setBusyId(r.id);
    try {
      await apiFetch(routinePath(agentId, r.id, "run"), { method: "POST", body: JSON.stringify({ expert: expertKey }) });
      toast.success(`${expert.name} lance « ${r.name} » dans la minute. Le résultat arrive dans ses conversations et sur ses canaux.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function remove() {
    if (!removing) return;
    const r = removing;
    await apiFetch(`${routinePath(agentId, r.id)}?expert=${encodeURIComponent(expertKey)}`, { method: "DELETE" });
    setRoutines((list) => list && list.filter((x) => x.id !== r.id));
    toast.success("Routine supprimée.");
  }

  const actions = {
    busyId,
    onToggle: toggle,
    grants,
    onSends: (r: Routine) => setAsking({ routine: r, activating: false }),
    onRunNow: (r: Routine) => void runNow(r),
    onHistory: setHistory,
    onEdit: (r: Routine) => setEditing({ routine: r, key: Date.now() }),
    onRemove: setRemoving,
    onBulk: bulk,
    bulkBusy,
    sheet: { agentId, expertKey, onChanged: replace },
  };
  const recipes = useMemo(() => {
    if (!routines || conns === undefined) return null;
    const out = recipeOffers(routines, connectedNeeds((conns ?? []).filter((c) => accountState(c) === "active").map((c) => c.toolkitSlug)));
    return conns === null ? { ...out, missing: [] } : out;
  }, [routines, conns]);
  // A pack routine offered as a recipe shows there only, not again under « Proposées ».
  const claimed = new Set(recipes?.offers.map((o) => o.routine?.id).filter(Boolean));
  const active = routines?.filter((r) => !r.suggested) ?? [];
  const suggested = routines?.filter((r) => r.suggested && !claimed.has(r.id)) ?? [];
  const panel = "mt-5 rounded-[22px] border bg-card p-4 sm:p-5";

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="sr-only">Routines de {expert.name}</h1>
          <p className="max-w-xl text-sm text-ink-3">
            Ce que {expert.name} fait sans qu’on le demande. Le résultat arrive dans tous ses canaux.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <div className="flex rounded-xl bg-soft p-1" role="tablist" aria-label="Affichage des routines">
            {([["liste", "Liste", List], ["semaine", "Semaine", CalendarDays]] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={layout === id}
                onClick={() => setLayout(id)}
                className={cn("flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[13px] font-semibold", layout === id ? "bg-card text-ink shadow-sm" : "text-ink-2")}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
        <Button onClick={() => setChoosing(true)} className="self-start" data-tour="routine-new">
          <Plus /> Nouvelle routine
        </Button>
        </div>
      </div>

      {VIEWS.length > 1 && (
        <div className="mt-4 flex w-fit max-w-full overflow-x-auto rounded-xl bg-soft p-1" role="tablist" aria-label="Routines">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              onClick={() => setView(v.id)}
              className={cn("shrink-0 rounded-[10px] px-3 py-1.5 text-[13px] font-semibold", view === v.id ? "bg-card text-ink shadow-sm" : "text-ink-2")}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      {EVENT_TRIGGERS && view === "event" ? (
        <ExpertTriggers agentId={agentId} expert={{ profileId: expertKey, name: expert.name }} createKey={newTrigger} />
      ) : !routines ? (
        <div className={cn(panel, "flex flex-col items-center gap-3 py-12 text-center text-sm text-ink-3")}>
          {loadError ? (
            <>
              <p className="text-ink-2">Impossible de charger les routines.</p>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Réessayer
              </Button>
            </>
          ) : (
            <p className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement des routines…
            </p>
          )}
        </div>
      ) : (
        <>
          {recipes && layout === "liste" && (
            <RoutineRecipes
              offers={recipes.offers}
              missing={recipes.missing}
              busyId={busyId}
              onActivate={(o) => void activate(o)}
              onCustomize={(o) =>
                setEditing(
                  o.routine
                    ? { routine: o.routine, key: Date.now(), activate: true }
                    : { routine: null, key: Date.now(), template: { name: o.recipe.name, task: o.recipe.task, schedule: o.schedule } }
                )
              }
            />
          )}
          {layout === "semaine" ? (
            <>
              {team.length > 1 && (
                <div className="mt-4 flex w-fit rounded-xl bg-soft p-1" role="tablist" aria-label="Experts affichés">
                  {([["un", expert.name], ["tous", "Tous les Experts"]] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={scope === id}
                      onClick={() => setScope(id)}
                      className={cn("rounded-[10px] px-3 py-1.5 text-[13px] font-semibold", scope === id ? "bg-card text-ink shadow-sm" : "text-ink-2")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {scope === "tous" && unread.length > 0 && (
                <p className="mb-2 text-xs text-ink-3">Routines non lues : {unread.join(", ")}.</p>
              )}
              <RoutinesWeek
                experts={weekExperts}
                onOpen={(e, r) => {
                  setCard({ key: e.key, id: r.id });
                }}
              />
            </>
          ) : active.length + suggested.length > 0 ? (
            <RoutinesList routines={[...active, ...suggested]} expertName={expert.name} {...actions} />
          ) : (
            !recipes?.offers.length && (
              <section className={panel}>
                <p className="text-sm text-ink-3">Aucune routine pour l’instant. Créez la première.</p>
              </section>
            )
          )}
        </>
      )}

      {choosing && (
        <RoutineKindDialog
          expertName={expert.name}
          onClose={() => setChoosing(false)}
          onPick={(kind) => {
            setChoosing(false);
            if (kind === "send") {
              setSendingRoutine(true);
            } else if (kind === "schedule") {
              setView("schedule");
              setEditing({ routine: null, key: Date.now() });
            } else {
              setView("event");
              setNewTrigger(Date.now());
            }
          }}
        />
      )}

      {sendingRoutine && (
        <SendDialog
          mode="routine"
          agentId={agentId}
          profileId={expertKey}
          expertName={expert.name}
          onClose={() => setSendingRoutine(false)}
          onSend={(text) => {
            setSendingRoutine(false);
            router.push(`${agentTabPath(agentId, "chat", expertKey)}?dire=${encodeURIComponent(text)}`);
          }}
        />
      )}

      {card && shownCard && (
        <RoutineCard
          expert={shownCard.expert}
          routine={shownCard.routine}
          busy={busyId === card.id}
          onClose={() => setCard(null)}
          onEdit={() => {
            setCard(null);
            setEditing({ routine: shownCard.routine, key: Date.now() });
          }}
          onToggle={() => toggle(shownCard.routine, !shownCard.routine.enabled)}
          onRunNow={() => void runNow(shownCard.routine)}
          onVisit={
            cardOwner
              ? () => {
                  setCard(null);
                  router.push(agentTabPath(cardOwner.agentId, "routines", cardOwner.profileId));
                }
              : undefined
          }
        />
      )}

      {editing && (
        <RoutineDialog
          key={editing.key}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          agentId={agentId}
          expert={expert}
          routine={editing.routine}
          template={editing.template}
          onSaved={(r) => {
            replace(r);
            if (editing.activate && !r.enabled) toggle(r, true);
            else toast.success(editing.routine ? "Routine enregistrée." : `Routine créée : ${r.name}.`);
          }}
        />
      )}

      {asking && (
        <RoutineSendDialog
          agentId={agentId}
          profileId={expertKey}
          routineName={asking.routine.name}
          routineTask={asking.routine.task}
          grant={grants?.[asking.routine.id] ?? null}
          activating={asking.activating}
          onClose={() => setAsking(null)}
          onConfirm={(choice) => answerSends(asking.routine, choice, asking.activating)}
        />
      )}

      {history && <RoutineHistoryDialog agentId={agentId} profileId={expertKey} routine={history} onClose={() => setHistory(null)} />}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={removing ? `Supprimer « ${removing.name} » ?` : ""}
        description={`${expert.name} ne fera plus cette tâche. Ses résultats passés restent dans ses conversations.`}
        confirmText="Supprimer"
        destructive
        onConfirm={remove}
      />
    </div>
  );
}
