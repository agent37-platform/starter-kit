"use client";

import { useEffect, useState } from "react";
import { cached, cachedFetch, forget, subscribe } from "@/lib/client-cache";
import { coffretMode, isCompanyAccess, type MemberCard } from "@/lib/coffret";
import { useOptionalWorkspace } from "@/components/WorkspaceProvider";
import { usePublicConfig } from "@/components/PublicConfigProvider";

// Les cartes de coffret du membre : une lecture par onglet (5 min). Sur cet appareil, on garde aussi le fait
// d'en avoir, pour que le menu ne montre pas l'équipe un instant avant de la cacher.
const KEY = "noel:cards";
const FLAG = "yelema.coffret";
const TTL_MS = 5 * 60_000;

async function load(): Promise<MemberCard[]> {
  const res = await fetch("/api/noel/cards", { cache: "no-store" });
  if (!res.ok) return [];
  const body = (await res.json().catch(() => null)) as { data?: MemberCard[] } | null;
  return Array.isArray(body?.data) ? body.data : [];
}

function remembered(): boolean {
  try {
    return localStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

/** Relit les cartes tout de suite (une conversation vient d'être refusée comme fermée) ; chaque écran suit. */
export function refreshCoffretCards(): void {
  forget(KEY);
  void cachedFetch(KEY, load, TTL_MS).catch(() => undefined);
}

/** Les cartes (null tant qu'elles ne sont pas lues) ; hors connexion par le back-office, aucune. */
export function useCoffretCards(): MemberCard[] | null {
  const backoffice = usePublicConfig().authVia === "backoffice";
  const [cards, setCards] = useState<MemberCard[] | null>(() => cached<MemberCard[]>(KEY) ?? null);
  useEffect(() => {
    if (!backoffice) return setCards([]);
    let live = true;
    const seen = (list: MemberCard[]) => {
      if (!live) return;
      setCards(list);
      try {
        localStorage.setItem(FLAG, coffretMode(list) ? "1" : "0");
      } catch {}
    };
    const off = subscribe<MemberCard[]>(KEY, seen);
    cachedFetch(KEY, load, TTL_MS)
      .then(seen)
      .catch(() => live && setCards([]));
    return () => {
      live = false;
      off();
    };
  }, [backoffice]);
  return cards;
}

/** Ce que cet appareil a retenu du mode coffret, en attendant la lecture des cartes. */
export function useRememberedCoffret(): boolean {
  const [flag, setFlag] = useState(false);
  useEffect(() => setFlag(remembered()), []);
  return flag;
}

/** Mode coffret : au moins une carte non annulée. Rien qui montre d'autres personnes (équipe, salons, membres). */
export function useCoffretMode(): boolean {
  const cards = useCoffretCards();
  const flag = useRememberedCoffret();
  // Test du coffret (robot, 20/12) : au premier chargement, l'app se montrait 4 à 7 s comme hors coffret. Le compte
  // d'une entreprise du coffret (« Accès E001 ») le dit dès le serveur, avant toute lecture des cartes.
  const account = isCompanyAccess(useOptionalWorkspace()?.userEmail);
  return cards ? coffretMode(cards) : flag || account;
}
