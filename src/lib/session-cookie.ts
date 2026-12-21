// Attributs du cookie de session, sans dépendance serveur (testables).
// Le jeton de renouvellement vit des semaines ; le cookie le suit.
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: COOKIE_MAX_AGE,
};
/** Effacement : un cookie `__Host-` ne s'efface qu'avec les mêmes attributs (Secure, Path=/), sinon le navigateur l'ignore. */
export const clearedSessionCookieOptions = { ...sessionCookieOptions, maxAge: 0 };
