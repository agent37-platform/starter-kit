import { rowOfHash } from "@/lib/apps-instance";
import { firecrawlRelay } from "@/lib/firecrawl-relay";
import { firecrawlApiKey } from "@/lib/runtime-config";
import { pinnedWorkspaceId } from "@/lib/tenant";

// The Firecrawl SDK keeps only the origin of its api_url and posts to /v1/<endpoint>: same relay as /api/firecrawl.
export const maxDuration = 300;

const relay = firecrawlRelay({ rowOfHash, pinnedWorkspaceId, apiKey: firecrawlApiKey });

export async function POST(request: Request, { params }: { params: Promise<{ endpoint: string }> }): Promise<Response> {
  return relay(request, ["v1", (await params).endpoint]);
}

export function GET(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
