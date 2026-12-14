"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CalendarPlus,
  ChevronDown,
  CreditCard,
  FilePen,
  FilePlus,
  FolderOpen,
  Globe,
  Hash,
  KeyRound,
  Link,
  Loader2,
  Mail,
  MailOpen,
  MailX,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  PencilLine,
  Plug,
  Plus,
  Repeat,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { AUTONOMIES, AUTONOMY_LABELS, FAMILIES, autonomyOf, choicesFor, setAll, setCell, setSenderExpert, type Autonomy, type SecuritySettings } from "@/lib/security";
import { cn } from "@/lib/utils";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import type { Expert } from "@/lib/types";

const ICONS: Record<string, LucideIcon> = {
  search: Search, globe: Globe, "mail-open": MailOpen, calendar: Calendar, "folder-open": FolderOpen, plug: Plug,
  "file-pen": FilePen, "file-plus": FilePlus, upload: Upload, "calendar-plus": CalendarPlus, repeat: Repeat, "pencil-line": PencilLine,
  mail: Mail, reply: Reply, "message-circle": MessageCircle, hash: Hash, megaphone: Megaphone, "messages-square": MessagesSquare, link: Link,
  "trash-2": Trash2, "mail-x": MailX, "credit-card": CreditCard, "key-round": KeyRound,
};
const TONE: Record<Autonomy, string> = {
  auto: "bg-[color-mix(in_srgb,var(--chart-3)_16%,transparent)] text-[color-mix(in_srgb,var(--chart-3)_70%,black)]",
  accord: "bg-[color-mix(in_srgb,var(--chart-2)_18%,transparent)] text-[color-mix(in_srgb,var(--chart-2)_65%,black)]",
  jamais: "bg-soft-2 text-ink-2",
};
const PROVIDERS: Record<string, string> = { gmail: "Gmail", outlook: "Outlook", agentmail: "Adresse de l’Expert" };
const keyOf = (e: Expert) => e.catalogueKey ?? e.profileId;

