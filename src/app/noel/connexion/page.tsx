import { notFound, redirect } from "next/navigation";
import { backoffice } from "@/lib/backoffice";
import { homeCard, memberCards } from "@/lib/coffret";
import { agentTabPath } from "@/lib/expert-tabs";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentInstance, readSession } from "@/lib/session";
import { NoelSignIn } from "@/components/noel/NoelSignIn";

// `/noel/connexion` : retrouver son Expert du coffret par e-mail. Connecté, on va droit à sa conversation (ou à ses
// livrables, carte finie) ; avec `token_hash`, la page consomme le lien reçu.
export const metadata = { title: "Retrouver mon Expert", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

type Ctx = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined): string => (typeof v === "string" ? v.slice(0, 200) : "");

export default async function NoelSignInPage({ searchParams }: Ctx) {
  if (!authViaBackoffice()) notFound();
  const q = await searchParams;
  const tokenHash = one(q.token_hash);
  const type = one(q.type);
  if (!tokenHash) {
    const home = await homePath();
    if (home) redirect(home);
  }
  return <NoelSignIn link={tokenHash && type ? { tokenHash, type } : null} />;
}

async function homePath(): Promise<string | null> {
  const session = await readSession();
  if (!session) return null;
  try {
    const [cards, instance] = await Promise.all([backoffice.noelCards(session.accessToken).then(memberCards), currentInstance()]);
    const home = homeCard(cards);
    return home && instance ? agentTabPath(instance.id, home.tab, home.card.profile) : null;
  } catch {
    return null;
  }
}
