// The page a Recall bot shows as its camera in a salon call, and whose sound it plays in the meeting: the Expert's
// picture and its voice. The page transcribes the meeting's sound with Cartesia (speech to text, 16 kHz PCM); when
// the Expert's name is said, it sends what is said to it, once the speaker pauses and the transcription is
// finalized, to this app
// (`VOICE_ASK_PATH`), which asks the Yelema Expert on its instance; a short waiting reply (`FILLERS`, made in the
// Expert's voice once the page starts) is played at once, then the answer is read in the Expert's voice as it comes
// (Cartesia text to speech, its words sent as they are written). A busy Expert is asked once more after the wait it
// gives; an answer that does not come is replaced by a short sentence saying so (`SORRY`). Its Cartesia access token comes from this app (`VOICE_SESSION_PATH`) and is renewed
// before it ends. No key is in the page. Pure: tested.
import { CARTESIA_SPEECH, CARTESIA_VERSION, isVoiceId } from "../cartesia/speech.ts";

export const VOICE_PAGE_PATH = "/api/salon-voice";
export const VOICE_SESSION_PATH = "/api/salon-voice/session";
export const VOICE_ASK_PATH = "/api/salon-voice/ask";

/** The origin of the Expert's picture (https), the only place the page loads an image from; null without one. */
export function photoOrigin(photo: string | null): string | null {
  if (!photo?.startsWith("https://")) return null;
  try {
    return new URL(photo).origin;
  } catch {
    return null;
  }
}

// `worker-src blob:`: the bot's browser hands the meeting's sound to `getUserMedia` through a `blob:` worker.
export const voicePageCsp = (nonce: string, photo: string | null): string =>
  `default-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; style-src 'unsafe-inline'; img-src ${photoOrigin(photo) ?? "'none'"}; connect-src 'self' wss://api.cartesia.ai; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

/** What a bot shows once its page's pass has ended or was taken back: an empty frame. */
export const VOICE_PAGE_OVER = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><style>html,body{margin:0;height:100%;background:#202124}</style></head><body></body></html>`;

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page's address for a sealed pass. */
export const voicePageUrl = (origin: string, pass: string): string => `${origin}${VOICE_PAGE_PATH}?p=${pass}`;

/**
 * `heard(text, words)`: whether one of `words` is said in `text`, accents and case aside, each word of a name
 * allowed one wrong letter from four letters and two from eight, as an automatic transcription may spell a name.
 */
export const WAKE_JS = String.raw`const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const near = (a, b) => {
  if (a === b) return true;
  const max = b.length >= 8 ? 2 : b.length >= 4 ? 1 : 0;
  if (!max || !a || Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= max;
};
const heard = (text, words) => {
  const said = norm(text).split(" ").filter(Boolean);
  return words.some((w) => {
    const parts = norm(w).split(" ").filter(Boolean);
    if (!parts.length) return false;
    for (let i = 0; i + parts.length <= said.length; i++) if (parts.every((p, k) => near(said[i + k], p))) return true;
    return false;
  });
};`;

