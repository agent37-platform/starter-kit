"use client";

import { useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { DEPARTMENTS, NETWORKS, PEOPLE, ROLES, SENIORITY } from "@/lib/company-chat-request";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// « Demander l'ouverture du chat d'entreprise » (Leslie, 13/12: « plus choisissable, pas un texte », with the
// departments, roles and seniority, and « Autre » everywhere): choices only, each list with its own « + Autre ».
export function CompanyChatRequestDialog({ company, onClose, onSent }: { company: string; onClose: () => void; onSent: () => void }) {
  const [people, setPeople] = useState<string>("");
  const [lists, setLists] = useState<Record<string, string[]>>({ departments: [], roles: [], seniority: [], networks: [] });
  const [extra, setExtra] = useState<Record<string, string[]>>({ people: [], departments: [], roles: [], seniority: [], networks: [] });
  const [typing, setTyping] = useState<{ field: string; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = (field: string, v: string) =>
    setLists((l) => ({ ...l, [field]: l[field].includes(v) ? l[field].filter((x) => x !== v) : [...l[field], v] }));

  function addOther() {
    if (!typing) return;
    const v = typing.text.trim().slice(0, 60);
    setTyping(null);
    if (!v) return;
    setExtra((e) => ({ ...e, [typing.field]: e[typing.field].includes(v) ? e[typing.field] : [...e[typing.field], v] }));
    if (typing.field === "people") setPeople(v);
    else toggle(typing.field, v);
  }

  const chip = (on: boolean) =>
    cn("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors", on ? "border-brand bg-tint text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-soft");

  const other = (field: string) =>
    typing?.field === field ? (
      <input
        autoFocus
        value={typing.text}
        maxLength={60}
        onChange={(e) => setTyping({ field, text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addOther();
          } else if (e.key === "Escape") {
            // Closes this field only, never the whole request.
            e.preventDefault();
            e.stopPropagation();
            setTyping(null);
          }
        }}
        onBlur={addOther}
        placeholder="Précisez"
        className="min-h-9 w-36 rounded-full border border-brand px-3 text-[13px] outline-none"
      />
    ) : (
      <button type="button" onClick={() => setTyping({ field, text: "" })} className={cn(chip(false), "border-dashed")}>
        <Plus className="size-3.5" /> Autre
      </button>
    );

  const group = (title: string, field: string, options: readonly string[], one = false) => (
    <fieldset className="space-y-2">
      <legend className="text-[13px] font-semibold text-ink">{title}</legend>
      <div className="flex flex-wrap gap-1.5">
        {[...options, ...extra[field]].map((o) => {
          const on = one ? people === o : lists[field].includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => (one ? setPeople(o) : toggle(field, o))} className={chip(on)}>
              {on && <Check className="size-3.5" />}
              {o}
            </button>
          );
        })}
        {other(field)}
      </div>
    </fieldset>
  );

  async function send() {
    setBusy(true);
    try {
      await apiFetch("/api/company-chat/request", { method: "POST", body: JSON.stringify({ people, ...lists, note }) });
      toast.success("Demande envoyée. L’équipe Yelema vous répond pour ouvrir le chat d’entreprise.");
      onSent();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Ouvrir le chat d’entreprise</DialogTitle>
          <DialogDescription>Qui l’utilisera chez {company} ? L’équipe Yelema prépare l’ouverture avec vous.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {group("Combien de collègues ?", "people", PEOPLE, true)}
          {group("Quels départements ?", "departments", DEPARTMENTS)}
          {group("Quels rôles ?", "roles", ROLES)}
          {group("Leur ancienneté", "seniority", SENIORITY)}
          {group("Où échangent-ils aujourd’hui ?", "networks", NETWORKS)}
          <label className="block space-y-2">
            <span className="text-[13px] font-semibold text-ink">Autre chose à nous dire</span>
            <textarea
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
            />
          </label>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={() => void send()} disabled={!people || busy}>
            {busy && <Loader2 className="animate-spin" />} Envoyer la demande
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
