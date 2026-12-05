# Privacy Policy — AI Writer Studio

**Effective Date:** December 5, 2026

AI Writer Studio is a **bring-your-own-key (BYOK)** browser extension. We do not operate a backend server, collect analytics, or sell or share user data.

## 1. Data Processed
- **Text you explicitly submit:** Selected or typed text in the extension panel is sent directly from your browser's extension service worker to the AI provider endpoint you configure (e.g., Google Gemini, OpenAI, OpenRouter, Groq, Together, or a local Ollama / LM Studio instance).
- **Optional Smart Page Context:** When enabled by you (and never on sensitive-default-off domains such as banking, government, health, or webmail portals unless explicitly allowed), the extension may include the page title, hostname, `<html lang>`, and up to ±220 characters around your selection for disambiguation.
- **API Keys & Settings:** API keys are stored locally on your device using `chrome.storage.local` and are never transmitted to any party other than your chosen AI provider over HTTPS (or `http://localhost` / `127.0.0.1` for local models).

## 2. Chrome Web Store Limited Use Disclosure
The use of information received from Google APIs and browser tabs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements:
- Data is used solely to provide user-initiated writing assistance features (grammar, rewording, translation, summarization, drafting, and definitions).
- Data is never used for advertising, profiling, or model training by the extension author.
- No telemetry, tracking pixels, or third-party analytics SDKs are included.

## 3. User Controls
- Toggle **Smart Context** per site or globally from the panel header or Options page.
- Disable the extension on any domain via the per-site shield control.
- Clear stored API keys and preferences at any time from the Options page or by removing the extension.
