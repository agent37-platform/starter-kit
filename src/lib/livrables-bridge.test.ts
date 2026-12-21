import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addBridgeTool,
  BRIDGE_TOOL,
  bridgeAnswer,
  bridgeCall,
  bridgePath,
  bridgeToolSlug,
  isToolsList,
  mimeOf,
  runBridgeCall,
  toolkitOf,
  type BridgeDeps,
  type BridgeSource,
} from "./livrables-bridge.ts";

test("a path in the drive is accepted, however the expert writes it", () => {
  const want = "~/Livrables/Kouassi/Devis_templates/261101_proline_devis-simple_v1.pdf";
  assert.equal(bridgePath(want), want);
  assert.equal(bridgePath("Livrables/Kouassi/Devis_templates/261101_proline_devis-simple_v1.pdf"), want);
  assert.equal(bridgePath("/home/node/Livrables/Kouassi/Devis_templates/261101_proline_devis-simple_v1.pdf"), want);
});

test("a path out of the drive, climbing, or naming a folder is refused", () => {
  assert.equal(bridgePath("~/.hermes/config.yaml"), null);
  assert.equal(bridgePath("/home/node/.yelema/apps-mcp.json"), null);
  assert.equal(bridgePath("~/Livrables/../.yelema/apps-mcp.json"), null);
  assert.equal(bridgePath("~/Livrables/Kouassi/"), null);
  assert.equal(bridgePath("~/Livrables"), null);
  assert.equal(bridgePath(42), null);
});

test("the tool slug names the toolkit", () => {
  assert.equal(bridgeToolSlug(" googledrive_upload_file "), "GOOGLEDRIVE_UPLOAD_FILE");
  assert.equal(bridgeToolSlug("drive"), null);
  assert.equal(toolkitOf("GOOGLEDRIVE_UPLOAD_FILE"), "googledrive");
  assert.equal(toolkitOf("GMAIL_SEND_EMAIL"), "gmail");
});

test("the type comes from the extension first", () => {
  assert.equal(mimeOf("devis.pdf", "application/octet-stream"), "application/pdf");
  assert.equal(mimeOf("devis", "image/png; charset=binary"), "image/png");
  assert.equal(mimeOf("devis", null), "application/octet-stream");
});

test("only a single call of the bridge tool is caught", () => {
  const call = { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: BRIDGE_TOOL, arguments: { chemin: "a", outil: "b" } } };
  assert.deepEqual(bridgeCall(JSON.stringify(call)), { id: 7, args: { chemin: "a", outil: "b" } });
  assert.equal(bridgeCall(JSON.stringify({ ...call, params: { name: "GMAIL_SEND_EMAIL" } })), null);
  assert.equal(bridgeCall(JSON.stringify([call])), null);
  assert.equal(bridgeCall("not json"), null);
  assert.equal(isToolsList(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })), true);
  assert.equal(isToolsList(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call" })), false);
});

test("the answer carries the descriptor, or a readable error", () => {
  const file = { name: "devis.pdf", mimetype: "application/pdf", s3key: "k/1" };
  const ok = bridgeAnswer(3, { ok: true, file });
  assert.equal(ok.result.isError, false);
  assert.deepEqual(JSON.parse(ok.result.content[0].text), file);
  const ko = bridgeAnswer(3, { ok: false, message: "Fichier introuvable" });
  assert.equal(ko.result.isError, true);
  assert.equal(ko.result.content[0].text, "Fichier introuvable");
});

