import { notFound, redirect } from "next/navigation";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentPrincipal } from "@/lib/session";

// `/noel` hors du sous-domaine du coffret (là, le proxy sert le formulaire de la maquette) ; une session ouverte va droit aux Experts.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelHome(): Promise<never> {
  if (!authViaBackoffice()) notFound();
  if (await currentPrincipal().catch(() => null)) redirect("/");
  redirect("/noel/carte/inscription.html");
}
