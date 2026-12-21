// What a routine does, in one plain sentence for the member. A routine shipped with an Expert carries a task written
// for the Expert (skills, files, steps): its name is looked up here. One a member wrote reads as its own first sentence.
import { readableTask, summarize, type Routine } from "./routines.ts";

const ABOUT: Record<string, string> = {
  // Shared by every Expert
  "Point de fin de journée": "Résume la journée : ce qui a été fait, ce qui reste à faire demain.",
  "Rangement du soir": "Range le travail de la journée et note ce qu’il faut retenir.",
  "Révision de la mémoire": "Relit ses notes une fois par mois et corrige ce qui n’est plus à jour.",
  "Bilan du mois": "Résume le mois : résultats, points bloqués et priorités du mois suivant.",
  "Point du lundi": "Donne les priorités et les rendez-vous de la semaine qui commence.",
  "Ce qui attend une réponse": "Liste les messages et demandes restés sans réponse, avec une relance prête.",
  "Échéances à 7 jours": "Liste ce qui doit être fait dans les 7 prochains jours.",
  "Veille de la semaine": "Résume les nouvelles utiles à votre activité cette semaine.",
  "Trois actions pour vos objectifs": "Propose trois actions concrètes pour avancer sur vos objectifs.",
  "Préparer demain": "Prépare vos rendez-vous du lendemain : avec qui, à quel sujet, quoi lire avant.",
  "Préparation du matin": "Vérifie vos outils et prépare la journée avant votre arrivée.",
  "Ce que j'ai repéré": "Vous signale une occasion ou un risque repéré dans votre activité.",
  "Suivi des objectifs": "Regarde où en sont vos objectifs et signale ceux qui prennent du retard.",
  "Votre journée": "Vous montre votre journée en une image : rendez-vous, urgences et décisions.",
  "Balayage des connexions": "Vérifie que vos outils connectés répondent bien.",
  // Direction
  "Tri de la boîte mail du matin": "Trie vos e-mails du matin et met en avant les urgences.",
  "Brief du matin": "Résume l’essentiel du jour : agenda, décisions à prendre, actualités et échéances.",
  "Revue de nuit": "Relit le travail de tous les Experts pendant la nuit et signale les problèmes.",
  "Après chaque réunion": "Dès qu’une réunion est finie, écrit le compte rendu et propose qui fait quoi.",
  "Rapport du vendredi": "Résume la semaine : ce qui a avancé, ce qui bloque, ce qui attend votre décision.",
  "Veille du jour": "Surveille vos e-mails, votre agenda et les accords en attente, et vous prévient s’il faut agir.",
  // Commercial
  "Tournées de la semaine suivante": "Prépare les visites de la semaine prochaine, avec l’objectif de chacune.",
  "Relances du matin": "Prépare les clients à relancer et les rendez-vous du jour.",
  "Appels d'offres du matin": "Cherche les nouveaux appels d’offres publics qui vous concernent.",
  "Veille des appels d'offres du jour": "Cherche les nouveaux appels d’offres qui vous concernent.",
  "Échéances des appels d'offres": "Pour chaque appel d’offres en cours, rappelle la date limite et les pièces qui manquent.",
  "Chantiers publics de la semaine": "Liste les chantiers publics lancés cette semaine dans votre zone.",
  "Sociétés créées de la semaine": "Liste les nouvelles entreprises de votre secteur, à contacter.",
  "Point commercial du vendredi": "Prépare le point commercial de la semaine : ventes, devis et relances.",
  "Commissions du mois": "Prépare le calcul des commissions du mois.",
  // Service client
  "Clients qui décrochent": "Repère les clients qui achètent moins ou ne donnent plus de nouvelles.",
  "Avis de la semaine": "Rassemble les avis publics reçus cette semaine et propose des réponses.",
  "File du matin": "Prépare la liste des clients à traiter en premier ce matin.",
  "Promesses du jour": "Rappelle ce qui a été promis à des clients pour aujourd’hui.",
  "Réclamations ouvertes": "Fait le point sur les réclamations qui n’ont pas encore de solution.",
  "Coupures annoncées demain": "Signale les coupures d’eau ou d’électricité qui toucheront vos clients demain.",
  "Pharmacies de garde de la semaine": "Relève les pharmacies de garde de la semaine.",
  "Réparations et retours du jour": "Prépare les réparations et les retours clients à traiter aujourd’hui.",
  "Pièces en attente": "Fait le point sur les pièces détachées attendues des fournisseurs.",
  "Écoute de la semaine": "Relit quelques échanges avec vos clients et note ce qu’il faut améliorer.",
  "Causes récurrentes": "Explique les problèmes clients qui reviennent le plus souvent.",
  // Marketing
  "Bilan marketing du mois": "Résume le mois : contenus publiés, campagnes menées et résultats.",
  "Temps forts du mois suivant": "Prépare la campagne du mois prochain autour des fêtes et des temps forts.",
  "Idées de contenus du mercredi": "Propose cinq idées de publications pour la semaine.",
  "Prix du panier OCPV": "Relève les prix des produits vivriers que vous suivez.",
  "Suivi des créateurs": "Fait le point sur les créateurs partenaires et les ventes qu’ils apportent.",
  "Audit des supports du mois": "Vérifie que vos supports respectent votre charte.",
  "Écoute de la marque": "Relève ce qui s’est dit de votre marque depuis la veille.",
  "Tableau de bord marketing du mois": "Rassemble les chiffres marketing du mois dans un tableau.",
  // Ressources humaines
  "Arrivées et fins d'essai de la semaine": "Liste les nouvelles arrivées et les périodes d’essai qui se terminent.",
  "Offres d'emploi de la semaine": "Vérifie que vos offres d’emploi sont en ligne et regarde celles des concurrents.",
  "Préparation de la paie": "Rassemble ce qu’il faut pour préparer la paie du mois.",
  "Après la paie": "Vérifie les bulletins remis, les virements faits et les déclarations à préparer.",
  "Pointage des journaliers": "Signale les pointages de journaliers qui manquent ou ne sont pas signés.",
  "Échéances RH à 30 jours": "Liste les contrats et périodes d’essai qui se terminent dans les 30 jours.",
  "Jours fériés déclarés": "Vous prévient quand un jour férié religieux est annoncé.",
  "Échéances sociales à quinze jours": "Liste les échéances sociales des 15 prochains jours.",
  "Formations du mois": "Fait le point sur les formations du mois et les documents qui manquent.",
  // Finance
  "Encaissements du matin": "Liste les factures clients qui attendent un paiement.",
  "Demande des relevés": "Rassemble les relevés bancaires de la semaine passée.",
  "Créances publiques de la semaine": "Fait le point sur ce que l’État et les organismes publics vous doivent.",
  "Collecte des pièces": "Rassemble et range les factures et les reçus arrivés depuis la dernière fois.",
  "État des règlements": "Liste les paiements à faire aujourd’hui, avec l’argent disponible sur chaque compte.",
  "Piste d'audit de la semaine": "Liste les changements sensibles faits cette semaine dans vos comptes.",
  "Clôture et reporting du mois": "Prépare la clôture du mois : ce qui est fait, ce qui manque et chez qui.",
  "Déclarations du mois avant échéance": "Prépare vos déclarations fiscales et sociales avant la date limite.",
  "Taux et cours de la BCEAO": "Relève les taux et les cours des devises, et signale ce qui a changé.",
  "Contrôle des dépenses du mois": "Vérifie les dépenses du mois payées par carte et par mobile money.",
  "Suivi budgétaire du mois": "Compare les dépenses du mois au budget prévu.",
  "Suivi des impayés": "Fait le point sur les factures impayées et la prochaine étape pour chacune.",
  // Juridique et conformité
  "Contrats à relire": "Relit vos contrats une fois par mois et signale ceux à revoir.",
  "Agréments à vérifier avant les rendez-vous": "Vérifie l’agrément des banques et assureurs que vous allez rencontrer.",
  // Investissement
  "Collecte mensuelle des chiffres": "Prépare la demande de chiffres du mois aux entreprises suivies.",
  "Alertes sur les participations": "Surveille les entreprises suivies et signale celles qui vont moins bien.",
  "Reporting aux souscripteurs": "Prépare le rapport trimestriel pour vos souscripteurs.",
  "Préparation du comité": "Prépare la prochaine séance du comité : dossiers prêts et questions ouvertes.",
  "Suivi du portefeuille du mois": "Compare les chiffres du mois de chaque entreprise suivie à son plan.",
  "Dossiers entrants de la semaine": "Trie les dossiers d’investissement reçus cette semaine.",
  "Dossiers de la semaine": "Trie les dossiers d’investissement reçus cette semaine.",
  "Bulletin BRVM du jour": "Résume la séance de bourse du jour sur les valeurs que vous suivez.",
  "Concours et programmes de la zone": "Repère les concours et programmes pour entrepreneurs dans votre zone.",
  // Achats, stock, livraisons, locaux
  "Commandes et conteneurs en retard": "Signale les commandes et les conteneurs en retard, avec les frais à prévoir.",
  "Stock sous le point de commande": "Signale les produits à recommander avant qu’ils manquent.",
  "Contrôle des réceptions": "Compare les livraisons reçues aujourd’hui à ce qui a été commandé.",
  "Stock dormant et dates limites": "Liste les produits qui ne se vendent plus ou qui vont périmer.",
  "Inventaire tournant": "Dit quels produits compter cette semaine et explique les écarts de la précédente.",
  "Livraisons du jour": "Liste les livraisons prévues aujourd’hui et les problèmes d’hier.",
  "Point fournisseurs du lundi": "Fait le point sur les commandes en retard et les arrivages de la semaine.",
  "Coupures annoncées à l'entrepôt": "Signale les coupures d’eau ou d’électricité prévues dans vos dépôts.",
  "Stock avant les fêtes": "Vérifie que le stock suffira pour les prochaines fêtes.",
  "Retours de tournée": "Contrôle les livraisons du jour : refus, retours et argent encaissé.",
  "Locaux et prestataires": "Fait le point sur l’entretien des locaux et les contrats à renouveler.",
  "Coupures annoncées sur le site": "Signale les coupures d’eau ou d’électricité prévues sur vos sites.",
  "Factures CIE et SODECI": "Vérifie vos factures d’eau et d’électricité et signale une hausse anormale.",
};

