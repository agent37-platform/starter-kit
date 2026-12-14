import { notFound, redirect } from "next/navigation";
import { authViaBackoffice } from "@/lib/runtime-config";

// `/noel/confirmer/<lien>` : l'inscription par e-mail n'est plus proposée ; le lien mène à l'entrée par le nom.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function NoelConfirmPage() {
  if (!authViaBackoffice()) notFound();
  redirect("/noel");
}
