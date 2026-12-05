"""Run locally with python ui_smoke_test.py (requires Playwright + Chromium)."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).parent.parent
with sync_playwright() as p:
    exe=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium')
    browser=p.chromium.launch(executable_path=exe if Path(exe).exists() else None,headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1300,'height':820})
    errors=[]
    page.on('pageerror', lambda ex: errors.append(str(ex)))
    page.set_content('<!DOCTYPE html><html><head><title>Test page</title></head><body><textarea id="writer">Hello new world</textarea><p>Some writing text for editing.</p></body></html>')
    page.evaluate('''() => {
      window.chrome={storage:{sync:{get:(defaults,cb)=>cb?.(defaults),set:()=>{},remove:()=>{}},local:{get:(defaults,cb)=>cb?.(defaults),set:()=>{},remove:()=>{}},onChanged:{addListener:()=>{}}},runtime:{onMessage:{addListener:()=>{}},sendMessage:async(m)=>({ok:true,data:{options:[{text:'Improved writing result',nuance:'Recommended',explanations:['Improved clarity']} ]}})}};
    }''')
    page.add_script_tag(path=str(ROOT/'content.js'))
    page.wait_for_timeout(200)
    assert page.locator('#aiwa-bubble-host').count()==1, errors
    tabs=page.evaluate("[...document.querySelector('#aiwa-bubble-host').shadowRoot.querySelectorAll('[data-tab]')].map(n=>n.dataset.tab)") if False else None
    page.evaluate("""() => {let e=document.querySelector('#aiwa-bubble-host').shadowRoot.querySelector('.bubble'); e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1})); e.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:1}));}""")
    page.wait_for_timeout(120)
    assert page.evaluate("getComputedStyle(document.querySelector('#aiwa-bubble-host').shadowRoot.querySelector('.panel')).display")=='flex'
    tabs=page.evaluate("[...document.querySelector('#aiwa-bubble-host').shadowRoot.querySelectorAll('[data-tab]')].map(n=>n.dataset.tab)")
    assert len(tabs)==9,tabs
    page.evaluate("document.querySelector('#aiwa-bubble-host').shadowRoot.querySelector('[data-tab=compose]').click()")
    assert page.evaluate("!!document.querySelector('#aiwa-bubble-host').shadowRoot.querySelector('#aiwa-format')")
    page.evaluate('''() => {let r=document.querySelector('#aiwa-bubble-host').shadowRoot;let input=r.querySelector('.input');input.value='A professional thank you email';input.dispatchEvent(new Event('input',{bubbles:true}));r.querySelector('.go').click();}''')
    page.wait_for_timeout(200)
    assert page.evaluate("document.querySelector('#aiwa-bubble-host').shadowRoot.querySelector('.txt')?.textContent")=='Improved writing result'
    assert not errors, errors
    print('PASS: shadow DOM bubble, 9 actions, compose selector, async result cards, no JS errors')
    browser.close()