test("the tool is added to tools/list, in JSON and in a stream, once", () => {
  const list = { jsonrpc: "2.0", id: 1, result: { tools: [{ name: "COMPOSIO_SEARCH_TOOLS" }] } };
  const json = JSON.parse(addBridgeTool(JSON.stringify(list), "application/json"));
  assert.deepEqual(json.result.tools.map((t: { name: string }) => t.name), ["COMPOSIO_SEARCH_TOOLS", BRIDGE_TOOL]);
  assert.equal(JSON.parse(addBridgeTool(JSON.stringify(json), "application/json")).result.tools.length, 2);

  const sse = `event: message\ndata: ${JSON.stringify(list)}\n\n`;
  const out = addBridgeTool(sse, "text/event-stream");
  const data = out.split("\n").find((l) => l.startsWith("data:"))!;
  assert.equal(JSON.parse(data.slice(5)).result.tools.length, 2);
  assert.ok(out.startsWith("event: message\n") && out.endsWith("\n\n"));

  assert.equal(addBridgeTool("garbage", "application/json"), "garbage");
});

const MB = 1024 * 1024;
type Fake = Partial<Omit<BridgeSource, "bytes">> & { bytes?: number; delay?: number };

// A drive of fakes: what was opened, read and staged, and how many reads ran at once.
function drive(files: Record<string, Fake>, failing: readonly string[] = []) {
  const seen = { opened: [] as string[], read: [] as string[], staged: [] as string[], peak: 0 };
  let running = 0;
  const deps: BridgeDeps = {
    open: async (path) => {
      seen.opened.push(path);
      const f = files[path];
      if (!f) return { status: 404, size: null, type: null, bytes: async () => new Uint8Array(0) };
      const length = f.bytes ?? 3;
      return {
        status: f.status ?? 200,
        size: f.size === undefined ? length : f.size,
        type: f.type ?? null,
        bytes: async () => {
          seen.read.push(path);
          seen.peak = Math.max(seen.peak, ++running);
          await new Promise((resolve) => setTimeout(resolve, f.delay ?? 2));
          running--;
          return new Uint8Array(length);
        },
      };
    },
    stage: async (_bytes, name, mimetype, tool) => {
      if (failing.includes(name)) throw new Error("storage down");
      seen.staged.push(`${tool}:${name}`);
      return { name, mimetype, s3key: `k/${name}` };
    },
  };
  return { deps, seen };
}
const listOf = (answer: unknown) => (answer as { result: { content: { text: string }[]; structuredContent: { fichiers: Record<string, unknown>[] }; isError: boolean } }).result;

