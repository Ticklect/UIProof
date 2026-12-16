import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { registerJson } from "./install-clients.mjs";

const script = fileURLToPath(new URL("./install.mjs", import.meta.url));
const server = { command: process.execPath, args: ["a path/server.mjs"] };
function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "UIProof test "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("dry run covers all clients without installing or changing the project", t => {
  const cwd = sandbox(t);
  const run = spawnSync(process.execPath, [script, "--dry-run", "codex", "claude", "t3code",
    "vscode", "cursor", "gemini", "windsurf", "json"], {
    cwd, encoding: "utf8", env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
  });
  assert.equal(run.status, 0, run.stderr);
  for (const term of ["codex", "claude", "t3_mcp_server_update", ".vscode", ".cursor",
    ".gemini", "windsurf", "mcpServers"]) assert.ok(run.stdout.includes(term), term);
  assert.deepEqual(readdirSync(cwd), []);
});

test("demo preview is isolated and cannot be combined with registration", t => {
  const cwd = sandbox(t);
  const run = (...args) => spawnSync(process.execPath, [script, ...args], {
    cwd, encoding: "utf8", env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
  });
  const preview = run("demo", "--dry-run");
  assert.equal(preview.status, 0, preview.stderr);
  assert.ok(preview.stdout.includes(join(cwd, ".uiproof", "demos")));
  assert.doesNotMatch(preview.stdout, /Restart|server.mjs/u);
  for (const args of [["demo", "vscode"], ["codex", "demo"]]) {
    assert.equal(run(...args).status, 1);
  }
  assert.deepEqual(readdirSync(cwd), []);
});

test("rejects unknown targets before any installation", t => {
  const cwd = sandbox(t);
  const run = spawnSync(process.execPath, [script, "codex", "typo"], {
    cwd, encoding: "utf8", env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Usage/u);
  assert.deepEqual(readdirSync(cwd), []);
});

test("preserves other settings and supports repeated installation", t => {
  for (const key of ["servers", "mcpServers"]) {
    const file = join(sandbox(t), "mcp.json");
    const before = { other: true, [key]: { existing: { command: "other" } } };
    writeFileSync(file, JSON.stringify(before));
    registerJson(file, key, server, false);
    registerJson(file, key, server, false);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {
      ...before, [key]: { ...before[key], uiproof: server },
    });
  }
});

test("leaves malformed files and conflicting registrations untouched", t => {
  const path = join(sandbox(t), "settings.json");
  for (const value of ["{ // comment", "[]", '{"mcpServers":null}', '{"mcpServers":{"uiproof":{"command":"other"}}}']) {
    writeFileSync(path, value);
    assert.throws(() => registerJson(path, "mcpServers", server, false));
    assert.equal(readFileSync(path, "utf8"), value);
  }
});
