"use client";

import { useEffect } from "react";
import { cardOfProfile, isCompanyAccess, welcomeOf, type MemberCard } from "@/lib/coffret";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useCoffretCards, useRememberedCoffret } from "./useCoffret";

// La conversation d'une carte : vide, elle s'ouvre sur l'accueil de l'Expert, affiché tout de suite (écrit à l'avance,
// adressé à l'inscrit dont le prénom a été gardé à l'entrée) ; l'Expert répond au premier message. Une carte fermée se lit sans écrire.

// Par onglet : la première ouverture n'est datée qu'une fois par profil.
const dated = new Set<string>();

export interface CoffretChat { card: MemberCard | null; closed: boolean; welcome: string | null; pending: boolean }

export function useCoffretChat(args: { profile: string | null; empty: boolean }): CoffretChat {
  const { profile, empty } = args;
  const cards = useCoffretCards();
  const flagged = useRememberedCoffret();
  const { userEmail, userFirstName } = useWorkspace();
  const card = cardOfProfile(cards, profile);
  const welcome = card && card.state === "active" && empty ? welcomeOf(card, isCompanyAccess(userEmail) ? userFirstName : null) : null;

  useEffect(() => {
    if (!welcome || !profile || dated.has(profile)) return;
    dated.add(profile);
    void fetch("/api/noel/opening", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile }), cache: "no-store" }).catch(() => dated.delete(profile));
  }, [welcome, profile]);

  return {
    card,
    closed: card?.state === "closed",
    welcome,
    // Cartes pas encore lues sur un appareil déjà en mode coffret : rien ne part avant de savoir si la carte est fermée.
    pending: cards === null && flagged,
  };
}