test("a call with one `chemin` answers as before: the bare descriptor, or the same sentences", async () => {
  const { deps, seen } = drive({ "~/Livrables/Kouassi/devis.pdf": {}, "~/Livrables/Kouassi/vide.pdf": { bytes: 0 }, "~/Livrables/Kouassi/gros.pdf": { size: 26 * MB } });
  const file = { name: "devis.pdf", mimetype: "application/pdf", s3key: "k/devis.pdf" };
  assert.deepEqual(await runBridgeCall({ chemin: "Livrables/Kouassi/devis.pdf", outil: "gmail_send_email" }, 7, deps), {
    jsonrpc: "2.0",
    id: 7,
    result: { content: [{ type: "text", text: JSON.stringify(file) }], structuredContent: file, isError: false },
  });
  assert.deepEqual(seen.staged, ["GMAIL_SEND_EMAIL:devis.pdf"]);
  const refused = async (args: Record<string, unknown>) => {
    const out = await runBridgeCall(args, 7, deps);
    assert.equal(out.result.isError, true);
    assert.equal("structuredContent" in out.result, false);
    return out.result.content[0].text;
  };
  assert.match(await refused({ chemin: "~/.hermes/config.yaml", outil: "GMAIL_SEND_EMAIL" }), /^Chemin refusé/);
  assert.match(await refused({ outil: "GMAIL_SEND_EMAIL" }), /^Chemin refusé/);
  assert.match(await refused({ chemin: "~/Livrables/Kouassi/devis.pdf", outil: "gmail" }), /^Donne le nom exact de l'outil/);
  assert.equal(await refused({ chemin: "~/Livrables/Kouassi/absent.pdf", outil: "GMAIL_SEND_EMAIL" }), "Fichier introuvable : ~/Livrables/Kouassi/absent.pdf. Liste le dossier pour avoir le nom exact, puis réessaie.");
  assert.equal(await refused({ chemin: "~/Livrables/Kouassi/vide.pdf", outil: "GMAIL_SEND_EMAIL" }), "Le fichier ~/Livrables/Kouassi/vide.pdf est vide.");
  assert.match(await refused({ chemin: "~/Livrables/Kouassi/gros.pdf", outil: "GMAIL_SEND_EMAIL" }), /dépasse 25 Mo/);
  // Over the ceiling by its declared size: never read.
  assert.equal(seen.read.includes("~/Livrables/Kouassi/gros.pdf"), false);
});

test("`chemins` prepares several files in one call, three at a time, each path checked", async () => {
  const names = Array.from({ length: 7 }, (_, i) => `~/Livrables/Kouassi/p${i}.pdf`);
  const { deps, seen } = drive(Object.fromEntries(names.map((n) => [n, {}])), ["p5.pdf"]);
  const chemins = [...names, "~/Livrables/../.yelema/apps-mcp.json", "/home/node/.hermes/config.yaml", "~/Livrables/Kouassi/absent.pdf"];
  const out = listOf(await runBridgeCall({ chemins, outil: "GOOGLEDRIVE_UPLOAD_FILE" }, 1, deps));
  assert.equal(out.isError, false);
  assert.deepEqual(JSON.parse(out.content[0].text), out.structuredContent);
  const files = out.structuredContent.fichiers;
  assert.deepEqual(files.map((f) => f.chemin), chemins);
  assert.deepEqual(files[0], { chemin: names[0], ok: true, name: "p0.pdf", mimetype: "application/pdf", s3key: "k/p0.pdf" });
  assert.deepEqual(files.map((f) => f.ok), [true, true, true, true, true, false, true, false, false, false]);
  assert.match(files[5].message as string, /n'a pas pu être préparé/);
  assert.match(files[7].message as string, /^Chemin refusé/);
  assert.match(files[8].message as string, /^Chemin refusé/);
  assert.match(files[9].message as string, /^Fichier introuvable/);
  // A refused path never reaches the instance.
  assert.deepEqual([...seen.opened].sort(), [...names, "~/Livrables/Kouassi/absent.pdf"].sort());
  assert.equal(seen.peak, 3);
});

test("`chemins`: an error only when every file failed; 1 to 10 strings, `chemin` counted with them", async () => {
  const { deps, seen } = drive({ "~/Livrables/K/a.pdf": {}, "~/Livrables/K/b.pdf": {} });
  const none = listOf(await runBridgeCall({ chemins: ["~/Livrables/K/x.pdf", "~/.ssh/id_rsa"], outil: "GMAIL_SEND_EMAIL" }, 1, deps));
  assert.equal(none.isError, true);
  assert.equal(none.structuredContent.fichiers.length, 2);
  const both = listOf(await runBridgeCall({ chemin: "~/Livrables/K/a.pdf", chemins: ["~/Livrables/K/b.pdf", "~/Livrables/K/a.pdf"], outil: "GMAIL_SEND_EMAIL" }, 1, deps));
  assert.deepEqual(both.structuredContent.fichiers.map((f) => f.name), ["a.pdf", "b.pdf"]);
  const before = seen.opened.length;
  const eleven = Array.from({ length: 11 }, (_, i) => `~/Livrables/K/${i}.pdf`);
  for (const chemins of [[], eleven, ["~/Livrables/K/a.pdf", 4], "~/Livrables/K/a.pdf"]) {
    const out = await runBridgeCall({ chemins, outil: "GMAIL_SEND_EMAIL" }, 1, deps);
    assert.equal(out.result.isError, true);
    assert.match(out.result.content[0].text, /^Donne de 1 à 10 chemins/);
  }
  assert.match((await runBridgeCall({ chemins: ["~/Livrables/K/a.pdf"], outil: "?" }, 1, deps)).result.content[0].text, /^Donne le nom exact de l'outil/);
  assert.equal(seen.opened.length, before);
});

test("`chemins`: 25 MB a file and 50 MB in all, on the declared size before any read, else on the bytes", async () => {
  const p = (n: string) => `~/Livrables/K/${n}`;
  const declared = drive({ [p("a")]: { size: 20 * MB }, [p("b")]: { size: 20 * MB }, [p("c")]: { size: 20 * MB }, [p("d")]: { size: 26 * MB }, [p("e")]: { size: 9 * MB } });
  const out = listOf(await runBridgeCall({ chemins: ["a", "b", "c", "d", "e"].map(p), outil: "GOOGLEDRIVE_UPLOAD_FILE" }, 1, declared.deps)).structuredContent.fichiers;
  assert.deepEqual(out.map((f) => f.ok), [true, true, false, false, true]);
  assert.match(out[2].message as string, /dépasse 50 Mo/);
  assert.match(out[3].message as string, /dépasse 25 Mo/);
  assert.deepEqual([...declared.seen.read].sort(), [p("a"), p("b"), p("e")]);

  // No content-length: the bytes are counted as they come. A file that fails gives its share back.
  const blind = drive({ [p("a")]: { size: null, bytes: 24 * MB }, [p("b")]: { size: null, bytes: 24 * MB }, [p("c")]: { size: null, bytes: 24 * MB } });
  const counted = listOf(await runBridgeCall({ chemins: ["a", "b", "c"].map(p), outil: "GOOGLEDRIVE_UPLOAD_FILE" }, 1, blind.deps)).structuredContent.fichiers;
  assert.equal(counted.filter((f) => f.ok).length, 2);
  assert.match(counted.find((f) => !f.ok)!.message as string, /dépasse 50 Mo/);
  // Without the refund, the 24 MB that failed would leave room for only one of the last two.
  const refund = drive({ [p("x1.pdf")]: { size: MB }, [p("x2.pdf")]: { size: MB }, [p("a.pdf")]: { size: 24 * MB, delay: 0 }, [p("d.pdf")]: { size: 24 * MB }, [p("e.pdf")]: { size: 24 * MB } }, ["a.pdf"]);
  const after = listOf(await runBridgeCall({ chemins: ["x1.pdf", "x2.pdf", "a.pdf", "d.pdf", "e.pdf"].map(p), outil: "GOOGLEDRIVE_UPLOAD_FILE" }, 1, refund.deps)).structuredContent.fichiers;
  assert.deepEqual(after.map((f) => f.ok), [true, true, false, true, true]);
});

test("the bridge tool promises a direct path only where direct tools are on; `chemins` is served either way", () => {
  const list = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } });
  const served = (direct?: boolean, type = "application/json") => {
    const out = addBridgeTool(type === "application/json" ? list : `data: ${list}\n\n`, type, direct);
    return JSON.parse(type === "application/json" ? out : out.split("\n")[0].slice(5)).result.tools[0] as { description: string; inputSchema: { properties: Record<string, unknown>; required: string[] } };
  };
  for (const off of [served(), served(false), served(false, "text/event-stream")]) {
    assert.doesNotMatch(off.description, /acceptent directement|Inutile/);
    assert.match(off.description, /toujours refusé : passe d'abord par ici/);
    assert.match(off.description, /« chemins »/);
    assert.ok("chemins" in off.inputSchema.properties);
  }
  for (const on of [served(true), served(true, "text/event-stream")]) {
    assert.match(on.description, /Inutile pour GOOGLEDRIVE_UPLOAD_FILE.*directement le chemin/);
    assert.doesNotMatch(on.description, /toujours refusé/);
    assert.deepEqual(on.inputSchema, served().inputSchema);
  }
});
