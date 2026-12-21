#!/usr/bin/env node
/* ====================================================================
 * The two gates that need a browser, run from a command line.
 *
 *   node tools/browser-gates.mjs            both gates
 *   node tools/browser-gates.mjs --only conformance|pagecheck
 *   node tools/browser-gates.mjs --cold     throw the shader cache away first
 *   node tools/browser-gates.mjs --headed   watch it happen
 *   node tools/browser-gates.mjs --eval <page> <expression> [--shot f.png]
 *                                           open a page, wait for the
 *                                           expression to be truthy, print
 *                                           it, and optionally photograph it
 *
 * core/conformance.html and core/pagecheck.html were pages you open, and
 * the roadmap said for a whole release that "every browser-side defect this
 * project has had was found by a person looking at one". That is what a
 * gate nobody runs costs. This drives the Chrome already on the machine
 * over its DevTools protocol and reads back the result objects the two
 * pages publish -- the same pages, unchanged, so opening them by hand still
 * means exactly what it did.
 *
 * NO DEPENDENCIES, like everything else here: the protocol is JSON over a
 * WebSocket, and Node has had a WebSocket since 22. It needs a Chrome or a
 * Chromium (or CHROME=/path/to/one) and it says so plainly when there is
 * none, rather than failing a build on a machine that cannot run it.
 *
 * The profile directory is kept between runs ON PURPOSE. The prototype's
 * shader takes about a minute and a half to link the first time a driver
 * sees it and a fraction of a second after that (bug log §20), and the
 * cache lives in the profile. --cold deletes it, which is how a cold link
 * is measured deliberately instead of by accident.
 * ==================================================================== */

import { spawn } from "node:child_process";
import { existsSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const has = n => argv.includes(`--${n}`);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const ONLY = arg("only", null);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PROFILE = arg("profile", join(tmpdir(), "library-of-babel-browser-gates"));

/* Exit 3, not 1, when the gate could not be RUN -- no browser, no
   WebSocket. A missing browser is not a failing Library, and a caller that
   wants to treat it as one can; one that does not should not have to parse
   prose to tell the two apart. */
function cannot(msg){ console.error(`\nbrowser gates not run: ${msg}\n`); process.exit(3); }

if (typeof WebSocket === "undefined")
  cannot("this needs Node 22 or newer (for the built-in WebSocket). " +
         "The pages still work opened by hand: npm start.");

function findChrome(){
  const env = process.env.CHROME || process.env.CHROME_PATH;
  if (env) return existsSync(env) ? env : cannot(`CHROME is set to ${env}, which does not exist`);
  const candidates = process.platform === "darwin" ? [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
  ] : process.platform === "win32" ? [
    `${process.env["PROGRAMFILES"]}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env["PROGRAMFILES(X86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env["LOCALAPPDATA"]}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env["PROGRAMFILES(X86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`
  ] : [
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"
  ];
  return candidates.find(p => p && existsSync(p)) ??
    cannot("no Chrome or Chromium found. Set CHROME=/path/to/one, or open " +
           "core/conformance.html and core/pagecheck.html by hand (npm start).");
}

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.once("error", reject);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---- the protocol, as much of it as is needed ------------------------ */
function connect(wsUrl){
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const waiting = new Map(), listeners = [];
    ws.onerror = () => reject(new Error("could not reach the browser's DevTools socket"));
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && waiting.has(m.id)){
        const { res, rej } = waiting.get(m.id); waiting.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      } else for (const l of listeners) l(m);
    };
    ws.onopen = () => resolve({
      send: (method, params = {}, sessionId) => new Promise((res, rej) => {
        const n = ++id; waiting.set(n, { res, rej });
        ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
      on: l => listeners.push(l),
      close: () => ws.close()
    });
  });
}

/* Open a page and wait until `expr` is truthy in it; hand back its value
   and whatever the page threw or logged as an error on the way. */
async function openAndWait(cdp, url, expr, timeoutMs, onTick){
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const errors = [];
  cdp.on(m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.exceptionThrown")
      errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
      errors.push(m.params.args.map(a => a.value ?? a.description ?? "").join(" "));
  });
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Page.navigate", { url }, sessionId);
  const t0 = Date.now();
  let value = null;
  for (;;){
    await sleep(400);
    let r;
    try {
      r = await cdp.send("Runtime.evaluate",
        { expression: `(async () => { try { const v = await (${expr}); return v ? JSON.stringify(v) : null; } catch (e) { return null; } })()`,
          returnByValue: true, awaitPromise: true }, sessionId);
    } catch { continue; }                          // mid-navigation; ask again
    if (r.result?.value){ value = JSON.parse(r.result.value); break; }
    if (Date.now() - t0 > timeoutMs) break;
    if (onTick) onTick(Date.now() - t0);
  }
  return { value, errors, ms: Date.now() - t0, sessionId, targetId };
}

