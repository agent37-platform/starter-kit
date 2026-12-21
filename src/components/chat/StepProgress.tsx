"use client";

import { Check } from "lucide-react";
import type { StepLine } from "@/lib/step-line";

/**
 * « Bien démarrer », where the member is: one dot per step, ticked when done, ringed for the current one, joined by a
 * line that fills as they go (Leslie, 05/12: the bar of characters read as a dotted smear).
 */
export function StepProgress({ step }: { step: StepLine }) {
  const { current, total, title } = step;
  return (
    <div className="mb-3 max-w-[460px] rounded-2xl border border-line bg-surface px-4 py-3" role="group" aria-label={`Étape ${current} sur ${total}${title ? `, ${title}` : ""}`}>
      <div className="flex items-center" aria-hidden>
        {Array.from({ length: total }, (_, i) => {
          const n = i + 1;
          const state = n < current ? "done" : n === current ? "now" : "next";
          return (
            <div key={n} className={`flex items-center ${n < total ? "flex-1" : ""}`}>
              <span
                className={
                  state === "done"
                    ? "grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-on-brand"
                    : state === "now"
                      ? "grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-brand bg-surface text-[13px] font-semibold text-brand-ink shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-brand)_14%,transparent)]"
                      : "grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line bg-surface text-[12px] font-medium text-ink-3"
                }
              >
                {state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : n}
              </span>
              {n < total && <span className={`mx-1 h-[2px] flex-1 rounded-full ${n < current ? "bg-brand" : "bg-line"}`} />}
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 flex items-baseline gap-2 text-[14px]">
        <span className="shrink-0 text-ink-3">Étape {current} sur {total}</span>
        {title && <span className="truncate font-semibold text-ink">{title}</span>}
      </div>
    </div>
  );
}
