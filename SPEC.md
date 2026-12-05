# Specification — AI Writer Studio `v2.1.0` Modernization

**Mode:** `modernize` (Lane A Release Gates + Phase 1/2 features)  
**Baseline:** `AI Writer Studio v2.0.0` (no `.git`, verified `node --check` + `tests/service_worker_test.cjs` passing).

## Traceable Acceptance Criteria

| ID | Slice | Requirement | Verification Method |
|---|---|---|---|
| `AC-01` | Slice 1 | Shadow DOM uses `mode: 'closed'` and `host.id` is randomized per load (`aiwa-<random>`); no fixed `aiwa-bubble-host` ID. | Static check + `tests/ui_smoke_test.py` (or DOM test) |
| `AC-02` | Slice 1 | `background.js` fences untrusted text/context in `<data id="<uuid>" label="...">` with `neutralize()` + system guard; `onMessage` validates `sender.id === chrome.runtime.id`, `sender.tab` HTTP(S) URL for content tasks, and allow-listed `msg.type`. | `tests/service_worker_test.cjs` (positive + negative sender/injection tests) |
| `AC-03` | Slice 1 | Trust & CI surface: `LICENSE` (MIT), `PRIVACY.md` (Chrome Limited-Use disclosure), `SECURITY.md`, and `.github/workflows/ci.yml` (`node --check` + `node tests/service_worker_test.cjs`). | File presence + `node --check` + `service_worker_test.cjs` |
| `AC-04` | Slice 1 | Narrow `host_permissions` in `manifest.json` to named AI provider origins + `optional_host_permissions` for custom/local endpoints, using `activeTab` + `scripting` + `contextMenus` permissions. | `manifest.json` inspection + `options.js` optional permission request |
| `AC-05` | Slice 2 | `content_scripts` supports `all_frames: true` + `match_about_blank: true` (removing `window !== window.top` early exit) so Gmail compose, Docs, Notion, and embedded editors work. | `manifest.json` + `content.js` inspection |
| `AC-06` | Slice 2 | Framework-safe `applyToField()` uses native `HTMLTextAreaElement`/`HTMLInputElement` value setter + `input`/`change` events, and `document.execCommand('insertText')` with `Range` fallback for `contenteditable`. | `content.js` unit/DOM check |
| `AC-07` | Slice 2 | Floating selection action bar (`Fix · Reword · Translate · Define`), `chrome.contextMenus` actions, `role="dialog"` + `aria-modal="true"` + roving `tabindex` on tabs, and script-aware BCP-47 TTS. | `content.js` + `background.js` inspection & tests |
| `AC-08` | Slice 3 | Per-site enable/disable + curated sensitive-domain default-off (`mail.google.com`, `outlook.*`, `*.bank*`, `*.gov`, password/health portals) + shield toggle in panel header. | `content.js` + `options.js` + unit test |
| `AC-09` | Slice 3 | SSE streaming via `chrome.runtime.connect` (`AIWA_TASK_STREAM`) for Gemini (`streamGenerateContent?alt=sse`) and OpenAI (`stream: true`), with non-streaming fallback. | `tests/service_worker_test.cjs` streaming test |
| `AC-10` | Slice 3 | Per-tab token-bucket rate limiter in `background.js` + subtle usage footer in `content.js` panel. | `tests/service_worker_test.cjs` rate-limit test |
