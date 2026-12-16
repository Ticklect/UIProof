import { globSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strict as assert } from "node:assert";

const navigationOnly = process.argv.includes("--navigation-only");
const runs = JSON.parse(readFileSync(navigationOnly ? "artifacts/token-bench/walk.json" : "artifacts/token-bench/runs.json", "utf8"));
const methods = navigationOnly ? ["root-only", "verified-local"] : ["root-only", "verified-local", "step", "batch", "lean"];
function identities(run) {
  const result = JSON.parse(run.calls.at(-1).text);
  assert.match(result.scan_id, /^[a-f0-9-]{36}$/u);
  const paths = globSync("tvdoctor-mcp-*/" + result.scan_id + "/navigation-graph.json", { cwd: tmpdir() });
  assert.equal(paths.length, 1, "Run before clearing temporary MCP reports");
  const graph = JSON.parse(readFileSync(join(tmpdir(), paths[0]), "utf8"));
  const report = JSON.parse(readFileSync(join(tmpdir(), paths[0], "..", "report.json"), "utf8"));
  assert.equal(report.coverage.actionsSent, run.edges.length);
  assert.equal(report.coverage.budget.maxDepth, 16);
  return {
    screens: graph.screens.map((s) => s.key).sort(),
    focus: graph.focusTargets.map((f) => f.key).sort(),
    transitions: graph.transitions.map((t) => t.key).sort(),
    issues: report.issues.map((i) => i.id).sort(),
  };
}
assert.equal(runs.length, 6 * methods.length, "Expected one complete benchmark run");
const rows = [];
for (const size of [3, 6, 12]) {
  for (const broken of [true, false]) {
    const expected = new Set();
    for (let i = 0; i < size; i++) {
      const next = broken && i === size - 1 ? "outside" : "b" + ((i + 1) % size);
      expected.add("b" + i + " Tab " + next);
      expected.add("b" + i + " Shift+Tab b" + ((i + size - 1) % size));
    }
    let baseline;
    for (const method of methods) {
      const run = runs.find((r) => r.size === size && r.broken === broken && r.method === method);
      assert.equal(run.detected, broken);
      const observed = new Set(run.edges);
      const missing = [...expected].filter((edge) => !observed.has(edge));
      const extra = [...observed].filter((edge) => !expected.has(edge));
      if (method === "root-only") baseline = identities(run);
      if (method === "verified-local") assert.deepEqual(identities(run), baseline);
      const nav =
        method === "root-only" || method === "verified-local"
          ? JSON.parse(run.calls.at(-1).text).coverage.navigation
          : null;
      if (!nav || nav.complete) assert.deepEqual(missing, []);
      rows.push({
        size,
        broken,
        method,
        calls: run.calls.length,
        request: run.requestTokens,
        response: run.responseTokens,
        total: run.requestTokens + run.responseTokens,
        ms: run.ms,
        presses: run.edges.length,
        covered: expected.size - missing.length,
        expected: expected.size,
        missing: missing.join(", "),
        extra: extra.join(", "),
        termination: nav?.reason ?? "end of script",
      });
    }
  }
}
console.table(rows);
for (const method of methods) {
  const matched = rows.filter(
    (r) =>
      r.method === method &&
      !rows.some(
        (other) =>
          other.size === r.size &&
          other.broken === r.broken &&
          (other.covered !== other.expected ||
            !["queue-exhausted", "end of script"].includes(other.termination)),
      ),
  );
  const sum = (key) => matched.reduce((n, r) => n + r[key], 0);
  console.log(
    method,
    matched.length,
    "cases with all requested edges covered",
    Object.fromEntries(
      ["calls", "request", "response", "total", "ms", "presses"].map((key) => [key, sum(key)]),
    ),
  );
}
