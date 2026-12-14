import { notFound, redirect } from "next/navigation";
import { linkRefusalMessage } from "@/lib/coffret";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentPrincipal } from "@/lib/session";
import { NoelLanding } from "@/components/noel/NoelLanding";

// `/noel` : « Déjà inscrit ? » (nom + entreprise) ou l'inscription ; une session déjà ouverte va droit aux Experts.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelHome({ searchParams }: { searchParams: Promise<{ lien?: string | string[] }> }) {
  if (!authViaBackoffice()) notFound();
  if (await currentPrincipal().catch(() => null)) redirect("/");
  return <NoelLanding notice={linkRefusalMessage((await searchParams).lien)} />;
}
