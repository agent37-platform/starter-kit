"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import type RFB from "@novnc/novnc";
import type { ScreencastClient } from "@/lib/screencast-client";

// What the provider drives: noVNC (the instance's desktop) or, for a team member, their experts' tabs.
type ScreenClient = Pick<RFB, "disconnect" | "focus" | "viewOnly"> & { addEventListener(type: "connect" | "disconnect", fn: () => void): void };
import { apiFetch } from "@/lib/api";
import { SCREEN_WAIT_TEXT, screenWait, screenWaitMs, type ScreenWait } from "@/lib/computer-wait";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useMyAgents } from "@/components/useMyAgents";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type ComputerStatus = "idle" | "connecting" | "live" | "lost";

// How long the screen stays connected once nothing shows it (panel closed, another page, tab
// hidden), so coming back is instant. Past that the stream stops: it runs even on a still screen.
const LINGER_MS = 60_000;

// The noVNC client (~400 KB) is loaded once and shared: asked for while the server mints the screen's address,
// and warmed when the browser is idle, so opening « Son ordinateur » no longer waits for the two in a row
// (Leslie, 02/12 : « le chargement de l'ordinateur est super super lent »).
let novnc: Promise<typeof import("@novnc/novnc")> | null = null;
const loadNoVnc = () => (novnc ??= import("@novnc/novnc").catch((e) => ((novnc = null), Promise.reject(e))));
const PANEL_KEY = "yelema.computer.panel";
// The instances whose screen was already asked for in this tab.
const opened = new Set<string>();

interface ComputerContextValue {
  status: ComputerStatus;
  viewOnly: boolean;
  // false hands the user the mouse and keyboard.
  setViewOnly: (viewOnly: boolean) => void;
  retry: () => void;
  // How long the screen may take before « ne répond pas » (lib/computer-wait).
  wait: ScreenWait;
  // Shows the screen inside `el` (the latest one attached wins); the returned function takes it back.
  attach: (el: HTMLElement) => () => void;
  // The panel beside an expert's chat, remembered across pages and visits.
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  // The large view (phones, and "Agrandir").
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
}

const ComputerContext = createContext<ComputerContextValue | null>(null);

export function useComputer() {
  const ctx = useContext(ComputerContext);
  if (!ctx) throw new Error("useComputer must be used within a ComputerProvider");
  return ctx;
}

