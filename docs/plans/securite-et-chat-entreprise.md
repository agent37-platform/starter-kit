# Sécurité et ouverture du chat d'entreprise (Leslie, 13/12)

Deux demandes de l'app au back-office. L'app ne garde rien et n'applique rien : le back-office garde, le moteur applique.

## 1. `POST /api/v1/app/company-chat/request` (admin)

Un admin demande à Yelema d'ouvrir le chat d'entreprise (les salons) depuis Paramètres › Membres, tant que
`enterpriseOpen` est faux. Le back-office enregistre la demande et prévient l'équipe Yelema ; rien ne s'ouvre seul.

```json
{ "people": "10 à 25", "departments": ["Commercial", "Logistique"], "roles": ["Collaborateurs"],
  "seniority": ["1 à 3 ans"], "networks": ["WhatsApp"], "note": "" }
```

`people` obligatoire ; chaque liste au plus 20 entrées de 60 signes ; une entrée hors liste est un « Autre » tapé par
l'admin ; `note` au plus 500 signes. Réponse `{ "ok": true }`. Refus : 403 si pas admin, 409 si déjà ouvert,
429 si trop de demandes. Le parseur côté app : `src/lib/company-chat-request.ts`.

## 2. `GET | PUT /api/v1/app/security` (admin)

Paramètres › Sécurité, caché dans l'app tant que `SECURITY_PAGE` (`src/lib/features.ts`) est faux.

```json
{
  "autonomy": { "kouassi": { "mail_send": "accord", "web_search": "auto", "pay": "jamais" } },
  "senders": [ { "address": "commercial@entreprise.ci", "provider": "outlook", "enabled": true, "experts": ["kouassi", "awa"] } ],
  "dailyCap": 50
}
```

- `autonomy` : clé d'Expert (catalogue) → action → `auto | accord | jamais`. Une case absente vaut le défaut
  (lire et préparer : `auto` ; envoyer et publier : `accord` ; sensible : `jamais`). Les 23 actions et leurs ids :
  `src/lib/security.ts` (`FAMILIES`).
- `senders` : les boîtes connectées (Composio : Gmail, Outlook ; et l'adresse de l'Expert). `experts` vide par
  défaut : c'est l'admin qui choisit ; plusieurs Experts peuvent partager une boîte. `enabled` faux : aucun envoi
  depuis cette boîte.
- `dailyCap` : envois par Expert et par jour, tous canaux, de 1 à 500.

Le `PUT` reçoit l'objet entier et rend ce qui est gardé. `auto` est refusé pour la famille Sensible (`file_delete`,
`mail_delete`, `pay`, `access_change` : jamais seul, option B de Leslie).

Le back-office écrit sur chaque instance `~/.yelema/securite.json`, **signé** comme `destinataires-surs.json`
(enveloppe Ed25519, `kind: "securite"`, `instance`, `env`, `emis`, `exp` à 31 jours au plus, `serie` croissante,
`autonomy` comme ci-dessus), et le renouvelle avant `exp`. Un fichier non signé, réécrit, expiré ou d'une autre
instance ne compte pas : le moteur fait comme sans réglage. Le moteur (yelema-hermes L39, `securite.py`) :
- `jamais` : refuse l'outil, partout (chat, canaux, routines, appels), et l'Expert le dit à la personne ;
- `accord` : une carte là où il n'y en avait pas ; pendant un appel, un oui dit à voix haute ; sur un canal sans
  bouton (Telegram, WhatsApp…), un oui écrit. Une routine autorisée vaut l'accord ;
- `auto` : ôte la carte d'un envoi vers le membre ou les domaines de son entreprise seulement (destinataires sûrs
  signés) ; vers l'extérieur, la carte reste.
- Les adresses d'envoi (`senders`) et `dailyCap` ne sont pas encore lus par le moteur.

Tant que ces deux points ne sont pas là, la page reste cachée : une case qui ne change rien serait pire que pas de case.
