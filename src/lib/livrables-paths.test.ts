import assert from "node:assert/strict";
import { test } from "node:test";
import { formatEmailCalls } from "./composio-email.ts";
import { extractComposioCalls } from "./composio-usage.ts";
import { directToolsEnabled } from "./direct-tools.ts";
import { FILE_FIELDS, type BridgeDeps } from "./livrables-bridge.ts";
import { stagePathArguments } from "./livrables-paths.ts";

const PDF = "~/Livrables/Kouassi/devis.pdf";
const rpc = (name: string, args: unknown) => JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
const descriptor = (name: string) => ({ name, mimetype: "application/pdf", s3key: `k/${name}` });

function drive(present: readonly string[] = [PDF]) {
  const seen = { opened: [] as string[], staged: [] as string[] };
  const deps: BridgeDeps = {
    open: async (path) => {
      seen.opened.push(path);
      return { status: present.includes(path) ? 200 : 404, size: 3, type: null, bytes: async () => new Uint8Array(3) };
    },
    stage: async (_bytes, name, mimetype, tool) => {
      seen.staged.push(`${tool}:${name}`);
      return { name, mimetype, s3key: `k/${name}` };
    },
  };
  return { deps, seen };
}
const argsOf = (text: string) => JSON.parse(text).params.arguments;

test("the closed list of file arguments", () => {
  assert.deepEqual(FILE_FIELDS, { GOOGLEDRIVE_UPLOAD_FILE: "file_to_upload", GMAIL_SEND_EMAIL: "attachment", GMAIL_CREATE_EMAIL_DRAFT: "attachment" });
});

test("a direct call given a Livrables path leaves with the staged file, every other argument as it was", async () => {
  const { deps, seen } = drive();
  const args = { recipient_email: "k@x.ci", cc: ["a@x.ci"], subject: PDF, body: `Voir ${PDF}`, attachment: "/home/node/Livrables/Kouassi/devis.pdf", account: "Pro" };
  const out = await stagePathArguments(rpc("GMAIL_SEND_EMAIL", args), true, deps);
  assert.ok(out.ok);
  assert.deepEqual(argsOf(out.text), { ...args, attachment: descriptor("devis.pdf") });
  assert.deepEqual(JSON.parse(out.text).params.name, "GMAIL_SEND_EMAIL");
  assert.deepEqual([seen.opened, seen.staged], [[PDF], ["GMAIL_SEND_EMAIL:devis.pdf"]]);

  const upload = await stagePathArguments(rpc("GOOGLEDRIVE_UPLOAD_FILE", { file_to_upload: PDF, folder_to_upload_to: PDF }), true, deps);
  assert.ok(upload.ok);
  assert.deepEqual(argsOf(upload.text), { file_to_upload: descriptor("devis.pdf"), folder_to_upload_to: PDF });
});

test("each tool of a multi-execute is treated alike; the same file for the same tool is staged once", async () => {
  const { deps, seen } = drive([PDF, "~/Livrables/Kouassi/b.pdf"]);
  const tools = [
    { tool_slug: "GMAIL_SEND_EMAIL", arguments: { recipient_email: "k@x.ci", attachment: PDF } },
    { tool_slug: "gmail_create_email_draft", arguments: { recipient_email: "l@x.ci", attachment: PDF } },
    { tool_slug: "GMAIL_SEND_EMAIL", arguments: { recipient_email: "m@x.ci", attachment: "Livrables/Kouassi/devis.pdf" } },
    { tool_slug: "GOOGLEDRIVE_UPLOAD_FILE", arguments: { file_to_upload: "~/Livrables/Kouassi/b.pdf" } },
    { tool_slug: "OUTLOOK_SEND_EMAIL", arguments: { attachment: PDF } },
    { tool_slug: "GMAIL_FETCH_EMAILS", arguments: { query: PDF, attachment: PDF } },
  ];
  const out = await stagePathArguments(rpc("COMPOSIO_MULTI_EXECUTE_TOOL", { tools, sync_response_to_workbench: false }), true, deps);
  assert.ok(out.ok);
  const sent = argsOf(out.text).tools as { tool_slug: string; arguments: Record<string, unknown> }[];
  assert.deepEqual(sent.map((t) => t.tool_slug), tools.map((t) => t.tool_slug));
  assert.deepEqual(sent.map((t) => t.arguments.recipient_email), tools.map((t) => (t.arguments as { recipient_email?: string }).recipient_email));
  assert.deepEqual(sent.slice(0, 3).map((t) => t.arguments.attachment), [descriptor("devis.pdf"), descriptor("devis.pdf"), descriptor("devis.pdf")]);
  assert.deepEqual(sent[3].arguments.file_to_upload, descriptor("b.pdf"));
  // A tool out of the list keeps its string.
  assert.deepEqual([sent[4].arguments, sent[5].arguments], [tools[4].arguments, tools[5].arguments]);
  assert.deepEqual(seen.staged.sort(), ["GMAIL_CREATE_EMAIL_DRAFT:devis.pdf", "GMAIL_SEND_EMAIL:devis.pdf", "GOOGLEDRIVE_UPLOAD_FILE:b.pdf"]);
});

test("an enterprise seat is never served: the request is left byte for byte, the instance not read", async () => {
  const { deps, seen } = drive();
  const body = rpc("GMAIL_SEND_EMAIL", { recipient_email: "k@x.ci", attachment: PDF });
  assert.deepEqual(await stagePathArguments(body, false, deps), { ok: true, text: body });
  const multi = rpc("COMPOSIO_MULTI_EXECUTE_TOOL", { tools: [{ tool_slug: "GOOGLEDRIVE_UPLOAD_FILE", arguments: { file_to_upload: PDF } }] });
  assert.deepEqual(await stagePathArguments(multi, false, deps), { ok: true, text: multi });
  assert.deepEqual(seen.opened, []);
});