/* ---- run ------------------------------------------------------------- */
const chrome = findChrome();
if (has("cold")) rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });

const port = await freePort();
const server = spawn(process.execPath, [join(ROOT, "tools/serve.mjs"), String(port)], { stdio: "ignore" });
const browser = spawn(chrome, [
  ...(has("headed") ? [] : ["--headless=new"]),
  "--remote-debugging-port=0", `--user-data-dir=${PROFILE}`,
  "--no-first-run", "--no-default-browser-check", "--disable-extensions",
  /* a page nobody is looking at must still get timers and frames, or the
     gate measures the browser's opinion of background tabs */
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
  "--window-size=1280,900", "about:blank"
], { stdio: ["ignore", "ignore", "pipe"] });

let cdp = null, code = 1;
const cleanup = () => { try { cdp?.close(); } catch {} browser.kill(); server.kill(); };
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(sig, () => { cleanup(); process.exit(130); });

try {
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const t = setTimeout(() => reject(new Error("the browser did not start within 30 s")), 30000);
    browser.stderr.on("data", d => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m){ clearTimeout(t); resolve(m[1]); }
    });
    browser.once("exit", c => { clearTimeout(t); reject(new Error(`the browser exited (${c}) before it could be reached`)); });
  });
  cdp = await connect(wsUrl);
  const base = `http://127.0.0.1:${port}`;
  const progress = label => ms => { if (process.stderr.isTTY) process.stderr.write(`\r  ${label} ... ${(ms / 1000).toFixed(0)} s `); };
  const done = () => { if (process.stderr.isTTY) process.stderr.write("\r" + " ".repeat(60) + "\r"); };

  if (has("eval")){
    /* The instrument, as distinct from the gates: any page, any expression.
       This is how a link time or a frame time is read without a person. */
    const i = argv.indexOf("--eval");
    const page = argv[i + 1], expr = argv[i + 2];
    if (!page || !expr) throw new Error("--eval <page> <expression>");
    const r = await openAndWait(cdp, `${base}/${page.replace(/^\//, "")}`, expr,
                                Number(arg("timeout", 300)) * 1000, progress("waiting"));
    done();
    const shot = arg("shot", null);
    if (shot){
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" }, r.sessionId);
      writeFileSync(shot, Buffer.from(data, "base64"));
    }
    console.log(JSON.stringify({ value: r.value, ms: r.ms, errors: r.errors }, null, 1));
    code = r.value === null ? 1 : 0;
  } else {
    /* which GPU, because "it passed" means something different on a
       software rasteriser and the result should say which it was */
    const gpu = await openAndWait(cdp, `${base}/core/conformance.html`, `(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return { renderer: "no WebGL2" };
      const e = gl.getExtension("WEBGL_debug_renderer_info");
      return { renderer: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) };
    })()`, 20000);
    console.log(`\n  browser  ${chrome}\n  renderer ${gpu.value?.renderer ?? "unknown"}\n`);

    let failed = 0;
    if (!ONLY || ONLY === "conformance"){
      const r = await openAndWait(cdp, `${base}/core/conformance.html`, "window.__conformance", 60000, progress("conformance"));
      done();
      const c = r.value;
      if (!c || c.error || r.errors.length){
        failed++;
        console.log(`  FAIL conformance  ${c?.error ?? r.errors[0] ?? "the page never reported"}`);
      } else if (c.mismatches){
        failed++;
        console.log(`  FAIL conformance  ${c.mismatches} of ${c.compared} integers differ between GPU and CPU`);
        for (const b of c.bad.slice(0, 12)) console.log(`         ${b.cell}  ${b.lane}  gpu ${b.gpu} != cpu ${b.cpu}`);
      } else {
        console.log(`  ok   conformance  the GPU and the CPU agree on ${c.compared.toLocaleString()} integers over ${c.cells} cells`);
      }
    }
    if (!ONLY || ONLY === "pagecheck"){
      const r = await openAndWait(cdp, `${base}/core/pagecheck.html`, "window.__pagecheck", 420000, progress("pagecheck (a cold shader link is minutes)"));
      done();
      const p = r.value;
      if (!p){
        failed++;
        console.log(`  FAIL pagecheck    ${r.errors[0] ?? "the page never reported"}`);
      } else {
        for (const l of p.lines) console.log(`  ${l.ok ? "ok  " : "FAIL"} ${l.name}${l.detail ? "  " + l.detail : ""}`);
        if (p.fail) failed += p.fail;
        console.log(`\n  pagecheck: ${p.pass} passed, ${p.fail} failed, in ${(r.ms / 1000).toFixed(1)} s`);
      }
    }
    console.log(failed ? `\n  browser gates: FAILED\n` : `\n  browser gates: green\n`);
    code = failed ? 1 : 0;
  }
} catch (e){
  cleanup();
  cannot(e.message);
}
cleanup();
process.exit(code);
