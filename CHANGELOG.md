# Changelog — 2.2.1

## Fixed

- Removed the empty `externally_connectable` declaration from the manifest. Chrome reported that it specified neither `matches` nor `ids`; no web page needs to message this extension, so omitting the key is the correct fix.

---

# Changelog — 2.2.0

## Delivered

- **Fact preservation (ported from the Anna app):** every provider prompt now carries a highest-priority FACT LOCK rule — numbers, dates, times, names, room/ID codes and AM/PM markers are treated as verbatim data. A deterministic post-check removes AM/PM the model invents when the source never supplied a time of day (for example `10:30` → `10:30 AM`), and a visible note reports the correction.
- **Clean copy output:** model responses are normalized before display so Markdown emphasis, spaced bold, no-space bullets, headings, blockquotes, links and inline-code markers no longer survive into Copy/Apply. Standalone math asterisks such as `2 * 3` are preserved.
- **Translate target guard:** Translate refuses to run without an explicit target language. Both the panel and the service worker reject `Auto-detect`, `Same as input`, blank or unknown targets before any provider call, so no false-success result can be produced.
- **Document input:** the panel now has an **Upload file** button and drag-and-drop support for `.txt`, `.md`, `.csv`, `.json`, `.log` and similar text files, with a 2 MB per-file cap and a visible hint.
- **Persistent History:** results are saved to `chrome.storage.local` (up to 30 entries) and shown in a History list inside the panel. Entries can be loaded back into the editor, copied, individually deleted, or cleared with a two-step confirmation. The list survives closing and reopening the panel/browser.

---

# Changelog — 2.1.0

## Delivered

- **Security & Trust Surface (`AC-01`–`AC-04`):** Switched Shadow DOM to `mode: 'closed'` with randomized `host.id` and `MutationObserver` re-mount; added nonce-tagged `<data>` prompt-injection fencing and `neutralizePromptText()`; enforced `sender.id` and HTTP(S) `sender.tab` validation on `AIWA_TASK` / `AIWA_TASK_STREAM`; narrowed `host_permissions` to named AI provider origins + `optional_host_permissions`; added `LICENSE` (MIT), `PRIVACY.md`, `SECURITY.md`, and `.github/workflows/ci.yml`.
- **Iframes, Framework Write-Back & Ergonomics (`AC-05`–`AC-07`):** Enabled `all_frames: true` + `match_about_blank: true`; upgraded `applyToField()` with native `HTMLTextAreaElement`/`HTMLInputElement` value setters and `execCommand('insertText')` for React/ProseMirror/Lexical/Gmail compatibility; added floating 4-chip selection toolbar (`Fix · Reword · Translate · Define`), `chrome.contextMenus` actions, `role="dialog"` + `aria-modal` + roving `tabindex` keyboard tab navigation, and script-aware BCP-47 TTS.
- **Streaming, Per-Site Controls & Rate Guard (`AC-08`–`AC-10`):** Added SSE streaming (`AIWA_TASK_STREAM`) for Gemini and OpenAI-compatible providers with automatic `sendMessage` fallback; added per-site pause shield toggle and sensitive-domain default-off smart context protection; added per-tab token-bucket rate limiting (12/min, 120/hr) and live hourly usage footer.

---

# Changelog — 2.0.0

## Delivered

- Reworked injected panel and settings page into premium indigo/slate visual language with narrow-screen support, dark mode, focus states and reduced-motion handling.
- Added **Shorten**, **Expand**, **Summary**, **Draft** tabs and a format selector for drafting, while preserving Translate, Fix, Reword, Define and Coach.
- Added eleven practical rewriting tones, word/character counts, stronger action descriptions, and distinct request/loading feedback.
- Added **Nepal Bhasa (Newari)** to the translation language list (panel and settings dropdowns) with its `new-NP` BCP-47 tag for text-to-speech.
- Added **Apply to field** for selected text in standard editable fields with stale-selection checks and fallback Copy.
- Prevented old in-flight results from appearing after user edits; invalidated old cached task results after input changes.
- Used provider-aware structured output instructions and server-side normalization of model results.
- Added 45-second request timeout, input limits, HTTPS-only remote custom provider URLs and improved URL validation.
- Migrated stored API keys from `chrome.storage.sync` to device-local `chrome.storage.local`; disabled bundled-key support.
- Replaced Gemini 3 Pro preview as a default with an available stable Flash model; retained configurable model selection/fallback.
- Kept API keys out of query strings on Gemini ListModels; restricted model/key-test messages to the extension settings page.
- Removed unnecessary `web_accessible_resources` exposure for the options page; preserved original all-site content injection.
- Replaced unsafe HTML string interpolation for fetched model options with DOM creation and `textContent`.
- Renamed the action message to `AIWA_TASK` while retaining the `GEMINI_TASK` compatibility alias.
- Added regression tests and a five-product competitor analysis.

## Security notice

`config.local.js` was supplied with a live-looking key in it. That file is **excluded**. Please revoke it, issue a fresh key, and delete any old local copies. The new extension does not load `config.local.js`.

## Known limits

- Dynamic editor frameworks (e.g., custom rich-text fields) may not accept direct Apply to field, even if the panel is rendered; use Copy.
- Live AI requests require a valid user key and an available model; not tested with live provider credentials in this environment.
- All-sites content scripts / host permissions remain wide for the floating bubble and provider compatibility. More granular optional permissions are a separate future architecture change.
- Browser extension can display suggestions, but does not include robust plagiarism detection, deep citations or full document editing.
- **No icon files shipped**; this is a drop-in overlay for the existing icon directory.