const key = (name: string) => name.replace(/’/g, "'").replace(/\s*\([^()]*\)\s*$/, "").trim().toLowerCase();
const BY_NAME = new Map(Object.entries(ABOUT).map(([name, about]) => [key(name), about]));

/** The task was written for the Expert (shipped with it, or naming its skills and files), not by the member. */
export const isExpertBrief = (task: string): boolean =>
  /^\s*Tu es [^.\n]+\./.test(task) || /skill_view\(|SKILL\.md|\/home\/|\[SILENT\]/.test(task);

export function aboutRoutine(r: Pick<Routine, "name" | "task" | "summary">): string {
  if (!r.task.trim()) return r.summary;
  if (!isExpertBrief(r.task)) return summarize(r.task);
  return BY_NAME.get(key(r.name)) ?? summarize(readableTask(r.task));
}

/** What the routine's sheet shows: a member's own task whole, as written; one written for the Expert in plain words. */
export const routineWhat = (r: Pick<Routine, "name" | "task" | "summary">): string =>
  r.task.trim() && !isExpertBrief(r.task) ? r.task.trim() : aboutRoutine(r);

// Routines withdrawn from the Experts: an instance installed before keeps its paused copy, no longer offered.
// 19/12 (Leslie) : cinq routines communes retirées des propositions de chaque Expert (doublons).
const RETIRED = new Set([
  "conseil des ministres",
  "préparer demain",
  "échéances à 7 jours",
  "bilan du mois",
  "veille de la semaine",
  "trois actions pour vos objectifs",
]);

/** A withdrawn routine never turned on. One the member did turn on stays. */
export const isRetiredOffer = (r: Pick<Routine, "name" | "suggested">): boolean => r.suggested && RETIRED.has(key(r.name));
