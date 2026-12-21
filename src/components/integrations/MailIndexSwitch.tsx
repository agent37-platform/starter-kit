"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { showMailIndex, type MailIndexView } from "@/lib/mail-index";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Switch } from "@/components/ui/switch";

const LABEL = "Recherche rapide dans mes e-mails";

// Shown once a Gmail or Outlook account is connected; `mailboxes` (active ones in the list) re-reads the state.
export function MailIndexSwitch({ mailboxes }: { mailboxes: number }) {
  const [view, setView] = useState<MailIndexView | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  useEffect(() => {
    if (mailboxes < 1) return;
    let live = true;
    apiFetch<MailIndexView>("/api/account/mail-index").then((v) => live && setView(v), () => live && setView(null));
    return () => {
      live = false;
    };
  }, [mailboxes]);

  async function save(enabled: boolean) {
    setSaving(true);
    try {
      setView(await apiFetch<MailIndexView>("/api/account/mail-index", { method: "PUT", body: JSON.stringify({ enabled }) }));
      toast.success(enabled ? "Recherche rapide activée." : "Recherche rapide désactivée. La copie va être effacée.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Réglage non enregistré.");
    } finally {
      setSaving(false);
    }
  }

  if (!showMailIndex(view, mailboxes)) return null;
  return (
    <div className="mb-3 flex items-center justify-between gap-4 rounded-[14px] bg-soft py-2 pl-4 pr-3">
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-ink">{LABEL}</p>
        <p className="text-[13px] text-ink-2">
          Vos Experts retrouvent vos e-mails plus vite. Une copie est gardée dans votre espace, et effacée si vous désactivez.
        </p>
      </div>
      <Switch label={LABEL} checked={view.enabled} disabled={saving} onChange={(next) => (next ? void save(true) : setConfirmOff(true))} />
      {confirmOff && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setConfirmOff(false)}
          title="Désactiver la recherche rapide ?"
          description="La copie de vos e-mails sera effacée. Vos Experts chercheront directement dans Gmail ou Outlook, plus lentement."
          confirmText="Désactiver"
          destructive
          onConfirm={async () => {
            setConfirmOff(false);
            await save(false);
          }}
        />
      )}
    </div>
  );
}
