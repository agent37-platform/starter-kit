"use client";

import { useEffect, useMemo, useState } from "react";
import { expertCycle } from "@/lib/expert-cycle";
import { scenariosFor, type TrainingScenario } from "@/lib/training";
import type { Expert } from "@/lib/types";

/** Les scénarios d'un Expert : ceux qu'il a préparés pour le membre d'abord, puis ceux de son cycle. */
export function useTrainingScenarios(expert: Expert | null, round = 0): TrainingScenario[] {
  const [own, setOwn] = useState<{ key: string; list: TrainingScenario[] }>({ key: "", list: [] });
  const key = expert ? `${expert.agentId}/${expert.profileId}` : "";
  useEffect(() => {
    if (!expert) return;
    let off = false;
    fetch(`/api/agents/${encodeURIComponent(expert.agentId)}/experts/${encodeURIComponent(expert.profileId)}/entrainement`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { scenarios?: TrainingScenario[] } | null) => !off && setOwn({ key: `${expert.agentId}/${expert.profileId}`, list: Array.isArray(b?.scenarios) ? b.scenarios : [] }))
      .catch(() => undefined);
    return () => {
      off = true;
    };
    // L'Expert peut en ajouter pendant la conversation : relu à chaque ouverture du menu (`round`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round]);
  const cycle = expert ? (expertCycle(expert)?.name ?? null) : null;
  return useMemo(() => (expert ? [...(own.key === key ? own.list : []), ...scenariosFor(expert.catalogueKey ?? "", cycle)] : []), [expert, own, key, cycle]);
}
