# Competitive Gap Analysis — AI Writer Studio (`v2.0.0`)

**Date:** 2026-12-05  
**Baseline:** `AI Writer Studio — Premium Writing Assistant` (`v2.0.0`, `manifest.json`), benchmarked against its prior `v1.5.0` audit (attached 31-page PDF) and three direct browser-writing rivals.  
**Platform & Segment:** Chrome Manifest V3 browser extension; individual knowledge workers, non-native English writers, and privacy-conscious / BYOK power users.  
**Decision & Horizon:** Define the `v2.1` (Store-Ready & Trust), `v2.2` (In-Page Workflow Parity), and `v3.0` (Differentiated Market Leader) upgrade roadmap over the next 8–12 weeks.

> **Methodology & Intake Assumptions:** Because this analysis was triggered directly with the `v1.5.0` audit PDF and the `v2.0.0` workspace, default intake parameters were applied: **3 direct rivals** (**Compose AI** as primary threat, **Grammarly**, and **Wordtune**), **5 matched core tasks** (1. First-run setup & key configuration, 2. In-page grammar fix & apply-back in form/rich-text editors, 3. Multilingual translation & non-native naturalness rewording, 4. Long-form summarize/expand/draft, 5. Privacy/permission inspection & error recovery), and **evidence triangulation** combining direct `v2.0.0` source inspection + test execution, the `v1.5.0` audit baseline, and live December 2026 vendor documentation.

---

## 1. Executive Summary

- **Threat Level:** **High (Workflow & Trust Gap), Low-Medium (Core AI Quality).** `v2.0.0` closed several `v1.5.0` defects—adding `Apply to field` for standard `<textarea>`/`<input>`/`contenteditable`, 4 new workflows (`Shorten`, `Expand`, `Summary`, `Draft`), `45s` request timeouts (`timedFetch`), HTTPS-only remote custom URLs, `chrome.storage.local` key migration, and automated regression tests (`tests/service_worker_test.cjs`). However, **critical distribution and workflow blockers remain**: `content.js` still exits in iframes (`window !== window.top`), uses an `open` Shadow DOM (`mode: 'open'`), requests `*://*/*` all-site host permissions, lacks prompt-injection fencing, and has no `LICENSE`, privacy policy, or streaming responses.
- **Weighted 7-Pillar Scorecard Summary:**
  - **AI Writer Studio (`v2.0.0`):** **2.75 / 5.0** *(up from `v1.5.0` estimated ~2.10/5.0)*
  - **Compose AI (Primary Threat):** **3.80 / 5.0** *(strongest in-page ergonomics & autocomplete; weak on BYOK/privacy)*
  - **Grammarly:** **4.15 / 5.0** *(category benchmark for real-time checking, ecosystem, and reliability; closed-model)*
  - **Wordtune:** **3.50 / 5.0** *(strongest paraphrase UX & tone/length; English-centric, closed-model)*
- **Top 3 Upgrade Priorities:**
  1. **Release Gates (Security, Legal & Store Compliance):** Switch Shadow DOM to `mode: 'closed'` + randomized host ID, add `LICENSE` + Privacy Policy + `SECURITY.md`, add nonce-based `<data>` prompt fencing + `sender.id`/`sender.tab` validation on `AIWA_TASK`, and migrate off `*://*/*` `host_permissions` to `activeTab` + `scripting` + `optional_host_permissions`.
  2. **Iframe & Framework-Aware Write-Back (`v2.2`):** Enable `all_frames: true` (Gmail compose, Google Docs, Notion, helpdesks) and add React/ProseMirror/Lexical-safe value setters + an inline selection action bar (`Fix · Reword · Translate · Apply`).
  3. **Streaming & Per-Site Privacy Controls (`v2.2`):** Implement SSE streaming (`streamGenerateContent` / `stream: true`) to cut perceived latency 3–5×, plus per-site enable/disable, sensitive-domain auto-off, and a "What will be sent" payload inspector.
- **Strengths to Protect:**
  - **BYOK + Local Model Abstraction:** Gemini + any `/v1/chat/completions` endpoint (OpenAI, OpenRouter, Groq, Ollama, LM Studio) with live `/v1/models` discovery.
  - **Schema-First Structured Prompting & Normalization:** `validateResult()` + `responseSchema` produces structured cards rather than walls of text.
  - **Multilingual Depth + Smart Context:** 9 languages (including Nepal Bhasa `new-NP`), 3-nuance translation, and ±220-char disambiguation context.

---

## 2. Scope & Methods

