import { notFound, redirect } from "next/navigation";
import { coffretCard, landingOf } from "@/lib/coffret";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentPrincipal } from "@/lib/session";

// `/noel/<slug>` (anciens liens) : la page de présentation de la carte ; une session déjà ouverte va droit aux Experts.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelCardLanding({ params }: { params: Promise<{ slug: string }> }) {
  const card = coffretCard((await params).slug);
  if (!authViaBackoffice() || !card) notFound();
  if (await currentPrincipal().catch(() => null)) redirect("/");
  redirect(landingOf(card));
}