// The page's script, after its constants (`PASS`, `SESSION`, `ASK`, `VERSION`, `VOICE`, `WORDS`, `STT`, `TTS`, `RATE`).
const SCRIPT = `(() => {
  ${WAKE_JS}
  const QUIET_MS = 800, FLUSH_MS = 1200, KEEP_MS = 180000, TOKEN_MS = 480000;
  const FILLERS = ["Alors…", "Oui…", "D'accord…"];
  const SORRY = "Je n'arrive pas à répondre pour le moment.";
  const MAX_RETRY_S = 10;
  let ctx = null, token = null, tokenAt = 0, asking = null, stt = null, sttFails = 0, over = false, busy = false, playAt = 0;
  let fillers = [], sorry = null, prepared = false;
  let finals = [], seq = 0, addressedFrom = -1, quiet = null, flushing = false;
  const playing = new Set();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const post = (path, body) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const gone = (status) => status === 403 || status === 404 || status === 410;
  const ttsUrl = (t) => "wss://api.cartesia.ai/tts/websocket?cartesia_version=" + VERSION + "&access_token=" + encodeURIComponent(t);
  const ttsRequest = (text, id, more) => JSON.stringify({ model_id: TTS, transcript: text, voice: { mode: "id", id: VOICE }, language: "fr", context_id: id, output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: RATE }, continue: more });
  const play = (b64) => {
    const s = atob(b64);
    const n = s.length >> 1;
    if (!n || !ctx) return;
    const buffer = ctx.createBuffer(1, n, RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) { let v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; channel[i] = v / 32768; }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    playAt = Math.max(playAt, ctx.currentTime + 0.05);
    source.start(playAt);
    playAt += buffer.duration;
    playing.add(source);
    source.onended = () => playing.delete(source);
  };
  // The waiting replies in the Expert's voice, made once: their sound kept as it came.
  async function prepare() {
    if (prepared) return;
    prepared = true;
    const t = await fresh();
    if (!t || over) return;
    const texts = FILLERS.concat(SORRY);
    const parts = texts.map(() => []);
    let left = texts.length;
    const ws = new WebSocket(ttsUrl(t));
    const stop = setTimeout(() => ws.close(), 20000);
    ws.onopen = () => texts.forEach((text, i) => ws.send(ttsRequest(text, "f" + i, false)));
    ws.onmessage = (event) => {
      let m;
      try { m = JSON.parse(event.data); } catch (e) { return; }
      const i = Number(String(m.context_id).slice(1));
      const part = parts[i];
      if (!part) return;
      if (m.type === "chunk" && typeof m.data === "string") part.push(m.data);
      else if (m.type === "done" || m.type === "error") {
        if (m.type === "done" && part.length) { if (i < FILLERS.length) fillers.push(part); else sorry = part; }
        if (--left === 0) { clearTimeout(stop); ws.close(); }
      }
    };
    ws.onclose = () => { clearTimeout(stop); if (!fillers.length || !sorry) { fillers = []; sorry = null; prepared = false; } };
  }
  // The Cartesia token: the one held while it is fresh, else one request shared by every caller until it answers.
  function fresh() {
    if (token && Date.now() - tokenAt < TOKEN_MS) return Promise.resolve(token);
    if (!asking) asking = (async () => {
      for (let retry = 0; !over; retry = Math.min(retry + 1, 5)) {
        try {
          const res = await post(SESSION, { p: PASS });
          if (gone(res.status)) { over = true; return null; }
          if (res.ok) { const b = await res.json(); if (typeof b.token === "string") { token = b.token; tokenAt = Date.now(); return token; } }
        } catch (e) {}
        await sleep(1000 * 2 ** retry);
      }
      return null;
    })().finally(() => { asking = null; });
    return asking;
  }
  async function openStt() {
    const t = await fresh();
    if (!t || over) return;
    const words = WORDS.map((w) => "&keyterm=" + encodeURIComponent(w)).join("");
    const ws = new WebSocket("wss://api.cartesia.ai/stt/websocket?model=" + STT + "&encoding=pcm_s16le&sample_rate=" + RATE + "&cartesia_version=" + VERSION + words + "&access_token=" + encodeURIComponent(t));
    let opened = false;
    ws.onopen = () => { opened = true; sttFails = 0; };
    ws.onmessage = (event) => {
      let m;
      try { m = JSON.parse(event.data); } catch (e) { return; }
      if (m.type === "transcript") heardText(m);
      else if (m.type === "flush_done" && flushing) { clearTimeout(quiet); answer(); }
    };
    ws.onclose = () => {
      if (stt === ws) stt = null;
      if (!opened) token = null;
      if (over) return;
      sttFails = Math.min(sttFails + 1, 5);
      setTimeout(openStt, 500 * 2 ** sttFails);
    };
    stt = ws;
  }
  function heardText(m) {
    if (m.is_final && typeof m.text === "string" && m.text.trim()) {
      const now = Date.now();
      finals.push({ n: ++seq, at: now, text: m.text });
      finals = finals.filter((f) => now - f.at < KEEP_MS || f.n >= addressedFrom && addressedFrom >= 0);
      if (!busy && addressedFrom < 0) {
        const last = finals.slice(-2);
        if (heard(last.map((f) => f.text).join(""), WORDS)) addressedFrom = last[0].n;
      }
    }
    if (addressedFrom >= 0 && !flushing) { clearTimeout(quiet); quiet = setTimeout(flush, QUIET_MS); }
  }
  function flush() {
    if (addressedFrom < 0 || busy) return;
    if (!stt || stt.readyState !== 1) return answer();
    flushing = true;
    stt.send("finalize");
    quiet = setTimeout(answer, FLUSH_MS);
  }
  async function answer() {
    flushing = false;
    if (addressedFrom < 0 || busy) return;
    const from = addressedFrom;
    addressedFrom = -1;
    const question = finals.filter((f) => f.n >= from).map((f) => f.text).join("").trim();
    const context = finals.filter((f) => f.n < from).map((f) => f.text).join("").trim().slice(-3000);
    if (!question) return;
    busy = true;
    const filler = fillers[Math.floor(Math.random() * fillers.length)];
    if (filler) filler.forEach(play);
    else prepare();
    const voice = speech();
    let read = false;
    try {
      const ask = () => post(ASK, { p: PASS, text: question.slice(-1000), context });
      let res = await ask();
      if (res.status === 429) {
        const wait = Math.min(Math.max(Number(res.headers.get("retry-after")) || 5, 1), MAX_RETRY_S);
        await sleep(wait * 1000);
        res = await ask();
      }
      if (gone(res.status)) { over = true; return; }
      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          for (let i = buf.indexOf("\\n"); i >= 0; i = buf.indexOf("\\n")) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            let m;
            try { m = JSON.parse(line); } catch (e) { continue; }
            if (typeof m.t === "string" && m.t) { voice.add(m.t); read = true; }
          }
        }
      }
    } catch (e) {} finally {
      await voice.end();
      if (!read && !over && sorry) sorry.forEach(play);
      busy = false;
    }
  }
  // The answer's voice: one connection opened as the question leaves, the words read in one context as they come
  // (each piece carries its own spaces: Cartesia joins them as they are).
  function speech() {
    const id = "r" + Date.now();
    let ws = null, open = false, ended = false, sent = false, closed = false, resolveEnd;
    const queue = [];
    const finished = new Promise((r) => { resolveEnd = r; });
    const send = (text, more) => ws.send(ttsRequest(text, id, more));
    const finish = () => {
      try { ws && ws.close(); } catch (e) {}
      if (closed) return;
      closed = true;
      setTimeout(resolveEnd, ctx ? Math.max(0, (playAt - ctx.currentTime) * 1000) + 300 : 0);
    };
    const close = () => { if (!sent) return finish(); send("", false); setTimeout(finish, 60000); };
    fresh().then((t) => {
      if (closed) return;
      if (!t || !ctx) return finish();
      ws = new WebSocket(ttsUrl(t));
      ws.onopen = () => { open = true; while (queue.length) send(queue.shift(), true); if (ended) close(); };
      ws.onmessage = (event) => { let m; try { m = JSON.parse(event.data); } catch (e) { return; } if (m.type === "chunk" && typeof m.data === "string") play(m.data); else if (m.type === "done" || m.type === "error") finish(); };
      ws.onclose = finish;
    });
    return {
      add(text) { if (closed) return; sent = true; if (open) send(text, true); else queue.push(text); },
      end() { ended = true; if (open) close(); else if (!ws) setTimeout(() => { if (!open) finish(); }, 10000); return finished; },
    };
  }
  async function start() {
    if (ctx) { try { await ctx.close(); } catch (e) {} }
    ctx = new AudioContext({ sampleRate: RATE });
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const input = ctx.createMediaStreamSource(stream);
    const tap = ctx.createScriptProcessor(1024, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    tap.onaudioprocess = (event) => {
      if (!stt || stt.readyState !== 1) return;
      const f = event.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32768)));
      stt.send(pcm.buffer);
    };
    input.connect(tap);
    tap.connect(mute);
    mute.connect(ctx.destination);
    ctx.resume().catch(() => {});
    openStt();
    prepare();
  }
  let tries = 0;
  const begin = () => start().catch(() => { tries = Math.min(tries + 1, 4); setTimeout(begin, 1000 * 2 ** tries); });
  begin();
})();`;

