"use client";

import { useState } from "react";
import { MapPin, Pencil, Phone, Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { BLANK_PERSONA, DECORS, DIFFICULTY_LABEL, isFeminine, TRAITS, type DecorId, type Difficulty, type Persona, type TrainingChoice, type TrainingScenario } from "@/lib/training";

/**
 * « Qui est en face de vous ? » (Leslie, 02/12) : le scénario (ceux du cycle de l'Expert, ceux qu'il a préparés,
 * ou « Autre » écrit sur place), son client modifiable, la difficulté, puis « Appeler ». À droite, le client dans
 * son décor.
 */
export function TrainingSetup(p: {
  open: boolean;
  expert: { name: string; photoUrl: string | null };
  scenarios: TrainingScenario[];
  /** Le scénario choisi dans le menu, ou « autre ». */
  initial: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onStart: (choice: TrainingChoice) => void;
}) {
  const find = (id: string) => p.scenarios.find((x) => x.id === id) ?? null;
  const [pick, setPick] = useState<string>(find(p.initial) ? p.initial : "autre");
  const [draft, setDraft] = useState<Persona>(find(p.initial)?.persona ?? BLANK_PERSONA);
  const [label, setLabel] = useState("");
  const [goal, setGoal] = useState("");
  const [editing, setEditing] = useState(!find(p.initial));
  const [difficulty, setDifficulty] = useState<Difficulty>("realiste");
  const [objection, setObjection] = useState("");

  const choose = (id: string) => {
    setPick(id);
    const sc = find(id);
    setDraft(sc?.persona ?? BLANK_PERSONA);
    setEditing(!sc);
  };
  const set = <K extends keyof Persona>(k: K, v: Persona[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const toggleTrait = (t: string) => set("traits", draft.traits.includes(t) ? draft.traits.filter((x) => x !== t) : [...draft.traits, t].slice(0, 4));
  const addObjection = () => {
    const v = objection.trim();
    if (!v || draft.objections.length >= 6) return;
    set("objections", [...draft.objections, v.replace(/^«\s*|\s*»$/g, "")]);
    setObjection("");
  };
  const chosen = find(pick);
  const il = isFeminine(draft) ? "elle" : "il";
  const decor = DECORS[draft.decor];
  const ready = draft.name.trim().length > 0 && (chosen !== null || label.trim().length > 0);
  const who = [draft.name.trim(), draft.role.trim()].filter(Boolean).join(", ");

  return (
    <Dialog open={p.open} onOpenChange={(o) => !o && p.onClose()}>
      <DialogContent className="gap-0 overflow-hidden p-0 max-sm:inset-0 max-sm:h-[100dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 sm:max-w-[1080px]">
        <div className="grid max-h-[min(860px,100dvh)] min-h-0 sm:grid-cols-[480px_1fr]" data-training-setup="">
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-7 py-6 max-sm:px-4 max-sm:pb-28">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.expert.photoUrl && <img src={p.expert.photoUrl} alt="" className="size-10 rounded-full object-cover object-[50%_18%]" />}
              <div className="min-w-0">
                <p className="text-[14px] font-bold leading-tight">{p.expert.name}</p>
                <p className="text-[12.5px] text-ink-3">S’entraîner</p>
              </div>
            </div>
            <DialogTitle className="font-display text-[24px] font-bold leading-tight">Qui est en face de vous ?</DialogTitle>
            <DialogDescription className="sr-only">Choisissez la situation et le client, puis appelez.</DialogDescription>

            <Field label="Le scénario">
              <div className="flex flex-wrap gap-2">
                {p.scenarios.map((x) => (
                  <Chip key={x.id} on={x.id === pick} onClick={() => choose(x.id)}>
                    {x.label}
                  </Chip>
                ))}
                <Chip on={pick === "autre"} onClick={() => choose("autre")}>
                  <Plus className="mr-1 size-4" />
                  Autre
                </Chip>
              </div>
            </Field>

            {chosen ? (
              <div className="flex items-center gap-3 rounded-2xl border border-line p-2.5">
                <span className="size-14 shrink-0 rounded-xl bg-cover" style={{ backgroundImage: `url(${DECORS[draft.decor].src})`, backgroundPosition: DECORS[draft.decor].focus }} />
                <span className="min-w-0 flex-1 text-[13px] leading-snug text-ink-2">
                  <b className="block text-[14.5px] text-ink">{[draft.name, draft.role].filter(Boolean).join(", ")}</b>
                  {chosen.goal && `Objectif : ${chosen.goal}`}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
                <Field label="La situation">
                  <Input value={label} onChange={setLabel} placeholder="Vendre à un client" />
                </Field>
                <Field label="Votre objectif">
                  <Input value={goal} onChange={setGoal} placeholder="Obtenir un essai d’un mois" />
                </Field>
              </div>
            )}

            {editing ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
                  <Field label="Qui">
                    <Input value={draft.name} onChange={(v) => set("name", v)} placeholder="M. Traoré" />
                  </Field>
                  <Field label="Son métier">
                    <Input value={draft.role} onChange={(v) => set("role", v)} placeholder="Quincaillier" />
                  </Field>
                </div>
                <Field label="Où">
                  <Input value={draft.place} onChange={(v) => set("place", v)} placeholder="Sa quincaillerie, Treichville" />
                </Field>
                <Field label="Son caractère">
                  <div className="flex flex-wrap gap-2">
                    {TRAITS.map((t) => (
                      <Chip key={t} on={draft.traits.includes(t)} onClick={() => toggleTrait(t)}>
                        {t}
                      </Chip>
                    ))}
                  </div>
                </Field>
                <Field label={`Ce qu’${il} va vous dire`}>
                  <div className="flex flex-wrap gap-2">
                    {draft.objections.map((o) => (
                      <span key={o} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ko-pale pl-3 pr-1.5 text-[13.5px] font-semibold text-ko">
                        « {o} »
                        <button type="button" aria-label={`Retirer « ${o} »`} onClick={() => set("objections", draft.objections.filter((x) => x !== o))} className="grid size-6 place-items-center rounded-full hover:bg-black/5">
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ))}
                    {draft.objections.length < 6 && (
                      <form
                        className="flex"
                        onSubmit={(e) => {
                          e.preventDefault();
                          addObjection();
                        }}
                      >
                        <input
                          value={objection}
                          onChange={(e) => setObjection(e.target.value)}
                          onBlur={addObjection}
                          maxLength={120}
                          placeholder="+ Ajouter une phrase"
                          className="h-9 w-[200px] rounded-full border border-dashed border-line bg-surface px-3 text-[13.5px] outline-none placeholder:text-brand-ink focus:border-brand"
                        />
                      </form>
                    )}
                  </div>
                </Field>
                <Field label="Le décor">
                  <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-3">
                    {(Object.keys(DECORS) as DecorId[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => set("decor", d)}
                        aria-pressed={draft.decor === d}
                        className={cn("relative h-[58px] overflow-hidden rounded-xl border-2 bg-cover", draft.decor === d ? "border-brand ring-2 ring-tint" : "border-transparent")}
                        style={{ backgroundImage: `url(${DECORS[d].src})`, backgroundPosition: DECORS[d].focus }}
                      >
                        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-3 text-left text-[11px] font-bold text-white">{DECORS[d].label}</span>
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label={`Ce qu’${il} sait et ce qu’${il} pense`}>
                  <textarea
                    value={draft.about}
                    onChange={(e) => set("about", e.target.value)}
                    maxLength={600}
                    rows={2}
                    placeholder="Un quincaillier méfiant qui a déjà un fournisseur et ne veut pas changer"
                    className="w-full resize-none rounded-xl border border-line bg-surface px-3 py-2.5 text-[14px] leading-snug outline-none focus:border-brand"
                  />
                </Field>
              </>
            ) : (
              <Field
                label={`Ce qu’${il} sait et ce qu’${il} pense`}
                action={
                  <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-ink">
                    <Pencil className="size-3.5" />
                    Modifier
                  </button>
                }
              >
                <p className="rounded-xl border border-line bg-soft px-3 py-2.5 text-[14px] leading-snug text-ink-2">{draft.about}</p>
              </Field>
            )}

            <Field label="Difficulté">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => (
                  <Chip key={d} on={d === difficulty} onClick={() => setDifficulty(d)}>
                    {DIFFICULTY_LABEL[d]}
                  </Chip>
                ))}
              </div>
            </Field>

            {p.error && <p className="text-[13.5px] text-ko">{p.error}</p>}
            <button
              type="button"
              disabled={!ready || p.busy}
              onClick={() =>
                p.onStart({ scenario: chosen?.id ?? null, label: chosen?.label ?? label.trim(), goal: chosen?.goal ?? goal.trim(), difficulty, persona: { ...draft, feminine: isFeminine(draft) } })
              }
              className="mt-auto flex h-[52px] shrink-0 items-center justify-center gap-2.5 rounded-full bg-brand text-[16px] font-bold text-on-brand disabled:opacity-50 max-sm:fixed max-sm:inset-x-4 max-sm:bottom-4"
            >
              <Phone className="size-5" />
              {ready ? `Appeler ${draft.name.trim()}` : "Appeler"}
            </button>
          </div>

          <div className="relative min-h-[560px] overflow-hidden max-sm:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={decor.src} alt="" className="absolute inset-0 size-full object-cover" style={{ objectPosition: decor.focus }} />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,6,20,0)_45%,rgba(10,6,20,.9)_100%)]" />
            <div className="absolute inset-x-8 bottom-8 flex flex-col gap-3 text-white">
              {draft.place && (
                <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-white/20 bg-white/15 px-3 py-1 text-[13px] font-semibold backdrop-blur">
                  <MapPin className="size-3.5" />
                  {draft.place}
                </span>
              )}
              <p className="font-display text-[28px] font-bold leading-tight">{who || "Votre interlocuteur"}</p>
              <div className="flex flex-wrap gap-2">
                {draft.traits.map((t) => (
                  <span key={t} className="rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[13px] font-semibold">
                    {t}
                  </span>
                ))}
                {draft.objections.map((o) => (
                  <span key={o} className="rounded-full bg-[#d23c30]/85 px-3 py-1 text-[13px] font-semibold">
                    « {o} »
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, action, children }: { label: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-bold text-ink-2">{label}</p>
        {action}
      </div>
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn("inline-flex h-9 items-center rounded-full border px-3.5 text-[14px] font-semibold", on ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-ink hover:bg-soft")}
    >
      {children}
    </button>
  );
}

function Input({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      maxLength={80}
      className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14.5px] outline-none focus:border-brand"
    />
  );
}
