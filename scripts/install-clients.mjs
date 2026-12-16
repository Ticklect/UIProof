import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { windowsShimCommand } from "./windows-shim-command.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const clients = ["codex", "claude", "t3code", "cursor", "vscode", "gemini", "windsurf", "json"];
const usage = "Usage: uiproof-install demo [--dry-run]\n       uiproof-install <client> [more clients...] [--dry-run]\nClients: " + clients.join(", ");
const marker = "// UIProof managed MCP launcher\n";

function run(command, args, cwd, capture = false) {
  const windows = process.platform === "win32";
  let executable = command;
  if (windows && command !== process.execPath) {
    const found = spawnSync("where.exe", ["$PATH:" + command], { encoding: "utf8", windowsHide: true });
    executable = found.stdout?.split(/\r?\n/u).find(p => /\.(?:exe|cmd)$/iu.test(p));
    if (!executable) throw Error(command + " not found on PATH. Install its CLI or use the json target.");
  }
  const shim = windows && executable.toLowerCase().endsWith(".cmd");
  const result = spawnSync(shim ? process.env.ComSpec : executable,
    shim ? ["/d", "/s", "/c", windowsShimCommand(executable, args)] : args,
    { cwd, stdio: capture ? "pipe" : "inherit", encoding: "utf8", windowsHide: true, windowsVerbatimArguments: shim });
  if (result.error) throw result.error;
  if (capture) return result;
  if (result.status !== 0) throw Error(basename(command) + " failed. Check the output above.");
}

function alreadyRegistered(target, server) {
  const codex = target === "codex";
  const result = run(target, ["mcp", "get", "uiproof", ...(codex ? ["--json"] : [])], process.cwd(), true);
  if (result.status !== 0) {
    if (/No MCP server named/iu.test(result.stderr + result.stdout)) return false;
    throw Error("Could not check existing registration. Run " + target + " mcp get uiproof.");
  }
  const transport = codex ? JSON.parse(result.stdout).transport : {
    command: result.stdout.match(/^\s*Command: (.+)$/mu)?.[1],
    args: [result.stdout.match(/^\s*Args: (.+)$/mu)?.[1]],
  };
  if (transport?.command !== server.command || JSON.stringify(transport.args) !== JSON.stringify(server.args)) {
    throw Error("Existing uiproof entry left unchanged. Check " + target + " mcp get uiproof.");
  }
  console.log(target + " already configured.");
  return true;
}

function atomicWrite(path, contents) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = path + "." + randomUUID();
  writeFileSync(temp, contents, { flag: "wx", mode: 0o600 });
  renameSync(temp, path);
}

function prepareRuntime(home, launcher) {
  if (launcher && existsSync(launcher) && !readFileSync(launcher, "utf8").startsWith(marker)) {
    throw Error("Refusing to replace an unmanaged file at " + launcher);
  }
  // Copy only build inputs. npx can evict its cache at any time.
  const files = [];
  const hash = createHash("sha256").update(process.versions.node.split(".")[0]);
  function collect(relative) {
    const path = join(root, relative);
    const data = readFileSync(path);
    hash.update(relative).update("\0").update(data).update("\0");
    files.push([relative, data]);
  }
  for (const name of ["package.json", "package-lock.json", "tsconfig.json", "tsconfig.base.json",
    "scripts/stage-demo-fixture.mjs"]) collect(name);
  // The Android fixture participates in npm workspaces, but its native
  // build and local signing inputs are unrelated to an MCP installation.
  collect("fixtures/broken-android-tv/package.json");
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const workspaces = Object.keys(lock.packages).filter(name => /^packages\/[^/]+$/u.test(name));
  for (const folder of [...workspaces, "fixtures/broken-streaming-web"]) {
    collect(join(folder, "package.json"));
    collect(join(folder, "tsconfig.json"));
    for (const name of readdirSync(join(root, folder, "src"), { recursive: true }).sort()) {
      if (/\.(?:ts|css|json)$/u.test(name)) collect(join(folder, "src", name));
    }
  }
  collect("fixtures/broken-streaming-web/index.html");
  const runtime = join(home, "builds", hash.digest("hex").slice(0, 20));
  const bin = join(runtime, "packages", "cli", "dist");
  const server = join(bin, "mcp-bin.js");
  if (!existsSync(join(runtime, ".ready")) || !existsSync(server)) {
    console.log("Building UIProof in " + runtime);
    for (const [name, data] of files) {
      const path = join(runtime, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, data);
    }
    run("npm", ["ci", "--include=dev", "--ignore-scripts", "--no-audit", "--no-fund"], runtime);
    run("npm", ["run", "build"], runtime);
  }
  run(process.execPath, [join(bin, "bin.js"), "setup"], runtime);
  const probe = spawnSync(process.execPath, [server], {
    cwd: runtime, timeout: 20000, encoding: "utf8", windowsHide: true,
    input: [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    ].map(message => JSON.stringify(message)).join("\n") + "\n",
  });
  if (probe.status !== 0) throw Error("MCP server failed to start.");
  const replies = probe.stdout.trim().split(/\r?\n/u).map(line => JSON.parse(line));
  const tools = replies.find(reply => reply.id === 2)?.result?.tools;
  if (!replies.some(reply => reply.id === 1 && reply.result?.serverInfo?.name === "tvdoctor")
      || !tools?.some(tool => tool.name === "tvdoctor_scan")) throw Error("MCP handshake failed.");
  console.log("UIProof MCP ready (" + tools.length + " tools).");
  writeFileSync(join(runtime, ".ready"), "");
  if (launcher) atomicWrite(launcher, marker + "import " + JSON.stringify(pathToFileURL(server).href) + ";\n");
  return join(bin, "bin.js");
}

