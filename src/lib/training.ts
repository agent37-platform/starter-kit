// S'entraîner (Leslie, 02/12) : le membre appelle un client joué par son Expert, dans son décor, avec ses
// objections, et voit en direct comment il s'en sort. Paramétrable : chaque Expert a les scénarios de son cycle,
// ceux qu'il a préparés lui-même (`.entrainement/scenarios.json`), et « Autre » pour en écrire un sur place. L'Expert joue le rôle parce que le moteur lui redonne la
// fiche du client à chaque tour d'appel tant qu'un entraînement est en cours (`.entrainement/en-cours.json` dans
// le dossier de l'Expert) ; les chiffres en direct sont tirés ici de ce qui se dit, sans autre modèle.

export type Difficulty = "facile" | "realiste" | "coriace";

/** Les décors : une photo réaliste, la personne dedans. Photos Pexels et Unsplash, libres de droits. */
export const DECORS = {
  boutique: { label: "Boutique", src: "/entrainement/boutique.jpg", focus: "50% 30%" },
  quincaillerie: { label: "Quincaillerie", src: "/entrainement/quincaillerie.jpg", focus: "50% 35%" },
  bureau: { label: "Bureau", src: "/entrainement/bureau.jpg", focus: "45% 30%" },
  banque: { label: "Banque", src: "/entrainement/banque.jpg", focus: "60% 30%" },
  entrepot: { label: "Entrepôt", src: "/entrainement/entrepot.jpg", focus: "50% 30%" },
  mode: { label: "Magasin", src: "/entrainement/boutique-mode.jpg", focus: "30% 30%" },
  entretien: { label: "Entretien", src: "/entrainement/candidat.jpg", focus: "60% 35%" },
  reunion: { label: "Salle de réunion", src: "/entrainement/salle-reunion.jpg", focus: "50% 40%" },
  openspace: { label: "Open space", src: "/entrainement/open-space.jpg", focus: "45% 30%" },
  telephone: { label: "Au téléphone", src: "/entrainement/cliente-telephone.jpg", focus: "40% 30%" },
  plateau: { label: "Plateau télé", src: "/entrainement/plateau.jpg", focus: "50% 25%" },
  radio: { label: "Studio radio", src: "/entrainement/studio-radio.jpg", focus: "45% 35%" },
} as const;
export type DecorId = keyof typeof DECORS;

export const TRAITS = ["Pressé", "Méfiant", "Exigeant", "Bavard", "Aimable", "Têtu", "En colère"] as const;

export interface Persona {
  name: string;
  /** « Boutiquier », « Acheteuse BTP ». */
  role: string;
  place: string;
  decor: DecorId;
  traits: string[];
  /** Ce qu'il va dire, entre guillemets à l'écran. */
  objections: string[];
  /** Ce qu'il sait et ce qu'il pense, en une ou deux phrases. */
  about: string;
  /** Elle parle au féminin : une voix de femme. */
  feminine: boolean;
}

/** Un scénario : une situation, ce que le membre cherche à obtenir, et le client tout prêt. */
export interface TrainingScenario {
  id: string;
  label: string;
  goal: string;
  persona: Persona;
}

const P = (name: string, role: string, place: string, decor: DecorId, traits: string[], objections: string[], about: string, feminine = false): Persona => ({ name, role, place, decor, traits, objections, about, feminine });

