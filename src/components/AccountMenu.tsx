"use client";

import { fitPicture } from "@/lib/shrink-image";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bell, Camera, ImagePlus, Monitor, Moon, MoreHorizontal, LogOut, Settings2, Sun, UserRound } from "lucide-react";
import { askNotificationPermission, notificationSupport, type NotificationSupport } from "@/components/activity/system-notify";
import { signOutEverywhere, useSupabase } from "@/lib/supabase/client";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { usePublicConfig } from "@/components/PublicConfigProvider";
import { useCoffretMode } from "@/components/noel/useCoffret";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { MAX_UPLOAD_BYTES, TOO_LARGE } from "@/lib/upload-limit";
import { applyAppearance, readAppearance, type Appearance } from "@/lib/theme";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
/** Plafond du back-office pour le logo d'une entreprise du coffret (`/app/noel/logo`). */
const COFFRET_LOGO_MAX_BYTES = 1024 * 1024;

// Le bloc de compte, en pied de menu (maquettes : .acw / .me / .acm). Il nomme l'organisation
// mais n'offre ni bascule ni création d'espace : un déploiement sert un client, dont l'unique
// espace appartient au back-office.
export function AccountMenu({ collapsed = false }: { collapsed?: boolean }) {
  const supabase = useSupabase();
  const { current, userEmail, userName, userFirstName, userAvatarUrl, setUserAvatarUrl, setCurrentLogoUrl } = useWorkspace();
  // Coffret (Leslie, 19/12) : pas de Paramètres, mais sa photo de profil se change d'ici, comme dans Mon profil.
  const photoInput = useRef<HTMLInputElement>(null);
  async function pickPhoto(picked: File | undefined) {
    if (photoInput.current) photoInput.current.value = "";
    if (!picked) return;
    if (!IMAGE_TYPES.includes(picked.type)) return void toast.error("Choisis une image PNG, JPEG ou WebP.");
    const file = await fitPicture(picked, MAX_UPLOAD_BYTES, "photo");
    if (file.size > MAX_UPLOAD_BYTES) return void toast.error(TOO_LARGE);
    const form = new FormData();
    form.set("file", file);
    try {
      const next = await apiFetch<{ avatarUrl: string | null }>("/api/account/avatar", { method: "PUT", body: form }, "La photo n’a pas pu être enregistrée");
      setUserAvatarUrl(next.avatarUrl);
      toast.success("Photo enregistrée.");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }
  // Coffret (Leslie, 20/12) : le logo de l'entreprise remplace le Y de Yelema en haut du menu ; il se pose d'ici.
  const logoInput = useRef<HTMLInputElement>(null);
  async function pickLogo(picked: File | undefined) {
    if (logoInput.current) logoInput.current.value = "";
    if (!picked) return;
    if (!IMAGE_TYPES.includes(picked.type)) return void toast.error("Choisis une image PNG, JPEG ou WebP.");
    // Any size: made lighter in the browser before the 1 MB of the back office (Leslie, 20/12).
    const file = await fitPicture(picked, COFFRET_LOGO_MAX_BYTES - 16 * 1024, "logo");
    if (file.size > COFFRET_LOGO_MAX_BYTES) return void toast.error("Ce logo n’a pas pu être allégé : choisis une autre image.");
    const form = new FormData();
    form.set("file", file);
    try {
      const next = await apiFetch<{ logoUrl: string | null }>("/api/noel/logo", { method: "POST", body: form }, "Le logo n’a pas pu être enregistré");
      setCurrentLogoUrl(next.logoUrl);
      toast.success("Logo enregistré.");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }
  // Coffret (Leslie, 20/12) : pas de Paramètres, donc le thème se choisit ici (clair, sombre ou comme le téléphone).
  const [appearance, setAppearance] = useState<Appearance>("auto");
  useEffect(() => setAppearance(readAppearance()), []);
  // Un coffret : le compte partagé « Accès E001 » ne se montre pas ; l'inscrit, et rien à régler.
  const coffret = useCoffretMode();
  // The profile is the back office's: only there can the user change their own name.
  const editable = usePublicConfig().authVia === "backoffice";
  // Offered while the browser has not been asked yet; read after mount (no window on the server).
  const [notif, setNotif] = useState<NotificationSupport>("unsupported");
  useEffect(() => setNotif(notificationSupport()), []);

  async function enableNotifications() {
    const next = await askNotificationPermission();
    setNotif(next);
    if (next === "granted") toast.success("Notifications activées : vous serez prévenu quand un Expert répond.");
    else if (next === "denied") toast.info("Notifications refusées. Vous pouvez les autoriser dans les réglages du navigateur.");
  }

  const shown = coffret ? (userFirstName ?? "Invité") : (userName ?? userEmail);
  const initial = (shown.trim()[0] ?? "?").toUpperCase();

  async function signOut() {
    await signOutEverywhere(supabase);
    // Un coffret revient au choix de l'entreprise (« Déjà inscrit ? »), pas à la connexion des clients.
    window.location.href = coffret ? "/noel" : "/login?out=1";
  }

  return (
    <>
    {coffret && <input ref={logoInput} type="file" accept={IMAGE_TYPES.join(",")} className="hidden" onChange={(e) => void pickLogo(e.target.files?.[0])} />}
    {coffret && <input ref={photoInput} type="file" accept={IMAGE_TYPES.join(",")} className="hidden" onChange={(e) => void pickPhoto(e.target.files?.[0])} />}
    <DropdownMenu>
      <DropdownMenuTrigger
        data-tour="nav-account"
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-ink transition-colors hover:bg-soft",
          collapsed && "w-auto justify-center px-1"
        )}
      >
        <Face url={userAvatarUrl} initial={initial} />
        {!collapsed && (
          <>
            <span className="min-w-0 grow">
              <span className="block truncate text-sm font-semibold text-ink">{shown}</span>
              <small className="block truncate text-xs text-ink-3">
                {coffret ? current?.name : current?.role === "admin" ? "Administrateur" : "Membre"}
              </small>
            </span>
            <MoreHorizontal className="size-4 shrink-0 text-ink-3" />
          </>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" side="top" className="w-60 p-1.5">
        <div className="flex items-center gap-2.5 border-b border-line px-2.5 pt-2.5 pb-3">
          <Face url={userAvatarUrl} initial={initial} />
          <span className="min-w-0">
            <b className="block truncate text-sm">{shown}</b>
            {userName && !coffret && <small className="block truncate text-xs text-ink-3">{userEmail}</small>}
            <small className="block truncate text-xs text-ink-3">{current?.name}</small>
          </span>
        </div>

        {editable && !coffret && (
          <DropdownMenuItem asChild className="mt-1.5 gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
            <Link href="/parametres/profil">
              <UserRound className="size-4" />
              Mon profil
            </Link>
          </DropdownMenuItem>
        )}
        {!coffret && (
          <DropdownMenuItem asChild className={cn("gap-2.5 rounded-[10px] px-2.5 py-2 text-sm", !editable && "mt-1.5")}>
            <Link href="/parametres">
              <Settings2 className="size-4" />
              Paramètres
            </Link>
          </DropdownMenuItem>
        )}

        {coffret && (
          <DropdownMenuItem onSelect={() => photoInput.current?.click()} className="mt-1.5 gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
            <Camera className="size-4" />
            {userAvatarUrl ? "Changer ma photo" : "Ajouter ma photo"}
          </DropdownMenuItem>
        )}
        {coffret && (
          <DropdownMenuItem onSelect={() => logoInput.current?.click()} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
            <ImagePlus className="size-4" />
            {current?.logo_url ? "Changer notre logo" : "Ajouter notre logo"}
          </DropdownMenuItem>
        )}
        {coffret && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm">
            <span>Thème</span>
            <div role="radiogroup" aria-label="Thème" className="flex gap-0.5 rounded-full bg-soft p-0.5">
              {THEMES.map((o) => {
                const Icon = o.icon;
                const on = appearance === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={o.label}
                    title={o.label}
                    onClick={() => {
                      setAppearance(o.value);
                      applyAppearance(o.value);
                    }}
                    className={cn("grid size-8 place-items-center rounded-full text-ink-3 transition-colors", on && "bg-surface text-ink shadow-sm")}
                  >
                    <Icon className="size-4" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {notif === "default" && (
          <DropdownMenuItem onSelect={enableNotifications} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
            <Bell className="size-4" />
            Activer les notifications
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator className="mx-1 my-1.5" />

        <DropdownMenuItem
          onClick={signOut}
          className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm text-ko focus:text-ko"
        >
          <LogOut className="size-4" />
          Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}

const THEMES: { value: Appearance; label: string; icon: typeof Sun }[] = [
  { value: "clair", label: "Clair", icon: Sun },
  { value: "sombre", label: "Sombre", icon: Moon },
  { value: "auto", label: "Automatique", icon: Monitor },
];

// The user's photo when they chose one, else their initial.
function Face({ url, initial }: { url: string | null; initial: string }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-brand text-[13px] font-bold text-on-brand">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        initial
      )}
    </span>
  );
}
