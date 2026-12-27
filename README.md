# Writer Studio 2.0 — Chrome Extension

Premium interface and expanded writing tools for the **AI Writer Assistant** Manifest V3 extension. This distribution intentionally **does not include any icons**. It is an **upgrade overlay** to apply inside the extension folder you already have, preserving your own `icons/` assets.

## Screenshots

### In-Page Writing Panel & Apply to Field
![AI Writer Studio In-Page Panel](docs/screenshots/panel-ui.png)

### Settings & Provider Configuration
![AI Writer Studio Options Page](docs/screenshots/options-ui.png)

## Upgrade the extension (IMPORTANT)

1. Back up your original extension directory. You must retain its complete **`icons/`** directory. This upgrade expects the original theme assets at `icons/indigo/icon16.png`, `icon24.png`, `icon32.png`, `icon48.png`, `icon128.png` and equivalent icon sets for other themes.
2. Extract this ZIP **into the existing extension directory**, replacing `background.js`, `content.js`, `manifest.json`, `options.js`, and `options.html`. Put the included README and reports alongside them. Do **not** remove your `icons/` folder.
3. **Delete any existing `config.local.js`** from your extension directory. A previously supplied version exposed an API key; revoke that key at your provider and generate a new one. The new extension never reads bundled keys.
4. Go to `chrome://extensions`, turn on Developer mode if needed, and **Reload** the extension. Alternatively, use **Load unpacked** and select the merged extension directory (not an archive).
5. Open **Options**, select Gemini or an OpenAI-compatible endpoint, provide a **new API key** and click **Save settings**. Use **Test key** and **Fetch models**, then visit an ordinary website and click the writing bubble.

### Tools

| Tool | What it does |
|:--|:--|
| Translate | Nuanced translations and language controls |
| Fix | Correct grammar and explain changes |
| Reword | Rewrite in 11 tone options |
| Define | Contextual definitions and synonyms |
| Coach | Clarity score, strengths, and suggestions |
| Shorten | Concise drafts without losing essential details |
| Expand | Develop ideas without inventing supporting facts |
| Summary | Quick takeaways and structured summaries |
| Draft | Create an email, reply, social post, LinkedIn post, outline, or meeting note |

Use **Apply to field** on suggestion cards to replace text you previously selected in an ordinary textarea, supported input, or contenteditable field. Apply verifies the original selection or original field value before changing anything. Some rich-text/JavaScript editors may not accept direct replacement; use **Copy** instead.

## Product design

A refined violet-and-slate look, compact logo, horizontally scrollable nine-tool tab bar, adaptable panel, dark mode, keyboard-focus treatment, reduced-motion support, inline text stats, responsive settings, action feedback and stronger empty/loading states. Your icon files are not replaced. You can still select among existing icon themes in Settings.

## Model and provider behavior

- Default Gemini model: `gemini-3.8-flash` (official Gemini API stable model as checked 2026-10-24). You can override it in Options and fetch provider models. If the named model is not offered on your account, choose an available model in the dropdown.
- OpenAI-compatible providers: configure an HTTPS base URL (or HTTP **localhost** for Ollama/LM Studio), API key, and model. These integrations are *protocol-level compatibility*, not subscriptions or accounts supplied by this extension.
- Gemini key tests and requests use the API-key header, not a query parameter. Requests are capped at 45 seconds with user-friendly failures.

## Privacy and security

- Keys are saved in **`chrome.storage.local`** (device-local, not sync). Existing keys are migrated out of sync storage on load. Device-local storage is **not equivalent to encryption**: only use provider keys that are appropriate to put in a local browser extension.
- Context (page title, site and nearby selected text) is **off by default** for new installs. It can be enabled in Options or the panel. The selected text / draft brief is sent to the configured AI provider **when you trigger an action** (the bubble can auto-translate a selection when opened).
- The extension has no analytics or injected third-party scripts. Its broad host permissions support the all-sites bubble and custom AI endpoints; the user should review these permissions before installing.
- User text and page context are treated as untrusted data by the prompts. This is a mitigation, **not a guarantee** against model instruction attacks.
- For your exposed credential, **revoke/rotate it** and delete `config.local.js` wherever it is stored. This ZIP excludes the key.

## Tests

- `node --check background.js && node --check content.js && node --check options.js`
- `node tests/service_worker_test.cjs` (mock AI responses, action routing, migration, length and URL checks)
- `python tests/ui_smoke_test.py` (optional: requires Python Playwright and Chromium; set `CHROMIUM_PATH` to the binary where needed). This uses mocked extension APIs to test the injected panel, not a real paid provider.

The tests are included, but **live Gemini/OpenAI calls and full unpacked-install flows were not verified** in the sandbox. Test key, model, selected-text rewriting and Apply to field on your sites after installation.

See `COMPETITIVE_RESEARCH.md` for the five-product feature review, `CHANGELOG.md` for specific changes, and `TEST_RESULTS.md` for verification status.

## Author & License

- **Author / Developer:** Manjay Dongol
- **Country:** Nepal
- **Website:** https://github.com/manjayofficial01-ui/ai-writer-assistant-chrome-extension
- **License:** [MITNC-1.0 License](LICENSE)
