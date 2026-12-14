// Ready-made routines (« Recettes »): the expert's own paused pack routine when it ships one, else a
// written fallback. Offered only when the tools they read are plugged in. Pure, so `node --test` runs it.
import type { Routine } from "./routines";

export type RecipeNeed = "mail" | "agenda";

export interface Recipe {
  id: string;
  name: string;
  description: string;
  /** Default schedule (UTC = Abidjan), in a form the routine dialog edits. */
  schedule: string;
  /** Tools it reads: offered when ANY is plugged in; empty = always offered. */
  needs: RecipeNeed[];
  /** The pack routine it stands for, by name (without the « (Expert) » suffix). */
  pack: RegExp;
  task: string;
}

const RULES =
  "Tu ne travailles que sur ce qui est écrit (mails, agenda, journal, documents, mémoire) : aucun chiffre, aucune personne, aucune date qui ne vienne d'une trace. Rien ne part vers l'extérieur sans l'accord écrit de la personne servie.";
const SILENT = "Si tu n'as rien à dire, réponds exactement `[SILENT]` et rien d'autre.";

export const RECIPES: readonly Recipe[] = [
  {
    id: "briefing-matin",
    name: "Briefing du matin",
    description: "Les mails à traiter et les rendez-vous du jour, en un message.",
    schedule: "30 7 * * 1-5",
    needs: ["mail", "agenda"],
    pack: /^briefing du matin$/i,
    task: `Il est 7 h 30 : fais le briefing du matin. D'abord les rendez-vous du jour, dans l'ordre, avec l'heure, les participants et ce qu'il faut avoir lu avant. Puis les mails reçus depuis hier soir qui demandent une action, du plus urgent au moins urgent, une ligne chacun. Un outil non branché : saute sa partie sans le signaler. ${RULES}`,
  },
  {
    id: "reporting-hebdo",
    name: "Reporting hebdomadaire",
    description: "Ce qui a été fait, ce qui coince, les priorités de la semaine.",
    schedule: "0 16 * * 5",
    needs: [],
    pack: /^(reporting hebdomadaire|point du lundi|bilan de la semaine)$/i,
    task: `Rends le reporting de la semaine : ce qui a été livré et pour qui, ce qui coince et ce que tu proposes, les trois priorités de la semaine prochaine. Moins de 1 500 signes. ${RULES}`,
  },
  {
    // Pré-test « mails » (G1) à brancher quand docs/plans/routines-sans-nouveaute.md sera posé.
    id: "relances",
    name: "Relances en attente",
    description: "Les mails et demandes restés sans réponse, avec le brouillon de relance.",
    schedule: "30 8 * * 1-5",
    needs: ["mail"],
    pack: /^(relances en attente|ce qui attend une réponse)$/i,
    task: `Liste ce qui attend une réponse : les mails et les demandes restés sans suite, de notre côté comme du leur, avec depuis quand et un brouillon de relance d'une ou deux phrases. Une attente déjà signalée ne revient que si elle a bougé. ${RULES} ${SILENT}`,
  },
  {
    id: "echeances-7j",
    name: "Échéances à 7 jours",
    description: "Ce qui tombe dans la semaine : dates limites, rendez-vous, engagements.",
    schedule: "0 8 * * 1-5",
    needs: [],
    pack: /^échéances à 7 jours$/i,
    task: `Liste les échéances des 7 prochains jours : dates limites, paiements, dépôts, rendez-vous et engagements pris, du plus proche au plus lointain, avec ce qu'il reste à faire. Une échéance déjà signalée ne revient que si elle passe au rouge. ${RULES} ${SILENT}`,
  },
];

const MAIL = new Set(["gmail", "outlook"]);
const AGENDA = new Set(["googlecalendar", "outlook"]);

/** What the active connections (toolkit slugs) let a recipe read. */
export function connectedNeeds(toolkits: readonly (string | null | undefined)[]): Set<RecipeNeed> {
  const have = new Set<RecipeNeed>();
  for (const t of toolkits.map((x) => (x ?? "").toLowerCase())) {
    if (MAIL.has(t)) have.add("mail");
    if (AGENDA.has(t)) have.add("agenda");
  }
  return have;
}

export interface RecipeOffer {
  recipe: Recipe;
  /** The expert's paused pack routine to turn on, or null: the recipe is created. */
  routine: Routine | null;
  schedule: string;
}

/**
 * The recipes to offer: none the expert already runs (or keeps paused), none whose tools are missing.
 * `missing` lists those held back only for a tool, to say what to plug in.
 */
export function recipeOffers(routines: readonly Routine[], have: ReadonlySet<RecipeNeed>): { offers: RecipeOffer[]; missing: Recipe[] } {
  const offers: RecipeOffer[] = [];
  const missing: Recipe[] = [];
  for (const recipe of RECIPES) {
    const mine = routines.filter((r) => recipe.pack.test(r.name.trim()));
    if (mine.some((r) => !r.suggested)) continue;
    if (recipe.needs.length && !recipe.needs.some((n) => have.has(n))) {
      missing.push(recipe);
      continue;
    }
    const routine = mine[0] ?? null;
    offers.push({ recipe, routine, schedule: routine?.schedule ?? recipe.schedule });
  }
  return { offers, missing };
}

/** One click: turn the pack routine on (through the usual agreement to send), or create the recipe. */
export function activationOf(offer: RecipeOffer, expert: string):
  | { kind: "enable"; routine: Routine }
  | { kind: "create"; body: { expert: string; name: string; task: string; skills: string[]; attachment: null; schedule: string } } {
  if (offer.routine) return { kind: "enable", routine: offer.routine };
  const { name, task } = offer.recipe;
  return { kind: "create", body: { expert, name, task, skills: [], attachment: null, schedule: offer.schedule } };
}