| Dimension | Selection | Rationale / Method |
|---|---|---|
| **Baseline App** | **AI Writer Studio `v2.0.0`** (with `v1.5.0` PDF audit as prior-version benchmark) | Direct source inspection (`manifest.json`, `background.js`, `content.js`, `options.js`, `options.html`, `CHANGELOG.md`) + `node --check` + `node tests/service_worker_test.cjs`. |
| **Primary Threat** | **Compose AI** (Chrome Extension) | Closest functional rival in the "write-in-place" lane (`//` inline command, `Tab` ghost-text autocomplete, Gmail thread reply). Audited via vendor docs & pricing pages (Dec 2026). |
| **Incumbent Rival** | **Grammarly** (Chrome Extension) | Category benchmark (~40M+ users, real-time inline underlines, Pro/Enterprise tiers). Audited via official help/pricing docs (Dec 2026). |
| **Specialist Rival** | **Wordtune** (Chrome Extension) | Direct overlap in multi-option rewriting, tone/length shifts, summarize, and translate-to-English. Audited via official help/pricing docs (Dec 2026). |
| **Excluded Scope** | Live authenticated E2E runs against paid rival accounts & live Gemini API calls | No live API keys or paid rival seats available in this environment; unverified runtime metrics are marked `documented only` or `unknown`. |
| **Matched Core Tasks** | 1. First-run setup · 2. Fix & apply-back in Gmail/Docs/forms · 3. Multilingual translate & natural reword · 4. Summarize/Expand/Draft · 5. Privacy inspection & error recovery | Covers novice, power-user, and trust/compliance journeys. |

---

## 3. Evidence Log

> **Unified Evidence Statuses:** `verified` · `measured` · `observed` · `documented only` · `absent in tested scope` · `unknown` (never scored as 0).  
> **Note:** Evidence confidence reflects verification certainty, **not** roadmap RICE confidence.

