import { notFound, redirect } from "next/navigation";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentPrincipal } from "@/lib/session";
import { NoelCompanyForm } from "@/components/noel/NoelCompanyForm";
import { GOLD, NoelHeading, NoelShell } from "@/components/noel/NoelShell";

// `/noel` (l'adresse nue du coffret) : taper le nom de son entreprise ; une session déjà ouverte va droit aux Experts.
export const metadata = { title: "Coffret de Noël Yelema", robots: { index: false, follow: false } };

export default async function NoelHome() {
  if (!authViaBackoffice()) notFound();
  if (await currentPrincipal().catch(() => null)) redirect("/");
  return (
    <NoelShell>
      <NoelHeading title="Retrouve tes Experts">Tape le nom de ton entreprise : tes 6 Experts t’attendent.</NoelHeading>
      <NoelCompanyForm />
      <p className={`text-center text-[12px] ${GOLD} opacity-80`}>Yelema · Coffret de Noël 2026</p>
    </NoelShell>
  );
}