export function registerJson(path, key, server, dry) {
  let config = {};
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  if (existsSync(path)) {
    try { config = JSON.parse(readFileSync(path, "utf8")); }
    catch { throw Error("Cannot read plain JSON at " + path + ". File unchanged. Use the json target."); }
  }
  if (!object(config) || (key in config && !object(config[key]))) throw Error("Unexpected configuration at " + path);
  config[key] ??= {};
  if ("uiproof" in config[key]) {
    const existing = config[key].uiproof;
    if (existing?.command === server.command && JSON.stringify(existing.args) === JSON.stringify(server.args)) {
      console.log("Already configured in " + path);
      return;
    }
    throw Error("Existing uiproof entry in " + path + " left unchanged.");
  }
  config[key].uiproof = server;
  if (!dry) atomicWrite(path, JSON.stringify(config, null, 2) + "\n");
  console.log((dry ? "Would add to " : "Added to ") + path);
}

export function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry-run");
  const targets = [...new Set(args.filter(arg => arg !== "--dry-run"))];
  if (!targets.length || args.includes("--help")) return console.log(usage);
  const demo = targets.length === 1 && targets[0] === "demo";
  if (!demo && targets.some(target => !clients.includes(target))) throw Error(usage);
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (!(major === 24 || (major === 22 && minor >= 13))) throw Error("Use Node 22.13+ (22.x) or Node 24.");
  const home = join(homedir(), ".uiproof", "mcp");
  const launcher = join(home, "server.mjs");
  const server = { command: process.execPath, args: [launcher] };
  if (demo) {
    const output = join(homedir(), ".uiproof", "demos", randomUUID());
    console.log("Run the bundled Northstar demo only. No client settings will change.");
    console.log("Report directory: " + output);
    if (dry) return;
    const cli = prepareRuntime(home);
    run(process.execPath, [cli, "demo", "--output", output], dirname(cli));
    return;
  }
  if (!dry) prepareRuntime(home, launcher);
  const configs = {
    cursor: join(homedir(), ".cursor", "mcp.json"),
    vscode: resolve(".vscode", "mcp.json"),
    windsurf: join(homedir(), ".codeium", "windsurf", "mcp_config.json"),
    gemini: join(homedir(), ".gemini", "settings.json"),
  };
  for (const target of targets) {
    try {
      if (target === "t3code") {
        console.log("Paste into a T3 Code chat on this machine:\nUse t3_mcp_server_update to register the local MCP server named uiproof with server " + JSON.stringify(server) + ". Preserve other servers.");
      } else if (target === "json") {
        console.log(JSON.stringify({ mcpServers: { uiproof: server } }, null, 2));
      } else if (target === "codex" || target === "claude") {
        const opts = target === "claude" ? ["--scope", "user", "--transport", "stdio"] : [];
        const params = ["mcp", "add", ...opts, "uiproof", "--", server.command, launcher];
        if (dry) console.log(JSON.stringify([target, ...params]));
        else if (!alreadyRegistered(target, server)) run(target, params, process.cwd());
      } else {
        const vscode = target === "vscode";
        registerJson(configs[target], vscode ? "servers" : "mcpServers", vscode ? { type: "stdio", ...server } : server, dry);
      }
    } catch (error) {
      console.error(target + ": " + error.message);
      process.exitCode = 1;
    }
  }
  if (!dry) console.log("Restart configured clients and open a new session to use UIProof.");
}
