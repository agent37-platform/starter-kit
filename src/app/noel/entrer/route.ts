import { backoffice } from "@/lib/backoffice";
import { boundedText } from "@/lib/bounded-body";
import { companyFailure, guardSignIn, jsonObject } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { apiError } from "@/lib/http";
import { openingStep } from "@/lib/signin-steps";
import { answerOpening } from "@/app/api/auth/_shared";

// `POST /noel/entrer { company }` — le nom de l'entreprise ouvre sa session, gardée comme à la connexion.
// 425 `not_open` avant l'ouverture, 409 `not_ready` pendant la pose : la page affiche la phrase du back-office.
export async function POST(request: Request) {
  const refused = guardSignIn(request);
  if (refused) return refused;
  try {
    const company = jsonObject(await boundedText(request, 1_024)).company;
    if (typeof company !== "string" || !company.trim()) return noStore(apiError("Tape le nom de ton entreprise.", 422, "invalid_field"));
    return await answerOpening(await openingStep(() => backoffice.noelEnter(company.slice(0, 120), ipOf(request))), request);
  } catch (e) {
    return companyFailure(e);
  }
}
