"use client";

import { BackButton } from "@/components/ui/back-button";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Inbox, Loader2, Mail, Paperclip, Plus, RefreshCw, Repeat, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { bareAddress, hasRemoteImages, isSent, parseRecipients, sandboxedMail, type CreateMailInboxInput, type MailDetail, type MailInbox, type MailOutgoingAttachment, type MailSummary } from "@/lib/mail";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-limit";
import { mailMessagePath } from "@/lib/api-paths";
import { cn } from "@/lib/utils";
import { failReason, filterMails, hasRoutineReads, isCompanyInbox, mailStatus, MAIL_STATUS_LABELS, PROVIDER_LABELS, routineName, rowPerson, shortWhen, type MailFilter, type MailStatus } from "@/lib/mail-rows";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AssignInboxDialog, ProviderLogo, type AssignTab } from "@/components/experts/AssignInboxDialog";
import { useAssignInbox } from "@/components/experts/useAssignInbox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// The expert's own inbox: what it received, what it sent, and writing from it. Everything is read
// from the back office, which holds the mailbox and allows or refuses each sending; a refusal comes
// back as a sentence and is shown as it is. Screen adapted from Christelle Ebou's first version.

type Filter = MailFilter;
type Page = { items: MailSummary[]; nextPageToken: string | null };
type Compose = { replyTo: MailDetail | null };

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "received", label: "Reçus" },
  { id: "sent", label: "Envoyés" },
  { id: "routines", label: "Lus par ses routines" },
];

const STATUS_TONE: Record<MailStatus, string> = {
  sent: "bg-ok-pale text-ok",
  draft: "bg-soft-2 text-ink-2",
  failed: "bg-ko-pale text-ko",
};

const moment = (iso: string) => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const weight = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);