// The screen of one instance ("Son ordinateur"), one connection for the whole app: noVNC over a
// WebSocket straight to the instance, with a signed URL the BFF mints. It lives above the pages, so
// moving between the experts of that instance (they share its computer) or between the panel and
// the large view keeps the same live screen instead of reconnecting. `agentId` is the instance last
// opened; null until the user opens an expert.
export function ComputerProvider({ agentId, children }: { agentId: string | null; children: ReactNode }) {
  const [status, setStatusState] = useState<ComputerStatus>("idle");
  const [viewOnly, setViewOnlyState] = useState(true);
  const [panelOpen, setPanelOpenState] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [first, setFirst] = useState(false);
  const { current } = useWorkspace();
  const { agents } = useMyAgents(current?.id);
  const liveStatus = agents.find((a) => a.agent37_id === agentId)?.live_status;
  const wait = screenWait(first, liveStatus);
  const statusRef = useRef<ComputerStatus>("idle");
  const viewOnlyRef = useRef(true);
  const rfbRef = useRef<ScreenClient | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const slotsRef = useRef<HTMLElement[]>([]);
  const lingerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped by every connect and disconnect, so a stale connection's events are ignored.
  const genRef = useRef(0);

  useEffect(() => {
    try {
      setPanelOpenState(localStorage.getItem(PANEL_KEY) === "1");
    } catch {
      // Stockage indisponible : le panneau reste fermé.
    }
  }, []);
  const setPanelOpen = useCallback((open: boolean) => {
    setPanelOpenState(open);
    try {
      localStorage.setItem(PANEL_KEY, open ? "1" : "0");
    } catch {
      // Le choix ne survivra pas au rechargement.
    }
  }, []);

  const setStatus = useCallback((s: ComputerStatus) => {
    statusRef.current = s;
    setStatusState(s);
  }, []);

  const setViewOnly = useCallback((v: boolean) => {
    viewOnlyRef.current = v;
    setViewOnlyState(v);
    const rfb = rfbRef.current;
    if (!rfb) return;
    rfb.viewOnly = v;
    if (!v) rfb.focus();
  }, []);

  // noVNC draws into this one element, which moves between the places that show the screen.
  const host = useCallback(() => {
    if (!hostRef.current) {
      const el = document.createElement("div");
      el.style.position = "absolute";
      el.style.inset = "0";
      hostRef.current = el;
    }
    return hostRef.current;
  }, []);

  const disconnect = useCallback(() => {
    genRef.current++;
    rfbRef.current?.disconnect();
    rfbRef.current = null;
    setStatus("idle");
  }, [setStatus]);

  const connect = useCallback(async () => {
    if (!agentId) return;
    const gen = ++genRef.current;
    setFirst(!opened.has(agentId));
    opened.add(agentId);
    rfbRef.current?.disconnect();
    rfbRef.current = null;
    setViewOnly(true);
    setStatus("connecting");
    try {
      const lib = loadNoVnc();
      lib.catch(() => undefined);
      const { ws, kind } = await apiFetch<{ ws: string; kind?: "vnc" | "cast" }>(`/api/agents/${agentId}/computer`, { method: "POST" });
      if (gen !== genRef.current) return;
      let rfb: ScreenClient;
      if (kind === "cast") {
        const { ScreencastClient: Cast } = await import("@/lib/screencast-client");
        rfb = new Cast(host(), ws) as ScreencastClient;
      } else {
        const { default: RFBClient } = await lib;
        const vnc = new RFBClient(host(), ws);
        vnc.scaleViewport = true;
        vnc.background = "#f3f1f8";
        rfb = vnc as unknown as ScreenClient;
      }
      if (gen !== genRef.current) return rfb.disconnect();
      rfb.viewOnly = viewOnlyRef.current;
      rfb.addEventListener("connect", () => {
        if (gen === genRef.current) setStatus("live");
      });
      rfb.addEventListener("disconnect", () => {
        if (gen !== genRef.current) return;
        rfbRef.current = null;
        setStatus("lost");
      });
      rfbRef.current = rfb;
    } catch {
      if (gen === genRef.current) setStatus("lost");
    }
  }, [agentId, host, setStatus, setViewOnly]);

  // Connected while something shows the screen and the tab is visible; otherwise it lingers, then
  // stops, and the user gets the mouse and keyboard taken back.
  const update = useCallback(() => {
    const wanted = slotsRef.current.length > 0 && document.visibilityState === "visible";
    if (wanted) {
      if (lingerRef.current) clearTimeout(lingerRef.current);
      lingerRef.current = null;
      if (statusRef.current === "idle") void connect();
      return;
    }
    setViewOnly(true);
    if (statusRef.current === "idle" || lingerRef.current) return;
    lingerRef.current = setTimeout(() => {
      lingerRef.current = null;
      disconnect();
    }, LINGER_MS);
  }, [connect, disconnect, setViewOnly]);

  const attach = useCallback(
    (el: HTMLElement) => {
      slotsRef.current.push(el);
      el.appendChild(host());
      if (statusRef.current === "lost") void connect();
      else update();
      return () => {
        slotsRef.current = slotsRef.current.filter((s) => s !== el);
        const top = slotsRef.current[slotsRef.current.length - 1];
        if (top) top.appendChild(host());
        else host().remove();
        update();
      };
    },
    [connect, host, update]
  );

  // An Expert's space is open: the screen client is fetched in the background, ready for the first click.
  useEffect(() => {
    if (!agentId) return;
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const warm = () => void loadNoVnc().catch(() => undefined);
    if (idle) idle(warm, { timeout: 8000 });
    else {
      const t = setTimeout(warm, 3000);
      return () => clearTimeout(t);
    }
  }, [agentId]);

  useEffect(() => {
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [update]);

  useEffect(
    () => () => {
      if (lingerRef.current) clearTimeout(lingerRef.current);
      disconnect();
    },
    [disconnect]
  );

  const retry = useCallback(() => void connect(), [connect]);

  const value = useMemo<ComputerContextValue>(
    () => ({ status, viewOnly, setViewOnly, retry, wait, attach, panelOpen, setPanelOpen, dialogOpen, setDialogOpen }),
    [status, viewOnly, setViewOnly, retry, wait, attach, panelOpen, setPanelOpen, dialogOpen]
  );

  return <ComputerContext.Provider value={value}>{children}</ComputerContext.Provider>;
}

// A place that shows the live screen (the panel, the large view). Sized by `className`.
// Past its wait (lib/computer-wait), still no picture: say the screen does not answer and offer a new try. The
// connection keeps trying behind the message: if the picture comes, it shows. Each « Réessayer » starts a new wait.

export function ComputerScreen({ className }: { className?: string }) {
  const { attach, status, retry, wait } = useComputer();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => attach(ref.current!), [attach]);
  const [slow, setSlow] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    setSlow(false);
    if (status !== "connecting") return;
    const t = setTimeout(() => setSlow(true), screenWaitMs(wait));
    return () => clearTimeout(t);
  }, [status, tries, wait]);
  const again = () => {
    setTries((n) => n + 1);
    retry();
  };
  return (
    <div className={cn("relative overflow-hidden bg-soft", className)}>
      <div ref={ref} className="absolute inset-0" />
      {status !== "live" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-soft px-4 text-center text-sm text-ink-3">
          {status === "lost" || slow ? (
            <>
              <p className="font-semibold text-ink">L’écran de cet ordinateur ne répond pas pour l’instant.</p>
              <p>Réessayez dans un instant. Votre Expert continue de travailler pendant ce temps.</p>
              <Button variant="outline" size="sm" onClick={again}>
                <RotateCw /> Réessayer
              </Button>
            </>
          ) : (
            <div role="status" className="flex w-full max-w-[260px] flex-col items-center gap-2">
              <p className="font-semibold text-ink">Démarrage de l’ordinateur</p>
              <p>{SCREEN_WAIT_TEXT[wait ?? "usual"]}</p>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-line">
                <div className="h-full w-1/3 animate-[computer-start_1.4s_ease-in-out_infinite] rounded-full bg-brand" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
