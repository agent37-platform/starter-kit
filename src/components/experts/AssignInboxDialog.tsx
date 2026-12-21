"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Loader2, Mail, Plus, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ApiFetchError, apiFetch, errorText } from "@/lib/api";
import { EXPERT_NAME_MAX, EXPERT_NAME_RULE, expertName as cleanExpertName } from "@/lib/expert-looks";
import { composioLogoUrl } from "@/lib/integration-catalog";
import { INBOX_LIMIT_CODE, moreInboxesHref, type MailInbox } from "@/lib/mail";
import { boxLine, companyBoxes, type CompanyBox, type MailProvider } from "@/lib/mail-rows";
import type { IntegrationConnectionsResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWorkspace } from "@/components/WorkspaceProvider";

export type AssignTab = "yelema" | "company";

/** Where the company connects a new mailbox: Intégrations › Connecteurs. */
export const CONNECTORS_HREF = "/integrations/connecteurs";

export function ProviderLogo({ provider, className }: { provider: MailProvider; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={composioLogoUrl(provider)} alt="" width={20} height={20} className={cn("size-5 shrink-0 object-contain", className)} />
  );
}

export function AssignInboxDialog({
  open,
  onOpenChange,
  expertName,
  onAssign,
  agentId,
  onAssignCompany,
  initialTab = "yelema",
  currentAccountId = null,
  closingAddress = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expertName: string;
  onAssign: (name: string) => Promise<MailInbox>;
  /** The instance whose connected accounts (Connecteurs) the company tab lists. */
  agentId?: string;
  /** Without it, only « Nouvelle adresse Yelema » is offered. */
  onAssignCompany?: (connectedAccountId: string) => Promise<MailInbox>;
  initialTab?: AssignTab;
  currentAccountId?: string | null;
  /** The Yelema address a company box would replace: closed as by « Retirer », so said before « Confirmer ». */
  closingAddress?: string | null;
}) {
  const { current } = useWorkspace();
  const withCompany = Boolean(onAssignCompany && agentId);
  const [tab, setTab] = useState<AssignTab>(initialTab);
  const [chosenName, setChosenName] = useState(expertName);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noneLeft, setNoneLeft] = useState(false);
  const cleanedName = cleanExpertName(chosenName);

  useEffect(() => {
    if (!open) return;
    setTab(withCompany ? initialTab : "yelema");
    setChosenName(expertName);
    setError(null);
    setNoneLeft(false);
  }, [open, expertName, initialTab, withCompany]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    if (!cleanedName) {
      setError(EXPERT_NAME_RULE);
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const created = await onAssign(cleanedName);
      onOpenChange(false);
      toast.success(`Adresse attribuée : ${created.address}`);
    } catch (err) {
      setError((err as Error).message);
      setNoneLeft(err instanceof ApiFetchError && err.code === INBOX_LIMIT_CODE);
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !creating && onOpenChange(next)}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto max-sm:p-5">
        <DialogHeader>
          <DialogTitle>Attribuer une adresse e-mail</DialogTitle>
          {withCompany ? (
            <DialogDescription className="sr-only">Une nouvelle adresse Yelema, ou une boîte que l’entreprise a déjà branchée.</DialogDescription>
          ) : (
            <DialogDescription asChild>
              <RenameWarning />
            </DialogDescription>
          )}
        </DialogHeader>

        {withCompany && (
          <div role="tablist" aria-label="Type d’adresse" className="grid grid-cols-2 gap-1 rounded-full bg-soft p-1">
            {(
              [
                ["yelema", "Nouvelle adresse Yelema"],
                ["company", "Boîte de l’entreprise"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => !creating && setTab(id)}
                className={cn(
                  "min-h-11 rounded-full px-2 text-[13px] font-semibold leading-tight transition-colors",
                  tab === id ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {tab === "company" && withCompany ? (
          <CompanyTab
            agentId={agentId!}
            expertName={expertName}
            currentAccountId={currentAccountId}
            closingAddress={closingAddress}
            onAssign={onAssignCompany!}
            onCancel={() => onOpenChange(false)}
            onDone={() => onOpenChange(false)}
          />
        ) : (
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            {withCompany && <RenameWarning />}
            <div>
              <Label htmlFor="inbox-expert-name">Nom de l’expert</Label>
              <Input
                id="inbox-expert-name"
                value={chosenName}
                onChange={(e) => {
                  setChosenName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={expertName}
                maxLength={EXPERT_NAME_MAX}
                disabled={creating}
                className="mt-1.5"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-ko-pale px-4 py-3 text-sm text-ko">
                <p>{error}</p>
                {noneLeft && (
                  <a href={moreInboxesHref(current?.name ?? null, cleanedName || expertName)} className="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-2">
                    <Mail className="size-4" />
                    Contacter Yelema
                  </a>
                )}
              </div>
            )}

            <DialogFooter className="max-sm:[&_button]:h-11">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={creating}>
                Annuler
              </Button>
              <Button type="submit" disabled={creating || !cleanedName}>
                {creating ? <Loader2 className="animate-spin" /> : <Mail />}
                {creating ? "Attribution…" : "Confirmer et attribuer"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RenameWarning() {
  return (
    <div role="alert" className="mt-3 flex gap-2.5 rounded-xl border border-coral/60 bg-coral/20 px-3.5 py-2.5 text-left text-coral-ink">
      <TriangleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden />
      <div className="space-y-0.5 text-xs leading-relaxed">
        <p className="font-bold">Attention : ce nom renomme aussi l’expert.</p>
        <p>Si vous modifiez le nom ci-dessous, l’expert est renommé et son adresse e-mail est créée avec ce même nom.</p>
      </div>
    </div>
  );
}

// « Boîte de l'entreprise »: the Gmail and Outlook accounts already connected, in a list of our own.
function CompanyTab({
  agentId,
  expertName,
  currentAccountId,
  closingAddress,
  onAssign,
  onCancel,
  onDone,
}: {
  agentId: string;
  expertName: string;
  currentAccountId: string | null;
  closingAddress: string | null;
  onAssign: (connectedAccountId: string) => Promise<MailInbox>;
  onCancel: () => void;
  onDone: () => void;
}) {
  const listId = useId();
  const [boxes, setBoxes] = useState<CompanyBox[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(currentAccountId);
  const [listOpen, setListOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    apiFetch<IntegrationConnectionsResult>(`/api/agents/${agentId}/integrations/connections`)
      .then(({ connections }) => {
        if (!live) return;
        const found = companyBoxes(connections);
        setBoxes(found);
        setChosen((was) => (was && found.some((b) => b.id === was) ? was : (found[0]?.id ?? null)));
        if (found.length === 0) setListOpen(true);
      })
      .catch((e) => live && setLoadError(errorText(e)));
    return () => {
      live = false;
    };
  }, [agentId]);

  const picked = boxes?.find((b) => b.id === chosen) ?? null;

  async function confirm() {
    if (saving) return;
    if (!picked) {
      setError("Branchez d’abord une boîte Gmail ou Outlook dans Connecteurs.");
      setListOpen(true);
      return;
    }
    if (picked.id === currentAccountId) return onDone();
    setSaving(true);
    setError(null);
    try {
      const inbox = await onAssign(picked.id);
      onDone();
      toast.success(`${expertName} utilise maintenant ${inbox.address || picked.address}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p id={`${listId}-label`} className="text-sm font-semibold text-ink">
          Boîte utilisée par {expertName}
        </p>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={listOpen}
          aria-controls={listId}
          aria-labelledby={`${listId}-label`}
          onClick={() => setListOpen((o) => !o)}
          className="mt-1.5 flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 text-left text-[15px] text-ink hover:bg-soft focus-visible:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/15"
        >
          {boxes === null && !loadError ? (
            <>
              <Loader2 className="size-4 animate-spin text-ink-3" />
              <span className="text-ink-3">Chargement…</span>
            </>
          ) : picked ? (
            <>
              <ProviderLogo provider={picked.provider} />
              <span className="min-w-0 flex-1 truncate">{picked.address}</span>
            </>
          ) : (
            <span className="min-w-0 flex-1 truncate text-ink-3">Aucune boîte branchée</span>
          )}
          <ChevronDown className={cn("ml-auto size-4 shrink-0 text-ink-3 transition-transform", listOpen && "rotate-180")} />
        </button>

        {listOpen && (
          <div id={listId} className="mt-2 overflow-hidden rounded-xl border border-line bg-surface shadow-[0_12px_30px_-18px_rgba(23,17,43,.35)]">
            {loadError ? (
              <p className="px-4 py-3 text-sm text-ko">{loadError}</p>
            ) : boxes && boxes.length > 0 ? (
              <ul role="listbox" aria-labelledby={`${listId}-label`}>
                {boxes.map((b) => {
                  const on = b.id === chosen;
                  return (
                    <li key={b.id} role="option" aria-selected={on}>
                      <button
                        type="button"
                        onClick={() => {
                          setChosen(b.id);
                          setListOpen(false);
                          setError(null);
                        }}
                        className={cn("flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors", on ? "bg-tint" : "hover:bg-soft")}
                      >
                        <ProviderLogo provider={b.provider} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium text-ink">{b.address}</span>
                          <span className="block truncate text-xs text-ink-3">{boxLine(b)}</span>
                        </span>
                        {on && <Check className="size-4 shrink-0 text-brand" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : boxes ? (
              <p className="px-4 pt-3 text-sm text-ink-3">Aucune boîte Gmail ou Outlook n’est branchée.</p>
            ) : null}
            <Link
              href={CONNECTORS_HREF}
              className={cn("flex min-h-12 items-center gap-2 px-3.5 text-[14px] font-semibold text-brand hover:bg-soft", boxes && boxes.length > 0 && "border-t border-line")}
            >
              <Plus className="size-4" />
              Brancher une boîte
            </Link>
          </div>
        )}
      </div>

      {closingAddress && picked && (
        <div role="alert" className="flex gap-2.5 rounded-xl border border-coral/60 bg-coral/20 px-3.5 py-2.5 text-left text-coral-ink">
          <TriangleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden />
          <div className="space-y-0.5 text-xs leading-relaxed">
            <p className="font-bold">L’adresse {closingAddress} sera fermée.</p>
            <p>Elle ne recevra et n’enverra plus rien. Sa boîte est supprimée définitivement dans 30 jours ; d’ici là, l’attribuer de nouveau la rouvre telle quelle.</p>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-ko-pale px-4 py-3 text-sm text-ko">
          {error}
        </p>
      )}

      <DialogFooter className="max-sm:[&_button]:h-11">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Annuler
        </Button>
        <Button type="button" onClick={() => void confirm()} disabled={saving || boxes === null}>
          {saving && <Loader2 className="animate-spin" />}
          {saving ? "Attribution…" : "Confirmer"}
        </Button>
      </DialogFooter>
    </div>
  );
}