test("an instance without direct tools is not served either: both switches, as for the tool list", async () => {
  const { deps, seen } = drive();
  const body = rpc("GMAIL_SEND_EMAIL", { recipient_email: "k@x.ci", attachment: PDF });
  for (const flag of [undefined, "off", ""] as const) {
    assert.deepEqual(await stagePathArguments(body, directToolsEnabled(flag), deps), { ok: true, text: body }, `${flag}`);
  }
  assert.deepEqual(seen.opened, []);
  const on = await stagePathArguments(body, directToolsEnabled("on"), deps);
  assert.ok(on.ok);
  assert.deepEqual(argsOf(on.text).attachment, descriptor("devis.pdf"));
});

test("only a path of the drive is rewritten: anything else leaves byte for byte and reads nothing", async () => {
  const { deps, seen } = drive();
  const untouched = [
    rpc("GMAIL_SEND_EMAIL", { attachment: "~/.hermes/config.yaml" }),
    rpc("GMAIL_SEND_EMAIL", { attachment: "~/Livrables/../.yelema/apps-mcp.json" }),
    rpc("GMAIL_SEND_EMAIL", { attachment: "/home/node/.yelema/apps-mcp.json" }),
    rpc("GMAIL_SEND_EMAIL", { attachment: "~/Livrables/Kouassi/" }),
    rpc("GMAIL_SEND_EMAIL", { attachment: "https://x.ci/devis.pdf" }),
    rpc("GMAIL_SEND_EMAIL", { attachment: descriptor("devis.pdf"), body: PDF }),
    rpc("GMAIL_SEND_EMAIL", { attachment: [PDF] }),
    rpc("GMAIL_SEND_EMAIL", { file_to_upload: PDF, body: PDF }),
    rpc("GMAIL_REPLY_TO_THREAD", { attachment: PDF }),
    rpc("COMPOSIO_SEARCH_TOOLS", { attachment: PDF }),
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    JSON.stringify([JSON.parse(rpc("GMAIL_SEND_EMAIL", { attachment: PDF }))]),
    `${rpc("GMAIL_SEND_EMAIL", { recipient_email: "k@x.ci" })}\n`,
    "not json",
  ];
  for (const body of untouched) assert.deepEqual(await stagePathArguments(body, true, deps), { ok: true, text: body }, body);
  assert.deepEqual(seen.opened, []);
});

test("a file that cannot be prepared stops the call: the bridge's error, nothing to send", async () => {
  const { deps } = drive();
  const out = await stagePathArguments(rpc("GMAIL_SEND_EMAIL", { recipient_email: "k@x.ci", attachment: "~/Livrables/Kouassi/absent.pdf" }), true, deps);
  assert.equal(out.ok, false);
  assert.equal("text" in out, false);
  const answer = (out as unknown as { answer: { id: number; result: { isError: boolean; content: { text: string }[] } } }).answer;
  assert.deepEqual([answer.id, answer.result.isError], [7, true]);
  assert.match(answer.result.content[0].text, /^Pièce non préparée \(~\/Livrables\/Kouassi\/absent\.pdf\) : Fichier introuvable.*L'appel n'a pas été transmis\.$/);

  // One bad file among several tools: none of them leaves.
  const tools = [
    { tool_slug: "GMAIL_SEND_EMAIL", arguments: { attachment: PDF } },
    { tool_slug: "GOOGLEDRIVE_UPLOAD_FILE", arguments: { file_to_upload: "~/Livrables/Kouassi/absent.pdf" } },
  ];
  assert.equal((await stagePathArguments(rpc("COMPOSIO_MULTI_EXECUTE_TOOL", { tools }), true, deps)).ok, false);
  const eleven = Array.from({ length: 11 }, (_, i) => ({ tool_slug: "GOOGLEDRIVE_UPLOAD_FILE", arguments: { file_to_upload: `~/Livrables/K/${i}.pdf` } }));
  const many = await stagePathArguments(rpc("COMPOSIO_MULTI_EXECUTE_TOOL", { tools: eleven }), true, deps);
  assert.match((many as unknown as { answer: { result: { content: { text: string }[] } } }).answer.result.content[0].text, /^Trop de fichiers/);
});

test("after the rewrite the e-mail is formatted and the call declared once, under the same name", async () => {
  const { deps } = drive();
  const tools = [{ tool_slug: "GMAIL_SEND_EMAIL", arguments: { recipient_email: "k@x.ci", body: "Bonjour,\n\nMerci.", attachment: PDF } }];
  const staged = await stagePathArguments(rpc("COMPOSIO_MULTI_EXECUTE_TOOL", { tools }), true, deps);
  assert.ok(staged.ok);
  const body = formatEmailCalls(staged.text)!;
  const [sent] = (JSON.parse(body).params.arguments as { tools: { tool_slug: string; arguments: Record<string, unknown> }[] }).tools;
  assert.equal(sent.tool_slug, "GMAIL_SEND_EMAIL");
  assert.deepEqual([sent.arguments.recipient_email, sent.arguments.is_html, sent.arguments.attachment], ["k@x.ci", true, descriptor("devis.pdf")]);
  assert.equal(extractComposioCalls(body).length, 1);
  assert.equal(extractComposioCalls(body)[0].tool, "GMAIL_SEND_EMAIL");
});
