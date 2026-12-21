"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, FileText, Loader2, Plus, Send, X } from "lucide-react";
import { toast } from "sonner";
import { audienceFromPicks, recipientsOf, type SendOptions, type SendRequest, type SenderChoice } from "@/lib/meetings/audience";
import { counted, dayAndTime, initials, meetingTitle } from "@/lib/meetings/labels";
import type { MeetingContact } from "@/lib/meetings/minutes";
import { MAX_RECIPIENTS, isEmail } from "@/lib/meetings/record";
import type { MeetingView } from "@/lib/meetings/view";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Picker } from "@/components/ui/picker";

const EXPERT_SENDER = "expert";

const senderValue = (s: SenderChoice | null) => (!s ? "" : s.kind === "expert" ? EXPERT_SENDER : s.account);
const senderOf = (value: string): SenderChoice => (value === EXPERT_SENDER ? { kind: "expert" } : { kind: "connected", account: value });

function Box({ on, half }: { on: boolean; half?: boolean }) {
  return (
    <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-[6px] border-[1.5px]", on || half ? "border-brand bg-brand text-on-brand" : "border-line bg-surface")}>
      {on ? <Check className="size-3.5" strokeWidth={3} /> : half ? <span className="h-0.5 w-2.5 rounded bg-on-brand" /> : null}
    </span>
  );
}

interface Person {
  email: string;
  name: string | null;
}

