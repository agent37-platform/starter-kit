-- Un espace peut avoir plusieurs instances sans propriétaire (entreprise, équipes : le coffret de Noël en compte une par
-- entreprise). L'index posé à la main en limitait une par espace : chaque instance de plus n'avait pas sa ligne, son
-- jeton apps était refusé (401). Retiré en prod le 20/12/2026 ; « une instance par propriétaire » reste.
drop index if exists public.agents_one_workspace_agent_idx;