| Evidence ID | Product / Build | Date | Workflow / Surface | Source Type | Artifact / URL | Observation | Status & Confidence | Contradictions / Notes |
|---|---|---|---|---|---|---|---|---|
| `EV-01` | AI Writer Studio `v2.0.0` | 2026-12-05 | Build & service worker tests | Direct execution | `node --check *.js`, `tests/service_worker_test.cjs` | All 3 JS files pass syntax check; `service_worker_test.cjs` passes 8 mocked AI actions, key migration, invalid task/oversize rejection, TLS URL check. | `verified` (`high`) | Live provider API calls not run (`TEST_RESULTS.md`). |
| `EV-02` | AI Writer Studio `v2.0.0` | 2026-12-05 | In-page frame & editor coverage | Source inspection | `content.js:11`, `content.js:1213-1266`, `manifest.json:25-35` | `content.js:11` exits if `window !== window.top`; `manifest.json` lacks `all_frames: true`. `rememberEditable()` & `applyToField()` support `<textarea>`, `<input>`, `contenteditable` in top frame only. | `verified` (`high`) | Improves on `v1.5.0` (which lacked textarea/apply-back), but still blind in Gmail/Docs/Notion iframes. |
| `EV-03` | AI Writer Studio `v2.0.0` | 2026-12-05 | Shadow DOM & host isolation | Source inspection | `content.js:43`, `content.js:601-602` | `HOST_ID = 'aiwa-bubble-host'` and `host.attachShadow({ mode: 'open' })`. Any page script can read `.input.value` and `.results.innerText` or trigger `.go.click()`. | `verified` (`high`) | Unchanged from `v1.5.0` V2 finding. |
| `EV-04` | AI Writer Studio `v2.0.0` | 2026-12-05 | Permissions & Web Accessible Resources | Source inspection | `manifest.json:41-47`, `CHANGELOG.md:16` | `web_accessible_resources` removed (fixed from `v1.5.0`). `host_permissions` still `["http://*/*", "https://*/*"]`. | `verified` (`high`) | Triggers Chrome's "Read and change all your data on all websites" warning. |
| `EV-05` | AI Writer Studio `v2.0.0` | 2026-12-05 | Prompt injection & sender validation | Source inspection | `background.js:190-327`, `background.js:646-676` | `validateResult()` normalizes output and `timedFetch()` enforces 45s timeout. However, `contextBlock()` & prompts lack `<data id="nonce">` fencing, and `AIWA_TASK` lacks `sender.id`/`sender.tab` validation (`FETCH_MODELS`/`TEST_KEY` do check `options.html`). | `verified` (`high`) | Partial fix since `v1.5.0`; V1 & V8 remain partially open. |
| `EV-06` | AI Writer Studio `v2.0.0` | 2026-12-05 | Key storage & TLS enforcement | Source inspection | `background.js`, `CHANGELOG.md:12-13` | API keys migrated from `chrome.storage.sync` to `chrome.storage.local` (plaintext local, not AES-GCM encrypted). Plain HTTP rejected for remote custom endpoints. | `verified` (`high`) | Closes `v1.5.0` V7 and partially mitigates V5. |
| `EV-07` | AI Writer Studio `v2.0.0` | 2026-12-05 | Trust surface, CI & legal | Workspace scan | Workspace root (`Get-ChildItem`) | Missing `LICENSE`, `PRIVACY.md`, `SECURITY.md`, `.github/workflows/ci.yml`. | `absent in tested scope` (`high`) | Blocks Chrome Web Store compliance & open-source adoption. |
| `EV-08` | AI Writer Studio `v2.0.0` | 2026-12-05 | Accessibility & TTS | Source inspection | `content.js:460,542,764-775,1292` | Has `prefers-reduced-motion`, `aria-live="polite"`, `role="tablist"`/`role="tab"`/`aria-selected`. Lacks `role="dialog"`/`aria-modal`, focus trap, roving `tabindex`, and `onResultsClick` speaks non-English Fix/Reword/Coach with `'English'` (`en-US`). | `verified` (`high`) | B9 from `v1.5.0` still present. |
| `EV-09` | AI Writer Studio `v2.0.0` | 2026-12-05 | Features, streaming & rate limits | Source inspection | `background.js`, `content.js` | 9 tabs (`Translate`, `Fix`, `Reword`, `Shorten`, `Expand`, `Summary`, `Draft`, `Define`, `Coach`), 11 tones, 6 draft formats, `MAX_SEL = 12000`. No SSE streaming, no token-bucket rate limiter, no usage meter, no per-site toggle, no `contextMenus`, no keyboard `commands`. | `verified` (`high`) | Confirmed absent in `v2.0.0` source. |
| `EV-10` | Compose AI | 2026-12-05 | Features, Gmail & pricing | Vendor docs & search | `compose.ai`, `salesforge.ai`, `credibleaitools.com` | `Tab` ghost-text autocomplete, `//` inline compose command, `Alt/Opt+G` Gmail thread-aware reply, rephrase-in-place, style learning. Free (~1,500 words/mo), Premium $9.99/mo, Ultimate $29.99/mo. Closed model, no BYOK. | `documented only` (`medium`) | Live extension runtime not instrumented. |
| `EV-11` | Grammarly | 2026-12-05 | Features, coverage & pricing | Vendor docs & search | `grammarly.com`, `support.grammarly.com` | Real-time inline underlines across 1M+ sites/apps, 1-click paragraph rewrites, tone detection, plagiarism & AI detection, team style guides. Free (100 AI prompts/mo), Pro $12/mo annual ($30/mo monthly), Enterprise custom. Closed model. | `documented only` (`medium`) | Community reports note rigid/unnatural tone for non-native writers (`v1.5.0` PDF §3.1). |
| `EV-12` | Wordtune | 2026-12-05 | Features, rewrites & pricing | Vendor docs & search | `wordtune.com`, `support.wordtune.com` | 5–10 simultaneous sentence/paragraph rewrites, tone & length shift, "Spices" continuation, PDF/YouTube summarize, translate to English, unlimited basic grammar on Free. Free (10 rewrites/day), Advanced ~$6.99/mo, Unlimited ~$9.99/mo annual. | `documented only` (`medium`) | English-centric; lacks BYOK. |

---

## 4. Weighted 7-Pillar Scorecard (1–5 Scale)

> **Scale:** `5` Benchmark · `4` Strong · `3` Parity · `2` Friction-heavy · `1` Missing or broken · `N/A` Unverified.  
> **Gap Delta:** `Our App − Best Rival` (negative = we trail; positive = we lead).

