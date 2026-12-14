import { backoffice } from "@/lib/backoffice";
import { triggerRefusalMessage } from "@/lib/triggers";
import { noStore, settingsError, settingsToken } from "../../llm/_shared";

// `GET /api/triggers/types` — événements proposés par les applications qu'il a connectées (back-office `/app/triggers/types`).
export async function GET() {
  try {
    return noStore(await backoffice.triggerTypes(await settingsToken()));
  } catch (e) {
    return settingsError(e, triggerRefusalMessage);
  }
}
