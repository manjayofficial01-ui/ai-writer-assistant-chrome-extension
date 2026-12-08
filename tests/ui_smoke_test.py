"""Run locally with python ui_smoke_test.py (requires Playwright + Chromium)."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent.parent

# The panel uses a closed shadow root; tests force it open so the harness can
# inspect the same DOM the user sees. Production behavior is unchanged.
OPEN_SHADOW = """(() => {
  const _as = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (i) {
    return _as.call(this, Object.assign({}, i, { mode: 'open' }));
  };
})()"""

MOCK = """() => {
  const data = { sourceLanguage: 'English', options: [{ text: 'Improved writing result', nuance: 'Recommended',
    explanations: ['Improved clarity'] }] };
  window.chrome = {
    storage: {
      sync: { get: (d, cb) => cb && cb(d), set: () => {}, remove: () => {} },
      local: { get: (d, cb) => cb && cb(d), set: () => {}, remove: () => {} },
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
          postMessage: () => setTimeout(() => listeners.forEach((fn) => fn({
            type: 'DONE', data, usage: { hourCount: 4, limitHour: 120 }
          })), 60)
        };
      }
    }
  };
}"""


def shadow(page, body):
    """Run JS with `r` bound to the panel shadow root."""
    return page.evaluate("""() => {
      const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
      const r = host && host.shadowRoot;
      """ + body + "\n}")


with sync_playwright() as p:
    default = os.path.expanduser(
        "~/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe"
    )
    exe = os.environ.get("CHROMIUM_PATH") or (
        "/usr/bin/chromium" if Path("/usr/bin/chromium").exists() else default
    )
    browser = p.chromium.launch(
        executable_path=exe if Path(exe).exists() else None,
        headless=True,
        args=["--no-sandbox"],
    )
    page = browser.new_page(viewport={"width": 1300, "height": 820})
    errors = []
    page.on("pageerror", lambda ex: errors.append(str(ex)))
    page.set_content(
        '<!DOCTYPE html><html><head><title>Test page</title></head><body>'
        '<textarea id="writer">Hello new world</textarea>'
        "<p>Some writing text for editing.</p></body></html>"
    )
    page.evaluate(OPEN_SHADOW)
    page.evaluate(MOCK)
    page.add_script_tag(path=str(ROOT / "content.js"))
    page.wait_for_timeout(250)

    assert page.locator('[id^="aiwa-"]').count() == 1, errors
    assert shadow(page, "return !!r;"), errors

    shadow(page, """const b = r.querySelector('.bubble');
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
      b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));""")
    page.wait_for_timeout(150)
    assert shadow(page, "return getComputedStyle(r.querySelector('.panel')).display;") == "flex"

    # Header-level views + nine writing tools.
    assert shadow(page, "return r.querySelectorAll('.head .view-tab').length;") == 2
    assert shadow(page, "return [...r.querySelectorAll('.head .view-tab')].map(n => n.dataset.view);") == ["write", "history"]
    assert shadow(page, "return r.querySelectorAll('[data-tab]').length;") == 9
    assert shadow(page, "return r.querySelectorAll('.tab').length;") == 9

    # Compact text toolbar: stats, upload icon and run icon share the Your Text line.
    assert shadow(page, "return !!r.querySelector('.entry-head .text-stats');")
    assert shadow(page, "return !!r.querySelector('.entry-head .upload-btn svg');")
    assert shadow(page, "return !!r.querySelector('.entry-head .go svg');")

    # Expand / shrink.
    before = shadow(page, "return Math.round(r.querySelector('.panel').getBoundingClientRect().width);")
    shadow(page, "r.querySelector('.expand-btn').click();")
    page.wait_for_timeout(250)
    assert shadow(page, "return r.querySelector('.panel').classList.contains('is-expanded');")
    after = shadow(page, "return Math.round(r.querySelector('.panel').getBoundingClientRect().width);")
    assert after > before, (before, after)
    shadow(page, "r.querySelector('.expand-btn').click();")
    page.wait_for_timeout(250)
    assert not shadow(page, "return r.querySelector('.panel').classList.contains('is-expanded');")

    # Edge-drag resize.
    before = shadow(page, "return Math.round(r.querySelector('.panel').getBoundingClientRect().width);")
    shadow(page, """const g = r.querySelector('.rz[data-dir=se]');
      const b = g.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 2 }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 80, clientY: y + 60, button: 0, pointerId: 2 }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 80, clientY: y + 60, button: 0, pointerId: 2 }));""")
    resized = shadow(page, "return Math.round(r.querySelector('.panel').getBoundingClientRect().width);")
    assert resized > before + 40, (before, resized)
    shadow(page, """const g = r.querySelector('.rz[data-dir=w]');
      const b = g.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 3 }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 60, clientY: y, button: 0, pointerId: 3 }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 60, clientY: y, button: 0, pointerId: 3 }));""")
    shrunk = shadow(page, "return Math.round(r.querySelector('.panel').getBoundingClientRect().width);")
    assert shrunk < resized - 30, (resized, shrunk)

    # Textarea drag resize (and manual height survives typing).
    ih = shadow(page, "return Math.round(r.querySelector('.input').getBoundingClientRect().height);")
    shadow(page, """const g = r.querySelector('.input-rz');
      const b = g.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 4 }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y + 90, button: 0, pointerId: 4 }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y + 90, button: 0, pointerId: 4 }));""")
    ih2 = shadow(page, "return Math.round(r.querySelector('.input').getBoundingClientRect().height);")
    assert ih2 > ih + 40, (ih, ih2)
    shadow(page, """const i = r.querySelector('.input');
      i.value += ' more text';
      i.dispatchEvent(new Event('input', { bubbles: true }));""")
    ih3 = shadow(page, "return Math.round(r.querySelector('.input').getBoundingClientRect().height);")
    assert ih3 >= ih2 - 2, (ih2, ih3)

    # History is its own view and holds no timestamp rows.
    shadow(page, "r.querySelector('[data-view=history]').click();")
    page.wait_for_timeout(80)
    assert shadow(page, "return !r.querySelector('[data-view-panel=history]').hidden;")
    assert shadow(page, "return !!r.querySelector('.aiwa-history .hist-list');")
    assert shadow(page, "return r.querySelectorAll('.hist-item').length;") == 0
    shadow(page, "r.querySelector('[data-view=write]').click();")

    shadow(page, "r.querySelector('[data-tab=compose]').click();")
    assert shadow(page, "return !!r.querySelector('#aiwa-format');")

    shadow(page, """const input = r.querySelector('.input');
      input.value = 'A professional thank you email';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      r.querySelector('.go').click();""")
    page.wait_for_timeout(250)
    assert shadow(page, "return r.querySelector('.txt')?.textContent;") == "Improved writing result"
    assert shadow(page, "return !!r.querySelector('.card-top .acts [data-act=replace]') && !!r.querySelector('.card-top .acts [data-act=speak]') && !!r.querySelector('.card-top .acts [data-act=copy]');")
    assert not shadow(page, "return !!r.querySelector('.card > .acts');")
    assert shadow(page, "return r.querySelector('.result-label [data-detected]').textContent.includes('Detected');")
    assert not shadow(page, "return !!r.querySelector('.results .detected');")
    assert not errors, errors
    print("PASS: randomized host, closed shadow, 2 views + 9 tools, history view, compose selector, async result, no JS errors")
    browser.close()
