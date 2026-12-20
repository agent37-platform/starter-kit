"use client";

import { useCoffretMode } from "@/components/noel/useCoffret";
import { cn } from "@/lib/utils";

/** The line under every chat bar, like Claude's (Leslie, 01/12, option A): who answers is an AI, and may be wrong.
 *  With an Expert, its first name; in the company chat, no name. */
export function aiNoticeText(name?: string | null, tu = false): string {
  // « Père Noël » garde son nom entier (test du coffret, 19/12 : « Père est une IA… »).
  const whole = name?.trim().replace(/\s+/g, " ");
  const first = whole && /^p[eè]re\s/i.test(whole) ? whole : whole?.split(" ")[0];
  return first
    ? `${first} est une IA et peut faire des erreurs. ${tu ? "Vérifie" : "Vérifiez"} les informations importantes.`
    : `L’IA peut faire des erreurs. ${tu ? "Vérifie" : "Vérifiez"} les informations importantes.`;
}

export function AiNotice({ name, className }: { name?: string | null; className?: string }) {
  return (
    <p data-ai-notice="" className={cn("mt-1.5 px-2 text-center text-[12px] leading-4 text-ink-3", className)}>
      {aiNoticeText(name, useCoffretMode())}
    </p>
  );
}