/** Les scénarios livrés avec l'app, par cycle (Leslie, 02/12). Chaque Expert peut en ajouter (scenarios.json). */
export const SCENARIOS: Record<string, TrainingScenario> = {
  pitch: { id: "pitch", label: "Vendre à un client", goal: "Obtenir un rendez-vous de démonstration", persona: P("Moussa", "Boutiquier", "Sa boutique, marché d'Adjamé", "boutique", ["Pressé", "Méfiant"], ["C'est trop cher", "Au marché c'est moitié prix", "Je paie à 60 jours", "Votre livreur était en retard"], "Revend petits outils et piles, paie en mobile money, a été mal livré en septembre, compare tout avec les prix du marché.") },
  prospection: { id: "prospection", label: "Prospection au téléphone", goal: "Décrocher un rendez-vous", persona: P("M. Kouamé", "Directeur des achats", "Son bureau, Marcory", "openspace", ["Pressé", "Méfiant"], ["Je n'ai pas le temps", "Envoyez-moi un mail", "On a déjà un fournisseur"], "Reçoit dix appels par jour, raccroche vite, écoute si on parle de ses délais de livraison.") },
  negociation: { id: "negociation", label: "Négociation", goal: "Garder vos prix et vos délais", persona: P("M. Diallo", "Grossiste en riz", "Son entrepôt, Yopougon", "entrepot", ["Exigeant", "Têtu"], ["Votre concurrent me fait 12 % de moins", "Je veux 90 jours pour payer", "Livraison gratuite ou rien"], "Gros volume, connaît tous les prix, menace de partir pour obtenir une remise.") },
  impaye: { id: "impaye", label: "Relance d'impayé", goal: "Obtenir une date de paiement", persona: P("Mme Bamba", "Gérante de boutique", "Son magasin, Cocody", "mode", ["Aimable", "Pressé"], ["Je n'ai pas reçu la facture", "Le mois est difficile", "Mon comptable est absent"], "Doit 1 200 000 FCFA depuis 45 jours, toujours aimable, promet sans donner de date.", true) },
  annonceur: { id: "annonceur", label: "Présenter une campagne", goal: "Faire valider la campagne", persona: P("Mme Koné", "Directrice marketing", "Son bureau, Plateau", "bureau", ["Exigeant", "Pressé"], ["Ça ne ressemble pas à notre marque", "Le budget est trop haut", "Qu'est-ce que ça va rapporter ?"], "Veut des résultats mesurables, a été déçue par l'agence précédente.", true) },
  media: { id: "media", label: "Interview télé ou radio", goal: "Faire passer vos trois messages", persona: P("Serge", "Journaliste économie", "Plateau télé", "plateau", ["Pressé", "Exigeant"], ["Vous remplacez des emplois ?", "Vos clients, ce sont qui ?", "Et si ça ne marche pas ?"], "Coupe la parole, veut des chiffres, revient sur les questions qui gênent.") },
  recrutement: { id: "recrutement", label: "Entretien de recrutement", goal: "Savoir si le candidat tient le poste", persona: P("Ange", "Candidat commercial", "Salle d'entretien", "entretien", ["Bavard", "Aimable"], ["J'ai fait 200 % de mes objectifs", "Je pars pour évoluer", "Je veux 800 000 FCFA"], "Trois ans de vente terrain, très à l'aise, enjolive ses chiffres, reste vague sur son départ.") },
  annuel: { id: "annuel", label: "Entretien annuel difficile", goal: "Fixer deux objectifs clairs", persona: P("M. Yéo", "Chef d'équipe", "Salle de réunion", "reunion", ["Têtu", "Méfiant"], ["Ce n'est pas de ma faute", "Personne ne m'a prévenu", "Je mérite une augmentation"], "Bon technicien, objectifs manqués deux trimestres de suite, se sent attaqué.") },
  salaire: { id: "salaire", label: "Négociation de salaire", goal: "Rester dans le budget du poste", persona: P("Ange", "Candidat retenu", "Salle d'entretien", "entretien", ["Aimable", "Têtu"], ["Une autre entreprise me propose plus", "Je veux un véhicule", "Je ne peux pas commencer avant deux mois"], "Vous l'avez choisi, il le sait et pousse ses conditions.") },
  banquier: { id: "banquier", label: "Convaincre son banquier", goal: "Obtenir le prêt aux bonnes conditions", persona: P("M. Ouattara", "Chargé d'affaires", "Son agence, Plateau", "banque", ["Méfiant", "Exigeant"], ["Vos garanties sont insuffisantes", "Votre trésorerie est tendue", "Le taux ne bougera pas"], "Prudent, demande les états financiers, sensible aux contrats signés.") },
  reclamation: { id: "reclamation", label: "Client mécontent", goal: "Le garder comme client", persona: P("Mme Aka", "Cliente", "Au téléphone", "telephone", ["En colère", "Pressé"], ["Ça fait trois fois que j'appelle", "Je veux être remboursée", "Je vais le dire partout"], "Commande livrée abîmée, personne ne l'a rappelée, veut une solution aujourd'hui.", true) },
  fournisseur: { id: "fournisseur", label: "Négociation fournisseur", goal: "Obtenir un meilleur prix sans perdre la qualité", persona: P("M. Diallo", "Fournisseur", "Son entrepôt, Yopougon", "entrepot", ["Têtu", "Aimable"], ["Mes coûts ont augmenté", "Je ne peux pas livrer plus vite", "C'est mon dernier prix"], "Fournisseur historique, fiable, n'aime pas qu'on compare.") },
  retard: { id: "retard", label: "Annoncer un retard", goal: "Garder la confiance du client", persona: P("Mme Koné", "Acheteuse BTP", "Son bureau, Plateau", "bureau", ["Exigeant", "En colère"], ["Mon chantier s'arrête", "Je veux des pénalités", "Pourquoi je l'apprends maintenant ?"], "Chantier en cours, chaque jour de retard lui coûte cher.", true) },
  investisseur: { id: "investisseur", label: "Pitch investisseur", goal: "Obtenir un deuxième rendez-vous", persona: P("Mme Koné", "Investisseuse", "Son bureau, Plateau", "bureau", ["Exigeant", "Méfiant"], ["Votre marché est trop petit", "Qui sont vos concurrents ?", "Pourquoi vous ?"], "A vu cent dossiers ce trimestre, veut des chiffres de traction et une équipe solide.", true) },
  comite: { id: "comite", label: "Comité d'investissement", goal: "Faire voter le dossier", persona: P("M. Mensah", "Président du comité", "Salle de réunion", "reunion", ["Exigeant", "Méfiant"], ["La valorisation est trop haute", "Quelle est la sortie ?", "Et si le fondateur part ?"], "Pose les questions qui fâchent, veut les risques chiffrés.") },
  conseil: { id: "conseil", label: "Conseil d'administration", goal: "Faire approuver le budget", persona: P("M. Mensah", "Administrateur", "Salle de réunion", "reunion", ["Exigeant", "Têtu"], ["Les charges augmentent trop", "Où en est la trésorerie ?", "Pourquoi recruter maintenant ?"], "Ancien banquier, lit chaque ligne du budget.") },
};

