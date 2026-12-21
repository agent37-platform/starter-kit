import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { backoffice, BackofficeError } from "@/lib/backoffice";
import { loadCatalogue, matchCatalogue } from "@/lib/catalogue";
import { canonicalCode, cardOfCode, cardView, memberCards, stepOf, type CardView } from "@/lib/coffret";
import { agentTabPath } from "@/lib/expert-tabs";
import { clientIp, trustedHops } from "@/lib/guest-access";
import { authViaBackoffice } from "@/lib/runtime-config";
import { currentInstance, currentPrincipal, readSession } from "@/lib/session";
import { NoelEntry } from "@/components/noel/NoelEntry";
import { GHOST_LINK, GOLD_BUTTON, NoelHeading, NoelShell } from "@/components/noel/NoelShell";

type Ctx = { params: Promise<{ code: string }> };

// Le code est personnel : jamais indexé, jamais transmis en référent.
export const metadata = { title: "Ton Expert du coffret de Noël", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function NoelPage({ params }: Ctx) {
  const { code: raw } = await params;
  if (!authViaBackoffice()) notFound();
  const token = canonicalCode(raw);
  if (!token) return <Ended title="Code inconnu" text="Ce code n’est pas valable : vérifie-le dans ton e-mail de bienvenue." retry="/noel" />;
  if (token !== raw) redirect(`/noel/c/${token}`);
  const ip = clientIp(await headers(), Boolean(process.env.VERCEL), trustedHops(process.env.TRUSTED_PROXY_HOPS));
  let view: CardView;
  try {
    view = cardView(await backoffice.noelCard(token, ip));
  } catch (e) {
    if (e instanceof BackofficeError && e.status === 404) return <Ended title="Code inconnu" text="Ce code n’est pas valable : vérifie-le dans ton e-mail de bienvenue." retry="/noel" />;
    return <Ended title="Un instant" text="Le service est momentanément indisponible. Réessaie dans un instant." retry={`/noel/c/${token}`} />;
  }
  const me = await currentPrincipal().catch(() => null);
  const step = stepOf(view, Boolean(me));
  const login = "/noel/connexion";
  if (step === "chat") redirect((await cardPath(view, "chat")) ?? "/");
  if (step === "void") return <Ended title="Carte indisponible" text="Ce code n’est plus valable." />;
  if (step === "closed") {
    const files = me ? await cardPath(view, "files") : null;
    return (
      <Ended title={`Tes 10 jours avec ${view.expert.name} sont terminés`} text="La conversation reste lisible, et tes livrables restent à toi.">
        <a href={files ?? login} className={GOLD_BUTTON}>{files ? "Voir mes livrables" : "Recevoir mon lien par e-mail"}</a>
      </Ended>
    );
  }
  const catalogue = await loadCatalogue().catch(() => null);
  const pic = catalogue && view.expert.key ? matchCatalogue(catalogue.experts, view.expert.key) : null;
  return <NoelEntry code={token} initial={view} hasSession={Boolean(me)} photoUrl={pic?.avatarUrl ?? pic?.portraitUrl ?? null} />;
}

// L'onglet de l'Expert de cette carte (par son code ; sinon son Expert) sur l'instance du membre ; null s'il n'est pas trouvé.
async function cardPath(view: CardView, tab: "chat" | "files"): Promise<string | null> {
  const session = await readSession();
  if (!session) return null;
  try {
    const [cards, instance] = await Promise.all([backoffice.noelCards(session.accessToken).then(memberCards), currentInstance()]);
    const card = cardOfCode(cards, view.code, view.expert.key);
    return card && instance ? agentTabPath(instance.id, tab, card.profile) : null;
  } catch {
    return null;
  }
}

function Ended({ title, text, retry, children }: { title: string; text: string; retry?: string; children?: React.ReactNode }) {
  return (
    <NoelShell>
      <NoelHeading title={title}>{text}</NoelHeading>
      {children}
      {retry && <a href={retry} className={GHOST_LINK}>Réessayer</a>}
    </NoelShell>
  );
}