// A file as the back office takes it: base64, without the data: prefix.
function encode(file: File): Promise<MailOutgoingAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Le fichier ${file.name} n’a pas pu être lu.`));
    reader.onload = () => resolve({ filename: file.name, contentType: file.type || "application/octet-stream", content: String(reader.result).replace(/^data:[^,]*,/, "") });
    reader.readAsDataURL(file);
  });
}

export function ExpertEmails({
  inbox,
  expertKey = null,
  expertName,
  loaded,
  agentId,
  onCreateInbox,
  onAssignCompanyInbox,
  onDeleteInbox,
}: {
  inbox: MailInbox | null;
  expertKey?: string | null;
  expertName: string;
  loaded: boolean;
  /** The instance whose connected Gmail and Outlook accounts can serve as the expert's box. */
  agentId?: string;
  onCreateInbox?: (input: Omit<CreateMailInboxInput, "agentId">) => Promise<MailInbox>;
  onAssignCompanyInbox?: (expert: string, connectedAccountId: string) => Promise<MailInbox>;
  onDeleteInbox?: (expert: string) => Promise<void>;
}) {
  const assign = useAssignInbox();
  const expert = inbox?.expert ?? null;
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<{ id: string; message: MailDetail | null } | null>(null);
  const [compose, setCompose] = useState<Compose | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTab, setAssignTab] = useState<AssignTab>("yelema");
  // A routine chip clicked: only that routine's mails, until cleared.
  const [routineId, setRoutineId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // An answer for an expert the screen has left is dropped.
  const asked = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!expert) return;
    asked.current = expert;
    setLoading(true);
    try {
      const data = await apiFetch<Page>(`/api/mail/${expert}/messages`);
      if (asked.current !== expert) return;
      setPage(data);
      setError(null);
    } catch (e) {
      if (asked.current === expert) setError((e as Error).message);
    } finally {
      if (asked.current === expert) setLoading(false);
    }
  }, [expert]);

  useEffect(() => {
    setPage(null);
    setRoutineId(null);
    void load();
  }, [load]);

  async function more() {
    if (!expert || !page?.nextPageToken) return;
    setLoadingMore(true);
    try {
      const next = await apiFetch<Page>(`/api/mail/${expert}/messages?page=${encodeURIComponent(page.nextPageToken)}`);
      if (asked.current === expert) setPage({ items: [...page.items, ...next.items], nextPageToken: next.nextPageToken });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function read(id: string) {
    if (!expert) return;
    setOpen({ id, message: null });
    try {
      const message = await apiFetch<MailDetail>(mailMessagePath(expert, id));
      setOpen((current) => (current?.id === id ? { id, message } : current));
    } catch (e) {
      toast.error((e as Error).message);
      setOpen((current) => (current?.id === id ? null : current));
    }
  }

  function copy() {
    if (!inbox) return;
    void navigator.clipboard.writeText(inbox.address).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (!inbox) {
    if (!loaded) {
      return (
        <div className="rounded-[22px] border border-line bg-surface p-10 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink-3">
            <Loader2 className="h-6 w-6 animate-spin" />
          </span>
          <h2 className="mt-3 text-base font-semibold text-ink">Chargement…</h2>
        </div>
      );
    }

    if (expertKey && onCreateInbox) {
      return (
        <div className="space-y-5">
          <header className="flex flex-col items-start justify-between gap-4 rounded-[22px] border border-line bg-surface p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex min-w-0 items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-tint text-brand">
                <Mail className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-2xl font-bold tracking-tight text-ink">E-mails de {expertName}</h1>
                <p className="mt-1 text-sm text-ink-2">
                  {expertName} n’a pas encore d’adresse e-mail.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button type="button" onClick={() => setCreateOpen(true)} data-tour="expert-mail-create">
                <Mail />
                Attribuer une adresse e-mail
              </Button>
            </div>
          </header>

          <div className="rounded-[22px] border border-line bg-surface p-10 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink-3">
              <Inbox className="h-6 w-6" />
            </span>
            <h2 className="mt-3 text-base font-semibold text-ink">Aucune boîte e-mail attribuée</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-ink-3">
              Attribuez une adresse dédiée à {expertName} uniquement si vous souhaitez qu’il envoie et reçoive des e-mails.
            </p>
          </div>

          <AssignInboxDialog
            open={createOpen}
            onOpenChange={setCreateOpen}
            expertName={expertName}
            onAssign={(name) => assign({ expert: expertKey, currentName: expertName, name, create: onCreateInbox })}
            agentId={agentId}
            onAssignCompany={onAssignCompanyInbox ? (id) => onAssignCompanyInbox(expertKey, id) : undefined}
          />
        </div>
      );
    }

    return (
      <div className="rounded-[22px] border border-line bg-surface p-10 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink-3">
          <Inbox className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-base font-semibold text-ink">Pas de boîte e-mail</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-3">Votre administrateur peut attribuer une adresse à {expertName}.</p>
      </div>
    );
  }

  const all = page?.items ?? [];
  const company = isCompanyInbox(inbox);
  const filters = FILTERS.filter((f) => f.id !== "routines" || hasRoutineReads(all));
  const shownFilter: Filter = filters.some((f) => f.id === filter) ? filter : "all";
  const messages = filterMails(all, shownFilter, routineId);
  const routineLabel = routineId ? routineName(all, routineId) : null;
  const provider = inbox.provider ?? "gmail";
  const canChange = Boolean(company && onAssignCompanyInbox && agentId);

  return (
    <div className="space-y-5">
      {company ? (
        <header className="flex flex-col gap-4 rounded-[22px] border border-line bg-surface p-4 sm:flex-row sm:items-center sm:p-5" data-mail-box="company">
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-soft">
              <ProviderLogo provider={provider} className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="break-all text-base font-bold text-ink">{inbox.address}</p>
              <p className="mt-0.5 text-xs text-ink-3">Boîte de l’entreprise · {PROVIDER_LABELS[provider]}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-ok-pale px-2.5 text-xs font-semibold text-ok">
              <span className="size-1.5 rounded-full bg-ok" aria-hidden />
              Connectée
            </span>
            <Button variant="outline" size="icon" onClick={() => void load()} disabled={loading} aria-label="Actualiser" className="max-sm:size-11">
              <RefreshCw className={cn(loading && "animate-spin")} />
            </Button>
            {canChange && (
              <Button
                variant="outline"
                onClick={() => {
                  setAssignTab("company");
                  setCreateOpen(true);
                }}
                className="max-sm:h-11"
              >
                Changer
              </Button>
            )}
            {onDeleteInbox && (
              <Button variant="outline" size="icon" onClick={() => setDeleteOpen(true)} title="Retirer cette boîte" aria-label="Retirer cette boîte" className="text-ko hover:bg-ko-pale hover:text-ko max-sm:size-11">
                <Trash2 />
              </Button>
            )}
            {inbox.canSend && (
              <Button onClick={() => setCompose({ replyTo: null })} disabled={!inbox.canSend} data-tour="expert-mail-new" className="max-sm:h-11">
                <Plus />
                Nouveau message
              </Button>
            )}
          </div>
        </header>
      ) : (
      <header className="flex flex-col items-start justify-between gap-4 rounded-[22px] border border-line bg-surface p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex min-w-0 items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-tint text-brand">
            <Mail className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">E-mails de {expertName}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-sm font-semibold text-ink-2">{inbox.address}</span>
              <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-md bg-soft px-2 py-0.5 text-xs text-ink-2 hover:bg-soft-2">
                {copied ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copiée" : "Copier"}
              </button>
            </div>
            <p className="mt-2 max-w-xl text-xs text-ink-3">
              {inbox.canSend
                ? inbox.externalAllowed
                  ? `${expertName} écrit depuis cette adresse, à votre demande, y compris hors de l’entreprise.`
                  : `${expertName} écrit depuis cette adresse, à votre demande, aux membres de votre entreprise seulement.`
                : inbox.sendEnabled
                  ? "Vous pouvez lire cette boîte ; l’envoi ne vous est pas ouvert. Votre administrateur peut le régler dans Intégrations › E-mails."
                  : `${expertName} n’est pas encore autorisé à envoyer des e-mails. Votre administrateur peut l’autoriser dans Administration › E-mails.`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => void load()} disabled={loading} aria-label="Actualiser">
            <RefreshCw className={cn(loading && "animate-spin")} />
          </Button>
          {onDeleteInbox && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => setDeleteOpen(true)}
              title="Supprimer l’adresse e-mail"
              aria-label="Supprimer l’adresse e-mail"
              className="text-ko hover:bg-ko-pale hover:text-ko"
            >
              <Trash2 />
            </Button>
          )}
          <Button onClick={() => setCompose({ replyTo: null })} disabled={!inbox.canSend} data-tour="expert-mail-new">
            <Plus />
            Nouveau message
          </Button>
        </div>
      </header>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={shownFilter === f.id}
              className={cn("shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors max-sm:min-h-11 max-sm:px-3", shownFilter === f.id ? "bg-brand text-on-brand" : "text-ink-2 hover:bg-soft")}
            >
              {f.label}
            </button>
          ))}
        </div>
        {routineId && (
          <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-tint pl-3 text-xs font-semibold text-brand-ink" data-routine-filter>
            <Repeat className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{routineLabel ?? "Routine"}</span>
            <button type="button" onClick={() => setRoutineId(null)} aria-label="Retirer le filtre de routine" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-soft max-sm:size-11">
              <X className="size-3.5" />
            </button>
          </span>
        )}
      </div>

      {error && <p className="max-w-xl rounded-xl bg-ko-pale px-4 py-3 text-sm text-ko">{error}</p>}

      {!page && !error ? (
        <div className="space-y-2.5" aria-busy="true">
          {[1, 2, 3].map((n) => <div key={n} className="h-[74px] animate-pulse rounded-[18px] border border-line bg-surface" />)}
        </div>
      ) : messages.length === 0 && !error ? (
        <div className="rounded-[22px] border border-line bg-surface p-10 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-soft text-ink-3"><Inbox className="h-6 w-6" /></span>
          <h2 className="mt-3 text-base font-semibold text-ink">{company ? "Boîte prête" : "Aucun e-mail ici"}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-3">
            {company ? `${expertName} écrit et lit ses e-mails dans ${inbox.address}. Retrouvez-les dans ${PROVIDER_LABELS[provider]}.` : `Les e-mails envoyés à ${inbox.address}, et ceux que ${expertName} envoie, apparaissent ici.`}
          </p>
        </div>
      ) : (
        <TooltipProvider delayDuration={150}>
          <ul className="divide-y divide-line overflow-hidden rounded-[18px] border border-line bg-surface" data-mail-list>
            {messages.map((m) => (
              <MailRow key={m.id} mail={m} onOpen={() => void read(m.id)} onRoutine={(id) => setRoutineId(id)} />
            ))}
          </ul>
        </TooltipProvider>
      )}

      {page?.nextPageToken && (
        <Button variant="outline" size="sm" onClick={() => void more()} disabled={loadingMore}>
          {loadingMore && <Loader2 className="animate-spin" />}
          Messages plus anciens
        </Button>
      )}

      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          {open?.message ? (
            <MessageView
              key={open.message.id}
              expert={inbox.expert}
              message={open.message}
              canReply={inbox.canSend && !isSent(open.message.labels) && !open.message.status}
              onBack={() => setOpen(null)}
              onReply={() => {
                setCompose({ replyTo: open.message });
                setOpen(null);
              }}
            />
          ) : (
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-semibold text-ink"><Loader2 className="h-4 w-4 animate-spin" />Ouverture du message…</DialogTitle>
              <DialogDescription className="sr-only">Le message se charge.</DialogDescription>
            </DialogHeader>
          )}
        </DialogContent>
      </Dialog>

      {compose && (
        <ComposeDialog
          inbox={inbox}
          expertName={expertName}
          replyTo={compose.replyTo}
          onClose={() => setCompose(null)}
          onSent={() => {
            setCompose(null);
            void load();
          }}
        />
      )}

      {onDeleteInbox && (
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={company ? `Retirer cette boîte à ${expertName} ?` : `Retirer l’adresse e-mail de ${expertName} ?`}
          description={
            company
              ? `${expertName} n’écrira plus depuis ${inbox.address} et ses routines n’y liront plus rien. La boîte de l’entreprise reste telle quelle.`
              : `L’adresse ${inbox.address} ne recevra et n’enverra plus rien. Sa boîte est supprimée définitivement dans 30 jours ; d’ici là, l’attribuer de nouveau la rouvre telle quelle.`
          }
          confirmText={company ? "Retirer la boîte" : "Retirer l’adresse"}
          destructive
          onConfirm={async () => {
            await onDeleteInbox(inbox.expert);
            toast.success(company ? "Boîte retirée." : "Adresse e-mail retirée.");
          }}
        />
      )}

      {canChange && expertKey && onCreateInbox && (
        <AssignInboxDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          expertName={expertName}
          onAssign={(name) => assign({ expert: expertKey, currentName: expertName, name, create: onCreateInbox })}
          agentId={agentId}
          onAssignCompany={(id) => onAssignCompanyInbox!(inbox.expert, id)}
          initialTab={assignTab}
          currentAccountId={inbox.connectedAccountId ?? null}
          closingAddress={company ? null : inbox.address}
        />
      )}
    </div>
  );
}

// One mail of the list (Leslie, option A): who, the routine it came from, subject and start of the text,
// where it stands at once (« Pas parti » says why: a tooltip on a computer, a second line on a phone),
// attachments and when. The whole row opens the mail; the routine chip filters on that routine.
function MailRow({ mail: m, onOpen, onRoutine }: { mail: MailSummary; onOpen: () => void; onRoutine: (id: string) => void }) {
  const status = mailStatus(m);
  const reason = failReason(m);
  const pill = status && (
    <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11px] font-semibold", STATUS_TONE[status])} data-mail-status={status}>
      {MAIL_STATUS_LABELS[status]}
    </span>
  );
  return (
    <li className="relative" data-mail-row>
      <button type="button" onClick={onOpen} aria-label={`Ouvrir : ${m.subject || "(Sans objet)"}`} className="absolute inset-0 z-0 h-full w-full transition-colors hover:bg-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/30" />
      <div className="pointer-events-none relative z-[1] grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-center sm:py-3.5">
        <span className="truncate text-sm font-semibold text-ink">{rowPerson(m)}</span>
        <span className="flex items-center justify-end gap-2 text-xs text-ink-3 sm:order-3">
          {m.attachments > 0 && <Paperclip className="size-3.5" aria-label={`${m.attachments} pièce(s) jointe(s)`} />}
          {status &&
            (reason ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="pointer-events-auto max-sm:hidden">{pill}</span>
                </TooltipTrigger>
                <TooltipContent side="top">{reason}</TooltipContent>
              </Tooltip>
            ) : (
              <span className="max-sm:hidden">{pill}</span>
            ))}
          <span className="tabular-nums">{shortWhen(m.at)}</span>
        </span>
        <span className="col-span-2 flex min-w-0 items-center gap-2 sm:order-2 sm:col-span-1">
          {m.routine && (
            <button
              type="button"
              onClick={() => onRoutine(m.routine!.id)}
              title={`Voir les mails de « ${m.routine.name} »`}
              className="pointer-events-auto relative inline-flex h-6 max-w-[45%] shrink-0 items-center gap-1 rounded-full bg-soft px-2 text-[11px] font-semibold text-ink-2 hover:bg-soft-2 max-sm:after:absolute max-sm:after:-inset-y-2.5 max-sm:after:inset-x-0"
              data-routine-chip
            >
              <Repeat className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{m.routine.name}</span>
            </button>
          )}
          <span className="min-w-0 truncate text-sm">
            <span className="text-ink">{m.subject || "(Sans objet)"}</span>
            {m.preview && <span className="ml-2 text-ink-3 max-sm:hidden">{m.preview}</span>}
          </span>
        </span>
        {m.preview && <span className="col-span-2 truncate text-xs text-ink-3 sm:hidden">{m.preview}</span>}
        {status && (
          <span className="col-span-2 flex min-w-0 items-center gap-2 sm:hidden">
            {pill}
            {reason && <span className="min-w-0 text-xs text-ko">{reason}</span>}
          </span>
        )}
      </div>
    </li>
  );
}

function MessageView({ expert, message, canReply, onReply, onBack }: { expert: string; message: MailDetail; canReply: boolean; onReply: () => void; onBack: () => void }) {
  // Remote pictures tell the sender the message was read: shown only when asked, for this message.
  const [images, setImages] = useState(false);
  const remote = Boolean(message.html) && hasRemoteImages(message.html);
  return (
    <div className="space-y-4">
      <DialogHeader className="items-start gap-3 text-left">
        <BackButton label="E-mails" onClick={onBack} />
        <DialogTitle className="font-display text-xl font-bold text-ink">{message.subject || "(Sans objet)"}</DialogTitle>
        <DialogDescription asChild>
          <div className="flex flex-col gap-1 pt-2 text-xs text-ink-3">
            <span><b>De :</b> {message.from}</span>
            <span><b>À :</b> {message.to.join(", ")}</span>
            {message.cc.length > 0 && <span><b>Copie :</b> {message.cc.join(", ")}</span>}
            <span><b>Date :</b> {moment(message.at)}</span>
          </div>
        </DialogDescription>
      </DialogHeader>

      {remote && !images && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-soft/40 px-3 py-2 text-xs text-ink-2">
          <span>Les images distantes de ce message sont masquées : les afficher signale à l’expéditeur que vous l’avez ouvert.</span>
          <Button variant="outline" size="sm" onClick={() => setImages(true)}>
            Afficher les images
          </Button>
        </div>
      )}
      {message.html ? (
        // Empty `sandbox`: no script, no form, no access to this page; `sandboxedMail` sets the document's policy.
        images ? (
          <iframe title="Contenu du message" sandbox="" referrerPolicy="no-referrer" src={mailMessagePath(expert, message.id, "frame")} className="h-[46vh] w-full rounded-xl border border-line bg-white" />
        ) : (
          <iframe title="Contenu du message" sandbox="" referrerPolicy="no-referrer" srcDoc={sandboxedMail(message.html)} className="h-[46vh] w-full rounded-xl border border-line bg-white" />
        )
      ) : (
        <div className="whitespace-pre-wrap rounded-xl border border-line bg-soft/30 p-4 text-sm leading-relaxed text-ink">{message.text}</div>
      )}

      {message.attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {message.attachments.map((a) => (
            <li key={a.id}>
              <a href={mailMessagePath(expert, message.id, "attachments", a.id)} download={a.filename} className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink hover:bg-soft">
                <Paperclip className="h-3.5 w-3.5" />
                <span className="max-w-[220px] truncate">{a.filename}</span>
                <span className="font-normal text-ink-3">{weight(a.size)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {canReply && (
        <div className="flex justify-end">
          <Button onClick={onReply}><Send />Répondre</Button>
        </div>
      )}
    </div>
  );
}

function ComposeDialog({ inbox, expertName, replyTo, onClose, onSent }: { inbox: MailInbox; expertName: string; replyTo: MailDetail | null; onClose: () => void; onSent: () => void }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  // Base64 adds a third: the whole request must stay under the host's limit.
  const tooHeavy = total > MAX_UPLOAD_BYTES * 0.7;

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const recipients = replyTo ? [] : parseRecipients(to);
    if (!recipients) return setRefusal("Indiquez une ou plusieurs adresses e-mail valides, séparées par des virgules.");
    if (tooHeavy) return setRefusal("Les pièces jointes dépassent 2,8 Mo au total.");
    setSending(true);
    setRefusal(null);
    try {
      const attachments = await Promise.all(files.map(encode));
      const url = replyTo ? mailMessagePath(inbox.expert, replyTo.id, "reply") : `/api/mail/${inbox.expert}/messages`;
      await apiFetch(url, { method: "POST", body: JSON.stringify(replyTo ? { text, attachments } : { to: recipients, subject, text, attachments }) });
      toast.success("E-mail envoyé.");
      onSent();
    } catch (e) {
      // The back office's own sentence when it refuses: shown where the member is writing.
      setRefusal((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !sending && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold text-ink">{replyTo ? "Répondre" : `Écrire au nom de ${expertName}`}</DialogTitle>
          <DialogDescription>
            {replyTo ? `À ${bareAddress(replyTo.from)}, depuis ${inbox.address}.` : `Depuis ${inbox.address}.`}
            {!inbox.externalAllowed && " Cet Expert ne peut écrire qu’aux membres de votre entreprise."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void send(e)} className="space-y-4 pt-1">
          {!replyTo && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="mail-to">Destinataires</Label>
                <Input id="mail-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="prenom@entreprise.com, …" autoComplete="off" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mail-subject">Objet</Label>
                <Input id="mail-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} required />
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="mail-text">Message</Label>
            <textarea
              id="mail-text"
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              required
              className="w-full rounded-xl border border-line bg-surface p-3 text-[15px] text-ink focus-visible:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/15"
            />
          </div>

          <div className="space-y-2">
            <input ref={picker} type="file" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10)); e.target.value = ""; }} />
            <Button type="button" variant="outline" size="sm" onClick={() => picker.current?.click()}><Paperclip />Joindre un fichier</Button>
            {files.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg bg-soft px-2.5 py-1 text-xs text-ink-2">
                    <span className="max-w-[180px] truncate">{f.name}</span>
                    <span className="text-ink-3">{weight(f.size)}</span>
                    <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Retirer ${f.name}`}><X className="h-3 w-3" /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {refusal && <p role="alert" className="rounded-xl bg-ko-pale px-4 py-3 text-sm text-ko">{refusal}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={sending}>Annuler</Button>
            <Button type="submit" disabled={sending || tooHeavy}>
              {sending ? <Loader2 className="animate-spin" /> : <Send />}
              {sending ? "Envoi…" : "Envoyer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