/** A value written into the page's script: JSON, with `<` escaped so it cannot close the script. */
const scriptValue = (v: unknown): string => JSON.stringify(v).replace(/</g, "\\u003c");

/**
 * The page: the Expert's picture over the whole frame, top first (its initials on Yelema's violet without one), and
 * the voice's script. No name: the meeting shows the bot's.
 */
export function voicePageHtml(input: { name: string; photo: string | null; pass: string; nonce: string; voice: string; words: readonly string[] }): string {
  if (!/^[A-Za-z0-9_-]+$/.test(input.pass) || !/^[A-Za-z0-9+/=_-]+$/.test(input.nonce)) throw new Error("voice page: invalid pass or nonce");
  if (!isVoiceId(input.voice) || !input.words.length) throw new Error("voice page: invalid voice or words");
  const name = escapeHtml(input.name);
  const initials = escapeHtml(
    Array.from(input.name.replace(/[^\p{L}\p{N} ]/gu, "").trim())
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?",
  );
  const face = input.photo?.startsWith("https://") ? `<img src="${escapeHtml(input.photo)}" alt="">` : `<div class="initials">${initials}</div>`;
  const constants = [
    `const PASS = "${input.pass}";`,
    `const SESSION = "${VOICE_SESSION_PATH}";`,
    `const ASK = "${VOICE_ASK_PATH}";`,
    `const VERSION = "${CARTESIA_VERSION}";`,
    `const VOICE = "${input.voice}";`,
    `const WORDS = ${scriptValue(input.words)};`,
    `const STT = "${CARTESIA_SPEECH.stt}";`,
    `const TTS = "${CARTESIA_SPEECH.tts}";`,
    `const RATE = ${CARTESIA_SPEECH.rate};`,
  ].join(" ");
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>${name}</title><style>
html,body{margin:0;height:100%;background:#202124;overflow:hidden}
main{height:100%}
img,.initials{display:block;width:100%;height:100%;object-fit:cover;object-position:center top}
.initials{display:flex;align-items:center;justify-content:center;background:#301667;color:#fff;font:700 200px/1 Helvetica,Arial,sans-serif}
</style></head><body><main>${face}</main><script nonce="${input.nonce}">${constants}
${SCRIPT}</script></body></html>`;
}
