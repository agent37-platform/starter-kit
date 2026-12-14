"use client";

import type { ConfigField, ConfigValues } from "@/lib/trigger-types";
import { Input } from "@/components/ui/input";
import { Picker } from "@/components/ui/picker";

// Réglage d'un événement d'application (dossier, canal, intervalle…) : un champ par entrée du schéma Composio.
export function TriggerConfigFields({ fields, values, onChange }: { fields: ConfigField[]; values: ConfigValues; onChange: (key: string, value: string | boolean) => void }) {
  if (!fields.length) return null;
  return (
    <div className="grid gap-2 rounded-xl bg-soft px-4 py-3">
      {fields.map((f) => {
        const hint = [f.required ? "obligatoire" : "facultatif", f.default !== null ? `par défaut : ${String(f.default)}` : null].filter(Boolean).join(" · ");
        const value = values[f.key];
        return (
          <div key={f.key}>
            {f.type === "boolean" ? (
              <label className="flex items-center gap-2 text-[14px] text-ink-2">
                <input type="checkbox" className="size-4 accent-primary" checked={value === true} onChange={(e) => onChange(f.key, e.target.checked)} />
                {f.title}
              </label>
            ) : f.enum ? (
              <Picker
                label={f.title}
                placeholder={`${f.title} (${hint})`}
                value={typeof value === "string" ? value : ""}
                onChange={(v) => onChange(f.key, v)}
                groups={[{ options: [...(f.required ? [] : [{ value: "", label: "Par défaut" }]), ...f.enum.map((v) => ({ value: v, label: v }))] }]}
                className="w-full"
              />
            ) : (
              <Input
                aria-label={f.title}
                placeholder={`${f.title}${f.type === "string[]" ? " (séparés par des virgules)" : ""} — ${hint}`}
                inputMode={f.type === "integer" || f.type === "number" ? "decimal" : undefined}
                value={typeof value === "string" ? value : ""}
                onChange={(e) => onChange(f.key, e.target.value)}
              />
            )}
            {f.description && <p className="mt-0.5 text-[12px] text-ink-3">{f.description}</p>}
          </div>
        );
      })}
    </div>
  );
}