const BY_CYCLE: Record<string, string[]> = {
  Commercial: ["pitch", "prospection", "negociation", "impaye"],
  Marketing: ["annonceur", "media", "pitch"],
  RH: ["recrutement", "annuel", "salaire"],
  Finance: ["impaye", "banquier", "negociation"],
  "Service client": ["reclamation", "retard"],
  "Opérations": ["fournisseur", "retard"],
  Investissement: ["investisseur", "comite"],
};

/** Les scénarios d'un Expert : ceux de son cycle, puis pitch et négociation pour qui n'a pas de cycle connu. */
export function scenariosFor(expertKey: string, cycle: string | null): TrainingScenario[] {
  if (!expertKey || expertKey === "yele") return [];
  const ids = expertKey === "djeneba" ? ["media", "investisseur", "conseil"] : (BY_CYCLE[cycle ?? ""] ?? ["pitch", "negociation"]);
  return ids.map((id) => SCENARIOS[id]);
}

export const BLANK_PERSONA: Persona = { name: "", role: "", place: "", decor: "bureau", traits: [], objections: [], about: "", feminine: false };

export const isFeminine = (p: Persona) => p.feminine || /^(mme|madame|mlle)\b/i.test(p.name.trim());

/** Ce que le membre lance : le scénario (livré, de l'Expert, ou écrit sur place) et la difficulté. */
export interface TrainingChoice {
  scenario: string | null;
  label: string;
  goal: string;
  difficulty: Difficulty;
  persona: Persona;
}

/** Le fichier que le moteur relit : `.entrainement/en-cours.json`. */
export interface TrainingFile extends TrainingChoice {
  version: 1;
  /** Ms ; le moteur ne joue plus le client passé `until`. */
  startedAt: number;
  until: number;
}

export const TRAINING_DIR = ".entrainement";
export const TRAINING_FILE = "en-cours.json";
/** Les scénarios que l'Expert a préparés pour ce membre. */
export const SCENARIOS_FILE = "scenarios.json";
const MAX_MS = 40 * 60 * 1000;
const short = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => short(x, max)).filter(Boolean).slice(0, n) : []);

/** Un client relu et borné ; null sans nom. Accepte aussi les noms de champs en français (fichier de l'Expert). */
export function parsePersona(raw: unknown): Persona | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const name = short(p.name ?? p.nom, 60);
  if (!name) return null;
  const d = short(p.decor ?? p.décor, 20);
  return {
    name,
    role: short(p.role ?? p.métier ?? p.metier, 80),
    place: short(p.place ?? p.lieu, 80),
    decor: d in DECORS ? (d as DecorId) : "bureau",
    traits: list(p.traits ?? p.caractere ?? p.caractère, 6, 20),
    objections: list(p.objections, 6, 120),
    about: short(p.about ?? p.contexte, 600),
    feminine: p.feminine === true || p.feminin === true || p.féminin === true,
  };
}

