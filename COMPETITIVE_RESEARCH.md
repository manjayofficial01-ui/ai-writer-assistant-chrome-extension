# Competitive research — AI writing extensions

**Review date:** 24 October 2026. Based on publicly accessible vendor documentation at research time. These are **five prominent products**, not a measured revenue/market-share ranking. Their subscription pricing and product behavior may change; descriptions below refer to documented capabilities, not independent hands-on performance tests.

| Competitor | Documented strengths | Relevant feature integrated here | Deliberately NOT claimed |
|:--|:--|:--|:--|
| **Grammarly** | Grammar and clarity suggestions, tone/rewriting; its Docs tools describe reader reactions, humanizing and citation research. [Grammarly Help](https://support.grammarly.com/hc/en-us/articles/38552281546765-Docs-Grammarly-s-new-AI-writing-surface) | Grammar explanations, tone-based rewriting, writing coach | Reader-reaction prediction, citation verification and AI detection (not built) |
| **QuillBot** | Paraphrasing, grammar, translation and generative drafting. [QuillBot Help](https://help.quillbot.com/hc/en-us/articles/39336392733591-What-features-are-included-in-Quillbot-for-iOS) | Existing translator/grammar plus stronger rewording and drafting formats | Dedicated AI-detection or originality checks (not built) |
| **Wordtune** | Contextual rewriting, smart synonyms, writing continuation and expansion. [Wordtune Help](https://support.wordtune.com/en/articles/9024394-wordtune-editor-writing-features) | Shorten, expand, reword, context-aware definitions | Autocomplete-as-you-type and semantic inline synonym menu (not built) |
| **DeepL Write** | Style/tone alternatives and a browser-editor workflow with replace-in-field. [DeepL browser extension help](https://support.deepl.com/hc/en-us/articles/18708812846748-Improve-text-with-the-browser-extensions), [DeepL customization](https://support.deepl.com/hc/en-us/articles/9710730337820-Customize-your-text-with-DeepL-Write) | Expanded tone options, Apply to field action, existing translations | DeepL translation models, terminology lock/glossary, exact editor integrations (not built) |
| **ProWritingAid** | Grammar, rewriting and extensive style/readability analysis including reports. [ProWritingAid product features](https://prowritingaid.com/features) | Writing Coach with clarity/tone, focused strengths and next steps | Its 25+ deep reports, fiction chapter and character analysis (not built) |

## Product positioning and differentiation

**Writer Studio's differentiator:** a compact, user-owned multi-provider writing workspace that makes original webpage selections immediately actionable, rather than requiring a new writing document or paid software account. The project keeps the existing Gemini/OpenAI-compatible architecture, adds 4 workflows (Shorten, Expand, Summary, Draft), expands tones, and applies results back to supported editable fields only after an explicit click.

**Near-term differentiators worth considering, not shipped in this ZIP:** (1) optional glossary / "never change these words" list, (2) preview of changes as a diff, (3) non-cloud local-only rules for obvious typo detection, (4) in-editor shortcut menu for selected words, (5) per-site enable/disable and permission minimization, (6) explicit save-and-restore draft history with user consent, (7) automated accessibility tests and browser-store compliance audit.

## Research caveat

This upgrade **does not integrate competitor proprietary APIs** or copy competitor source code. It implements comparable *workflow concepts* using the user's configured AI provider and independent custom code. It is a focused modernization, not a full replacement for enterprise features or a verified side-by-side benchmark.
