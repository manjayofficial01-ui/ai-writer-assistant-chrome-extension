# Security Policy

## Supported Versions
| Version | Supported |
|---|---|
| `2.1.x` | Yes |
| `< 2.1.0` | No — upgrade to `2.1.0`+ |

## Security Architecture
- **Isolated UI:** The floating assistant panel uses a `closed` Shadow DOM (`mode: 'closed'`) with a randomized host element ID per page load.
- **Prompt Injection Fencing:** Untrusted page selections and surrounding context are neutralized and wrapped in nonce-tagged `<data id="...">` fences with explicit system-prompt instructions.
- **Transport & Key Hygiene:** API keys are stored in device-local `chrome.storage.local` (never `chrome.storage.sync`). Remote OpenAI-compatible endpoints must use `https://` (`http://` is restricted to loopback addresses).
- **Message Channel Validation:** The background service worker validates `sender.id === chrome.runtime.id`, enforces HTTP(S) tab origins for content-script messages, and restricts `FETCH_MODELS` / `TEST_KEY` to `options.html`.

## Reporting a Vulnerability
Please report security issues privately by opening a GitHub Security Advisory on the repository or contacting the maintainer directly before public disclosure. Include steps to reproduce and affected version.
