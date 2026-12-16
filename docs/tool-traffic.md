# Does UIProof save tokens?

In the initial six controlled keyboard checks, UIProof used **1,316 tool-message tokens**. That was 88.2% fewer than step-by-step Playwright MCP, 42.8% fewer than a script returning full focus paths, and 4.4% fewer than a script returning only failures. The lean script used fewer tokens on the three broken cases. The small overall margin can change with the script, server version, or response format.

The two Playwright scripts finished much faster. UIProof discovered the controls and produced issue IDs, confidence, coverage and a saved report without the caller writing test code or knowing the number of buttons.

These are synthetic tool traffic measurements. They do not establish lower subscription usage, API bills or total model tokens. No model generated the calls during the benchmark. A host can batch multiple tool calls in one turn.

## Test design

Each method checked whether Tab or Shift+Tab let focus leave a dialog with 3, 6 or 12 buttons. Each size had a broken and working variant. The broken variant lets Tab escape from the final button. The other wraps focus. All five methods identified the three seeded escapes and reported none on the three working variants.

- **Step by step** navigates once per direction, presses each key and evaluates the focused ID and dialog membership. Key presses alone did not return that evidence.
- **Full script** sends one hand-written Playwright MCP script and returns both focus paths. **Lean script** sends one shorter script and returns only keys and step numbers that escaped. Both include the server's echo of the code. All three Playwright clients know the number of controls.
- **UIProof** receives the URL, authorization, no screenshots, a 500-action and 60-second budget, depth 16, a 20-second wait and a restoration mode. The client looks for `keyboard.modal-focus-escape` in the first page of findings. If the scan is still pending, it waits with `tvdoctor_findings`. No post-fix replay was requested.

## Initial results before keyboard traversal changes

| Method | Calls | Request tokens | Result tokens | Total tokens | Physical keys | Elapsed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Step by step | 180 | 4,164 | 7,017 | 11,181 | 84 | 46.28 s |
| Full script | 6 | 840 | 1,461 | 2,301 | 84 | 6.42 s |
| Lean script | 6 | 594 | 783 | 1,377 | 84 | 7.47 s |
| UIProof root-only | 8 | 468 | 1,133 | 1,601 | 296 | 93.84 s |
| UIProof verified-local | 6 | 384 | 932 | 1,316 | 144 | 44.37 s |

Each method ran once per variant. The lean comparison ran separately on the same fixture. Timings include browser work after discovery and can vary with machine load. Verified-local was already the web default. The timing difference between restoration modes is not a before-and-after speedup from inline results.

| Buttons | Escape | Step by step | Full script | Lean script | Root-only | Verified-local |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 3 | Yes | 927 | 335 | 232 | 248 | 248 |
| 3 | No | 928 | 336 | 227 | 184 | 192 |
| 6 | Yes | 1,629 | 371 | 232 | 255 | 249 |
| 6 | No | 1,630 | 372 | 227 | 187 | 187 |
| 12 | Yes | 3,033 | 443 | 232 | 393 | 248 |
| 12 | No | 3,034 | 444 | 227 | 334 | 192 |

The fixture independently recorded the source ID, key and destination ID. Each method covered all 84 requested directional transitions across the six cases. UIProof additionally tried both keys from outside each broken dialog and counted physical replay keys. Root-only and verified-local matched on every screen key, focus key, transition key and issue ID. Both exhausted their queues with zero pending or deferred states. Remaining frontier and candidate counts were not supplied.

The original quick scan missed two transitions in each 12-button case at its default depth. Setting `max_depth: 16` let the scanner reach both directions from b4. Other apps may still hit their limits. Never interpret partial coverage as a clean result.

## Follow-up on keyboard replay cost

In the follow-up runs, UIProof continued in the current Tab direction and queued the reverse key for later. It applied this only to plain Tab and Shift+Tab navigation with verified local restoration, both keys replayable, opportunistic scheduling and no custom action filter. The first two probes from the root stayed in their original order. A scan that stops early can now leave different actions untested.

| Across the six fixtures | Physical keys | MCP calls | Tool-message tokens | Elapsed |
| --- | ---: | ---: | ---: | ---: |
| Earlier verified-local | 144 | 6 | 1,316 | 44.37 s |
| Updated verified-local | 108 | 6 | 1,306 | 36.92 s |
| Root-only on the updated build | 296 | 8 | 1,613 | 92.47 s |

The change saved 36 physical keys (25%) in these fixtures. All twelve follow-up scans exhausted their queues. Both modes covered all 84 required directional transitions, with identical screen, focus, transition and issue IDs within each pair. There were no pending or deferred states. The browser's settling windows were unchanged.

The table uses the final build. An earlier rehearsal also recorded 108 verified-local presses in 37.58 seconds. The follow-up ran the two UIProof modes only. It used the same budgets and fixture design as the first run. Separate runs use different loopback ports, so raw issue IDs are compared within a run. Wall times are single observations under varying load. The change does not establish a production speedup or lower token consumption.

## Reproduce locally

Measured on Windows with Node 24.18.0, the inline scan changes based on `f0ffef4`, Playwright 1.63.0 and Chromium headless shell build 1243. Run from a checkout containing the benchmark scripts. The optional benchmark packages stay under ignored `artifacts/`. The batched method executes the fixed local script via Playwright's code tool. Only use this fixture on loopback.

```powershell
npm ci
npm run build:packages
npm run uiproof -- setup
npm install --prefix artifacts/token-bench --ignore-scripts --no-audit --no-fund @modelcontextprotocol/sdk@1.32.2 @playwright/mcp@0.0.87 js-tiktoken@1.0.21
$env:BROWSER_BIN = (Get-ChildItem "$env:LOCALAPPDATA/ms-playwright/chromium_headless_shell-1243" -Recurse -Filter chrome-headless-shell.exe).FullName
node scripts/benchmark-tool-traffic.mjs
node scripts/summarize-tool-traffic.mjs
```

For the two-mode comparison alone, append `--navigation-only` to both Node commands. This writes and reads `artifacts/token-bench/walk.json` instead of replacing the full benchmark.

If your browser cache is elsewhere, set `BROWSER_BIN` to the headless shell used by the checkout. The runner replaces `artifacts/token-bench/runs.json` with local transcripts. Run the summary before clearing temporary MCP reports. It checks the graph identities against those reports. Keep these files private. Counts can vary with IDs, timestamps, ports and extra waits. Timing starts after MCP initialization and tool discovery and ends after the last result.

The counter uses `o200k_base` on each compact JSON request (name and arguments) and each returned text payload separately. It excludes transport envelopes, tool definitions, model reasoning, history, prompts, caching and the final answer. The runner records discovery schema sizes separately. No screenshots were sent. A claim about paid usage would require matched live model sessions and provider-reported usage.