/** Ce que le navigateur envoie, relu et borné ; null si rien d'utilisable. */
export function parseChoice(raw: unknown, now: number): TrainingFile | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const persona = parsePersona(r.persona);
  const label = short(r.label, 80);
  if (!persona || !label) return null;
  const difficulty = r.difficulty === "facile" || r.difficulty === "coriace" ? r.difficulty : "realiste";
  return { version: 1, scenario: short(r.scenario, 60) || null, label, goal: short(r.goal, 120), difficulty, persona, startedAt: now, until: now + MAX_MS };
}

/** Les scénarios préparés par l'Expert (`scenarios.json`, une liste), relus un par un. */
export function parseExpertScenarios(raw: unknown): TrainingScenario[] {
  const items = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { scenarios?: unknown }).scenarios) ? (raw as { scenarios: unknown[] }).scenarios : [];
  const out: TrainingScenario[] = [];
  for (const [i, it] of items.slice(0, 20).entries()) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const persona = parsePersona(o.persona ?? o.client);
    const label = short(o.label ?? o.titre, 80);
    if (!persona || !label) continue;
    out.push({ id: `expert-${short(o.id, 40) || i}`, label, goal: short(o.goal ?? o.objectif, 120), persona });
  }
  return out;
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { facile: "Facile", realiste: "Réaliste", coriace: "Coriace" };

// ---------- En direct ----------

export interface Line {
  who: "expert" | "member";
  text: string;
  at: number;
}

export type ObjectionState = "attente" | "maintenant" | "traitee";

export interface Live {
  score: number;
  /** Écart du score sur la dernière minute. */
  trend: number;
  memberShare: number;
  questions: number;
  objections: { text: string; state: ObjectionState }[];
  tips: { at: number; tone: "ok" | "warn" | "tip"; text: string }[];
  /** Les critères du bilan, chacun avec son état : réussi, à travailler, ou pas encore joué. */
  criteria: Criterion[];
}

export type CriterionId = "objections" | "pieges" | "ecoute" | "questions" | "prix";
export interface Criterion {
  id: CriterionId;
  label: string;
  state: "ok" | "travail" | "attente";
  detail: string;
}

