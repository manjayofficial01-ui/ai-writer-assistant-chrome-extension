"""Contrast + target-size audit for the panel and settings page.

Usage: python .audit_contrast.py
Reports text pairs below WCAG 2.2 AA (4.5:1 normal / 3:1 large) and pointer
targets below 24x24 CSS px.
"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent

AUDIT = r"""
() => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1
  });
  const bgOf = (el) => {
    let node = el, acc = null;
    while (node && node.nodeType === 1) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a > 0) {
        acc = acc ? over(acc, c) : c;
        if (c.a >= 0.999) break;
      }
      node = node.parentElement || (node.getRootNode && node.getRootNode().host);
    }
    return acc || { r: 255, g: 255, b: 255, a: 1 };
  };
  const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const out = { text: [], smallTargets: [] };
  const seen = new Set();
  const walk = (root) => {
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.closest('[hidden]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own) {
        const fg = parse(cs.color);
        if (fg) {
          const bg = bgOf(el);
          const size = parseFloat(cs.fontSize);
          const weight = parseInt(cs.fontWeight, 10) || 400;
          const large = size >= 24 || (size >= 18.66 && weight >= 700);
          const need = large ? 3 : 4.5;
          const r = ratio(over(fg, bg), bg);
          const key = `${cs.color}|${el.className}|${size}`;
          if (r < need - 0.01 && !seen.has(key)) {
            seen.add(key);
            out.text.push({
              text: el.textContent.trim().slice(0, 40),
              cls: String(el.className).slice(0, 40),
              size, weight, ratio: Math.round(r * 100) / 100, need
            });
          }
        }
      }
      if (el.matches('button, a, select, input, textarea, [role=tab]')) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && (rect.width < 24 || rect.height < 24)) {
          out.smallTargets.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className).slice(0, 40),
            label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
            w: Math.round(rect.width), h: Math.round(rect.height)
          });
        }
      }
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  return out;
}
"""

exe = os.path.expanduser("~/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe")
PANEL_MOCK = (ROOT / ".preview_panel.py").read_text().split('MOCK = """')[1].split('""" % json.dumps')[0]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=exe if Path(exe).exists() else None)
    for scheme in ("light", "dark"):
        ctx = browser.new_context(viewport={"width": 1300, "height": 900}, color_scheme=scheme)
        page = ctx.new_page()
        page.add_init_script("(() => { const _as = Element.prototype.attachShadow; Element.prototype.attachShadow = function (i) { return _as.call(this, Object.assign({}, i, { mode: 'open' })); }; })()")
        page.set_content("<!DOCTYPE html><html><body><p>hello</p></body></html>")
        page.evaluate(PANEL_MOCK % "[{id:'a',task:'grammar',label:'Fix',at:1,source:'src text',output:'out text'}]")
        page.add_script_tag(path=str(ROOT / "content.js"))
        page.wait_for_timeout(300)
        page.evaluate("""() => {
          const host = [...document.documentElement.children].find(n => n.id && n.id.startsWith('aiwa-'));
          const b = host.shadowRoot.querySelector('.bubble');
          b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
          b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
        }""")
        page.wait_for_timeout(300)
        for view in ("write", "history"):
            page.evaluate("(v) => document.querySelector('[id^=aiwa-]').shadowRoot.querySelector('[data-view=' + v + ']').click()", view)
            page.wait_for_timeout(250)
            res = page.evaluate(AUDIT)
            print(f"--- panel/{view} [{scheme}] text failures: {len(res['text'])}")
            for t in res["text"]:
                print("   ", t)
            print(f"    small targets: {res['smallTargets']}")
        ctx.close()

        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, color_scheme=scheme)
        page = ctx.new_page()
        page.add_init_script("(() => { window.chrome = { storage: { sync: { get: async (d) => d, set: async () => {}, remove: async () => {} }, local: { get: async (d) => d, set: async () => {}, remove: async () => {} }, onChanged: { addListener: () => {} } }, runtime: { sendMessage: async () => ({ ok: true, models: ['gemini-3.8-flash'] }) } }; })()")
        page.goto((ROOT / "options.html").as_uri())
        page.wait_for_timeout(600)
        res = page.evaluate(AUDIT)
        print(f"--- options [{scheme}] text failures: {len(res['text'])}")
        for t in res["text"]:
            print("   ", t)
        print(f"    small targets: {res['smallTargets']}")
        ctx.close()
    browser.close()
