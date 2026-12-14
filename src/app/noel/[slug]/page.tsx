import { notFound, redirect } from "next/navigation";
import { coffretCard } from "@/lib/coffret";
import { authViaBackoffice } from "@/lib/runtime-config";

// `/noel/<slug>` : l'adresse imprimée sous le QR d'une carte (`/fatima`, `/santa`…) mène à l'entrée par le nom.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelCardLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!authViaBackoffice() || !coffretCard(slug)) notFound();
  redirect("/noel");
}
