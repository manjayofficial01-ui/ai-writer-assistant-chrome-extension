# Verification notes

Checked on **24 October 2026** with Node.js 22 and sandbox Chromium via Playwright using stubs.

| Check | Status |
|:--|:--|
| Parse/compile `background.js`, `content.js`, `options.js` | PASS (`node --check`) |
| Background worker: new writing workflows and structured mock responses | PASS (mocked provider) |
| Background worker: sync-to-local key migration and old sync key removal | PASS |
| Background worker: invalid action and oversize input rejection | PASS |
| Background worker: reject plain-HTTP remote custom API endpoint | PASS |
| In-page bubble injection with fake Chrome storage and message APIs | PASS |
| Open panel, render nine tabs, choose draft mode, render mock suggestion | PASS |
| Live provider call with a real key | NOT RUN |
| Actual Chrome `Load unpacked` installation and real-world editor compatibility | NOT VERIFIED |
| User-owned icon assets | NOT INCLUDED OR TESTED (per request) |

### To re-run

```sh
node --check background.js
node --check content.js
node --check options.js
node tests/service_worker_test.cjs
python tests/ui_smoke_test.py
```

`ui_smoke_test.py` requires `playwright` and a local Chromium executable. You can set `CHROMIUM_PATH` to another browser path.
