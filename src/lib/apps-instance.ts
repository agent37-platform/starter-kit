import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { memo } from "@/lib/memo";

// The instance an apps token belongs to, by its hash (`instanceBearer`), for the routes an instance calls itself.
export type TokenRow = { agent37_id: string; workspace_id: string; owner_user_id: string | null };
export class LookupDown extends Error {}

// Kept a minute (an unknown token 10 s), a database outage never kept.
const tokenRows = memo<TokenRow | null>({ ttlMs: 60_000, ttlOf: (row) => (row ? 60_000 : 10_000), maxEntries: 2000, maxFlightMs: 15_000 });

// By the hash alone: for a profile token this finds the instance and proves nothing.
export function rowOfHash(hash: string): Promise<TokenRow | null> {
  return tokenRows.get(hash, async () => {
    const { data, error } = await createAdminClient()
      .from("agents")
      .select("agent37_id, workspace_id, owner_user_id")
      .eq("apps_token_hash", hash)
      .maybeSingle<TokenRow>();
    if (error) throw new LookupDown(error.message);
    return data ?? null;
  });
}
