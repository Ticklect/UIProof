![UIProof — UI testing for coding agents. Keyboard and TV remote checks via MCP.](docs/assets/uiproof-hero.svg)

# UIProof

**Give your coding agent a way to test your running app.** UIProof presses keys in Chromium, records where focus goes, and shows your agent how to reproduce a bug. Your agent edits the code. For supported keyboard bugs, UIProof can replay the original steps to check the repair.

[Connect your agent](#connect-your-coding-agent) · [Try the demo](#try-the-packaged-demo) · [Use the CLI](#source-checkout) · [MCP reference](docs/mcp-server.md)

**Does it save tokens?** [See the six-case comparison with Playwright MCP](docs/tool-traffic.md). It measures tool messages, elapsed time and keyboard coverage. The scripted checks were faster.

## Watch a TV remote bug get fixed

[![Play the 46-second UIProof demo. A TV remote sits beside Luma’s movie row, with Red Horizon selected.](docs/assets/luma-demo.jpg)](https://ticklect.github.io/UIProof/UIProof-Remote.mp4)

**[Watch the 46-second demo](https://ticklect.github.io/UIProof/UIProof-Remote.mp4)** · [Download the MP4](https://raw.githubusercontent.com/Ticklect/UIProof/media/UIProof-Remote.mp4)

In this scripted example, pressing **Right** leaves the first movie selected. Astra asks UIProof to repeat the input, spots the wrong index in the key handler, and changes it. A second check shows the selection moving to the next movie and back.

That last step is a remote navigation recheck. The independent `FIXED` verdict currently covers a narrower set of keyboard bugs in dialogs.

## Connect your coding agent

UIProof runs locally. Your agent talks to it through the Model Context Protocol (MCP). You need **Node.js 22.13+ on the 22.x line or Node.js 24**, npm, and a web app you have permission to test.

### 1. Install and connect

Run this in a terminal with the Codex CLI on your PATH. Replace `codex` with your client, or list several clients on the same line.

```sh
npx --yes https://codeload.github.com/Ticklect/UIProof/tar.gz/main codex
```

| Client | Argument | Where it connects |
| --- | --- | --- |
| Codex | `codex` | User profile via Codex CLI |
| Claude Code | `claude` | User profile via Claude Code CLI |
| T3 Code | `t3code` | Paste the printed registration request into T3 Code |
| Cursor | `cursor` | User MCP settings |
| VS Code | `vscode` | Current project, so run it from your app folder |
| Gemini CLI | `gemini` | User settings |
| Windsurf | `windsurf` | User MCP settings |
| Other stdio clients | `json` | Copy the printed JSON into your client |

This runs source from GitHub, builds a local copy under `~/.uiproof/mcp`, installs Chromium and checks that the MCP server responds. UIProof is not published to npm yet. Append `--dry-run` to preview the targets. [Setup, updates and removal](docs/mcp-server.md#install-and-connect)

The MCP server needs Playwright at runtime to launch Chromium, send keyboard and remote inputs, capture evidence and replay reported bugs. Reading saved findings does not launch a browser.

<details>
<summary>Manual setup for a source checkout</summary>

The MCP installer manages a private copy. For CLI development, prepare a separate checkout.

```sh
git clone https://github.com/Ticklect/UIProof.git
cd UIProof
npm ci
npm run build:packages
npm run uiproof -- setup
```

[Connect your client manually](docs/mcp-server.md#coding-agent-clients-source-checkout)

</details>

### 2. Check the connection

Restart your client and open a new session. Ask **"Can you see the UIProof tool tvdoctor_scan?"** The tools keep their original names for compatibility. No app is scanned during installation.

### 3. Give your agent a task

Open a new agent session in **your app’s project**, start your app, and replace the URL below with its local address. Pick the prompt that matches how people use your app.

**TV remote**

> I authorize testing my app at http://127.0.0.1:5173/. Use UIProof in remote mode to check whether I can move between cards with the D-pad. Show me the exact button sequence that gets stuck. Fix a confirmed bug, repeat those inputs, and tell me what changed and what remains untested.

**Keyboard**

> I authorize testing my app at http://127.0.0.1:5173/. Use UIProof to check Tab and Shift+Tab navigation. Show me where focus goes wrong. Fix one confirmed issue in the source, then replay the original finding if supported. Report the verdict and any gaps in coverage.

Keep the session open through verification. The original scan IDs and evidence belong to that session.

<details>
<summary>Which MCP tools does the agent call?</summary>

1. Start `tvdoctor_scan` with the authorized URL. Keyboard is the default. Set `input: "remote"` for a TV web app.
2. Pass the returned `scan_id` and `wait_ms: 15000` to `tvdoctor_findings`. Repeat while pending. For a completed single-page scan, use `tvdoctor_triage` to prioritize issues.
3. Use `tvdoctor_issue_details` to inspect the steps and replay support. The agent edits your project and reloads the app.
4. For an eligible finding, call `tvdoctor_verify_fix` with the original scan and issue IDs. Use `tvdoctor_compare` for a separate regression check across compatible completed scans.

Clients that support MCP prompts can use `tvdoctor_repair_workflow`. UIProof was previously called TVDoctor. The existing `tvdoctor_*` names, server ID, `tvdoctor` and `tvdoctor-mcp` launchers still work.

</details>

## Current scope

| What you want to check | How to run it | What you get |
| --- | --- | --- |
| Keyboard navigation | MCP or CLI | Tab and Shift+Tab paths, focus failures and reproduction steps |
| TV remote navigation on a website | MCP or CLI | D-pad paths and controls the scan could or could not reach |
| Responsive layout | MCP or CLI | Possible overlaps and blocked controls for review |
| Android TV app | CLI with ADB | Device navigation evidence and actions left for manual review |

### What counts as a fix?

Imagine a **Save changes?** dialog. You press Tab on **Save** and land on **Account** behind the dialog. After the repair, Tab should wrap to **Cancel** inside it.

![Illustration of the same Tab press before and after a repair. Focus moves from Save to Account before the fix and from Save to Cancel afterward.](docs/assets/uiproof-focus.svg)

UIProof can independently retest eligible cases where keyboard focus escapes a dialog, disappears on Tab, or fails to enter a newly opened dialog.

| Result | What it tells you |
| --- | --- |
| `VERIFIED` | The original scan captured a reproducible failure. |
| `FIXED` | Replay checked the original failure and confirmed the expected behavior. |
| `REPRODUCED` | The same failure happened again. |
| `INCONCLUSIVE` | Replay could not establish the outcome. |
| `REVIEW` | A person or agent needs to inspect the evidence before changing code. |
| `UNTESTED` | The scan lacked coverage or evidence for this check. |

**A partial scan leaves work untested.** Check why it stopped and which paths remain. A finding disappearing from a later scan alone cannot prove a repair.

[Read a real dashboard scan](docs/dashboard-demo.md) where a hidden button triggered a false alarm and the scanner itself needed fixing.

[See the Jellyfin Web case study](docs/jellyfin-web.md) to see why a remote scan stopped at the server picker and how approving one link let UIProof reach the form.

## Try the packaged demo

**No agent, app or clone required.** With Node.js 22.13+ (22.x) or 24 and npm 10 or 11, run

```sh
npx --yes https://codeload.github.com/Ticklect/UIProof/tar.gz/main demo
```

The first run builds UIProof from GitHub and sets up Chromium. It only scans the bundled app on localhost. Your MCP clients and project files stay unchanged.

Open the `report.html` path printed at the end. Each run gets its own directory under `~/.uiproof/demos/`. Append `--dry-run` to preview the location without building or scanning.

Already working from a source checkout with dependencies installed? Run

```sh
npm run build
npm run uiproof -- demo
```

The bundled Northstar TV app deliberately makes **More info** unreachable from **Home**. Look for `remote.reachability` and a replay result of `REPRODUCED`. That means the demo worked.

[Sample report](docs/sample-report.md) · [Demo walkthrough](docs/demo.md)

<details>
<summary>Why might the action count differ?</summary>

An earlier packaged run recorded 6 actions, 1 state and 1 issue. A later local run used 7 actions. This is controlled seeded evidence and is not a measure of production accuracy.

</details>

## Run without an agent

### Source checkout

Choose a command from the UIProof folder. Substitute your authorized app’s URL and open the report path printed by the CLI.

```sh
# Check keyboard navigation
npm run uiproof -- scan http://127.0.0.1:5173/ --input keyboard --mode quick

# Check TV remote navigation
npm run uiproof -- test http://127.0.0.1:5173/ --mode quick

# Open the local dashboard
npm run uiproof -- ui
```

If Chromium fails to start, run `npm run uiproof -- doctor`.

<details>
<summary>Test an Android TV APK</summary>

Connect an authorized test device with ADB. The command installs the APK on the only online authorized device. Add `--device SERIAL` to choose one explicitly.

```sh
npm run uiproof -- test --apk ./app.apk --mode quick
```

When prompted, enable **TVDoctor Observer** in Android Accessibility settings and repeat the command. Check the coverage ledger for manual steps. [Android setup](docs/drivers/android.md)

</details>

### Windows release bundle

The [archived v0.1.0 ZIP](https://github.com/Ticklect/tvdoctor-archive/releases/tag/v0.1.0) is an earlier TV preview. Use the source installation above for MCP support.

## Experimental boundaries

Web and MCP support are Experimental. Android TV support is Experimental. A browser D-pad run checks a web app in Chromium. Physical devices can behave differently. [Known limitations](docs/limitations.md)

**Keep evidence private.** UIProof stores evidence locally. Your agent can receive the evidence it requests. Review report artifacts before sharing them. Use `--no-screenshots` to disable screenshots and `--target-redaction origin` to omit URL paths and queries. Video recording requires `--record-video`. Run `npm run uiproof -- privacy` for the full `uiproof privacy` output.

<details>
<summary>CLI exit codes for scripts and CI</summary>

| Code | Meaning |
| ---: | --- |
| `0` | Completed under the requested policy. The seeded demo also succeeds when its expected issue reproduces. |
| `1` | Findings failed policy, a standalone replay reproduced an issue, a baseline regressed, or a required environment was unavailable. |
| `2` | Command usage was invalid. |
| `3` | The result was partial or inconclusive. |
| `4` | Execution stopped before producing a trustworthy result. |

A standalone replay that returns `REPRODUCED` exits `1`.

</details>

[CLI command reference](packages/cli/README.md) · [CI guide](docs/cli-workflow.md) · [Privacy](docs/privacy.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [AGPL-3.0-only](LICENSE)
