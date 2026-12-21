"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useExperts, type InitialExperts, type UseExperts } from "@/components/experts/useExperts";
import { renamesOf, setRenames } from "@/lib/expert-renames";

const ExpertsContext = createContext<UseExperts | null>(null);

/**
 * Les Experts de l'utilisateur, lus UNE fois pour tout le cadre : le menu, l'accueil et l'espace
 * d'un expert lisent la même liste. Lire les profils d'une instance peut coûter un `exec` ; le
 * faire une fois par écran, pas une fois par composant.
 */
export function ExpertsProvider({ children, initial }: { children: ReactNode; initial: InitialExperts | null }) {
  const { current } = useWorkspace();
  const value = useExperts(current?.id, initial);
  // Before the children draw: every title they show finds the new names at once.
  setRenames(renamesOf(value.experts));
  return <ExpertsContext.Provider value={value}>{children}</ExpertsContext.Provider>;
}

export function useExpertsContext(): UseExperts {
  const ctx = useContext(ExpertsContext);
  if (!ctx) throw new Error("useExpertsContext must be used within an ExpertsProvider");
  return ctx;
}

/** The list when a provider is there, else none: for a view that also renders outside the app's frame. */
export function useExpertsIfAny(): UseExperts["experts"] {
  return useContext(ExpertsContext)?.experts ?? [];
}
