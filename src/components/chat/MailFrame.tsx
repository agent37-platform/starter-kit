"use client";

import { useEffect, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { contentUrl } from "@/components/files/types";
import { mailCsp } from "@/lib/mail";

// The e-mail as it will leave, in the approval card (image I138; Leslie, 02/12: « ça ne ressemble même pas à
// l'email que j'ai reçu »). The engine's copy is read from the drive and shown in an empty sandbox: no script,
// remote pictures only (logo, faces), nothing else loaded.
export const framed = (html: string): string => {
  // A mail laid out at 600 px still fits a phone: fixed-width tables and pictures shrink to the frame.
  const meta = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${mailCsp(true)}"><meta name="viewport" content="width=device-width"><base target="_blank"><style>*{box-sizing:border-box}table,img{max-width:100%!important}table[width]{width:100%!important}img{height:auto}td,th{overflow-wrap:anywhere}</style>`;
  return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, (h) => h + meta) : `<!doctype html><html><head>${meta}</head><body style="margin:0">${html}</body></html>`;
};

export function MailFrame({ agentId, path, onMissing }: { agentId: string; path: string; onMissing: () => void }) {
  const [doc, setDoc] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(contentUrl(agentId, path, "inline"))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => live && setDoc(framed(t)))
      .catch(() => live && onMissing());
    return () => {
      live = false;
    };
  }, [agentId, path, onMissing]);
  if (!doc) return <div className="h-72 animate-pulse bg-soft" aria-hidden />;
  return (
    <div className="relative">
      <iframe title="Le mail tel qu’il partira" sandbox="" referrerPolicy="no-referrer" srcDoc={doc} className="block h-72 w-full bg-white" />
      <button
        type="button"
        onClick={() => setBig(true)}
        className="absolute bottom-2 right-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 text-[13px] font-semibold text-ink shadow-sm hover:bg-soft"
      >
        <Maximize2 className="size-3.5" />
        Voir en grand
      </button>
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent className="max-w-3xl p-0 sm:max-w-3xl">
          <DialogTitle className="px-5 pt-4 text-base">Le mail tel qu’il partira</DialogTitle>
          <iframe title="Le mail en grand" sandbox="" referrerPolicy="no-referrer" srcDoc={doc} className="block h-[75vh] w-full rounded-b-2xl bg-white" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
