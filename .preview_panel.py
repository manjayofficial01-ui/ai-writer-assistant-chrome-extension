"""Preview harness: renders the injected panel in a real Chromium for visual review.

Usage: python .preview_panel.py
Writes docs/screenshots/panel-*.png
"""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent
OUT = ROOT / "docs" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)

HISTORY = [
    {"id": "a1", "task": "grammar", "label": "Fix", "at": 1,
     "source": "Hi team, I wanted to quickly follow up on our Q4 launch timeline. We have fixed the security issues and the extension now work inside email editors too.",
     "output": "Hi team, I wanted to quickly follow up on our Q4 launch timeline. We have resolved the security issues, and the extension now works inside email editors as well."},
    {"id": "a2", "task": "translate", "label": "Translate", "at": 2,
     "source": "The deployment window closes at 10:30 on Friday.",
     "output": "परिनियोजन समयावधि शुक्रबार १०:३० बजे बन्द हुन्छ।"},
    {"id": "a3", "task": "summarize", "label": "Summary", "at": 3,
     "source": "Long quarterly report covering revenue, hiring, infrastructure spend and the roadmap review.",
     "output": "Revenue grew 14% quarter over quarter while infrastructure spend stayed flat; hiring slowed and the roadmap review moved to next month."},
    {"id": "a4", "task": "reword", "label": "Reword", "at": 4,
     "source": "Please send the numbers when you get a chance.",
     "output": "Could you share the figures as soon as your schedule allows?"},
]

MOCK = """
() => {
  // Preview only: open the shadow root so the harness can drive the panel.
  const _as = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) { return _as.call(this, Object.assign({}, init, { mode: 'open' })); };
  const local = { aiwaHistoryV1: %s, bubblePos: { x: 1180, y: 120 } };
  const data = {
    sourceLanguage: 'English',
    options: [
      { text: 'Hi team, I wanted to quickly follow up on our Q4 launch timeline. We have resolved the security issues, and the extension now works inside email editors as well. Please let me know if you have any feedback before we ship tomorrow.',
        nuance: 'Standard/Natural — polite imperative, commonly used in app interfaces',
        explanations: ['Corrected subject-verb agreement ("extension now works").', 'Replaced uncountable "feedbacks" with "feedback" and split the comma splice.'] },
      { text: 'Quick follow-up on the Q4 launch timeline: the security issues are resolved and the extension now works inside email editors. Please share any feedback before tomorrow\\u2019s release.',
        nuance: 'Concise' },
      { text: 'Hi team \\u2014 following up on the Q4 launch timeline. The security issues are fixed and the extension now works in email editors too. Any feedback before we ship tomorrow is welcome.',
        nuance: 'Warm' }
    ]
  };
  window.chrome = {
    storage: {
      sync: { get: (d, cb) => cb && cb(Object.assign({}, d)), set: () => {}, remove: () => {} },
      local: {
        get: (d, cb) => cb && cb(Object.assign({}, d, local)),
        set: (o, cb) => { Object.assign(local, o); cb && cb(); },
        remove: () => {}
      },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: async () => ({ ok: true, data }),
      connect: () => {
        const listeners = [];
        return {
          onMessage: { addListener: (fn) => listeners.push(fn) },
          onDisconnect: { addListener: () => {} },
          disconnect: () => {},
          postMessage: () => setTimeout(() => listeners.forEach((fn) => fn({ type: 'DONE', data, usage: { hourCount: 4, limitHour: 120 } })), 60)
        };
      }
    }
  };
}
""" % json.dumps(HISTORY)

PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>Preview</title>
<style>body{margin:0;font-family:system-ui;background:#EEF1F7;color:#1c2333}
.wrap{max-width:760px;margin:70px auto;padding:0 24px}
.card{background:#fff;border-radius:14px;padding:22px 24px;box-shadow:0 2px 10px rgba(20,30,60,.06)}
h1{font-size:20px;margin:0 0 12px}p{font-size:14px;line-height:1.6;color:#4a5670}</style></head>
<body><div class="wrap"><div class="card"><h1>Quarterly launch note</h1>
<p>Hi team, I wanted to quickly follow up on our Q4 launch timeline. We have fixed the security issues and the extension now work inside email editors too, let me know if you have any feedbacks before we ship tomorrow.</p>
</div></div></body></html>"""


def open_panel(page, tab="grammar"):
    page.evaluate("""() => {
      const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
      const bubble = host.shadowRoot ? host.shadowRoot.querySelector('.bubble') : null;
      const b = bubble || window.__bubble;
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
      b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
    }""")
    page.wait_for_timeout(200)
    if tab != "translate":
        page.evaluate("""(t) => {
      const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
      host.shadowRoot.querySelector('[data-tab=' + t + ']').click();
    }""", tab)
        page.wait_for_timeout(120)


with sync_playwright() as p:
    exe = os.path.expanduser("~/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe")
    browser = p.chromium.launch(headless=True, executable_path=exe if Path(exe).exists() else None)
    for scheme in ("light", "dark"):
        ctx = browser.new_context(viewport={"width": 1300, "height": 900}, color_scheme=scheme, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda ex: errors.append(str(ex)))
        page.set_content(PAGE)
        page.evaluate(MOCK)
        page.add_script_tag(path=str(ROOT / "content.js"))
        page.wait_for_timeout(300)
        open_panel(page, "grammar")
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          const r = host.shadowRoot;
          const input = r.querySelector('.input');
          input.value = 'Hi team, I wanted to quickly follow up on our Q4 launch timeline. We have fixed the security issues and the extension now work inside email editors too, let me know if you have any feedbacks before we ship tomorrow.';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          r.querySelector('.go').click();
        }""")
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / f"panel-write-{scheme}.png"))
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          host.shadowRoot.querySelector('[data-tab=translate]').click();
        }""")
        page.wait_for_timeout(150)
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          host.shadowRoot.querySelector('.go').click();
        }""")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"panel-translate-{scheme}.png"))
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          host.shadowRoot.querySelector('[data-tab=grammar]').click();
        }""")
        page.wait_for_timeout(150)
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          host.shadowRoot.querySelector('.expand-btn').click();
        }""")
        page.wait_for_timeout(350)
        page.screenshot(path=str(OUT / f"panel-write-expanded-{scheme}.png"))
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          host.shadowRoot.querySelector('.expand-btn').click();
        }""")
        page.wait_for_timeout(350)
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          const r = host.shadowRoot;
          const g = r.querySelector('.rz[data-dir=se]');
          const b = g.getBoundingClientRect();
          const x = b.left + b.width / 2, y = b.top + b.height / 2;
          g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 2 }));
          document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 120, clientY: y + 90, button: 0, pointerId: 2 }));
          document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 120, clientY: y + 90, button: 0, pointerId: 2 }));
        }""")
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / f"panel-write-resized-{scheme}.png"))
        for _ in range(2):
            page.evaluate("""() => {
              const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
              host.shadowRoot.querySelector('.expand-btn').click();
            }""")
            page.wait_for_timeout(200)
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          host.shadowRoot.querySelector('[data-view=history]').click();
        }""")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"panel-history-{scheme}.png"))
        ctx.close()
        print(scheme, "errors:", errors)
    browser.close()
print("done")