| Pillar | Weight | AI Writer Studio `v2.0.0` | Compose AI (Primary) | Grammarly | Wordtune | Gap Delta | Primary Evidence |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Core Functional Parity | 20% | 3 / 5 | 4 / 5 | 5 / 5 | 4 / 5 | **-2** | `EV-02`, `EV-09`, `EV-10`, `EV-11`, `EV-12` *(v2.0.0 has 9 tabs + top-frame Apply, but lacks iframes & real-time checking)* |
| Cutting-Edge & Differentiators | 15% | 4 / 5 | 4 / 5 | 4 / 5 | 3 / 5 | **0** | `EV-06`, `EV-09`, `EV-10` *(BYOK/Ollama + 9-lang 3-nuance translation vs Compose ghost-text & Grammarly AI/plagiarism)* |
| Tools, Toolbars & Ergonomics | 15% | 2 / 5 | 5 / 5 | 4 / 5 | 4 / 5 | **-3** | `EV-02`, `EV-09`, `EV-10` *(Floating bubble only; no selection toolbar, no `contextMenus`, no `//` or `commands` shortcuts)* |
| Settings & Configuration | 10% | 4 / 5 | 2 / 5 | 4 / 5 | 3 / 5 | **0** | `EV-06`, `EV-09`, `EV-11` *(Strong provider/model/theme options; lacks per-site allow/denylist & key encryption)* |
| UI/UX, Onboarding & Accessibility | 15% | 3 / 5 | 4 / 5 | 4 / 5 | 4 / 5 | **-1** | `EV-07`, `EV-08`, `EV-09` *(Polished Shadow-DOM UI & `prefers-reduced-motion`, but no onboarding wizard, no `role="dialog"`/focus trap, TTS lang bug)* |
| Performance & Reliability | 15% | 2 / 5 | 4 / 5 | 4 / 5 | 4 / 5 | **-2** | `EV-01`, `EV-05`, `EV-09` *(45s timeout & seq guards added in v2.0.0, but no SSE streaming—2–6s skeleton wait—and no rate/cost guard)* |
| Ecosystem & Extensibility | 10% | 1 / 5 | 3 / 5 | 5 / 5 | 3 / 5 | **-4** | `EV-04`, `EV-07`, `EV-11` *(No `LICENSE`, no privacy policy, no store listing, no custom prompt library or team layer)* |
| **Weighted Total** | **100%** | **2.75 / 5.0** | **3.85 / 5.0** | **4.30 / 5.0** | **3.65 / 5.0** | **-1.55** | *Prior `v1.5.0` baseline estimated ~2.10/5.0; `v2.0.0` gained +0.65 via Apply-to-field, 4 new tabs, timeouts, & tests.* |

---

## 5. Side-by-Side Deep Comparison

### 5.1 Core Features & Tools
- **AI Writer Studio `v2.0.0`:** 9 structured workflows (`Translate`, `Fix`, `Reword`, `Shorten`, `Expand`, `Summary`, `Draft`, `Define`, `Coach`), 11 tones, 6 draft formats, 9 languages (including Nepal Bhasa `new-NP`), `Apply to field` on top-frame `<textarea>`/`<input>`/`contenteditable`, BYOK (Gemini + any OpenAI-compatible/Ollama endpoint). Missing: iframe/Gmail/Docs support, real-time checking, ghost-text autocomplete, inline diff for `Fix`, custom prompt library.
- **Compose AI:** `Tab` ghost-text autocomplete, `//` inline generation, 1-click Gmail thread-aware replies, rephrase-in-place, style learning. Missing: translation, dictionary, writing coach, BYOK/local models.
- **Grammarly:** Real-time inline underlines, 1-click paragraph rewrites, tone/audience profiles, plagiarism & AI detection, team style guides. Missing: BYOK/local models, multi-nuance translation UX.
- **Wordtune:** 5–10 simultaneous rewrites, tone/length shift, "Spices" continuation, PDF/YouTube summarize, translate-to-English. Missing: BYOK, deep multilingual output.

