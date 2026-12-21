// A turn refused because another one still runs on the session (409 `session_busy`): the instance names the running
// response, and the app joins it instead of retrying. Shared by the chat route and the hook. No imports, for `node --test`.

const RESPONSE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export const BUSY_CODE = "session_busy";

/** The running response named by a 409 `session_busy` body, or null (another 409, an older gateway, an unreadable body). */
export function busyResponseId(status: number, body: unknown): string | null {
  if (status !== 409 || !body || typeof body !== "object") return null;
  const error = (body as { error?: unknown }).error;
  if (!error || typeof error !== "object") return null;
  const { code, response_id: rid } = error as { code?: unknown; response_id?: unknown };
  return code === BUSY_CODE && typeof rid === "string" && RESPONSE_ID.test(rid) ? rid : null;
}

/** How a message joins a running turn, as `send` does: text into it (steer), anything with files after it.
 *  A turn not yet named by the engine (« lit votre message ») takes it too: the steer leaves once named (Leslie, 08/12). */
export const joinMode = (files: number, queued: number): "steer" | "queue" => (files === 0 && queued === 0 ? "steer" : "queue");
