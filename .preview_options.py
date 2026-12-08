"""Renders options.html in Chromium for visual review. Usage: python .preview_options.py"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent
OUT = ROOT / "docs" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)

MOCK = """
() => {
  window.chrome = {
    storage: {
      sync: { get: async (d) => d, set: async () => {}, remove: async () => {} },
      local: { get: async (d) => d, set: async () => {}, remove: async () => {} },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      sendMessage: async (m) => m.type === 'FETCH_MODELS'
        ? { ok: true, models: ['gemini-3.8-flash', 'gemini-3.8-pro', 'gemini-3.8-flash-lite'] }
        : { ok: true, info: 'Key works.' }
    }
  };
}
"""

exe = os.path.expanduser("~/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe")
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=exe if Path(exe).exists() else None)
    for scheme in ("light", "dark"):
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, color_scheme=scheme, device_scale_factor=2)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda ex: errors.append(str(ex)))
        page.add_init_script("(" + MOCK.strip() + ")()")
        page.goto((ROOT / "options.html").as_uri())
        page.wait_for_timeout(800)
        page.screenshot(path=str(OUT / f"options-provider-{scheme}.png"))
        for sec in ("bubble", "appearance"):
            page.click(f'.nav-item[data-sec="{sec}"]')
            page.wait_for_timeout(250)
            page.screenshot(path=str(OUT / f"options-{sec}-{scheme}.png"))
        ctx.close()
        print(scheme, "errors:", errors)
    browser.close()
print("done")
