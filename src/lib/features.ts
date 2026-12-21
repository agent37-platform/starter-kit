/**
 * Fonctions coupées sans retirer leur code. Tableau de bord d'Expert : coupé le 30/11 (Leslie : « elle fonctionne pas du
 * tout ») ; il se préparait seul à l'ouverture et consommait pour rien. Un tableau de bord reviendra comme une Création,
 * demandée dans le chat. Le rallumer : `true` ici.
 */
export const EXPERT_DASHBOARD = false;

/**
 * Paramètres › Sécurité (Leslie, 13/12) : la grille d'autonomie des Experts et les adresses d'envoi. Cachée tant que le
 * back-office ne garde pas ces réglages (`/api/v1/app/security`) et que le moteur ne les applique pas : une case
 * qu'on change sans effet serait pire que pas de case. L'allumer : `true` ici.
 */
export const SECURITY_PAGE = false;
