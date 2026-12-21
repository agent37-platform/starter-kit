"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Loading from "@/app/(app)/experts/[agentId]/[[...onglet]]/loading";

// An Expert's page the server could not match to the member's instance on this load (Leslie, 30/11:
// « Page introuvable » on Sèna, in the menu, after a new tab). Most often the back office answered late
// or not at all: the same page is asked again twice, then the member lands on the home page, where
// all their Experts are. Never a « Page introuvable » for an Expert of the menu.
const TRIES = 2;
const KEY = "yelema:expert-retry";

export function ExpertRetry() {
  const router = useRouter();
  useEffect(() => {
    const path = window.location.pathname;
    let seen: { path: string; n: number } | null = null;
    try {
      seen = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    } catch {
      seen = null;
    }
    const n = seen && seen.path === path ? seen.n : 0;
    const t = setTimeout(() => {
      if (n < TRIES) {
        try {
          sessionStorage.setItem(KEY, JSON.stringify({ path, n: n + 1 }));
        } catch {}
        router.refresh();
      } else {
        try {
          sessionStorage.removeItem(KEY);
        } catch {}
        router.replace("/");
      }
    }, 600 * (n + 1));
    return () => clearTimeout(t);
  }, [router]);
  return <Loading />;
}
