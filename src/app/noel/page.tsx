import { notFound, redirect } from "next/navigation";
import { connexionUrl } from "@/lib/coffret";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentPrincipal } from "@/lib/session";

// `/noel` : le formulaire de la maquette, onglet « Se connecter » ; une session déjà ouverte va droit aux Experts.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelHome({ searchParams }: { searchParams: Promise<{ lien?: string | string[] }> }) {
  if (!authViaBackoffice()) notFound();
  if (await currentPrincipal().catch(() => null)) redirect("/");
  const lien = (await searchParams).lien;
  redirect(connexionUrl(typeof lien === "string" ? lien : undefined));
}
