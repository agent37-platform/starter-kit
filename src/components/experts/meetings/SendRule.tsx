"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Check, ChevronDown, Globe, Loader2, Send, User } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import type { SenderChoice } from "@/lib/meetings/audience";
import type { SendRule as Rule } from "@/lib/meetings/send-rule";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Picker } from "@/components/ui/picker";

interface RuleAnswer {
  rule: Rule;
  company: string | null;
  summary: string;
  me: string | null;
  expert: { address: string; canSend: boolean } | null;
  connected: { id: string; label: string; email: string }[];
}

const EXPERT_SENDER = "expert";
const senderValue = (s: SenderChoice | null) => (!s ? "" : s.kind === "expert" ? EXPERT_SENDER : s.account);
const senderOf = (value: string): SenderChoice => (value === EXPERT_SENDER ? { kind: "expert" } : { kind: "connected", account: value });

function Toggle({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-brand" : "bg-soft-2")}
    >
      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

function Row({ icon, tint, title, detail, on, onToggle }: { icon: React.ReactNode; tint: string; title: string; detail: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-ink", tint)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{title}</span>
        <span className="block truncate text-[12.5px] text-ink-3">{detail}</span>
      </span>
      <Toggle on={on} onToggle={onToggle} label={title} />
    </div>
  );
}

function When({ on, label, onPick }: { on: boolean; label: string; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={cn("flex min-h-12 flex-1 items-center gap-3 rounded-2xl border px-3 text-left text-[14.5px] font-semibold", on ? "border-brand bg-tint text-ink" : "border-line bg-surface text-ink")}
    >
      <span className={cn("size-5 shrink-0 rounded-full border-2", on ? "border-[6px] border-brand" : "border-ink-3/40")} />
      {label}
    </button>
  );
}

/** The send rule of Réunions (Leslie, 02/12): who gets every compte rendu, members of the company and outsiders apart. */
export function SendRule({ agentId, profile, expertName }: { agentId: string; profile: string; expertName: string }) {
  const path = `/api/agents/${encodeURIComponent(agentId)}/meetings/envoi`;
  const [answer, setAnswer] = useState<RuleAnswer | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Pick<Rule, "auto" | "me" | "internal" | "external" | "sender"> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => apiFetch<RuleAnswer>(`${path}?profile=${encodeURIComponent(profile)}`).then(setAnswer), [path, profile]);
  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const senders = answer
    ? [...(answer.expert?.canSend ? [{ value: EXPERT_SENDER, label: answer.expert.address }] : []), ...answer.connected.map((c) => ({ value: c.id, label: c.email }))]
    : [];

  const openRule = () => {
    if (!answer) return;
    const r = answer.rule;
    const fallback = answer.expert?.canSend ? ({ kind: "expert" } as const) : answer.connected[0] ? ({ kind: "connected", account: answer.connected[0].id } as const) : null;
    setDraft({ auto: r.updatedAt ? r.auto : true, me: r.me, internal: r.internal, external: r.external, sender: r.sender ?? fallback });
    setError(null);
    setOpen(true);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const next = await apiFetch<RuleAnswer>(path, { method: "PUT", body: JSON.stringify({ profile, ...draft }) });
      setAnswer(next);
      setOpen(false);
      toast.success(next.rule.auto ? `${expertName} enverra chaque compte rendu : ${next.summary}.` : "Vous choisirez à chaque réunion.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const flip = (key: "me" | "internal" | "external") => setDraft((d) => (d ? { ...d, [key]: !d[key] } : d));
  const nobody = draft ? !draft.me && !draft.internal && !draft.external : true;
  const company = answer?.company || "l’entreprise";

  return (
    <>
      <button
        type="button"
        onClick={openRule}
        disabled={!answer}
        className="inline-flex h-9 max-w-full items-center gap-2 self-start rounded-full border border-line bg-surface px-3.5 text-[13.5px] font-semibold text-ink hover:bg-soft disabled:opacity-60"
      >
        <Send className="size-4 shrink-0 text-brand" aria-hidden />
        <span className="truncate">Envoi : {answer ? answer.summary : "…"}</span>
        <ChevronDown className="size-4 shrink-0 text-ink-3" aria-hidden />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto overflow-x-hidden p-5 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-lg">
          <DialogTitle className="pr-8 text-[18px] font-bold text-ink">Envoi des comptes rendus</DialogTitle>
          {draft && (
            <>
              <p className="text-[13px] font-semibold text-ink-2">Qui reçoit le compte rendu</p>
              <Row icon={<User className="size-5" />} tint="bg-soft" title="Moi" detail="avec les points d’attention" on={draft.me} onToggle={() => flip("me")} />
              <Row icon={<Building2 className="size-5" />} tint="bg-ok-pale" title={`Participants de ${company}`} detail="vos collègues présents à la réunion" on={draft.internal} onToggle={() => flip("internal")} />
              <Row icon={<Globe className="size-5" />} tint="bg-coral-pale" title="Participants externes" detail="clients, partenaires, fournisseurs" on={draft.external} onToggle={() => flip("external")} />
              <p className="mt-1 text-[13px] font-semibold text-ink-2">Quand</p>
              <div role="radiogroup" className="flex flex-col gap-2 sm:flex-row">
                <When on={draft.auto} label="Tout seul, après chaque réunion" onPick={() => setDraft({ ...draft, auto: true })} />
                <When on={!draft.auto} label="Je valide à chaque fois" onPick={() => setDraft({ ...draft, auto: false })} />
              </div>
              {draft.auto && (
                <>
                  <p className="mt-1 text-[13px] font-semibold text-ink-2">Depuis</p>
                  {senders.length ? (
                    <Picker value={senderValue(draft.sender)} onChange={(v) => setDraft({ ...draft, sender: senderOf(v) })} groups={[{ options: senders }]} placeholder="Choisir la boîte" label="Boîte d’envoi" />
                  ) : (
                    <p className="text-[13px] text-ko">Aucune boîte d’envoi branchée.</p>
                  )}
                </>
              )}
              {error && <p className="text-[13px] text-ko">{error}</p>}
              <div className="mt-2 flex justify-end gap-2 max-sm:flex-col-reverse">
                <Button variant="outline" className="rounded-full" onClick={() => setOpen(false)}>
                  Annuler
                </Button>
                <Button className="rounded-full" disabled={saving || nobody || (draft.auto && !draft.sender)} onClick={save}>
                  {saving ? <Loader2 className="animate-spin" /> : <Check />} Enregistrer
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
