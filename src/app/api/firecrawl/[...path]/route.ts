import { rowOfHash } from "@/lib/apps-instance";
import { firecrawlRelay } from "@/lib/firecrawl-relay";
import { firecrawlApiKey } from "@/lib/runtime-config";
import { pinnedWorkspaceId } from "@/lib/tenant";

// Firecrawl (scrape, search, map) for the experts, on Yelema's key: see lib/firecrawl-relay.ts.
export const maxDuration = 300;

const relay = firecrawlRelay({ rowOfHash, pinnedWorkspaceId, apiKey: firecrawlApiKey });

export async function POST(request: Request, { params }: { params: Promise<{ path: string[] }> }): Promise<Response> {
  return relay(request, (await params).path);
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