function Group({ title, people, picked, onPick, open, onOpen }: { title: string; people: Person[]; picked: Set<string>; onPick: (emails: string[], on: boolean) => void; open: boolean; onOpen: () => void }) {
  const n = people.filter((p) => picked.has(p.email.toLowerCase())).length;
  const all = n === people.length;
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="flex items-center gap-2.5 px-3.5 py-2.5">
        <button type="button" role="checkbox" aria-checked={all ? true : n ? "mixed" : false} aria-label={title} onClick={() => onPick(people.map((p) => p.email), !all)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <Box on={all} half={n > 0 && !all} />
          <span className="truncate text-[14.5px] font-semibold text-ink">{title}</span>
        </button>
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex shrink-0 items-center gap-1 text-[13px] text-ink-3 hover:text-ink">
          {n} sur {people.length}
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <ul className="border-t border-line bg-soft/40 py-1">
          {people.map((p) => {
            const on = picked.has(p.email.toLowerCase());
            return (
              <li key={p.email}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => onPick([p.email], !on)} className="flex w-full min-w-0 items-center gap-2.5 py-1.5 pl-10 pr-3.5 text-left text-[14px] hover:bg-soft">
                  <Box on={on} />
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-tint text-[10.5px] font-bold text-brand-ink">{initials(p.name ?? p.email)}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{p.name ?? p.email}</span>
                  {p.name && <span className="truncate text-[12.5px] text-ink-3 max-sm:hidden">{p.email}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EmailsField({ emails, onChange }: { emails: string[]; onChange: (next: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  const add = (raw: string) => {
    const parts = raw.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) return;
    const known = new Set(emails.map((e) => e.toLowerCase()));
    const fresh = parts.filter((p) => isEmail(p) && !known.has(p.toLowerCase()));
    const bad = parts.filter((p) => !isEmail(p));
    if (fresh.length) onChange([...emails, ...fresh].slice(0, MAX_RECIPIENTS));
    setInvalid(bad.length > 0);
    setDraft(bad.join(" "));
  };
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface px-2 py-1.5 focus-within:border-brand">
        {emails.map((email) => (
          <span key={email} className="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-full bg-soft py-0.5 pl-2.5 pr-0.5 text-[13px] text-ink">
            <span className="truncate">{email}</span>
            <button type="button" aria-label={`Retirer ${email}`} onClick={() => onChange(emails.filter((e) => e !== email))} className="grid size-5 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-soft-2 hover:text-ink">
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          type="email"
          inputMode="email"
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === ";" || e.key === " ") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && emails.length) {
              onChange(emails.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
          onPaste={(e) => {
            e.preventDefault();
            add(`${draft} ${e.clipboardData.getData("text")}`);
          }}
          placeholder={emails.length ? "" : "nom@entreprise.com"}
          aria-label="Adresses e-mail"
          aria-invalid={invalid || undefined}
          className="h-7 w-0 min-w-[8rem] flex-1 bg-transparent px-1 text-[14px] text-ink outline-none placeholder:text-ink-3"
        />
      </div>
      {invalid && <p className="mt-1 text-[12px] text-ko">Adresse e-mail invalide.</p>}
    </div>
  );
}

export function SendMinutesDialog({
  open,
  onOpenChange,
  contacts,
  loadOptions,
  onSend,
  expertName,
  meeting,
}: {
  meeting?: MeetingView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contacts: MeetingContact[];
  loadOptions: () => Promise<SendOptions>;
  onSend: (request: SendRequest) => Promise<MeetingView>;
  expertName: string;
}) {
  const [options, setOptions] = useState<SendOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sender, setSender] = useState<SenderChoice | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [opened, setOpened] = useState<string | null>("participants");
  const [adding, setAdding] = useState(false);
  const [emails, setEmails] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setOptions(null);
    setLoadError(null);
    setError(null);
    setEmails([]);
    setAdding(false);
    setOpened("participants");
    setPicked(new Set(contacts.map((c) => c.email.toLowerCase())));
    loadOptions()
      .then((o) => {
        if (!live) return;
        setOptions(o);
        setSender(o.expert?.canSend ? { kind: "expert" } : o.connected[0] ? { kind: "connected", account: o.connected[0].id } : null);
      })
      .catch((e: Error) => live && setLoadError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on opening only
  }, [open, loadOptions]);

  const fromOptions = options
    ? [...(options.expert?.canSend ? [{ value: EXPERT_SENDER, label: options.expert.address }] : []), ...options.connected.map((c) => ({ value: c.id, label: c.email }))]
    : [];
  const me = options?.me ?? null;
  const participants: Person[] = contacts.filter((c) => !me || c.email.toLowerCase() !== me.toLowerCase());
  const team: Person[] = (options?.company ?? []).filter((e) => !me || e.toLowerCase() !== me.toLowerCase()).map((email) => ({ email, name: contacts.find((c) => c.email.toLowerCase() === email.toLowerCase())?.name ?? null }));
  const pick = (list: string[], on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      for (const e of list) (on ? next.add(e.toLowerCase()) : next.delete(e.toLowerCase()));
      return next;
    });
  const audience = audienceFromPicks(picked, { me, company: options?.company ?? [], participants: contacts.map((c) => c.email) }, emails);
  const total = recipientsOf(audience, { me, company: options?.company ?? [], participants: contacts.map((c) => c.email) });
  const count = total.ok ? total.to.length : 0;
  const tasks = meeting?.minutes?.tasks.length ?? 0;
  const decisions = meeting?.minutes?.decisions.length ?? 0;
  const subtitle = meeting
    ? [meetingTitle(meeting), dayAndTime(meeting.joinedAt ?? meeting.createdAt, new Date()).toLowerCase(), meeting.minutes ? `${counted(decisions, "décision", "décisions")}, ${counted(tasks, "tâche", "tâches")}` : null].filter(Boolean).join(" · ")
    : null;

  const submit = async () => {
    if (!sender) return;
    setSending(true);
    setError(null);
    try {
      const view = await onSend({
        sender,
        audience,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (view.status === "sending") toast.success(`${expertName} envoie le compte rendu.`);
      else if (view.lastFailure) toast.warning(view.lastFailure.reason);
      else toast.success("Compte rendu envoyé.");
      onOpenChange(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] gap-3.5 overflow-y-auto overflow-x-hidden p-5 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-[34rem]">
        <div className="flex items-start gap-3 pr-8">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-tint text-brand-ink">
            <FileText className="size-5" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-[17px] font-bold text-ink">Envoyer le compte rendu</DialogTitle>
            {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
          </div>
        </div>

        {!options && !loadError && (
          <p className="flex items-center gap-2 py-3 text-sm text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Chargement…
          </p>
        )}
        {loadError && <p className="text-sm text-ko">{loadError}</p>}

        {options && (
          <>
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink-2">Depuis</span>
              {fromOptions.length ? (
                <Picker label="Depuis" value={senderValue(sender)} onChange={(v) => setSender(senderOf(v))} groups={[{ options: fromOptions }]} placeholder="Choisir une adresse" className="w-full sm:h-10" />
              ) : (
                <Link href="/integrations/connecteurs" className="truncate text-[14px] font-semibold text-link underline-offset-2 hover:underline">
                  Connecter une boîte e-mail
                </Link>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <span className="text-[13px] font-semibold text-ink-2">Destinataires</span>
              {me && (
                <button type="button" role="checkbox" aria-checked={picked.has(me.toLowerCase())} onClick={() => pick([me], !picked.has(me.toLowerCase()))} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line px-3.5 py-2.5 text-left">
                  <Box on={picked.has(me.toLowerCase())} />
                  <span className="text-[14.5px] font-semibold text-ink">Moi</span>
                  <span className="ml-auto truncate text-[12.5px] text-ink-3">{me}</span>
                </button>
              )}
              {participants.length > 0 && (
                <Group title="Participants" people={participants} picked={picked} onPick={pick} open={opened === "participants"} onOpen={() => setOpened((o) => (o === "participants" ? null : "participants"))} />
              )}
              {team.length > 0 && <Group title="Mon équipe" people={team} picked={picked} onPick={pick} open={opened === "team"} onOpen={() => setOpened((o) => (o === "team" ? null : "team"))} />}
              {adding || emails.length ? (
                <EmailsField emails={emails} onChange={setEmails} />
              ) : (
                <button type="button" onClick={() => setAdding(true)} className="flex h-10 items-center gap-1.5 rounded-xl border border-dashed border-line px-3 text-[14px] text-ink-3 hover:bg-soft hover:text-ink">
                  <Plus className="size-4" /> Ajouter une adresse e-mail
                </button>
              )}
            </div>

            {error && (
              <p role="alert" className="text-[13px] text-ko">
                {error}
              </p>
            )}

            <Button className="h-11 w-full rounded-full sm:ml-auto sm:w-auto sm:px-6" onClick={() => void submit()} disabled={!sender || !count || sending}>
              {sending ? <Loader2 className="animate-spin" /> : <Send />}
              {count ? `Envoyer à ${counted(count, "personne", "personnes")}` : "Envoyer"}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
