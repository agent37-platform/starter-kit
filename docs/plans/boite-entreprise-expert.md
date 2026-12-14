# Boîte de l’entreprise pour un Expert (contrat avec le back office)

Leslie, 14/12/26 (option A). Un administrateur peut donner à un Expert, au lieu d’une nouvelle adresse
Yelema (AgentMail), une boîte Gmail ou Outlook que l’entreprise a déjà branchée dans Connecteurs.
L’Expert écrit depuis cette boîte et ses routines y lisent. L’app ne fait que relayer : le back office
vérifie le compte, garde le lien, décide qui lit et qui envoie.

Tant que le back office ne connaît pas la route ci-dessous (404 ou 501), l’app affiche
« Pas encore disponible : l’équipe Yelema active cette option. » et ne crée rien.

## 1. Attribuer une boîte de l’entreprise

App : `POST /api/mail/inboxes/company` (administrateurs seulement, `src/app/api/mail/inboxes/company/route.ts`).
Relayé tel quel au back office :

```
POST /api/v1/app/mail/inboxes/company
Authorization: Bearer <session du membre>
{
  "expert": "fatima",                 // clé du catalogue
  "agentId": "inst_…",                // ou "member": "<e-mail>" pour l’instance d’un autre membre
  "connectedAccountId": "ca_…",       // compte Composio Gmail ou Outlook listé dans Connecteurs
  "kind": "company"
}
```

Route à part (et non un champ de plus sur `POST /app/mail/inboxes`) : un back office qui ne la connaît
pas répond 404, il ne crée jamais une adresse Yelema par erreur.

Le back office vérifie :
- l’appelant est administrateur de l’espace ;
- `connectedAccountId` est un compte **actif** de la boîte Gmail (`gmail`) ou Outlook (`outlook`) de
  l’entreprise, sur le Composio de Yelema ;
- l’adresse du compte (lue à la connexion, déjà gardée pour Connecteurs) existe.

Il remplace la boîte que l’Expert avait (une adresse Yelema est fermée comme un `DELETE`, avec ses
30 jours ; une autre boîte d’entreprise est simplement détachée).

Réponse `200` : un `MailInbox` (même forme que `GET /app/mail/inboxes`) avec les champs ci-dessous.

Refus attendus (`{ "error": { "code", "message" } }`, message en français, montré tel quel) :
- `403` non administrateur ;
- `404 account_not_found` « Cette boîte n’est plus branchée. » (code distinct de la route absente) ;
- `409 account_inactive` « Cette boîte doit être reconnectée dans Connecteurs. » ;
- `501` ou `404` sans code : option pas encore active (phrase de l’app ci-dessus).

## 2. `MailInbox` : champs nouveaux (tous facultatifs)

| Champ | Type | Sens |
|---|---|---|
| `kind` | `"yelema" \| "company"` | absent = `"yelema"` (comportement d’aujourd’hui) |
| `provider` | `"gmail" \| "outlook"` | pour `company` : logo et libellé « Boîte de l’entreprise · Gmail » |
| `connectedAccountId` | `string` | pour `company` : le compte choisi (coché à la réouverture de « Changer ») |
| `connectedBy` | `{ email, name } \| null` | pour `company` : qui a branché la boîte |

`address` reste l’adresse de la boîte (ex. `marketing@unifood.ci`). `canSend`, `sendEnabled`,
`externalAllowed` gardent leur sens. `DELETE /app/mail/inboxes/{expert}` sur une boîte d’entreprise la
détache seulement : rien n’est supprimé dans Gmail ou Outlook.

## 3. Liste des mails (`GET /app/mail/inboxes/{expert}/messages`) : champs nouveaux de `MailSummary`

Tous facultatifs ; absents, l’écran fait comme aujourd’hui (statut lu dans `labels` : `sent` = « Parti »).

| Champ | Type | Sens à l’écran |
|---|---|---|
| `status` | `"sent" \| "draft" \| "failed"` | « Parti », « Brouillon », « Pas parti » (rouge) |
| `failReason` | `string` | avec `failed` : une phrase en français, ex. « Le format du mail a été refusé. » (sinon « Le mail n’a pas pu partir. ») |
| `routine` | `{ id, name }` | pastille « Récap du matin » sous l’objet ; un clic filtre la liste sur cette routine |
| `readByRoutine` | `boolean` | mail reçu qu’une routine de l’Expert a lu ; le filtre « Lus par ses routines » n’apparaît que si au moins un mail l’a |

Pour une boîte d’entreprise, la liste ne contient **que** les mails de l’Expert : ceux qu’il a écrits
(partis, brouillons, refusés) et ceux que ses routines ont lus. Jamais le reste de la boîte.

Un brouillon ou un refus a `status` et pas forcément le label `sent` ; l’écran ne propose pas
« Répondre » sur un mail qui a un `status`.

## 4. Ce que l’app lit déjà

La liste des boîtes du déroulant vient de `GET /api/agents/{id}/integrations/connections`
(Connecteurs) : comptes `gmail` et `outlook` à l’état actif qui ont un `email`, avec `addedBy`
(« branchée par Aïcha »). « Brancher une boîte » mène à Intégrations › Connecteurs.
