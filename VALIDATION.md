# Validation Report — AI Writer Studio `v2.1.0`

**Date:** 2026-12-05  
**Mode:** `modernize`  
**Baseline:** `v2.0.0` (`node --check` + `tests/service_worker_test.cjs` PASS)

## Checks Executed After Final Edit

| Check | Status | Scope & Notes |
|---|---|---|
| `node --check background.js` | **PASS** (`observed`) | Zero syntax errors |
| `node --check content.js` | **PASS** (`observed`) | Zero syntax errors |
| `node --check options.js` | **PASS** (`observed`) | Zero syntax errors |
| `node tests/service_worker_test.cjs` | **PASS** (`observed`) | Mocked `fetch` + `chrome` APIs: 8 AI actions, key migration (`sync` → `local`), sender validation (`sender.id` + HTTP(S) `sender.url`), `<data id="...">` prompt-injection fencing & neutralization, SSE streaming (`AIWA_TASK_STREAM`), per-tab rate limiting (12/min), invalid task/oversize rejection, HTTPS-only remote base URL guard |
| `python tests/ui_smoke_test.py` | **NOT RUN** (`unavailable`) | `playwright` is not installed in the current Python 3.15 environment; note `ui_smoke_test.py` also still references the old `#aiwa-bubble-host` / `.shadowRoot` which is now closed/randomized (`AC-01`) |
| Live Chrome `Load unpacked` & Gmail/Docs iframe E2E | **NOT RUN** (`unverified`) | Requires manual browser load with real provider credentials |

## Acceptance Criteria Traceability

| ID | Status | Evidence |
|---|---|---|
| `AC-01` | `verified` (static) | `content.js` uses `attachShadow({ mode: 'closed' })` and randomized `HOST_ID` (`aiwa-<random>`) + `MutationObserver` re-mount. |
| `AC-02` | `verified` (mocked test) | `background.js` `fencedData()` + `neutralizePromptText()` + `isValidSender()`; tested in `tests/service_worker_test.cjs`. |
| `AC-03` | `verified` (file presence + CI) | `LICENSE`, `PRIVACY.md`, `SECURITY.md`, `.github/workflows/ci.yml` created. |
| `AC-04` | `verified` (static) | `manifest.json` narrowed `host_permissions` to 5 named provider hosts + `optional_host_permissions` + `activeTab`/`scripting`/`contextMenus`. *(Note: `content_scripts.matches` still covers `http://*/*` and `https://*/*` for automatic bubble/iframe availability.)* |
| `AC-05` | `verified` (static) | `manifest.json` adds `all_frames: true` + `match_about_blank: true`; `content.js` removed `window !== window.top` early exit. |
| `AC-06` | `verified` (static) | `content.js` `applyToField()` uses native `HTMLTextAreaElement`/`HTMLInputElement` value setter + `input`/`change` events, and `document.execCommand('insertText')` with `Range` fallback. |
| `AC-07` | `verified` (static) | `content.js` adds `.selbar` quick-action toolbar, `role="dialog"` + `aria-modal="true"` + roving `tabindex` + arrow keys, script-aware TTS; `background.js` registers `chrome.contextMenus`. |
| `AC-08` | `verified` (static) | `content.js` adds `disabledSites` per-site pause toggle (`.sitebtn`) and `SENSITIVE_HOST_RE` default-off context guard. |
| `AC-09` | `verified` (mocked test) | `background.js` `streamTask()` + `AIWA_TASK_STREAM` port; `content.js` streaming preview + `sendMessage` fallback; tested in `tests/service_worker_test.cjs`. |
| `AC-10` | `verified` (mocked test) | `background.js` `checkRateLimit()` (12/min per tab, 120/hr global) + `content.js` usage footer; tested in `tests/service_worker_test.cjs`. |