// Paramètres › Sécurité (Leslie, 13/12): « une sorte de grille, qui a l'autonomie, qui doit demander l'accord », by
// Expert grouped by cycle, for each kind of action; and the mailboxes the Experts send from, each with the Experts the
// admin chose (none by default, several may share one). Saved at the back office on every change.
export function SecurityView() {
  const { experts } = useExpertsContext();
  const [s, setS] = useState<SecuritySettings | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const [family, setFamily] = useState(0);
  const jump = (i: number) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-family="${i}"]`);
    const first = scroller.current?.querySelector<HTMLElement>(`[data-family="0"]`);
    if (el && first && scroller.current) scroller.current.scrollTo({ left: el.offsetLeft - first.offsetLeft, behavior: "smooth" });
    setFamily(i);
  };

  // Saves leave one at a time, the latest wins: a quick second change never comes back undone by the first reply.
  const confirmed = useRef<SecuritySettings | null>(null);
  const wanted = useRef<SecuritySettings | null>(null);
  const flushing = useRef(false);

  useEffect(() => {
    apiFetch<SecuritySettings>("/api/security")
      .then((got) => {
        confirmed.current = got;
        setS(got);
      })
      .catch(() => setError(true));
  }, []);

  function save(next: SecuritySettings) {
    wanted.current = next;
    setS(next);
    if (!flushing.current) void flush();
  }

  async function flush() {
    flushing.current = true;
    setSaving(true);
    try {
      while (wanted.current) {
        const send = wanted.current;
        wanted.current = null;
        try {
          const got = await apiFetch<SecuritySettings>("/api/security", { method: "PUT", body: JSON.stringify(send) });
          confirmed.current = got;
          if (!wanted.current) setS(got);
        } catch (e) {
          if (!wanted.current && confirmed.current) setS(confirmed.current);
          toast.error((e as Error).message);
        }
      }
    } finally {
      flushing.current = false;
      setSaving(false);
    }
  }

  const groups = useMemo(() => {
    const out = new Map<string, Expert[]>();
    for (const e of experts) {
      const label = e.cycle?.label ?? "";
      out.set(label, [...(out.get(label) ?? []), e]);
    }
    // The Experts without a cycle (Djénéba) first, without a heading.
    return [...out.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : 0));
  }, [experts]);

  if (error) return <p className="text-sm text-ink-3">Impossible de lire les réglages de sécurité.</p>;
  if (!s)
    return (
      <p className="flex items-center gap-2 text-sm text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Chargement…
      </p>
    );

  const block = "rounded-[22px] border bg-card p-4 sm:p-6";
  const head = (Icon: LucideIcon, title: string, sub: string) => (
    <div className="mb-4 flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-soft text-ink-2">
        <Icon className="size-5" />
      </span>
      <div>
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        <p className="text-[13px] text-ink-3">{sub}</p>
      </div>
      {saving && <Loader2 className="ml-auto size-4 animate-spin text-ink-3" />}
    </div>
  );

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Sécurité</h1>

      <section className={block}>
        {head(ShieldCheck, "Autonomie des Experts", "Ce que chaque Expert fait seul, et ce pour quoi il vous demande votre accord.")}
        <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Familles d’actions">
          {FAMILIES.map((f, i) => (
            <button key={f.label} type="button" role="tab" aria-selected={family === i} onClick={() => jump(i)} className={cn("rounded-full border px-3 py-1.5 text-[13px] font-medium", family === i ? "border-brand bg-tint text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-soft")}>
              {f.label} <span className="text-ink-3">{f.actions.length}</span>
            </button>
          ))}
        </div>
        <div ref={scroller} className="overflow-x-auto rounded-2xl border border-line">
          <table className="border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr>
                <th rowSpan={2} className="sticky left-0 z-10 min-w-36 border-b border-r border-line bg-card px-3 py-2 text-left font-medium text-ink-3">
                  Expert
                </th>
                {FAMILIES.map((f, i) => (
                  <th key={f.label} data-family={i} colSpan={f.actions.length} className="border-b border-l border-line bg-soft px-3 py-2 text-left text-xs font-semibold text-ink-2">
                    {f.label}
                  </th>
                ))}
              </tr>
              <tr>
                {FAMILIES.flatMap((f, fi) =>
                  f.actions.map((a, ai) => {
                    const Icon = ICONS[a.icon] ?? Plug;
                    return (
                      <th key={a.id} className={cn("min-w-24 border-b border-line px-1.5 py-2 text-center text-[11.5px] font-medium leading-tight text-ink-2", ai === 0 && fi > 0 && "border-l")}>
                        <Icon className="mx-auto mb-1 size-4" />
                        {a.label}
                      </th>
                    );
                  })
                )}
              </tr>
            </thead>
            <tbody>
              {groups.map(([cycle, list]) => (
                <GroupRows key={cycle} cycle={cycle} experts={list} s={s} onCell={(e, a, v) => save(setCell(s, e, a, v))} />
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
          <span>Pour tous :</span>
          {AUTONOMIES.map((v) => (
            <button key={v} type="button" onClick={() => save(setAll(s, experts.map(keyOf), v))} className={cn("rounded-full px-3 py-1 text-xs font-semibold", TONE[v])}>
              Tout {AUTONOMY_LABELS[v].toLowerCase()}
            </button>
          ))}
          <span>Autonome : envoie seul vers votre entreprise, demande pour le reste. Payer, supprimer, changer un accès : jamais seul.</span>
        </div>
      </section>

      <section className={block}>
        {head(Send, "Adresses d’envoi", "Les boîtes connectées d’où vos Experts peuvent écrire, et les Experts que vous choisissez pour chacune.")}
        {s.senders.length === 0 ? (
          <p className="text-sm text-ink-3">Aucune boîte connectée. Connectez Gmail ou Outlook dans Intégrations.</p>
        ) : (
          <div className="divide-y divide-line rounded-2xl border border-line">
            {s.senders.map((x) => (
              <div key={x.address} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  checked={x.enabled}
                  aria-label={`Autoriser ${x.address}`}
                  onChange={() => save({ ...s, senders: s.senders.map((y) => (y.address === x.address ? { ...y, enabled: !y.enabled } : y)) })}
                  className="size-4 accent-[var(--brand)]"
                />
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium text-ink">{x.address}</p>
                  <p className="text-xs text-ink-3">{PROVIDERS[x.provider] ?? "E-mail"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {x.experts.map((k) => {
                    const e = experts.find((t) => keyOf(t) === k);
                    return (
                      <span key={k} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pl-0.5 pr-2 text-[12.5px] text-ink">
                        {e && <ExpertAvatar expert={e} size="xs" />}
                        {e?.displayName ?? k}
                        <button type="button" aria-label={`Retirer ${e?.displayName ?? k}`} onClick={() => save(setSenderExpert(s, x.address, k, false))} className="text-ink-3 hover:text-ink">
                          <X className="size-3" />
                        </button>
                      </span>
                    );
                  })}
                  <ChooseExpert experts={experts.filter((e) => !x.experts.includes(keyOf(e)))} onPick={(k) => save(setSenderExpert(s, x.address, k, true))} />
                </div>
              </div>
            ))}
          </div>
        )}
        <label className="mt-4 flex items-center gap-2 text-[13px] text-ink-2">
          Au plus
          <input
            type="number"
            min={1}
            max={500}
            key={s.dailyCap}
            defaultValue={s.dailyCap}
            onBlur={(e) => {
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n !== s.dailyCap) save({ ...s, dailyCap: n });
              else e.target.value = String(s.dailyCap);
            }}
            className="h-11 w-20 rounded-lg border border-line bg-surface px-2 text-center"
          />
          envois par jour et par Expert
        </label>
      </section>
    </div>
  );
}

function GroupRows({ cycle, experts, s, onCell }: { cycle: string; experts: Expert[]; s: SecuritySettings; onCell: (expert: string, action: string, v: Autonomy) => void }) {
  const span = FAMILIES.reduce((n, f) => n + f.actions.length, 0);
  return (
    <>
      {cycle && (
        <tr>
          <td className="sticky left-0 z-10 border-b border-line bg-soft px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{cycle}</td>
          <td colSpan={span} className="border-b border-line bg-soft" />
        </tr>
      )}
      {experts.map((e) => (
        <tr key={e.profileId}>
          <td className="sticky left-0 z-10 border-b border-r border-line bg-card px-3 py-2">
            <span className="flex items-center gap-2 font-semibold text-ink">
              <ExpertAvatar expert={e} size="xs" /> {e.displayName}
            </span>
          </td>
          {FAMILIES.flatMap((f, fi) =>
            f.actions.map((a, ai) => (
              <td key={a.id} className={cn("border-b border-line px-1 py-2 text-center", ai === 0 && fi > 0 && "border-l")}>
                <Cell value={autonomyOf(s, keyOf(e), a.id)} choices={choicesFor(a.id)} label={`${e.displayName}, ${a.label}`} onChange={(v) => onCell(keyOf(e), a.id, v)} />
              </td>
            ))
          )}
        </tr>
      ))}
    </>
  );
}

function Cell({ value, choices, label, onChange }: { value: Autonomy; choices: readonly Autonomy[]; label: string; onChange: (v: Autonomy) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (ev: MouseEvent) => !ref.current?.contains(ev.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" aria-label={`${label} : ${AUTONOMY_LABELS[value]}`} aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11.5px] font-semibold", TONE[value])}>
        {AUTONOMY_LABELS[value]} <ChevronDown className="size-3" />
      </button>
      {open && (
        <div className="absolute left-1/2 top-full z-20 mt-1 w-32 -translate-x-1/2 rounded-xl border bg-card p-1 shadow-lg">
          {AUTONOMIES.map((v) => {
            const off = !choices.includes(v);
            return (
              <button
                key={v}
                type="button"
                disabled={off}
                title={off ? "Toujours avec votre accord" : undefined}
                onClick={() => {
                  setOpen(false);
                  if (v !== value) onChange(v);
                }}
                className={cn("block w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-soft disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent", v === value && "font-semibold")}
              >
                {AUTONOMY_LABELS[v]}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ChooseExpert({ experts, onPick }: { experts: Expert[]; onPick: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!experts.length) return null;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:bg-soft">
        <Plus className="size-3" /> Choisir
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 max-h-64 w-52 overflow-y-auto rounded-xl border bg-card p-1 shadow-lg">
          {experts.map((e) => (
            <button
              key={e.profileId}
              type="button"
              onClick={() => {
                setOpen(false);
                onPick(keyOf(e));
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-soft"
            >
              <ExpertAvatar expert={e} size="xs" /> {e.displayName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
