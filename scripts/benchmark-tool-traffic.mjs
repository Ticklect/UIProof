import { createServer } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { once } from "node:events";
import { strict as assert } from "node:assert";

const dir = resolve("artifacts/token-bench");
const dep = createRequire(resolve(dir, "package.json"));
const { Client } = dep("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = dep("@modelcontextprotocol/sdk/client/stdio.js");
const browser = process.env.BROWSER_BIN;
assert(browser, "Set BROWSER_BIN to the Chromium headless shell used by UIProof");
const encoder = dep("js-tiktoken").getEncoding("o200k_base");
const tokens = (text) => encoder.encode(text).length;
const navigationOnly = process.argv.includes("--navigation-only");
const methods = navigationOnly
  ? ["verified-local", "root-only"]
  : ["root-only", "verified-local", "step", "batch", "lean"];
const archive = [];
function readResult(text) {
  return JSON.parse(text.split("### Result\n")[1].split("\n###")[0]);
}
let edges = [];
let size, broken;
const http = createServer((req, res) => {
  if (req.url === "/edge") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      edges.push(body);
      res.writeHead(204).end();
    });
  } else if (req.url === "/") {
    const buttons = Array.from(
      { length: size },
      (_, i) => '<button id="b' + i + '">Option ' + i + "</button>",
    ).join("");
    res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" }).end(`<!doctype html>
      <title>Preferences</title><section role="dialog" aria-modal="true" aria-label="Settings">${buttons}</section>
      <button id="outside">Home</button><script>
      const items = [...document.querySelectorAll("section button")];
      items[0].focus();
      document.addEventListener("keydown", e => {
        if (e.key !== "Tab") return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement);
        const start = document.activeElement.id;
        const next = i < 0 ? items[0] : !e.shiftKey && i === items.length-1 && ${broken}
          ? document.querySelector("#outside") : items[(i+(e.shiftKey?-1:1)+items.length)%items.length];
        next.focus();
        navigator.sendBeacon("/edge",start+" "+(e.shiftKey?"Shift+Tab":"Tab")+" "+document.activeElement.id);
      });</script>`);
  } else res.writeHead(404).end();
});
http.listen(0, "127.0.0.1");
await once(http, "listening");
const url = "http://127.0.0.1:" + http.address().port + "/";

async function trial(method) {
  edges = [];
  const client = new Client({ name: "focus-benchmark", version: "1" });
  const ui = method === "root-only" || method === "verified-local";
  const args = ui
    ? [resolve("packages/cli/dist/mcp-bin.js")]
    : [
        resolve(dir, "node_modules/@playwright/mcp/cli.js"),
        "--headless",
        "--isolated",
        "--executable-path",
        browser,
      ];
  const calls = [];
  async function call(name, params) {
    const request = { name, arguments: params };
    const result = await client.callTool(request);
    const text = result.content.map((c) => c.text).join("\n");
    assert(!result.isError, text);
    calls.push({ request, text });
    return ui ? JSON.parse(text) : text;
  }
  let closed = false;
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args, cwd: dir }));
    const definitions = (await client.listTools()).tools;
    const start = performance.now();
    let detected = false;
    if (ui) {
      let result = await call("tvdoctor_scan", {
        url,
        authorized: true,
        screenshots: false,
        max_actions: 500,
        max_duration_ms: 60000,
        max_depth: 16,
        wait_ms: 20000,
        navigation_restoration: method,
      });
      while (result.status === "pending" && calls.length < 6) {
        result = await call("tvdoctor_findings", { scan_id: result.scan_id, wait_ms: 20000 });
      }
      assert(["completed", "partial"].includes(result.status), JSON.stringify(result));
      detected = result.findings.some((f) => f.rule === "keyboard.modal-focus-escape");
    } else if (method === "step") {
      for (const key of ["Tab", "Shift+Tab"]) {
        await call("browser_navigate", { url });
        for (let i = 0; i < size; i++) {
          await call("browser_press_key", { key });
          const observation = await call("browser_evaluate", {
            function: "() => [document.activeElement.id,!!document.activeElement.closest('[role=dialog]')]",
          });
          const [id, inside] = readResult(observation);
          assert(id);
          if (!inside) detected = true;
        }
      }
    } else if (method === "lean") {
      const code = `async p=>{let failures=[];for(let k of ["Tab","Shift+Tab"]){await p.goto("${url}");for(let i=0;i<${size};i++){await p.keyboard.press(k);if(!await p.evaluate(()=>!!document.activeElement.closest('[role=dialog]')))failures.push([k,i+1])}}return failures}`;
      const failures = readResult(await call("browser_run_code_unsafe", { code }));
      assert(Array.isArray(failures));
      detected = failures.length > 0;
    } else {
      const code = `async page => {
        const paths = [];
        for(const key of ["Tab","Shift+Tab"]) {
          await page.goto("${url}");
          const path = [];
          for(let i=0;i<${size};i++) {
            await page.keyboard.press(key);
            path.push(await page.evaluate(()=>[document.activeElement.id,!!document.activeElement.closest('[role=dialog]')]));
          }
          paths.push([key,path]);
        }
        return paths;
      }`;
      const response = await call("browser_run_code_unsafe", { code });
      const paths = readResult(response);
      detected = paths.some(([, path]) => path.some(([, inside]) => !inside));
    }
    const ms = Math.round(performance.now() - start);
    await client.close();
    closed = true;
    const requestTokens = calls.reduce((sum, c) => sum + tokens(JSON.stringify(c.request)), 0);
    const responseTokens = calls.reduce((sum, c) => sum + tokens(c.text), 0);
    const row = {
      method,
      size,
      broken,
      detected,
      ms,
      calls,
      edges,
      requestTokens,
      responseTokens,
      schemaTokens: tokens(JSON.stringify(definitions)),
    };
    archive.push(row);
    writeFileSync(resolve(dir, navigationOnly ? "walk.json" : "runs.json"), JSON.stringify(archive));
    console.log(
      method,
      size,
      broken,
      detected,
      ms,
      calls.length,
      new Set(edges).size,
      requestTokens,
      responseTokens,
    );
    assert.equal(detected, broken);
  } finally {
    if (!closed) await client.close();
  }
}
try {
  for (size of [3, 6, 12])
    for (broken of [true, false]) {
      for (const method of methods) await trial(method);
    }
} finally {
  http.close();
}
