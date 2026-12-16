# What a zero-issue scan missed in Jellyfin Web

**The original scans never opened the Add Server form.** All four scans of Jellyfin Web
10.11.5 reported zero issues on the empty server picker. Both TV scans
marked Select as unsupported, so we checked that path separately in Chromium.

With **Add Server** focused in the TV layout, press **Enter → Down → Down → Enter**.
Focus moved to **Host → Connect → Cancel → Add Server**. We left the host
field empty and never activated Connect. The round trip worked.

For an agent reviewing the scan, the useful question is whether the graph
contains an applied transition for the action the user cares about. Here,
the graph recorded Select without sending a key. The form remained untested
until the independent check.

## Follow-up with one reviewed link

We repeated the TV scans on the same local Jellyfin Web build after adding
[reviewed link selection](mcp-server.md#select-one-reviewed-local-link) to
UIProof. The picker uses a link without an HTML ID. We authorized only
`{"from":"#/selectserver","href":"#/addserver","label":"Add Server"}`.
The two default runs used the same updated scanner with that option omitted.

| Select policy | Restoration | Screens | Focus states | Transitions | Physical actions | Select applied / unsupported | Remaining entries / actions |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Default | root-only | 1 | 1 | 6 | 5 | 0 / 1 | 0 / 0 |
| Default | verified-local | 1 | 1 | 6 | 5 | 0 / 1 | 0 / 0 |
| Reviewed link | root-only | 2 | 4 | 18 | 34 | 1 / 2 | 1 / 6 |
| Reviewed link | verified-local | 2 | 5 | 22 | 34 | 1 / 2 | 2 / 8 |

**All four follow-up scans were partial.** The default runs exhausted the
available queue with Select unsupported. Both reviewed runs opened the form
and stopped at the action budget. They recorded 34 physical presses and two
unsupported Select attempts under the 36-action limit. No issue was reported.

Both reviewed runs observed the same screen keys. Verified-local included
every root-only focus and transition key plus one more focus state and four
more transitions. Replay and exploration share the budget. The runs left
different work outstanding, so these counts describe only what each observed.
No server address was submitted and no backend was used.

## What UIProof recorded originally

Real-app test on Windows with UIProof [25868e4](https://github.com/Ticklect/UIProof/commit/25868e48329fc85808f779159c2522b0edaad25c)
(MCP 0.1.0), Node 24.18.0, Playwright 1.63.0 and Chromium 153.0.8010.12
at 1280 × 720. Each row is one quick scan with a 36-action, 30-second
navigation budget. Actions include replay.

| Layout and input | Restoration | Report | Screen keys | Focus states | Transitions | Actions | Issues |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Desktop keyboard | root-only | Completed | 2 | 2 | 4 | 6 | 0 |
| Desktop keyboard | verified-local | Completed | 2 | 2 | 4 | 5 | 0 |
| TV remote | root-only | Partial | 1 | 1 | 6 | 5 | 0 |
| TV remote | verified-local | Partial | 1 | 1 | 6 | 5 | 0 |

For each input, the screen, focus-target and transition keys matched across
restoration modes, including transition outcomes. All four issue sets were
empty. All queues exhausted with zero pending or deferred states. The graphs
showed zero remaining frontier entries and candidate actions. MCP findings
returned null for those last two counts.

- **Keyboard** recorded Tab and Shift+Tab between no focused element and
  Add Server. The two screen keys describe observations on the same picker.
  Even with restricted interactions enabled, the graph had no Enter edge.
- **Remote** started on Add Server. The four directions and Back left focus
  there. The sixth transition, Select, was marked **unsupported**. It did
  not represent a sixth key press or a failed attempt by Jellyfin to open
  the form. The remote report remained partial despite the empty queue.

## Reproduce the setup

1. Check out [Jellyfin Web v10.11.5](https://github.com/jellyfin/jellyfin-web/tree/ae58599bd0e97f2bccb723bb70f0920d50ad361b)
   for source inspection. For the executable assets, use the official
   [Debian 12 web package](https://repo.jellyfin.org/debian/pool/main/j/jellyfin/jellyfin-web_10.11.5+deb12_all.deb)
   with SHA-256 `5c5468222e360810f92248371cc1acce76fe6d893d6cd66c2cf02aadcecb03eb`.
   Extract the deb and then `data.tar.xz` using bsdtar. No installation or
   Jellyfin backend is needed.
2. Serve `usr/share/jellyfin/web` on `127.0.0.1:48672` with the same files
   also mounted under `/tv/`. Set `multiserver` to true in both config.json
   responses and keep the servers list empty. In the TV index response
   only, insert `<script>localStorage.setItem('layout','tv')</script>`
   immediately after `<head>`. This selects Jellyfin's saved layout before
   startup. Use a fresh browser context each time. Restrict connections
   and form submissions to the same origin with the following response header.

   ```http
   Content-Security-Policy: default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'self'; form-action 'self'
   ```

3. In the UIProof checkout, run `npm ci`, `npm run build:packages` and
   `npm run uiproof -- setup`. Start
   `node packages/cli/dist/mcp-bin.js` from the UIProof checkout.
   Using an [MCP stdio client](mcp-server.md), call `tvdoctor_scan` with
   the following arguments. Poll `tvdoctor_findings` with the returned
   `scan_id` and `wait_ms: 15000` while pending. Inspect the local
   navigation graph for the actions and outcomes.

   ```json
   {
     "url": "http://127.0.0.1:48672/index.html",
     "authorized": true,
     "input": "keyboard",
     "keyboard_interactions": true,
     "navigation_restoration": "root-only",
     "max_duration_ms": 30000,
     "max_actions": 36,
     "screenshots": false
   }
   ```

4. For remote input use `/tv/index.html`, set `input` to `remote` and omit
   `keyboard_interactions`. Repeat both requests with `verified-local`.

## Check the missing path independently

In a clean Playwright page per sequence, wait for Select Server, send one
key at a time with `page.keyboard.press` and inspect the URL hash and
`document.activeElement` after each key. These runs waited 2.1 seconds
after loading and 450 ms per key.

| Layout | Keys in order | Observed focus in order |
| --- | --- | --- |
| Desktop, starting on body | Tab → Enter → Tab → Tab → Tab → Shift+Tab → Escape | Add Server → body on the form → Host → Connect → Cancel → Connect → Connect |
| TV, starting on Add Server | Enter → Down → Down → Up → Up → Escape | Host → Connect → Cancel → Connect → Host → Add Server |
| TV, starting on Add Server | Enter → Down → Down → Enter, repeated | Host → Connect → Cancel → Add Server on each pass |

The picker used `#/selectserver` and the form used `#/addserver`. Desktop
Escape left the form open. Without an established desktop Escape requirement
that difference alone does not establish a defect.

**Scope ends at the empty form.** No server address was entered or submitted.
The original scans did not exercise the form, and the independent checks covered only
the sequences above. Server discovery with real results, sign-in, libraries,
playback and physical TV hardware remain untested. No Jellyfin defect was
confirmed and no fix was applied.
