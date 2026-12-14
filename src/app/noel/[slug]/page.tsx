import { notFound, redirect } from "next/navigation";
import { loadCatalogue, matchCatalogue } from "@/lib/catalogue";
import { coffretCard } from "@/lib/coffret";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentPrincipal } from "@/lib/session";
import { NoelLanding } from "@/components/noel/NoelLanding";

// `/noel/<slug>` : l'adresse sous le QR d'une carte (`/fatima`, `/santa`…) présente son Expert, puis
// l'inscription ; une session déjà ouverte sur ce téléphone va droit aux Experts.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelCardLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const card = coffretCard(slug);
  if (!authViaBackoffice() || !card) notFound();
  if (await currentPrincipal().catch(() => null)) redirect("/");
  const catalogue = await loadCatalogue().catch(() => null);
  const pic = catalogue ? matchCatalogue(catalogue.experts, card.key) : null;
  return <NoelLanding card={card} photoUrl={pic?.avatarUrl ?? pic?.portraitUrl ?? null} />;
}