const STOP = new Set("le la les un une des de du et à au aux en pour par sur avec vous je me ma mon mes ce cet cette ces est c ça pas ne que qui quoi il elle on y a ai être".split(" "));
const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9%]+/).filter((w) => w.length > 2 && !STOP.has(w));
const QUESTION = /\?|^\s*(est-ce|comment|pourquoi|combien|quand|quel|quelle|quels|quelles|qu['’]est|qui|ou\b|où)/i;

/** Une objection est soulevée quand le client en reprend au moins la moitié des mots qui comptent. */
export function raises(line: string, objection: string): boolean {
  const o = words(objection);
  if (!o.length) return false;
  const l = new Set(words(line));
  return o.filter((w) => l.has(w)).length / o.length >= 0.5;
}

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

/** Les chiffres de l'écran, recalculés à chaque phrase. `at` en secondes depuis le décroché. */
export function liveOf(lines: Line[], objections: string[], now: number): Live {
  const count = (who: Line["who"]) => lines.filter((l) => l.who === who).reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
  const me = count("member");
  const them = count("expert");
  const memberShare = me + them ? Math.round((100 * me) / (me + them)) : 0;
  const questions = lines.filter((l) => l.who === "member" && QUESTION.test(l.text)).length;

  const objs = objections.map((text) => ({ text, state: "attente" as ObjectionState }));
  lines.forEach((l, i) => {
    if (l.who !== "expert") return;
    objs.forEach((o) => {
      if (o.state !== "attente" || !raises(l.text, o.text)) return;
      // Traitée : le membre a répondu en plus de quelques mots, et le client est passé à autre chose.
      const reply = lines.slice(i + 1).find((x) => x.who === "member");
      const after = lines.slice(i + 1).filter((x) => x.who === "expert");
      o.state = reply && reply.text.split(/\s+/).length >= 8 && after.length > 0 && !after.some((x) => raises(x.text, o.text)) ? "traitee" : "maintenant";
    });
  });

  const tips: Live["tips"] = [];
  const memberLines = lines.filter((l) => l.who === "member");
  if (memberLines.length >= 3 && memberShare > 65) tips.push({ at: now, tone: "warn", text: "Vous parlez beaucoup : laissez-le répondre" });
  if (questions >= 2) tips.push({ at: memberLines.filter((l) => QUESTION.test(l.text))[1].at, tone: "ok", text: "Bonnes questions : vous le faites parler" });
  // Le prix avant la valeur : le membre en parle le premier, avant que le client ne l'ait mis sur la table.
  const PRICE = /\b(prix|tarif|co[uû]te|fcfa|remise|cher)\b/i;
  const priceAt = (who: Line["who"]) => lines.findIndex((l) => l.who === who && PRICE.test(l.text));
  const mine = priceAt("member");
  const theirs = priceAt("expert");
  const price = mine >= 0 && (theirs < 0 || mine < theirs) && memberLines.indexOf(lines[mine]) < 2 ? lines[mine] : null;
  if (price) tips.push({ at: price.at, tone: "warn", text: "Vous avez parlé du prix avant la valeur" });
  const now_ = objs.find((o) => o.state === "maintenant");
  if (now_) tips.push({ at: now, tone: "tip", text: `« ${now_.text} » : reformulez, puis répondez par un exemple` });
  if (memberLines.length && questions === 0 && now > 90) tips.push({ at: now, tone: "tip", text: "Posez une question ouverte" });

  const handled = objs.filter((o) => o.state === "traitee").length;

  // Questions pièges : les questions que pose le client. Bien répondue = le membre répond en plus de quelques mots.
  const traps = lines.flatMap((l, i) => {
    if (l.who !== "expert" || !l.text.includes("?")) return [];
    const reply = lines.slice(i + 1).find((x) => x.who === "member");
    return [reply ? (reply.text.split(/\s+/).length >= 8 ? "ok" : "court") : "attente"];
  });
  const trapsOk = traps.filter((t) => t === "ok").length;
  const trapsAnswered = traps.filter((t) => t !== "attente").length;
  const raised = objs.filter((o) => o.state !== "attente").length;
  const criteria: Criterion[] = [
    {
      id: "objections",
      label: "Objections",
      state: raised === 0 ? "attente" : objs.some((o) => o.state === "maintenant") ? "travail" : "ok",
      detail: raised === 0 ? "Pas encore soulevées" : `${handled} bien répondue${handled > 1 ? "s" : ""} sur ${raised} soulevée${raised > 1 ? "s" : ""}`,
    },
    {
      id: "pieges",
      label: "Questions pièges",
      state: trapsAnswered === 0 ? "attente" : trapsOk === trapsAnswered ? "ok" : "travail",
      detail: trapsAnswered === 0 ? "Pas encore posées" : `${trapsOk} bien répondue${trapsOk > 1 ? "s" : ""} sur ${trapsAnswered}`,
    },
    {
      id: "ecoute",
      label: "Écoute",
      state: !memberLines.length ? "attente" : memberShare > 65 ? "travail" : "ok",
      detail: !memberLines.length ? "Pas encore parlé" : memberShare > 65 ? `Vous parlez ${memberShare} % du temps` : `Équilibré, ${memberShare} % de parole`,
    },
    {
      id: "questions",
      label: "Questions ouvertes",
      state: questions >= 2 ? "ok" : memberLines.length >= 3 ? "travail" : "attente",
      detail: questions ? `${questions} posée${questions > 1 ? "s" : ""}` : "Aucune pour l’instant",
    },
    {
      id: "prix",
      label: "Prix après la valeur",
      state: price ? "travail" : memberLines.length >= 2 ? "ok" : "attente",
      detail: price ? "Prix annoncé trop tôt" : memberLines.length >= 2 ? "La valeur d’abord" : "Pas encore",
    },
  ];
  const base = 40 + handled * 12 + Math.min(questions, 6) * 4 - Math.max(0, memberShare - 60) * 0.8 - (price ? 6 : 0);
  const score = lines.length ? Math.round(clamp(base, 0, 100)) : 0;
  const before = lines.filter((l) => l.at <= now - 60);
  const trend = before.length && lines.length > before.length ? score - liveOf(before, objections, now - 60).score : 0;
  return { score, trend, memberShare, questions, objections: objs, tips: tips.sort((a, b) => a.at - b.at).slice(-4), criteria };
}