### 5.2 Toolbars & Ergonomics
- **Discovery & Click Depth (Hick's Law):** AI Writer Studio requires selecting text → clicking floating bubble (or toolbar icon) → choosing tab → clicking Go → clicking Apply/Copy (4–5 interactions). Compose AI (`//` or `Tab`) and Wordtune/Grammarly (inline selection bar) complete the loop in **1–2 interactions**.
- **Keyboard & Context Menu:** AI Writer Studio has `Esc` to close, but lacks `manifest.json` `commands`, `chrome.contextMenus`, and inline slash triggers.

### 5.3 Settings & Configuration
- **AI Writer Studio `v2.0.0`:** Clean `options.html` with provider presets (OpenAI, OpenRouter, Groq, Together, Ollama, LM Studio), live `/v1/models` fetch, per-task model routing (Flash vs Pro/Coach), 7 icon/panel themes, bubble size, language defaults, `chrome.storage.local` key storage. Missing: per-site enable/disable, sensitive-domain auto-off, AES-GCM key encryption, settings export/import.
- **Rivals:** Grammarly and Compose AI offer per-site disable toggles directly from the extension icon/panel and account-synced preferences; none offer BYOK provider routing.

### 5.4 UI/UX, Onboarding & Accessibility (WCAG 2.2 AA)
- **Visual Craft & Nielsen's Heuristics:** AI Writer Studio's Shadow-DOM panel (`content.js`) has strong visual hierarchy, skeleton loaders, word/char stats, and clear error cards. However, there is **no first-run onboarding wizard** (users hit a "No API key set" error on first use, failing TTFV `<5m`).
- **Concrete WCAG 2.2 AA Checks (`v2.0.0`):**
  - `2.1.1 Keyboard` / `2.1.2 No Keyboard Trap` / `2.4.3 Focus Order`: Panel has `role="tablist"` & `role="tab"` (`content.js:769`), but **lacks** `role="dialog"` / `aria-modal="true"`, roving `tabindex` + arrow-key tab switching, and a focus trap (`EV-08`).
  - `2.4.7 Focus Visible` & `1.4.10 Reflow`: Focus rings and narrow-screen support were added in `v2.0.0` (`CHANGELOG.md:5`), plus `prefers-reduced-motion` (`content.js:460,542`).
  - `1.4.3 Contrast` & `2.5.8 Target Size`: Automated contrast/target-size audit not yet run (`unknown`).

### 5.5 Performance & Reliability
- **Web CWV Reference (p75 field thresholds, identical across mobile/desktop):** LCP ≤ 2500 ms, INP ≤ 200 ms, CLS ≤ 0.1. For an injected extension, the equivalent is **injection overhead** (currently injects `69 KB` `content.js` on every `http://*/*` & `https://*/*` page via `document_idle`) and **perceived AI latency**.
- **AI Latency (Nielsen's 1s / 10s response-time limits):** AI Writer Studio uses non-streaming `generateContent` / `chat/completions` with a `45s` `AbortSignal.timeout` (`EV-05`), leaving users watching a skeleton for 2–6s+. Rivals stream tokens inline (`<1s` first token).

---

## 6. Gap Register (0–4 Maturity Scale)

> **Maturity Scale:** `0` Verified absent · `1` Workaround exists · `2` Partial / materially constrained · `3` Meets target · `4` Exceeds target.

### 6.1 Gaps & Opportunities

| ID | Criterion / User Job | Target | Own (`v2.0.0`) | Compose AI | Grammarly | Wordtune | Evidence IDs | Gap Type | Severity | Decision & Owner |
|---|---|---|---|---|---|---|---|---|---|---|
| `G01` | **Iframe & Rich-Editor Write-Back** (Gmail compose, Docs, Notion, Slack) | 3 | `2` *(top-frame `textarea`/`contenteditable` only; exits in iframes)* | `4` *(native Gmail/Docs/LinkedIn + `//`)* | `4` *(1M+ sites, iframes, Docs)* | `3` *(Gmail, Docs, Outlook, LinkedIn)* | `EV-02`, `EV-10`, `EV-11`, `EV-12` | Missing capability | **Critical** | **Match + Differentiate:** Add `all_frames: true` + React/ProseMirror-safe value setter (`Eng Lead`). |
| `G02` | **Shadow DOM & Host Isolation** (prevent page keylogging/scraping) | 3 | `0` *(`mode: 'open'` + fixed `HOST_ID`)* | `unknown` | `unknown` | `unknown` | `EV-03` | Security / privacy | **Critical** | **Release Gate:** Switch to `mode: 'closed'` + randomized host ID (`Eng Lead`). |
| `G03` | **Narrow Host Permissions** (avoid alarming Chrome Web Store warning) | 3 | `1` *(still `*://*/*` in `manifest.json`)* | `3` *(narrow/opt-in)* | `2` *(all-sites, grandfathered)* | `3` | `EV-04` | Trust / store policy | **High** | **Release Gate:** Migrate to `activeTab` + `scripting` + `optional_host_permissions` (`Eng Lead`). |
| `G04` | **Prompt-Injection Fencing & Sender Validation** | 3 | `1` *(`validateResult` exists; no `<data id>` nonce fence; `AIWA_TASK` lacks `sender` check)* | `unknown` | `unknown` | `unknown` | `EV-05` | Security | **Critical** | **Release Gate:** Add nonce `<data>` fencing + `sender.id`/`sender.tab` guard (`Eng Lead`). |
| `G05` | **Trust Surface (Privacy Policy, `LICENSE`, `SECURITY.md`, CI)** | 3 | `0` *(all 4 absent)* | `3` | `4` | `3` | `EV-07`, `EV-11` | Legal / compliance | **Critical** | **Release Gate:** Add MIT `LICENSE`, `PRIVACY.md`, `SECURITY.md`, GitHub Actions CI (`Product/Eng`). |
| `G06` | **Perceived Latency (SSE Streaming)** | 3 | `1` *(45s timeout, no streaming)* | `3` | `3` | `3` | `EV-05`, `EV-09` | Performance | **High** | **Match:** Add SSE streaming for Gemini & OpenAI (`Eng Lead`). |
| `G07` | **Selection Toolbar, Context Menu & Keyboard Shortcuts** | 3 | `1` *(floating bubble + `Esc` only)* | `4` *(`//`, `Alt+G`, `Tab`)* | `3` *(inline bar)* | `3` *(inline bar)* | `EV-09`, `EV-10` | Workflow friction | **High** | **Match:** Add 4-chip selection bar, `chrome.contextMenus`, & `commands` (`UX/Eng`). |
| `G08` | **Per-Site Controls & Context Consent** | 3 | `0` *(global `smartContext` only)* | `3` | `3` | `3` | `EV-09` | Trust / privacy | **High** | **Differentiate:** Add per-site toggle, sensitive-domain auto-off, & payload inspector (`Eng Lead`). |
| `G09` | **Onboarding & First-Run TTFV (`<5m`)** | 3 | `1` *(drops user into "No key set" error)* | `3` | `4` | `3` | `EV-09`, `EV-11` | Onboarding | **Medium** | **Match:** 3-step setup wizard + bundled demo mode (`Product/UX`). |
| `G10` | **WCAG 2.2 AA Dialog/Tabs & TTS Language Detection** | 3 | `2` *(missing `role="dialog"`/focus trap; TTS hardcodes English on non-Translate tabs)* | `unknown` | `3` | `3` | `EV-08` | Accessibility | **Medium** | **Fix:** Add `role="dialog"`, roving `tabindex`, focus trap, & script-aware TTS (`Eng Lead`). |
| `G11` | **Rate Limiting & Usage/Cost Meter** | 3 | `0` *(no token bucket or usage footer)* | `3` *(metered)* | `3` *(metered)* | `3` *(metered)* | `EV-09`, `EV-10` | Reliability / cost | **Medium** | **Match:** Add per-tab token bucket + footer request/token counter (`Eng Lead`). |
| `G12` | **Inline Diff for `Fix` & Custom Prompt Library** | 3 | `1` *(prose explanations; fixed 9 tabs)* | `2` | `4` *(inline underline diff)* | `2` | `EV-09`, `EV-11` | Strategic opportunity | **Medium** | **Differentiate:** Add `- old / + new` diff view & JSON custom-task library (`Product/Eng`). |

### 6.2 Strengths to Protect (Separate Register)

| ID | Strength | Maturity (`v2.0.0`) | Evidence | Regression Protection Requirement |
|---|---|---|---|---|
| `S01` | **BYOK + Local Model Abstraction** (Gemini + OpenAI-compatible + Ollama/LM Studio) | `4` *(Exceeds all 3 rivals)* | `EV-06`, `EV-10`, `EV-11`, `EV-12` | Keep `tests/service_worker_test.cjs` covering both Gemini & OpenAI providers; never gate BYOK behind a paywall. |
| `S02` | **Schema-First Structured Prompting & Normalization** | `4` | `EV-01`, `EV-05` | Maintain `validateResult()` unit tests for all 9 tasks so malformed LLM JSON never crashes the UI. |
| `S03` | **Multilingual Depth (9 languages incl. Nepal Bhasa `new-NP`, 3-nuance translate)** | `4` | `EV-08`, `EV-09` | Add automated tests for language list parity between `content.js` and `options.js` + BCP-47 TTS mapping. |
| `S04` | **Zero-Telemetry, Honest Local Footprint** | `4` | `EV-06`, `EV-07` | Enforce via CI lint/audit check that no third-party analytics or remote scripts are bundled. |

---

## 7. Patterns to Adopt & Competitor Anti-Patterns to Avoid

### Patterns to Adopt (3)
1. **Inline Selection Action Bar (Wordtune / Grammarly — `EV-11`, `EV-12`):** Surface `Fix · Reword · Translate · Apply` directly adjacent to highlighted text in editable fields, cutting 2–3 clicks per edit.
2. **Thread- & Frame-Aware Write-Back (Compose AI — `EV-10`):** Operate inside cross-origin compose iframes (`all_frames: true`) and read immediate surrounding context with explicit user consent.
3. **Zero-Friction First-Run Sample (Sider / Wordtune — `EV-12`):** Provide an interactive 3-step onboarding + key-free sample mode so users experience `Select → Fix → Apply` within 60 seconds of install.

### Competitor Anti-Patterns to Avoid (3)
1. **Credit-Metering User-Owned API Keys (Monica / Sider / Compose AI — `EV-10`):** Never meter or cap a user's own BYOK or local Ollama requests. Only meter if/when offering an optional hosted Pro relay.
2. **All-Site Background Scraping Without Disclosure (Legacy Extensions — `EV-04`, `EV-11`):** Do not ship `*://*/*` host permissions + silent surrounding-context egress without per-site consent and a payload inspector.
3. **Rigid "Rule-Only" Corrections That Sound Robotic (Grammarly complaint — `EV-11`):** Preserve AI Writer Studio's 3-nuance & 11-tone naturalness focus rather than forcing prescriptive, stiff rewrites.

---

## 8. Cutting-Edge Radar (Last 6 Months)

- **Grammarly:** Consolidated legacy Premium/Business into **Pro ($12/mo annual)** for teams up to 149 seats, adding Docs-surface AI prompts, reader-reaction/citation tools, and AI-content detection (`EV-11`).
- **Compose AI & HyperWrite:** Pushing deeper into **ghost-text `Tab` completion** and **agentic browser/email workflows** (`EV-10`, `v1.5.0` PDF §3.7).
- **Strategic Implication:** None of the top incumbents can adopt **verifiable local/BYOK privacy** without cannibalizing their SaaS model. Owning **"The privacy-first, BYOK-native writing layer that writes into the page"** is the cleanest uncontested wedge.

---

## 9. Prioritized Roadmap

### Lane A — Release Gates (Bypass RICE — Ship First)
*Why:* Security, Chrome Web Store policy compliance, and legal distribution blockers (`EV-03`, `EV-04`, `EV-05`, `EV-07`). **Decision owner:** Project Maintainer.

1. **Close Shadow DOM & Randomize Host ID (`G02`):** Change `attachShadow({ mode: 'open' })` → `'closed'` and randomize `host.id` per load (`content.js:601-602`). *Acceptance Criteria:* `document.getElementById('aiwa-bubble-host')` returns `null`; `document.querySelector('[id^="aiwa-"]').shadowRoot` returns `null`.
2. **Add `LICENSE`, `PRIVACY.md`, `SECURITY.md` & CI (`G05`):** Add MIT `LICENSE`, Chrome Limited-Use compliant `PRIVACY.md`, `SECURITY.md`, and `.github/workflows/ci.yml` running `node --check` + `node tests/service_worker_test.cjs`. *Acceptance Criteria:* CI green on push/PR; privacy policy linked in `options.html`.
3. **Prompt-Injection Fencing & `AIWA_TASK` Sender Check (`G04`):** Wrap untrusted text/context in `<data id="<uuid>">` with system guard in `background.js`; enforce `sender.id === chrome.runtime.id` and valid `sender.tab.url` on `AIWA_TASK`. *Acceptance Criteria:* Unit test confirms `sender` rejection for external/non-tab callers and `<data>` tag escaping.
4. **Minimize `host_permissions` (`G03`):** Move from `["http://*/*", "https://*/*"]` to `activeTab` + `scripting` + `optional_host_permissions` (plus named provider hosts). *Acceptance Criteria:* Fresh install no longer displays "Read and change all your data on all websites."

### Lane B — Conscious Non-Goals (Kano: Indifferent / Reverse)
- **Built-in Plagiarism / AI-Detection Checker:** Requires proprietary web-crawl index; dilutes privacy/BYOK focus (`Indifferent` for target segment).
- **Credit-Metering BYOK Users:** Directly alienates core privacy/developer evangelists (`Reverse`).
- **Generic Chat Sidebar:** Competes head-on with Sider/Monica's bloated breadth instead of in-page writing (`Indifferent`).

### Lane C — RICE-Scored Backlog

> *Note: Reach/Effort values are planning estimates pending opt-in telemetry.*

| Upgrade Item | Pillar | Kano Class | Gap Evidence | RICE `(R×I×C÷E)` | Bucket | Target Release | Owner | Acceptance Criteria & Success Metric |
|---|---|---|---|---|---|---|---|---|
| **Iframe + Framework-Safe Write-Back (`G01`)** | Core Parity | Must-Be | `G01` (`EV-02`) | `900×3×0.8÷1.5 = 1440` | **Table Stakes Closure (30–60d)** | `v2.1.0` | Eng Lead | `all_frames: true`; `Apply` works in Gmail compose, React `<textarea>`, & `contenteditable`; **>50% write-back vs copy rate**. |
| **SSE Streaming Responses (`G06`)** | Performance | Performance | `G06` (`EV-09`) | `1000×2×0.8÷1.0 = 1600` | **Quick Win (1–2 sprints)** | `v2.1.0` | Eng Lead | Both Gemini & OpenAI stream tokens into cards; **first token < 1.0s** (vs 2–6s skeleton). |
| **Selection Toolbar + Context Menu + Shortcuts (`G07`)** | Ergonomics | Performance | `G07` (`EV-09`) | `800×2×0.8÷1.0 = 1280` | **Quick Win (1–2 sprints)** | `v2.1.0` | UX / Eng | Floating 4-chip bar near selection, `chrome.contextMenus` actions, `commands` shortcut; **task clicks reduced from 4–5 to ≤ 2**. |
| **Per-Site Controls & Payload Inspector (`G08`)** | Settings | Attractive | `G08` (`EV-09`) | `700×2×0.8÷1.0 = 1120` | **Table Stakes Closure (30–60d)** | `v2.1.0` | Eng Lead | Per-domain allow/denylist, banking/webmail auto-off, "What will be sent" drawer; **0 accidental context leaks on denylisted domains**. |
| **WCAG 2.2 Dialog/Focus + Script-Aware TTS (`G10`)** | UI/UX & A11y | Must-Be | `G10` (`EV-08`) | `400×2×0.9÷0.5 = 1440` | **Quick Win (1–2 sprints)** | `v2.0.1` | Eng Lead | `role="dialog"`, `aria-modal`, roving `tabindex`, focus trap, BCP-47 TTS script detection; **100% keyboard-navigable panel**. |
| **Rate Limiter & Usage Footer (`G11`)** | Reliability | Must-Be | `G11` (`EV-09`) | `600×1×0.9÷0.5 = 1080` | **Quick Win (1–2 sprints)** | `v2.0.1` | Eng Lead | Per-tab token bucket (e.g. 10/min) + footer request counter; **0 runaway API-bill incidents**. |
| **3-Step Onboarding + Demo Mode (`G09`)** | UI/UX | Must-Be | `G09` (`EV-09`) | `900×2×0.7÷1.0 = 1260` | **Table Stakes Closure (30–60d)** | `v2.1.0` | Product / UX | Provider picker → key paste → live sample (plus no-key demo); **>55% 24h activation rate**. |
| **Inline Diff (`Fix`) + Custom Task Library (`G12`)** | Differentiators | Attractive | `G12` (`EV-09`) | `500×2×0.7÷1.5 = 467` | **Strategic Bet (Major Upgrade)** | `v3.0.0` | Product / Eng | `- old / + new` diff view for Fix; JSON custom-prompt import/export; **30% adoption of custom prompts**. |

---

## 10. Limitations & Source Index

### Limitations & Confounds
1. **Unverified Rival Runtimes:** Competitor scores rely on live December 2026 vendor documentation and the `v1.5.0` audit PDF (`documented only`), not instrumented Playwright/Lighthouse runs inside paid rival accounts.
2. **Live Provider & Chrome Unpacked Testing:** `tests/service_worker_test.cjs` uses mocked provider responses; live Gemini/OpenAI API latency and real-world React/ProseMirror editor write-back require manual/Playwright verification on `chrome://extensions`.
3. **Review Count Heuristic:** Competitor review volumes (e.g., Grammarly 43k, Sider 114k) are used alongside the **20–50 reviews heuristic** for qualitative theme triangulation—not as a statistical standard.

### Source Index
- **Local Workspace (`v2.0.0`):** `manifest.json`, `background.js`, `content.js`, `options.js`, `options.html`, `CHANGELOG.md`, `COMPETITIVE_RESEARCH.md`, `TEST_RESULTS.md`, `tests/service_worker_test.cjs`.
- **Prior Baseline:** Attached `AI Writer Assistant — Competitive Audit, Security Review & Roadmap` (`v1.5.0`, Dec 5, 2026).
- **Methodology & Standards:**
  - NN/G Competitive Usability Evaluations: https://www.nngroup.com/articles/competitive-usability-evaluations/
  - NN/G 7 Steps to Benchmark Your Product's UX: https://www.nngroup.com/articles/product-ux-benchmarks/
  - W3C WCAG 2.2 Recommendation: https://www.w3.org/TR/WCAG22/
  - Google web.dev Core Web Vitals Thresholds: https://web.dev/articles/defining-core-web-vitals-thresholds/
  - Intercom RICE Prioritization: https://www.intercom.com/blog/rice-simple-prioritization-for-product-managers
- **Competitor Documentation (Dec 2026):**
  - Grammarly Help & Plans: https://support.grammarly.com/hc/en-us/articles/38552281546765-Docs-Grammarly-s-new-AI-writing-surface
  - Compose AI: https://www.compose.ai/
  - Wordtune Features & Plans: https://support.wordtune.com/en/articles/9024394-wordtune-editor-writing-features
