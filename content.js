// Content script: injects a Google-Translate-style floating bubble on every page.
// Click = open the AI panel (auto-fills with the page selection and translates).
// Drag = reposition (persisted). Right-click = hide bubble (with undo toast).
// Smart context: captures page title/domain/language + text surrounding the
// selection and sends it with each AI request (toggle in the panel header).
// All UI lives inside a Shadow DOM so host-page CSS cannot break it.

(() => {
  'use strict';

  if (window.__AIWA_BUBBLE__) return;
  window.__AIWA_BUBBLE__ = true;
  const IS_SUBFRAME = window !== window.top;

  // ------------------------------------------------------------------ config

  const LANGS = ['English', 'Nepali', 'Nepal Bhasa (Newari)', 'Hindi', 'Spanish', 'French', 'German', 'Chinese', 'Japanese'];
  // Nepal Bhasa uses ISO 639-3 'new'; most systems ship no dedicated TTS voice,
  // so speech falls back to the engine default (Devanagari-aware if configured).
  const BCP47 = {
    English: 'en-US', Nepali: 'ne-NP', 'Nepal Bhasa (Newari)': 'new-NP', Hindi: 'hi-IN', Spanish: 'es-ES',
    French: 'fr-FR', German: 'de-DE', Chinese: 'zh-CN', Japanese: 'ja-JP'
  };
  const TONES = ['Professional', 'Clear', 'Confident', 'Empathetic', 'Creative', 'Diplomatic', 'Concise', 'Casual', 'Friendly', 'Humorous', 'Persuasive'];

  const TABS = [
    { id: 'translate', label: 'Translate', btn: 'Translate' },
    { id: 'grammar', label: 'Fix', btn: 'Fix Grammar' },
    { id: 'reword', label: 'Reword', btn: 'Reword' },
    { id: 'define', label: 'Define', btn: 'Define' },
    { id: 'coach', label: 'Coach', btn: 'Analyze writing' },
    { id: 'shorten', label: 'Shorten', btn: 'Make it shorter' },
    { id: 'expand', label: 'Expand', btn: 'Expand thoughtfully' },
    { id: 'summarize', label: 'Summary', btn: 'Summarize text' },
    { id: 'compose', label: 'Draft', btn: 'Create draft' }
  ];

  const Z = '2147483647';
  const BUBBLE_DEFAULT = 48;
  const BUBBLE_MIN = 36;
  const BUBBLE_MAX = 64;
  const MAX_SEL = 12000;
  const HOST_ID = 'aiwa-' + Math.random().toString(36).slice(2, 10);
  const SENSITIVE_HOST_RE = /(^|\.)(mail\.google\.com|outlook\.(live|office|office365)\.com|paypal\.com|chase\.com|wellsfargo\.com|bankofamerica\.com|1password\.com|bitwarden\.com|lastpass\.com|accounts\.google\.com)$|\.gov$|\bbank\b/i;

  // In-page bubble + panel-logo colors per icon theme (matches tools/gen-icons.cjs)
  const BUBBLE_THEMES = {
    indigo:  { bg: 'linear-gradient(135deg,#818CF8,#4F46E5)', shadow: 'rgba(79,70,229,.45)' },
    black:   { bg: 'linear-gradient(135deg,#2E2A23,#0A0908)', shadow: 'rgba(17,15,11,.6)', fg: '#F6F0E3' },
    white:   { bg: 'linear-gradient(135deg,#FFFFFF,#E7DFD0)', shadow: 'rgba(35,30,22,.25)', ring: true, fg: '#171512' },
    sky:     { bg: 'linear-gradient(135deg,#38BDF8,#0284C7)', shadow: 'rgba(2,132,199,.45)' },
    emerald: { bg: 'linear-gradient(135deg,#34D399,#059669)', shadow: 'rgba(5,150,105,.45)' },
    rose:    { bg: 'linear-gradient(135deg,#FB7185,#E11D48)', shadow: 'rgba(225,29,72,.45)' },
    amber:   { bg: 'linear-gradient(135deg,#FBBF24,#D97706)', shadow: 'rgba(217,119,6,.45)' }
  };

  // ------------------------------------------------------------------- state

  let settings = {
    sourceLang: 'Auto-detect', targetLang: 'Nepali', showBubble: true,
    smartContext: false, provider: 'gemini', openaiBaseUrl: 'https://api.openai.com/v1',
    iconTheme: 'indigo', bubbleSize: BUBBLE_DEFAULT, disabledSites: []
  };
  const CURRENT_HOST = (location.hostname || '').toLowerCase();
  const IS_SENSITIVE_SITE = SENSITIVE_HOST_RE.test(CURRENT_HOST);
  function isSitePaused() {
    return Array.isArray(settings.disabledSites) && settings.disabledSites.includes(CURRENT_HOST);
  }
  let selBar = null;
  let streamPreview = {};
  let usageInfo = null;
  let host = null, root = null, bubble = null, panel = null, input = null;
  let controlsEl = null, resultsEl = null, tabsEl = null, primaryBtn = null, ctxBtn = null;
  let toastEl = null, toastTimer = null;

  let panelOpen = false;
  let activeTab = 'translate';
  let lastSelection = '';
  let lastCtx = null; // smart context for the current selection
  let lastAutoKey = '';
  let curX = 0, curY = 0;
  let bubbleSize = BUBBLE_DEFAULT;
  let curSource = 'Auto-detect';
  let curTarget = 'Nepali';
  let curTone = 'Professional';
  let curFormat = 'Email';
  let editableSnapshot = null;
  const requestVersions = Object.create(null);

  const results = {}; // per-task: { data } | { error }
  const busy = {};    // per-task: boolean
  const HISTORY_KEY = 'aiwaHistoryV1';
  const HISTORY_MAX = 30;
  let history = [];
  let historyEl = null;
  let historyClearArmed = null;
  let speakBtn = null;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  // ------------------------------------------------------------------- style

  const CSS = `
    :host {
      all: initial;
      --font: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      --ink: #171512;
      --ink-2: #5B5549;
      --ink-3: #958D7E;
      --line: #ECE5D6;
      --line-2: #DFD6C4;
      --surface: #FFFDF8;
      --surface-2: #F8F3E9;
      --surface-3: #F0EADD;
      --accent: #1A1814;
      --accent-2: #8F8574;
      --accent-soft: #F4EEE2;
      --accent-ink: #2A261F;
      --focus: #33302A;
      --cream: #F6F0E3;
      --ring: 0 0 0 3px rgba(26, 24, 20, .09);
      --shadow-panel: 0 0 0 1px rgba(26, 24, 20, .07), 0 2px 4px rgba(26, 24, 20, .05), 0 18px 44px -14px rgba(35, 30, 22, .30), 0 44px 88px -32px rgba(35, 30, 22, .22);
      --shadow-card: 0 1px 2px rgba(26, 24, 20, .04);
    }
    * {
      box-sizing: border-box; margin: 0; padding: 0; font-family: var(--font);
      -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
    }

    .bubble {
      position: fixed; z-index: ${Z}; width: var(--bubble-size, 48px); height: var(--bubble-size, 48px);
      border-radius: 50%; cursor: grab; user-select: none; -webkit-user-select: none; color: var(--cream);
      background: var(--bbg, linear-gradient(135deg, #2E2A23 0%, #0A0908 100%));
      box-shadow:
        0 1px 0 rgba(255, 255, 255, .16) inset,
        0 12px 26px -10px var(--bsh, rgba(17, 15, 11, .6)),
        0 4px 10px -3px rgba(17, 15, 11, .22);
      display: flex; align-items: center; justify-content: center;
      transition: transform .2s cubic-bezier(.2, .8, .2, 1), box-shadow .2s cubic-bezier(.2, .8, .2, 1);
      touch-action: none;
    }
    .bubble::before {
      content: ''; position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
      background: radial-gradient(120% 90% at 30% 10%, rgba(255, 255, 255, .30), rgba(255, 255, 255, 0) 58%);
    }
    .bubble::after {
      content: ''; position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .14);
    }
    .bubble:hover {
      transform: scale(1.06);
      box-shadow:
        0 1px 0 rgba(255, 255, 255, .16) inset,
        0 16px 32px -10px var(--bsh, rgba(17, 15, 11, .65)),
        0 6px 14px -4px rgba(17, 15, 11, .24);
    }
    .bubble:active { cursor: grabbing; transform: scale(.94); }
    .bubble.is-open { transform: scale(.94); }
    .bubble.is-open:hover { transform: scale(1.02); }
    .bubble.dragging { transition: none; }
    .bubble:focus-visible { outline: 3px solid rgba(26, 24, 20, .35); outline-offset: 3px; }
    .bubble.has-ring {
      box-shadow:
        0 1px 0 rgba(255, 255, 255, .38) inset,
        0 12px 26px -10px var(--bsh, rgba(15, 23, 42, .35)),
        0 0 0 1px rgba(15, 23, 42, .14);
    }
    .bubble svg {
      position: relative; z-index: 1; width: calc(var(--bubble-size, 48px) * .48); height: calc(var(--bubble-size, 48px) * .48); color: currentColor;
      pointer-events: none; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, .18));
    }

    .panel {
      position: fixed; z-index: ${Z}; width: 392px; max-width: calc(100vw - 16px);
      max-height: min(640px, calc(100vh - 16px));
      background: var(--surface); border-radius: 20px; overflow: hidden;
      box-shadow: var(--shadow-panel); color: var(--ink);
      display: none; flex-direction: column;
      animation: panelIn .2s cubic-bezier(.2, .8, .2, 1);
    }
    @keyframes panelIn { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }

    .head { display: flex; align-items: center; gap: 10px; padding: 13px 12px 11px 14px; flex: none; }
    .brand { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .logo {
      width: 30px; height: 30px; border-radius: 9px; flex: none; position: relative; color: var(--cream);
      background: linear-gradient(135deg, #2E2A23, #0A0908);
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 1px 0 rgba(255, 255, 255, .16) inset, 0 6px 12px -6px rgba(17, 15, 11, .55);
    }
    .logo svg { width: 16px; height: 16px; color: currentColor; }
    .title { font-size: 13px; font-weight: 650; letter-spacing: -.01em; color: var(--ink); line-height: 1.2; }
    .title small {
      display: flex; align-items: center; gap: 5px; margin-top: 2px;
      font-size: 10px; font-weight: 500; letter-spacing: .01em; color: var(--ink-3);
    }
    .title small::before {
      content: ''; width: 5px; height: 5px; border-radius: 50%; flex: none;
      background: var(--accent);
    }
    .head-actions { margin-left: auto; display: flex; align-items: center; gap: 2px; }
    .hbtn {
      width: 28px; height: 28px; border: none; border-radius: 8px; background: transparent;
      color: var(--ink-3); cursor: pointer; display: flex; align-items: center; justify-content: center;
      transition: background .15s, color .15s;
    }
    .hbtn:hover { background: var(--surface-3); color: var(--ink-2); }
    .hbtn:active { transform: scale(.95); }
    .hbtn svg { width: 15px; height: 15px; pointer-events: none; }
    .ctxbtn.on, .ctxbtn.on:hover { background: var(--accent-soft); color: var(--accent-ink); }

    .tabs {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; flex: none;
      margin: 0 12px; padding: 3px; border-radius: 11px;
      background: var(--surface-2); border: 1px solid var(--line);
    }
    .tab {
      border: none; background: transparent; border-radius: 8px; cursor: pointer;
      padding: 6px 2px; font-size: 11px; font-weight: 600; letter-spacing: .005em;
      color: var(--ink-3); transition: color .15s, background .15s, box-shadow .15s;
    }
    .tab:hover { color: var(--ink-2); }
    .tab.on {
      background: var(--surface); color: var(--ink);
      box-shadow: 0 1px 2px rgba(26, 24, 20, .07), 0 0 0 1px rgba(26, 24, 20, .05);
    }

    .body { display: flex; flex-direction: column; overflow: hidden; flex: 1; min-height: 0; padding-top: 10px; }
    .input {
      flex: none; margin: 0 12px; padding: 11px 13px; min-height: 70px; max-height: 160px;
      border: 1px solid var(--line-2); border-radius: 12px; background: var(--surface);
      font-family: var(--font); font-size: 13px; line-height: 1.6; color: var(--ink);
      resize: none; outline: none; overflow-y: auto;
      transition: border-color .15s, box-shadow .15s;
    }
    .input::placeholder { color: var(--ink-3); }
    .input:focus { border-color: var(--focus); box-shadow: var(--ring); }
    .input.shake { animation: shake .4s cubic-bezier(.36, .07, .19, .97); }
    @keyframes shake { 20%, 60% { transform: translateX(-3px); } 40%, 80% { transform: translateX(3px); } }

    .controls { display: flex; align-items: center; gap: 6px; padding: 9px 12px 0; flex: none; }
    .controls:empty { display: none; }
    .sel {
      flex: 1; min-width: 0; padding: 7px 26px 7px 10px; border: 1px solid var(--line-2); border-radius: 9px;
      background-color: var(--surface); color: var(--ink-2);
      font-family: var(--font); font-size: 11.5px; font-weight: 550;
      outline: none; cursor: pointer; appearance: none; -webkit-appearance: none;
      background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23958D7E' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
      background-repeat: no-repeat; background-position: right 9px center;
      transition: border-color .15s, box-shadow .15s, background-color .15s;
    }
    .sel:hover { background-color: var(--surface-2); }
    .sel:focus { border-color: var(--focus); box-shadow: var(--ring); }
    .swap {
      flex: none; width: 30px; height: 30px; border: 1px solid var(--line-2); border-radius: 9px;
      background: var(--surface); color: var(--ink-3); cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      transition: background .15s, color .15s, border-color .15s, transform .12s;
    }
    .swap:hover { color: var(--accent-ink); border-color: var(--line-2); background: var(--accent-soft); }
    .swap:active { transform: scale(.94); }
    .swap svg { width: 13px; height: 13px; }

    .go {
      flex: none; margin: 10px 12px 0; padding: 11px 14px; border: none; border-radius: 11px;
      background: linear-gradient(135deg, #2B2720 0%, #100E0B 100%); color: var(--cream);
      font-family: var(--font); font-size: 12.5px; font-weight: 650; letter-spacing: .005em;
      display: flex; align-items: center; justify-content: center; gap: 8px;
      cursor: pointer; position: relative;
      box-shadow: 0 1px 0 rgba(255, 255, 255, .14) inset, 0 10px 20px -10px rgba(17, 15, 11, .55);
      transition: filter .15s, transform .12s, box-shadow .15s;
    }
    .go:hover:not(:disabled) {
      filter: brightness(1.18);
      box-shadow: 0 1px 0 rgba(255, 255, 255, .14) inset, 0 12px 24px -10px rgba(17, 15, 11, .65);
    }
    .go:active:not(:disabled) { transform: translateY(.5px) scale(.996); }
    .go:disabled { opacity: .55; cursor: default; box-shadow: none; }
    .go-kbd {
      position: absolute; right: 10px; padding: 2px 5px; border-radius: 5px;
      border: 1px solid rgba(246, 240, 227, .16); background: rgba(246, 240, 227, .12);
      font-family: var(--font); font-size: 9.5px; font-weight: 600; letter-spacing: .02em;
      color: rgba(246, 240, 227, .75);
    }

    .results {
      flex: 1; min-height: 0; overflow-y: auto; padding: 12px 12px 14px;
      scrollbar-width: thin; scrollbar-color: #DED5C4 transparent;
    }
    .results::-webkit-scrollbar { width: 8px; }
    .results::-webkit-scrollbar-thumb {
      background: #E5DCCB; border-radius: 99px;
      border: 2px solid transparent; background-clip: content-box;
    }
    .results::-webkit-scrollbar-thumb:hover { background: #D6CBB6; border: 2px solid transparent; background-clip: content-box; }
    .fact-note {
      margin: 0 0 10px; padding: 7px 10px; border-radius: 9px;
      border: 1px solid var(--line-2); background: var(--surface-2);
      font-size: 10.5px; line-height: 1.45; color: var(--ink-2);
    }
    .mini-btn {
      border: 1px solid var(--line-2); border-radius: 8px; background: var(--surface);
      color: var(--ink-2); font: 600 10px var(--font); padding: 4px 8px; cursor: pointer;
      white-space: nowrap;
    }
    .mini-btn:hover { border-color: var(--focus); color: var(--ink); }
    .input.drop-active { border-color: var(--focus); background: var(--accent-soft); box-shadow: var(--ring); }
    .aiwa-history {
      flex: none; max-height: 188px; overflow-y: auto; padding: 10px 12px 12px;
      border-top: 1px solid var(--line); background: var(--surface-2);
    }
    .hist-head { display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: 650; color: var(--ink-2); }
    .hist-head b { color: var(--ink-3); font-weight: 550; }
    .hist-clear {
      border: 1px solid var(--line-2); border-radius: 7px; background: var(--surface);
      color: var(--ink-2); font: 600 10px var(--font); padding: 3px 7px; cursor: pointer;
    }
    .hist-clear:hover { border-color: var(--focus); color: var(--ink); }
    .hist-note { margin: 4px 0 8px; font-size: 10px; line-height: 1.4; color: var(--ink-3); }
    .hist-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .hist-item {
      display: flex; align-items: center; gap: 6px; padding: 7px 8px;
      border: 1px solid var(--line); border-radius: 9px; background: var(--surface);
    }
    .hist-main { flex: 1; min-width: 0; border: 0; background: transparent; text-align: left; cursor: pointer; padding: 0; font: inherit; color: var(--ink); }
    .hist-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 10px; color: var(--ink-3); }
    .hist-meta b { color: var(--accent-ink); }
    .hist-snippet { display: block; margin-top: 2px; font-size: 10.5px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .hist-copy, .hist-del {
      border: 1px solid var(--line-2); border-radius: 7px; background: var(--surface);
      color: var(--ink-2); font: 600 10px var(--font); padding: 3px 6px; cursor: pointer;
    }
    .hist-copy:hover, .hist-del:hover { border-color: var(--focus); color: var(--ink); }
    .hist-empty { padding: 7px 2px; font-size: 10.5px; color: var(--ink-3); }

    .detected {
      display: inline-flex; align-items: center; gap: 6px; margin: 0 2px 10px;
      padding: 4px 10px 4px 8px; border-radius: 99px; border: 1px solid var(--line);
      background: var(--surface-2); font-size: 10.5px; color: var(--ink-2);
    }
    .detected b { color: var(--accent-ink); font-weight: 650; }
    .detected svg { width: 12px; height: 12px; color: var(--accent-2); flex: none; }

    .empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 22px 16px 26px; }
    .empty-ico {
      width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center; margin-bottom: 12px;
      background: linear-gradient(145deg, #F9F4E8, #F0E8D8); border: 1px solid #E9E0CE; color: #3A352C;
      box-shadow: 0 1px 0 rgba(255, 255, 255, .9) inset, 0 8px 16px -10px rgba(35, 30, 22, .28);
    }
    .empty-ico svg { width: 20px; height: 20px; }
    .empty b { font-size: 12.5px; font-weight: 650; letter-spacing: -.005em; color: var(--ink-2); }
    .empty p { margin-top: 5px; max-width: 252px; font-size: 11.5px; line-height: 1.6; color: var(--ink-3); }

    .loading { padding: 2px 2px 0; }
    .load-line {
      display: flex; align-items: center; gap: 8px; margin-bottom: 12px;
      font-size: 10.5px; font-weight: 600; letter-spacing: .01em; color: var(--ink-3);
    }
    .spinner {
      width: 13px; height: 13px; border-radius: 50%;
      border: 2px solid #EDE5D5; border-top-color: var(--accent);
      animation: rot .7s linear infinite;
    }
    @keyframes rot { to { transform: rotate(360deg); } }
    .sk-card {
      border: 1px solid var(--line); border-radius: 13px; padding: 13px 14px;
      margin-bottom: 8px; background: var(--surface);
    }
    .sk {
      height: 9px; border-radius: 5px;
      background: linear-gradient(90deg, #F1EADB 25%, #FBF6EC 50%, #F1EADB 75%);
      background-size: 200% 100%; animation: shimmer 1.4s ease-in-out infinite;
    }
    @keyframes shimmer { from { background-position: 180% 0; } to { background-position: -80% 0; } }

    .err {
      padding: 13px 14px; border-radius: 13px; border: 1px solid #EFD9D2;
      background: #FBF4F1; color: #93433A; font-size: 12px; line-height: 1.6;
    }
    .err b { font-weight: 650; }
    .err button {
      margin-top: 9px; padding: 6px 11px; border: 1px solid #E5C9C1; border-radius: 8px;
      background: #FFFDF8; color: #93433A; font-family: var(--font); font-size: 11px;
      font-weight: 600; cursor: pointer; transition: background .15s;
    }
    .err button:hover { background: #F7E9E5; }

    .card {
      background: var(--surface); border: 1px solid var(--line); border-radius: 13px;
      padding: 12px 13px; margin-bottom: 8px; box-shadow: var(--shadow-card);
      transition: border-color .15s, box-shadow .15s;
    }
    .card:hover { border-color: #DCD2C1; box-shadow: 0 10px 24px -14px rgba(35, 30, 22, .35); }
    .card:last-child { margin-bottom: 0; }
    .chip {
      display: inline-flex; align-items: center; padding: 3px 7px; border-radius: 6px;
      background: var(--accent-soft); color: var(--accent-ink);
      font-size: 8.5px; font-weight: 700; letter-spacing: .075em; text-transform: uppercase;
    }
    .card p.txt {
      margin-top: 8px; font-size: 13px; line-height: 1.65; color: var(--ink);
      white-space: pre-wrap; word-wrap: break-word;
    }
    .exps { margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--line); list-style: none; }
    .exps li { display: flex; gap: 7px; align-items: flex-start; margin-top: 5px; font-size: 11px; line-height: 1.55; color: var(--ink-2); }
    .exps li:first-child { margin-top: 0; }
    .exps li::before {
      content: ''; flex: none; width: 4px; height: 4px; border-radius: 50%;
      background: var(--accent-2); margin-top: 6px;
    }

    .acts { display: flex; gap: 2px; justify-content: flex-end; margin-top: 7px; }
    .ic {
      width: 27px; height: 27px; border: none; border-radius: 7px; background: transparent;
      color: var(--ink-3); cursor: pointer; display: flex; align-items: center; justify-content: center;
      transition: background .15s, color .15s, opacity .15s;
    }
    .card .acts .ic { opacity: .75; }
    .card:hover .acts .ic, .card .acts .ic:focus-visible { opacity: 1; }
    .ic:hover { background: var(--accent-soft); color: var(--accent-ink); }
    .ic.speaking { background: var(--accent-soft); color: var(--accent-ink); }
    .ic svg { width: 14px; height: 14px; pointer-events: none; }

    .def-word { font-size: 21px; font-weight: 650; letter-spacing: -.02em; color: var(--ink); }
    .def-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .def-p { margin-top: 7px; font-size: 12.5px; line-height: 1.65; color: var(--ink-2); }
    .lbl {
      display: flex; align-items: center; gap: 6px; margin: 14px 0 7px;
      font-size: 8.5px; font-weight: 700; letter-spacing: .11em; text-transform: uppercase; color: var(--ink-3);
    }
    .syns { display: flex; flex-wrap: wrap; gap: 5px; }
    .syn {
      padding: 4px 10px; border: 1px solid var(--line-2); border-radius: 99px;
      background: var(--surface); color: var(--ink-2); font-family: var(--font);
      font-size: 11px; cursor: pointer; transition: background .15s, color .15s, border-color .15s;
    }
    .syn:hover { border-color: #C9BEA9; color: var(--accent-ink); background: var(--accent-soft); }
    .usage {
      margin-top: 3px; padding: 10px 12px; border-radius: 10px;
      border: 1px solid var(--line); border-left: 2px solid #C2B59E; background: var(--surface-2);
    }
    .usage p { font-size: 12px; font-style: italic; line-height: 1.6; color: var(--ink-2); }

    .coach-top { display: grid; grid-template-columns: 122px 1fr; gap: 8px; margin-bottom: 8px; }
    .score-card {
      border: 1px solid var(--line); border-radius: 13px; background: var(--surface);
      padding: 12px 8px; display: flex; flex-direction: column; align-items: center; gap: 8px;
      box-shadow: var(--shadow-card);
    }
    .score-card .lbl { margin: 0; }
    .ring { position: relative; width: 76px; height: 76px; }
    .ring svg { width: 76px; height: 76px; transform: rotate(-90deg); }
    .ring circle { fill: none; stroke-width: 6.5; stroke-linecap: round; }
    .ring .bg { stroke: #EFE7D8; }
    .ring .fg { transition: stroke-dashoffset .9s cubic-bezier(.2, .8, .2, 1); }
    .ring span {
      position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
      font-size: 21px; font-weight: 650; letter-spacing: -.02em; color: var(--ink);
    }
    .tone-card {
      position: relative; overflow: hidden; display: flex; flex-direction: column;
      justify-content: space-between; padding: 12px 13px; border-radius: 13px; color: var(--cream);
      background: linear-gradient(135deg, #2C2821 0%, #17140F 58%, #0B0A08 100%);
      box-shadow: 0 10px 22px -12px rgba(17, 15, 11, .75);
    }
    .tone-card::before, .tone-card::after { content: ''; position: absolute; border-radius: 50%; background: rgba(246, 240, 227, .10); }
    .tone-card::before { width: 120px; height: 120px; top: -56px; right: -40px; }
    .tone-card::after { width: 64px; height: 64px; bottom: -30px; left: -18px; background: rgba(246, 240, 227, .07); }
    .tone-card .lbl { position: relative; margin: 0; color: rgba(246, 240, 227, .62); }
    .tone-card strong {
      position: relative; font-size: 16px; font-weight: 600;
      letter-spacing: -.01em; text-transform: capitalize;
    }
    .sec {
      border: 1px solid var(--line); border-radius: 13px; background: var(--surface);
      padding: 12px 13px; margin-bottom: 8px; box-shadow: var(--shadow-card);
    }
    .sec:last-child { margin-bottom: 0; }
    .sec .lbl { margin: 0 0 9px; }
    .dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
    .item { display: flex; gap: 8px; align-items: flex-start; margin-top: 7px; }
    .item:first-of-type { margin-top: 0; }
    .badge {
      flex: none; width: 17px; height: 17px; border-radius: 6px; margin-top: 1px;
      display: flex; align-items: center; justify-content: center;
      font-size: 10px; font-weight: 800;
    }
    .badge svg { width: 10px; height: 10px; }
    .badge.g { background: #EDF1E4; color: #5E7150; }
    .badge.a { background: #F8EFDC; color: #9C7429; }
    .item p { font-size: 12px; line-height: 1.6; color: var(--ink-2); }

    .toast {
      position: fixed; z-index: ${Z}; left: 50%; bottom: 24px;
      transform: translateX(-50%) translateY(10px); opacity: 0; pointer-events: none;
      display: flex; align-items: center; gap: 12px; max-width: calc(100vw - 32px);
      padding: 9px 10px 9px 14px; border-radius: 11px;
      background: #16130F; color: var(--cream); font-size: 12px; line-height: 1.45;
      box-shadow: 0 16px 40px -12px rgba(17, 15, 11, .6), 0 0 0 1px rgba(246, 240, 227, .10);
      transition: opacity .2s ease, transform .2s cubic-bezier(.2, .8, .2, 1);
    }
    .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); pointer-events: auto; }
    .toast span { flex: 1; }
    .toast button {
      flex: none; border: none; border-radius: 7px; padding: 5px 11px; cursor: pointer;
      background: var(--cream); color: #171512; font-family: var(--font); font-size: 11px;
      font-weight: 650; transition: background .15s;
    }
    .toast button:hover { background: #FFFDF8; }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
    }
  
    /* Studio v2 premium panel: crisp typography, violet signal, generous spacing */
    :host { --ink:#1B2540; --ink-2:#526079; --ink-3:#7888A0;
      --line:#E5E9F3; --line-2:#D6DDED; --surface:#FFFFFF;
      --surface-2:#F7F8FC; --surface-3:#EFF2F9;
      --accent:#5449D8; --accent-2:#7267E9; --accent-soft:#F0EFFF;
      --accent-ink:#4539B4; --focus:#5E52E8; --cream:#FFF;
      --ring:0 0 0 3px rgba(90,80,220,.15);
      --shadow-panel:0 28px 80px -24px rgba(14,21,53,.32),0 0 0 1px rgba(60,69,121,.10);
    }
    .bubble { box-shadow:0 15px 35px -10px rgba(71,60,195,.38); }
    .panel { width:440px; max-height:min(760px,calc(100vh - 20px));
      border-radius:22px; border:1px solid rgba(226,230,241,.7);
      background:var(--surface); }
    .head { padding:18px 17px 15px 18px; }
    .logo { width:37px;height:37px;border-radius:12px; }
    .title { font-size:14.5px;letter-spacing:-.025em; font-weight:750; }
    .title small { font-size:10.5px; margin-top:4px; }
    .hbtn { width:32px;height:32px;border-radius:10px; }
    .ctxbtn.on { background:#ECEAFF!important;color:#4C40CF!important; }
    .tabs { display:flex;gap:5px;overflow-x:auto;overflow-y:hidden;
      margin:0 14px;padding:5px;background:#F5F6FC;border:1px solid #E8EAF6;
      scrollbar-width:thin;scrollbar-color:#C8C9DF transparent;
      scroll-snap-type:x proximity; }
    .tab { flex:0 0 auto;white-space:nowrap;padding:9px 12px;border-radius:9px;
      font-size:11.5px;font-weight:650;scroll-snap-align:start; }
    .tab.on { box-shadow:0 3px 10px -5px rgba(40,38,110,.2); color:#4E43C9; }
    .body { padding-top:14px; }
    .input { margin:0 15px;min-height:96px;max-height:190px;padding:14px 15px;
      background:#FBFCFF;border-radius:13px;line-height:1.6;font-size:13px; }
    .entry-meta { display:flex;justify-content:space-between;align-items:center;
      margin:9px 18px 0;min-height:15px;color:#8893AB;font-size:10.5px;font-weight:550; }
    .meta-hint { color:#6960CB; }
    .controls { padding:10px 15px 0; }
    .sel { padding:9px 28px 9px 11px;font-size:11.5px;border-radius:10px; }
    .go { margin:12px 15px 2px;border-radius:12px;min-height:43px;
      background:linear-gradient(130deg,#6458E9 0%,#4436C0 100%);
      font-size:12.5px;box-shadow:0 12px 22px -14px rgba(69,54,177,.74); }
    .go:hover:not(:disabled) { filter:brightness(1.07); }
    .results { padding:14px 15px 17px; }
    .card { border-radius:14px;border-color:#E6EAF3;padding:14px 15px;
      box-shadow:0 8px 24px -20px rgba(30,44,85,.35); }
    .card p.txt { font-size:13px;line-height:1.7; }
    .chip { color:#5043C2;background:#F0EEFF;border-radius:7px;font-size:9px; }
    .empty { padding:22px 12px; }
    .empty-ico { color:#6458E9;background:#F0EEFF;border:1px solid #E3DFFF; }
    .empty b { color:#34405A;font-size:13px; }
    .empty p { max-width:320px;font-size:12px; }
    .replace-btn { border:1px solid #D9D4FF;border-radius:8px;
      background:#F0EEFF;color:#4538C1;font:600 10.5px var(--font);
      padding:5px 9px;cursor:pointer;margin-right:auto; }
    .replace-btn:hover { background:#E5E1FF; }
    .acts { justify-content:flex-end;align-items:center;gap:5px;margin-top:12px; }
    .workspace-footer { padding:9px 18px 12px;border-top:1px solid var(--line);
      display:flex;justify-content:space-between;color:var(--ink-3);
      font-size:10px;background:#FCFCFF; }
    .privacy-dot { width:6px;height:6px;display:inline-block;background:#38A88A;
      border-radius:100%;margin-right:5px; }
    :is(button,select,textarea):focus-visible { outline:2px solid #8177F6;outline-offset:2px; }
    .selbar{position:fixed;z-index:${Z};display:none;align-items:center;gap:3px;padding:4px;border-radius:999px;background:var(--surface,#fff);border:1px solid var(--line,#e2e8f0);box-shadow:0 8px 24px rgba(15,23,42,.18);font-family:var(--font,system-ui,sans-serif)}
    .selbar.show{display:flex}
    .selchip{border:none;background:transparent;color:var(--ink-2,#334155);font:600 11px/1 var(--font,system-ui,sans-serif);padding:5px 8px;border-radius:999px;cursor:pointer;transition:background .12s,color .12s}
    .selchip:hover{background:#F0EEFF;color:#4F46E5}
    .selchip:focus-visible{outline:2px solid #8177F6;outline-offset:1px}
    .hbtn.is-paused{color:#D97706;background:#FEF3C7}
    .stream-pre{margin-top:8px;padding:8px 10px;border-radius:8px;background:var(--surface-2,#F8FAFC);border:1px solid var(--line,#E2E8F0);font:400 11.5px/1.45 ui-monospace,SFMono-Regular,monospace;color:var(--ink-3,#64748B);max-height:84px;overflow:hidden;white-space:pre-wrap;word-break:break-word}
    @media (prefers-color-scheme:dark) {
      :host { --ink:#EDF2FF;--ink-2:#B3BED4;--ink-3:#8B9AB8;
        --line:#2B3551;--line-2:#3A4564;--surface:#151B2D;
        --surface-2:#202841;--surface-3:#2A3350;
        --accent-soft:#29294E;--accent-ink:#C1BBFF;--focus:#A79AFF;
        --ring:0 0 0 3px rgba(170,155,255,.2);--cream:#FFF;
      }
      .panel { border-color:#303A56; }
      .tabs { background:#202740;border-color:#2B3552; }
      .tab.on { color:#C9C3FF;background:#343456; }
      .input { background:#1C243A; }
      .card { border-color:#303B57; }
      .chip,.replace-btn,.ctxbtn.on { background:#302D54!important;color:#D0CAFF!important; }
      .replace-btn { border-color:#4C457C; }
      .empty-ico { background:#302D54;border-color:#494274;color:#CAC3FF; }
      .empty b { color:#E2E8F7; }
      .workspace-footer { background:#171E31; }
      .meta-hint { color:#BDB5FF; }
    }
    @media (max-width:460px) { .panel { width:min(440px,calc(100vw - 12px));border-radius:17px; } }
    @media (prefers-reduced-motion:reduce) {
      *,*::before,*::after { animation-duration:.01ms!important;transition-duration:.01ms!important; }
    }
`;


  const ICON_LOGO = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.6c.3 0 .57.2.65.49l1.5 5.06a2 2 0 0 0 1.35 1.35l5.06 1.5a.68.68 0 0 1 0 1.3l-5.06 1.5a2 2 0 0 0-1.35 1.35l-1.5 5.06a.68.68 0 0 1-1.3 0l-1.5-5.06a2 2 0 0 0-1.35-1.35l-5.06-1.5a.68.68 0 0 1 0-1.3l5.06-1.5a2 2 0 0 0 1.35-1.35l1.5-5.06a.68.68 0 0 1 .65-.49Z"/><path d="M18.5 16.2c.14 0 .27.09.31.23l.5 1.7c.07.25.27.45.52.52l1.7.5a.32.32 0 0 1 0 .62l-1.7.5a.8.8 0 0 0-.52.52l-.5 1.7a.32.32 0 0 1-.62 0l-.5-1.7a.8.8 0 0 0-.52-.52l-1.7-.5a.32.32 0 0 1 0-.62l1.7-.5a.8.8 0 0 0 .52-.52l.5-1.7a.32.32 0 0 1 .31-.23Z" opacity=".85"/></svg>`;
  const ICON_GEAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const ICON_X = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
  const ICON_CONTEXT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>`;
  const ICON_GLOBE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`;
  const ICON_COPY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;
  const ICON_SPEAK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const ICON_SWAP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>`;
  const ICON_SPARK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3"/><path d="M12 18v3"/><path d="M3 12h3"/><path d="M18 12h3"/><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>`;
  const ICON_CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
  const ICON_SHIELD = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;

  // ------------------------------------------------------------------- boot

  chrome.storage.sync.get({
    sourceLang: 'Auto-detect', targetLang: 'Nepali', showBubble: true,
    smartContext: false, provider: 'gemini', openaiBaseUrl: 'https://api.openai.com/v1',
    iconTheme: 'indigo', bubbleSize: BUBBLE_DEFAULT, disabledSites: []
  }, (s) => {
    Object.assign(settings, s);
    curSource = settings.sourceLang;
    curTarget = settings.targetLang;
    updateCtxBtn();
    updateProviderLabel();
    loadHistory();
    const frameOk = !IS_SUBFRAME || (window.innerWidth >= 240 && window.innerHeight >= 140);
    if (settings.showBubble && !isSitePaused() && frameOk) mount();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync') {
      if (changes.sourceLang) { settings.sourceLang = changes.sourceLang.newValue; curSource = settings.sourceLang; }
      if (changes.targetLang) { settings.targetLang = changes.targetLang.newValue; curTarget = settings.targetLang; }
      if (changes.smartContext) { settings.smartContext = changes.smartContext.newValue; updateCtxBtn(); }
      if (changes.provider) { settings.provider = changes.provider.newValue; updateProviderLabel(); }
      if (changes.openaiBaseUrl) { settings.openaiBaseUrl = changes.openaiBaseUrl.newValue; updateProviderLabel(); }
      if (changes.iconTheme) { settings.iconTheme = changes.iconTheme.newValue; applyBubbleTheme(); }
      if (changes.bubbleSize) { settings.bubbleSize = changes.bubbleSize.newValue; applyBubbleSize(settings.bubbleSize); }
      if (changes.disabledSites) {
        settings.disabledSites = changes.disabledSites.newValue || [];
        updateSiteBtn();
        if (isSitePaused()) { hideSelBar(); unmountBubble(); }
        else if (settings.showBubble) mount();
      }
      if (changes.showBubble) {
        settings.showBubble = changes.showBubble.newValue;
        if (settings.showBubble && !isSitePaused()) mount(); else unmountBubble();
      }
      if (changes.sourceLang || changes.targetLang) syncSelects();
    } else if (area === 'local' && changes.bubblePos && host) {
      applyPos(changes.bubblePos.newValue);
    }
  });

  // ------------------------------------------------------------ mount/unmount

  function mount() {
    if (host) {
      if (settings.showBubble) bubble.style.display = 'flex'; // re-enabled after being hidden
      return;
    }
    host = document.createElement('div');
    host.id = HOST_ID;
    root = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.title = 'AI Writer Assistant\n\nClick: open panel\nDrag: move\nRight-click: hide';
    bubble.setAttribute('role', 'button');
    bubble.setAttribute('aria-label', 'Open AI Writer Assistant');
    bubble.setAttribute('aria-expanded', 'false');
    bubble.tabIndex = 0;
    bubble.innerHTML = ICON_LOGO;
    root.appendChild(bubble);

    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    root.appendChild(toastEl);

    selBar = document.createElement('div');
    selBar.className = 'selbar';
    selBar.setAttribute('role', 'toolbar');
    selBar.setAttribute('aria-label', 'Quick writing actions');
    selBar.innerHTML = [
      { id: 'grammar', label: 'Fix' },
      { id: 'reword', label: 'Reword' },
      { id: 'translate', label: 'Translate' },
      { id: 'define', label: 'Define' }
    ].map((c) => `<button class="selchip" type="button" data-qtask="${c.id}">${c.label}</button>`).join('');
    selBar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-qtask]');
      if (!btn) return;
      const qtask = btn.dataset.qtask;
      hideSelBar();
      openPanel({ autoTranslate: false });
      setTab(qtask);
      if (input.value.trim()) runTask(qtask);
    });
    root.appendChild(selBar);

    document.documentElement.appendChild(host);
    if (!window.__AIWA_MO__ && typeof MutationObserver === 'function') {
      let moTimer = null;
      window.__AIWA_MO__ = new MutationObserver(() => {
        if (host && !host.isConnected && !moTimer && !isSitePaused()) {
          moTimer = setTimeout(() => {
            moTimer = null;
            if (host && !host.isConnected && document.documentElement) document.documentElement.appendChild(host);
          }, 1000);
        }
      });
      window.__AIWA_MO__.observe(document.documentElement, { childList: true });
    }
    wireBubble();
    applyBubbleTheme();
    applyBubbleSize(settings.bubbleSize);
    if (!settings.showBubble) bubble.style.display = 'none'; // host mounted for the panel only

    chrome.storage.local.get({ bubblePos: null }, (s) => {
      applyPos(s.bubblePos);
    });
  }

  // Applies the selected color theme to the in-page bubble and panel logo.
  function applyBubbleTheme() {
    if (!bubble) return;
    const t = BUBBLE_THEMES[settings.iconTheme] || BUBBLE_THEMES.black;
    bubble.style.setProperty('--bbg', t.bg);
    bubble.style.setProperty('--bsh', t.shadow);
    bubble.style.color = t.fg || '#fff';
    bubble.classList.toggle('has-ring', !!t.ring);
    const logo = panel && panel.querySelector('.logo');
    if (logo) {
      logo.style.background = t.bg;
      logo.style.color = t.fg || '#fff';
    }
  }

  // Applies the saved bubble diameter (36–64px) and keeps it on screen.
  function applyBubbleSize(size) {
    const numeric = Number(size);
    bubbleSize = Number.isFinite(numeric)
      ? Math.min(BUBBLE_MAX, Math.max(BUBBLE_MIN, Math.round(numeric)))
      : BUBBLE_DEFAULT;
    if (!bubble) return;
    bubble.style.setProperty('--bubble-size', bubbleSize + 'px');
    if (bubble.style.left) {
      clampPos();
      bubble.style.left = curX + 'px';
      bubble.style.top = curY + 'px';
    }
    if (panelOpen) positionPanel();
  }

  function unmountBubble() {
    if (bubble) bubble.style.display = 'none';
    closePanel();
  }

  function applyPos(pos) {
    if (!bubble) return;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      curX = pos.x; curY = pos.y;
    } else {
      curX = Math.max(8, window.innerWidth - bubbleSize - 24);
      curY = Math.max(8, Math.round(window.innerHeight * 0.7));
    }
    clampPos();
    bubble.style.left = curX + 'px';
    bubble.style.top = curY + 'px';
    bubble.style.right = 'auto';
    bubble.style.bottom = 'auto';
  }

  function clampPos() {
    curX = Math.min(Math.max(4, curX), Math.max(4, window.innerWidth - bubbleSize - 4));
    curY = Math.min(Math.max(4, curY), Math.max(4, window.innerHeight - bubbleSize - 4));
  }

  // ------------------------------------------------------------------ bubble

  function wireBubble() {
    let drag = null;

    bubble.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = bubble.getBoundingClientRect();
      drag = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false };
      bubble.classList.add('dragging');
      try { bubble.setPointerCapture(e.pointerId); } catch (_) {}
    });

    bubble.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) > 5) drag.moved = true;
      if (drag.moved) {
        curX = drag.ox + dx; curY = drag.oy + dy;
        clampPos();
        bubble.style.left = curX + 'px';
        bubble.style.top = curY + 'px';
        if (panelOpen) positionPanel();
      }
    });

    bubble.addEventListener('pointerup', (e) => {
      const d = drag; drag = null;
      bubble.classList.remove('dragging');
      try { bubble.releasePointerCapture(e.pointerId); } catch (_) {}
      if (!d) return;
      if (d.moved) {
        chrome.storage.local.set({ bubblePos: { x: curX, y: curY } });
      } else if (panelOpen) {
        closePanel();
      } else {
        openPanel({ autoTranslate: true });
      }
    });

    bubble.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      settings.showBubble = false;
      chrome.storage.sync.set({ showBubble: false }); // onChanged → unmounts bubble
      showToast('Bubble hidden. Enable it again in the extension options.', {
        undo: () => { settings.showBubble = true; chrome.storage.sync.set({ showBubble: true }); }
      });
    });

    bubble.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (panelOpen) closePanel();
        else openPanel({ autoTranslate: true });
      }
    });
  }

  // ------------------------------------------------------------------- panel

  function buildPanel() {
    if (panel) return;

    panel = document.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'AI Writer Studio');
    panel.innerHTML = `
      <div class="head">
        <div class="brand">
          <div class="logo">${ICON_LOGO}</div>
          <div class="title">Writer Studio <small id="aiwa-provider">Gemini</small></div>
        </div>
        <div class="head-actions">
          <button class="hbtn sitebtn" aria-label="Pause on this site" aria-pressed="false" title="Per-site privacy & pause control">${ICON_SHIELD}</button>
          <button class="hbtn ctxbtn" aria-label="Toggle smart page context" aria-pressed="false" title="Smart context: optional page information">${ICON_CONTEXT}</button>
          <button class="hbtn gear" title="Settings" aria-label="Settings">${ICON_GEAR}</button>
          <button class="hbtn close" title="Close (Esc)" aria-label="Close">${ICON_X}</button>
        </div>
      </div>
      <div class="tabs" role="tablist">${TABS.map((t, idx) => `<button class="tab" role="tab" aria-selected="false" tabindex="${idx === 0 ? '0' : '-1'}" data-tab="${t.id}">${t.label}</button>`).join('')}</div>
      <div class="body">
        <textarea class="input" aria-label="Text to process" placeholder="Select text, paste writing, or describe what you want to draft…" spellcheck="false" rows="3"></textarea>
        <div class="entry-meta">
          <span class="meta-hint">Select, paste, upload, or drop text here</span>
          <button class="mini-btn upload-btn" type="button" title="Load a .txt, .md, .csv, .json or .log file">Upload file</button>
          <input class="file-input" type="file" accept=".txt,.md,.markdown,.csv,.tsv,.json,.log,.xml,.yml,.yaml" multiple hidden />
          <span class="text-stats">0 words · 0 characters</span>
        </div>
        <div class="controls"></div>
        <button class="go"><span class="go-label">Translate</span><kbd class="go-kbd"></kbd></button>
        <div class="results" id="aiwa-results" role="tabpanel" aria-live="polite"></div>
        <div class="aiwa-history" aria-label="Generation history">
          <div class="hist-head"><span>History <b class="hist-count">(0)</b></span><button class="hist-clear" type="button">Clear all</button></div>
          <p class="hist-note">Saved in this browser — still here after you close and reopen the panel.</p>
          <ul class="hist-list"></ul>
        </div>
        <div class="workspace-footer"><span><i class="privacy-dot"></i><span id="aiwa-privacy-note">Sent to configured AI only when you run a task</span></span><span id="aiwa-usage-note">Copy or apply your preferred result</span></div>
      </div>
    `;
    root.appendChild(panel);

    input = panel.querySelector('.input');
    controlsEl = panel.querySelector('.controls');
    resultsEl = panel.querySelector('.results');
    historyEl = panel.querySelector('.aiwa-history');
    primaryBtn = panel.querySelector('.go');
    tabsEl = panel.querySelectorAll('.tab');
    ctxBtn = panel.querySelector('.ctxbtn');

    panel.querySelector('.go-kbd').textContent =
      /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘ ↵' : 'Ctrl ↵';
    panel.querySelector('.close').addEventListener('click', closePanel);
    panel.querySelector('.gear').addEventListener('click', openOptions);
    panel.querySelector('.sitebtn').addEventListener('click', toggleSitePause);
    ctxBtn.addEventListener('click', () => {
      if (IS_SENSITIVE_SITE && !settings.smartContext) {
        showToast('Sensitive site detected — page context is kept off by default.');
      }
      settings.smartContext = !settings.smartContext;
      chrome.storage.sync.set({ smartContext: settings.smartContext }); // storage change updates UI
    });
    primaryBtn.addEventListener('click', () => runTask(activeTab));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runTask(activeTab); }
    });
    input.addEventListener('input', () => {
      autoGrow(); updateStats();
      for (const task of TABS) {
        requestVersions[task.id] = (requestVersions[task.id] || 0) + 1;
        busy[task.id] = false;
        delete results[task.id];
      }
      renderResults();
    });

    tabsEl.forEach((btn, idx) => {
      btn.addEventListener('click', () => setTab(btn.dataset.tab));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = e.key === 'ArrowRight' ? (idx + 1) % tabsEl.length : (idx - 1 + tabsEl.length) % tabsEl.length;
          tabsEl[next].focus();
          setTab(tabsEl[next].dataset.tab);
        }
      });
    });
    updateSiteBtn();
    resultsEl.addEventListener('click', onResultsClick);
    historyEl.addEventListener('click', onHistoryClick);
    const histClear = historyEl.querySelector('.hist-clear');
    histClear.addEventListener('click', () => {
      if (!history.length) return;
      if (historyClearArmed) {
        clearTimeout(historyClearArmed); historyClearArmed = null;
        history = []; saveHistory(); renderHistory();
        histClear.textContent = 'Clear all'; showToast('History cleared.');
      } else {
        histClear.textContent = 'Really clear?';
        historyClearArmed = setTimeout(() => { historyClearArmed = null; histClear.textContent = 'Clear all'; }, 3000);
      }
    });

    const uploadBtn = panel.querySelector('.upload-btn');
    const fileInput = panel.querySelector('.file-input');
    uploadBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => { loadFiles(fileInput.files); fileInput.value = ''; });
    for (const ev of ['dragenter', 'dragover']) {
      input.addEventListener(ev, (e) => { e.preventDefault(); input.classList.add('drop-active'); });
    }
    for (const ev of ['dragleave', 'drop']) {
      input.addEventListener(ev, () => input.classList.remove('drop-active'));
    }
    input.addEventListener('drop', (e) => {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        loadFiles(e.dataTransfer.files);
      } else {
        const dropped = e.dataTransfer && e.dataTransfer.getData('text/plain');
        if (dropped && dropped.trim()) {
          input.value = input.value ? `${input.value}\n\n${dropped}` : dropped;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    });

    updateCtxBtn();
    updateProviderLabel();
    applyBubbleTheme();
    setTab(activeTab);
    updateStats();
  }

  function updateStats() {
    if (!panel || !input) return;
    const v = input.value || '';
    const words = v.trim() ? v.trim().split(/\s+/u).length : 0;
    const s = panel.querySelector('.text-stats');
    if (s) s.textContent = `${words} words · ${v.length} characters`;
    const hint = panel.querySelector('.meta-hint');
    if (hint) hint.textContent = activeTab === 'compose' ? 'Describe the message you want to write' :
      editableSnapshot ? 'Editable selection captured · Apply to field available' : 'Select, paste, upload, or drop text here';
  }

  function autoGrow() {
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = Math.min(160, Math.max(70, input.scrollHeight)) + 'px';
  }

  function updateSiteBtn() {
    if (!panel) return;
    const sb = panel.querySelector('.sitebtn');
    if (!sb) return;
    const paused = isSitePaused();
    sb.classList.toggle('is-paused', paused);
    sb.setAttribute('aria-pressed', String(paused));
    sb.title = paused
      ? `Paused on ${CURRENT_HOST || 'this site'} — click to resume`
      : (IS_SENSITIVE_SITE ? `Sensitive site (${CURRENT_HOST}) — click to pause on this site` : `Pause on ${CURRENT_HOST || 'this site'}`);
  }

  function toggleSitePause() {
    if (!CURRENT_HOST) return;
    const list = Array.isArray(settings.disabledSites) ? [...settings.disabledSites] : [];
    const idx = list.indexOf(CURRENT_HOST);
    if (idx >= 0) {
      list.splice(idx, 1);
      showToast(`Resumed on ${CURRENT_HOST}.`);
    } else {
      list.push(CURRENT_HOST);
      closePanel();
      showToast(`Paused on ${CURRENT_HOST}. Re-enable via extension icon.`);
    }
    settings.disabledSites = list;
    chrome.storage.sync.set({ disabledSites: list });
    updateSiteBtn();
  }

  function hideSelBar() {
    if (selBar) selBar.classList.remove('show');
  }

  function showSelBarAt(rect) {
    if (!selBar || !rect || panelOpen || isSitePaused() || !settings.showBubble) return;
    if (rect.width === 0 && rect.height === 0) return;
    selBar.classList.add('show');
    const bw = selBar.offsetWidth || 210;
    const bh = selBar.offsetHeight || 30;
    const x = Math.max(8, Math.min(window.innerWidth - bw - 8, rect.left + rect.width / 2 - bw / 2));
    const y = rect.top > bh + 12 ? rect.top - bh - 8 : Math.min(window.innerHeight - bh - 8, rect.bottom + 8);
    selBar.style.left = x + 'px';
    selBar.style.top = y + 'px';
  }

  function setTab(id) {
    activeTab = id;
    tabsEl.forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    const tab = TABS.find((t) => t.id === id);

    primaryBtn.querySelector('.go-label').textContent = tab.btn;
    input.placeholder = id === 'compose' ? 'e.g., Write a polite follow-up to a client about the proposal…' : 'Select text on the page or paste it here…';
    updateStats();
    controlsEl.innerHTML = '';
    syncSelects();
    renderResults();
  }

  function syncSelects() {
    if (!controlsEl) return;
    if (activeTab === 'translate') {
      controlsEl.innerHTML = `
        <select class="sel" id="aiwa-src" title="Source language">
          ${['Auto-detect', ...LANGS].map((l) => `<option value="${l}" ${l === curSource ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button class="swap" title="Swap languages">${ICON_SWAP}</button>
        <select class="sel" id="aiwa-tgt" title="Target language">
          ${LANGS.map((l) => `<option value="${l}" ${l === curTarget ? 'selected' : ''}>${l}</option>`).join('')}
        </select>`;
      controlsEl.querySelector('#aiwa-src').addEventListener('change', (e) => { curSource = e.target.value; });
      controlsEl.querySelector('#aiwa-tgt').addEventListener('change', (e) => { curTarget = e.target.value; });
      controlsEl.querySelector('.swap').addEventListener('click', () => {
        const a = curSource === 'Auto-detect' ? 'English' : curSource; // best guess when auto
        curSource = curTarget;
        curTarget = a;
        syncSelects();
      });
    } else if (activeTab === 'compose') {
      controlsEl.innerHTML = `<select class="sel" id="aiwa-format" aria-label="Draft format">${['Email','Reply','Social post','LinkedIn post','Outline','Meeting note'].map((v) => `<option value="${v}" ${v === curFormat ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
      controlsEl.querySelector('#aiwa-format').addEventListener('change', (e) => { curFormat = e.target.value; });
    } else if (activeTab === 'reword') {
      controlsEl.innerHTML = `
        <select class="sel" id="aiwa-tone" title="Tone">
          ${TONES.map((t) => `<option value="${t}" ${t === curTone ? 'selected' : ''}>${t} tone</option>`).join('')}
        </select>`;
      controlsEl.querySelector('#aiwa-tone').addEventListener('change', (e) => { curTone = e.target.value; });
    }
  }

  // ----------------------------------------------------------- smart context

  // Captures page metadata plus the text surrounding the active selection.
  function captureContext(sel) {
    let surrounding = '';
    try {
      const s = window.getSelection();
      if (s && s.rangeCount && s.anchorNode && sel) {
        let block = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
        while (block && block !== document.body &&
               !/^(P|DIV|LI|BLOCKQUOTE|TD|TH|H[1-6]|SECTION|ARTICLE|MAIN|ASIDE|FIGCAPTION|PRE)$/i.test(block.tagName)) {
          block = block.parentElement;
        }
        if (block) {
          const full = (block.textContent || '').replace(/\s+/g, ' ').trim();
          if (full && full !== sel) {
            const probe = sel.slice(0, 40);
            const idx = full.indexOf(probe);
            if (idx !== -1) {
              const before = full.slice(Math.max(0, idx - 220), idx);
              const after = full.slice(idx + sel.length, idx + sel.length + 220);
              surrounding = (before ? before + ' … ' : '') + (after ? '… ' + after : '');
            } else {
              surrounding = full.slice(0, 440);
            }
          }
        }
      }
    } catch (_) { /* context is best-effort */ }
    return {
      pageTitle: (document.title || '').slice(0, 120),
      domain: location.hostname || '',
      pageLang: ((document.documentElement && document.documentElement.lang) || '').slice(0, 12),
      surrounding: surrounding.slice(0, 500)
    };
  }

  // Unambiguous script detection (used only to avoid no-op translations such
  // as Japanese→Japanese; Latin/Devanagari are too ambiguous to guess).
  function detectScriptLang(t) {
    if (!t) return null;
    if (/[\u3040-\u30ff]/.test(t)) return 'Japanese';   // kana
    if (/[\u4e00-\u9fff]/.test(t)) return 'Chinese';    // han only
    return null;
  }

  function updateCtxBtn() {
    if (!ctxBtn) return;
    ctxBtn.classList.toggle('on', !!settings.smartContext);
    ctxBtn.setAttribute('aria-pressed', String(!!settings.smartContext));
    ctxBtn.title = settings.smartContext
      ? 'Smart context ON — page title, site and nearby text are sent for better results. Click to disable.'
      : 'Smart context OFF — only the selected text is sent. Click to enable.';
  }

  function updateProviderLabel() {
    if (!panel) return;
    const small = panel.querySelector('#aiwa-provider');
    if (!small) return;
    if (settings.provider === 'openai') {
      let host = 'OpenAI-compatible';
      try { host = new URL(settings.openaiBaseUrl || 'https://api.openai.com/v1').hostname; } catch (_) {}
      small.textContent = host;
    } else {
      small.textContent = 'Gemini';
    }
  }

  function positionPanel() {    if (!panel || !bubble) return;
    panel.style.visibility = 'hidden';
    panel.style.display = 'flex';

    const b = bubble.getBoundingClientRect();
    const pw = panel.offsetWidth, ph = panel.offsetHeight;
    let x, y;

    if (b.left + b.width + 12 + pw < window.innerWidth - 8) x = b.right + 12;
    else x = b.left - 12 - pw;
    if (x < 8) x = Math.max(8, Math.min(window.innerWidth - pw - 8, b.left));

    y = b.top;
    y = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - ph - 8));

    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
    panel.style.visibility = 'visible';
  }

  function openPanel(opts) {
    opts = opts || {};
    if (!host) mount();
    if (!panel) buildPanel();

    panelOpen = true;
    updateBubbleState();
    if (lastSelection) input.value = lastSelection;
    autoGrow(); updateStats();
    positionPanel();
    requestAnimationFrame(positionPanel);
    if (opts.autoTranslate && activeTab === 'translate' && input.value.trim() && lastSelection && lastSelection !== lastAutoKey) {
      // Smart flip: avoid translating a language into itself (unambiguous scripts only)
      const dsl = detectScriptLang(input.value);
      if (dsl && dsl === curTarget) {
        curTarget = 'English';
        syncSelects();
      }
      lastAutoKey = lastSelection;
      runTask('translate');
    }
    try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); }
  }

  function closePanel() {
    const wasOpen = panelOpen;
    panelOpen = false;
    updateBubbleState();
    if (panel) panel.style.display = 'none';
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    clearSpeakState();
    if (wasOpen && bubble && settings.showBubble) {
      try { bubble.focus({ preventScroll: true }); } catch (_) { /* focus is best-effort */ }
    }
  }

  function updateBubbleState() {
    if (!bubble) return;
    bubble.classList.toggle('is-open', panelOpen);
    bubble.setAttribute('aria-expanded', String(panelOpen));
    bubble.setAttribute('aria-label', panelOpen ? 'Close AI Writer Assistant' : 'Open AI Writer Assistant');
    bubble.title = panelOpen
      ? 'AI Writer Assistant\n\nClick: close panel\nDrag: move\nRight-click: hide'
      : 'AI Writer Assistant\n\nClick: open panel\nDrag: move\nRight-click: hide';
  }

  // ------------------------------------------------------------------- tasks

  function buildPayload(task, text) {
    const effectiveCtx = settings.smartContext && !IS_SENSITIVE_SITE && lastCtx ? lastCtx : null;
    if (task === 'translate') return { text, sourceLang: curSource, targetLang: curTarget, pageContext: effectiveCtx };
    if (task === 'reword') return { text, tone: curTone, pageContext: effectiveCtx };
    if (task === 'compose') return { text, format: curFormat, pageContext: effectiveCtx };
    if (task === 'define') {
      const words = text.trim().split(/\s+/);
      const word = words.length <= 4 ? text.trim() : words[0];
      const context = (effectiveCtx && effectiveCtx.surrounding) || lastSelection || text;
      return { word, context, pageContext: effectiveCtx };
    }
    return { text, pageContext: effectiveCtx };
  }

  function updateUsageFooter(usage) {
    if (!usage || !panel) return;
    usageInfo = usage;
    const el = panel.querySelector('#aiwa-usage-note');
    if (el) el.textContent = `${usage.hourCount}/${usage.limitHour} req this hour`;
  }

  // ------------------------------------------------- history + file input

  function historyOutput(task, data) {
    if (!data) return '';
    if (Array.isArray(data.options)) return (data.options[0] && data.options[0].text) || '';
    if (task === 'define') return data.definition || '';
    if (task === 'coach') return (data.strengths || []).join('\n') || '';
    return '';
  }

  function loadHistory() {
    chrome.storage.local.get({ [HISTORY_KEY]: [] }, (s) => {
      history = Array.isArray(s[HISTORY_KEY]) ? s[HISTORY_KEY].slice(0, HISTORY_MAX) : [];
      renderHistory();
    });
  }

  function saveHistory() {
    chrome.storage.local.set({ [HISTORY_KEY]: history.slice(0, HISTORY_MAX) }, () => {
      if (chrome.runtime.lastError) showToast('History could not be saved in this browser.');
    });
  }

  function rememberHistory(task, source, data) {
    const output = historyOutput(task, data);
    if (!String(output || '').trim()) return;
    const tab = TABS.find((t) => t.id === task);
    history.unshift({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      task, label: tab ? tab.label : task,
      source: String(source || '').slice(0, 4000),
      output: String(output).slice(0, 8000),
      at: Date.now()
    });
    history = history.slice(0, HISTORY_MAX);
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    if (!historyEl) return;
    const count = historyEl.querySelector('.hist-count');
    if (count) count.textContent = `(${history.length})`;
    const list = historyEl.querySelector('.hist-list');
    if (!list) return;
    list.innerHTML = '';
    if (!history.length) {
      list.innerHTML = '<li class="hist-empty">No generations yet — results you create are saved here.</li>';
      return;
    }
    for (const item of history) {
      const li = document.createElement('li');
      li.className = 'hist-item';
      li.dataset.id = item.id;

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'hist-main';
      main.dataset.act = 'hist-load';
      main.title = 'Load this source and result';
      main.innerHTML =
        `<span class="hist-meta"><b>${esc(item.label || item.task)}</b>` +
        `<time>${esc(new Date(item.at).toLocaleString())}</time></span>` +
        `<span class="hist-snippet">${esc(String(item.output || '').replace(/\s+/g, ' ').slice(0, 90))}</span>`;

      const copy = document.createElement('button');
      copy.type = 'button'; copy.className = 'hist-copy'; copy.dataset.act = 'hist-copy';
      copy.textContent = 'Copy'; copy.title = 'Copy this result';

      const del = document.createElement('button');
      del.type = 'button'; del.className = 'hist-del'; del.dataset.act = 'hist-del';
      del.textContent = '✕'; del.title = 'Delete this entry'; del.setAttribute('aria-label', 'Delete history entry');

      li.append(main, copy, del);
      list.appendChild(li);
    }
  }

  function onHistoryClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const li = btn.closest('.hist-item');
    const entry = history.find((x) => x.id === (li && li.dataset.id));
    if (!entry) return;
    const act = btn.dataset.act;
    if (act === 'hist-copy') {
      copyText(entry.output).then(() => showToast('Copied from History.')).catch(() => showToast('Copy failed — select the text manually.'));
    } else if (act === 'hist-del') {
      history = history.filter((x) => x.id !== entry.id);
      saveHistory(); renderHistory(); showToast('Entry deleted from History.');
    } else if (act === 'hist-load') {
      input.value = entry.source || '';
      autoGrow(); updateStats();
      setTab(TABS.some((t) => t.id === entry.task) ? entry.task : 'translate');
      showToast('Loaded from History.');
    }
  }

  function loadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const notes = [];
    for (const file of files) {
      if (file.size > 2 * 1024 * 1024) {
        notes.push(`"${file.name}" is over 2 MB — paste the part you need.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        if (!text.trim()) notes.push(`"${file.name}" is empty.`);
        else {
          input.value = input.value ? `${input.value}\n\n${text}` : text;
          notes.push(`Loaded "${file.name}" (${text.length.toLocaleString()} chars).`);
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        showToast(notes.join(' '));
      };
      reader.onerror = () => {
        notes.push(`Couldn't read "${file.name}".`);
        showToast(notes.join(' '));
      };
      reader.readAsText(file);
    }
  }

  function runTask(task) {
    const text = (input.value || '').trim();
    if (!text) {
      input.classList.add('shake');
      setTimeout(() => input.classList.remove('shake'), 400);
      input.focus();
      return;
    }
    if (task === 'translate') {
      const target = (curTarget || '').trim();
      const lower = target.toLowerCase();
      if (!target || ['auto', 'auto-detect', 'same', 'same as input', 'none'].includes(lower)) {
        showToast('Choose an explicit target language before translating.');
        setTab('translate');
        return;
      }
    }
    const submittedText = text;
    const version = (requestVersions[task] || 0) + 1;
    requestVersions[task] = version;
    busy[task] = true;
    streamPreview[task] = '';
    if (primaryBtn) primaryBtn.disabled = true;
    if (task === activeTab) renderResults();

    const finish = (res) => {
      if (version !== requestVersions[task] || input.value.trim() !== submittedText) return;
      busy[task] = false;
      streamPreview[task] = '';
      if (primaryBtn) primaryBtn.disabled = false;
      if (!res) results[task] = { error: 'No response from the extension. Try reloading the page.' };
      else if (!res.ok) results[task] = { error: res.error || 'Request failed.' };
      else {
        results[task] = { data: res.data };
        rememberHistory(task, submittedText, res.data);
        if (res.usage) updateUsageFooter(res.usage);
      }
      if (task === activeTab) renderResults();
    };

    const payload = buildPayload(task, text);
    if (typeof chrome.runtime.connect === 'function') {
      try {
        const port = chrome.runtime.connect({ name: 'AIWA_TASK_STREAM' });
        let settled = false;
        port.onMessage.addListener((m) => {
          if (version !== requestVersions[task] || input.value.trim() !== submittedText) {
            settled = true; try { port.disconnect(); } catch (_) {} return;
          }
          if (m.type === 'CHUNK') {
            streamPreview[task] = m.text || '';
            if (task === activeTab) renderResults();
          } else if (m.type === 'DONE') {
            settled = true; try { port.disconnect(); } catch (_) {}
            finish({ ok: true, data: m.data, usage: m.usage });
          } else if (m.type === 'ERROR') {
            settled = true; try { port.disconnect(); } catch (_) {}
            finish({ ok: false, error: m.error });
          }
        });
        port.onDisconnect.addListener(() => {
          if (!settled) {
            chrome.runtime.sendMessage({ type: 'AIWA_TASK', task, payload })
              .then(finish)
              .catch((err) => finish({ ok: false, error: (err && err.message) || String(err) }));
          }
        });
        port.postMessage({ type: 'START', task, payload });
        return;
      } catch (_) { /* fall back to sendMessage */ }
    }

    chrome.runtime.sendMessage({ type: 'AIWA_TASK', task, payload })
      .then(finish)
      .catch((err) => finish({ ok: false, error: (err && err.message) || String(err) }));
  }

  // ----------------------------------------------------------------- results

  function renderResults() {
    if (!resultsEl) return;
    renderResultsInner();
    if (panelOpen) requestAnimationFrame(() => { if (panelOpen) positionPanel(); });
  }

  function renderResultsInner() {
    const task = activeTab;
    const state = results[task];

    if (busy[task]) {
      const labels = { translate: 'Translating…', grammar: 'Fixing…', reword: 'Rewording…', define: 'Looking up…', coach: 'Analyzing…', shorten: 'Shortening…', expand: 'Expanding…', summarize: 'Summarizing…', compose: 'Drafting…' };
      const preview = streamPreview[task] ? `<div class="stream-pre">${esc(streamPreview[task].slice(-260))}</div>` : '';
      resultsEl.innerHTML = `
        <div class="loading">
          <div class="load-line"><span class="spinner"></span>${labels[task] || 'Working…'}</div>
          ${preview || `<div class="sk-card">
            <div class="sk" style="width:24%"></div>
            <div class="sk" style="width:94%;margin-top:10px"></div>
            <div class="sk" style="width:62%;margin-top:7px"></div>
          </div>
          <div class="sk-card">
            <div class="sk" style="width:18%"></div>
            <div class="sk" style="width:88%;margin-top:10px"></div>
            <div class="sk" style="width:48%;margin-top:7px"></div>
          </div>`}
        </div>`;
      return;
    }

    if (!state) {
      const hints = {
        translate: { t: 'Ready to translate', d: 'Select text on any page and tap the bubble — it translates instantly.' },
        grammar: { t: 'Polish your writing', d: 'Select or paste text, then run Fix Grammar for corrections with explanations.' },
        reword: { t: 'Find the right tone', d: 'Pick a tone and get three fresh ways to say the same thing.' },
        define: { t: 'Look up a word', d: 'Select a word on the page and run Define for meaning, synonyms and usage.' },
        coach: { t: 'Get writing feedback', d: 'Run Analyze for a clarity score, detected tone, strengths and fixes.' },
        shorten: {t: 'Make every word count', d: 'Get concise versions that preserve your meaning and important details.'},
        expand: {t: 'Develop your ideas', d: 'Expand a rough idea into polished writing without inventing facts.'},
        summarize: {t: 'Understand text faster', d: 'Turn long passages into key takeaways and a brief executive summary.'},
        compose: {t: 'Start with a clear brief', d: 'Describe what you need. Get professional emails, replies, outlines or social drafts.'}
      };
      const h = hints[task] || { t: 'Ready', d: '' };
      resultsEl.innerHTML = `
        <div class="empty">
          <div class="empty-ico">${ICON_SPARK}</div>
          <b>${h.t}</b>
          <p>${h.d}</p>
        </div>`;
      return;
    }

    if (state.error) {
      resultsEl.innerHTML = `<div class="err"><b>Something went wrong.</b><br>${esc(state.error)}<button data-act="settings">Open settings</button></div>`;
      return;
    }

    const factNote = state.data && state.data._factRepaired
      ? '<div class="fact-note">Fact check: removed AM/PM that the source did not contain.</div>' : '';
    if (task === 'translate') resultsEl.innerHTML = factNote + renderTranslate(state.data);
    else if (['grammar','reword','shorten','expand'].includes(task)) resultsEl.innerHTML = factNote + renderOptions(state.data);
    else if (task === 'define') resultsEl.innerHTML = factNote + renderDefine(state.data);
    else if (task === 'coach') resultsEl.innerHTML = factNote + renderCoach(state.data);
    else if (task === 'summarize' || task === 'compose') resultsEl.innerHTML = factNote + renderTranslate(state.data);
  }

  function renderTranslate(data) {
    const options = (data && data.options) || [];
    if (!options.length) return `<div class="empty"><div class="empty-ico">${ICON_SPARK}</div><b>No result returned</b><p>Try a different selection or run it again.</p></div>`;
    const det = (curSource === 'Auto-detect' && data.sourceLanguage)
      ? `<div class="detected">${ICON_GLOBE}Detected <b>${esc(data.sourceLanguage)}</b></div>`
      : '';
    return det + options.map((o, i) => `
      <div class="card">
        <span class="chip">${esc(o.nuance || 'Option ' + (i + 1))}</span>
        <p class="txt">${esc(o.text)}</p>
        <div class="acts">
          <button class="ic" data-act="speak" data-i="${i}" data-task="${activeTab}" aria-label="Read result aloud" title="Listen">${ICON_SPEAK}</button>
          <button class="replace-btn" data-act="replace" data-i="${i}" data-task="${activeTab}" title="Apply this result to the last editable selection">Apply to field</button>
          <button class="ic" data-act="copy" data-i="${i}" data-task="${activeTab}" aria-label="Copy result" title="Copy">${ICON_COPY}</button>
        </div>
      </div>`).join('');
  }

  function renderOptions(data) {
    const options = (data && data.options) || [];
    if (!options.length) return `<div class="empty"><div class="empty-ico">${ICON_SPARK}</div><b>No suggestions returned</b><p>Try rewriting the input or run it again.</p></div>`;
    return options.map((o, i) => `
      <div class="card">
        ${options.length > 1 ? `<span class="chip">${i === 0 ? 'Suggested' : 'Alt ' + i}</span>` : ''}
        <p class="txt" style="${i === 0 && options.length > 1 ? 'font-weight:600;' : ''}">${esc(o.text)}</p>
        ${(o.explanations || []).length ? `<ul class="exps">${o.explanations.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        <div class="acts">
          <button class="ic" data-act="speak" data-i="${i}" data-task="${activeTab}" title="Listen">${ICON_SPEAK}</button>
          <button class="replace-btn" data-act="replace" data-i="${i}" data-task="${activeTab}" title="Apply this result to the last editable selection">Apply to field</button>
          <button class="ic" data-act="copy" data-i="${i}" data-task="${activeTab}" aria-label="Copy result" title="Copy">${ICON_COPY}</button>
        </div>
      </div>`).join('');
  }

  function renderDefine(data) {
    if (!data || !data.word) return `<div class="empty"><div class="empty-ico">${ICON_SPARK}</div><b>No definition returned</b><p>Try selecting a single word.</p></div>`;
    const syns = (data.synonyms || []);
    return `
      <div class="card">
        <div class="def-row">
          <div class="def-word">${esc(data.word)}</div>
          <button class="ic" data-act="speak-word" title="Listen">${ICON_SPEAK}</button>
        </div>
        <p class="def-p">${esc(data.definition)}</p>
        ${syns.length ? `<div class="lbl">Synonyms · tap to look up</div><div class="syns">${syns.map((s) => `<button class="syn" data-act="syn" data-word="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
        ${data.usageExample ? `<div class="lbl">Usage</div><div class="usage"><p>“${esc(data.usageExample)}”</p></div>` : ''}
      </div>`;
  }

  function renderCoach(data) {
    if (!data || typeof data.score !== 'number') return `<div class="empty"><div class="empty-ico">${ICON_SPARK}</div><b>No analysis returned</b><p>Try a longer passage or run it again.</p></div>`;
    const score = Math.max(0, Math.min(100, Math.round(data.score)));
    const color = score > 80 ? '#667A54' : score > 50 ? '#A57A2C' : '#A34C41';
    const C = 2 * Math.PI * 30;
    const strengths = data.strengths || [];
    const suggestions = data.suggestions || [];
    return `
      <div class="coach-top">
        <div class="score-card">
          <div class="lbl">Clarity</div>
          <div class="ring">
            <svg viewBox="0 0 76 76">
              <circle class="bg" cx="38" cy="38" r="30"></circle>
              <circle class="fg" cx="38" cy="38" r="30" stroke="${color}"
                stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C - (C * score) / 100).toFixed(1)}"></circle>
            </svg>
            <span>${score}</span>
          </div>
        </div>
        <div class="tone-card">
          <div class="lbl">Detected tone</div>
          <strong>${esc(data.tone || '—')}</strong>
        </div>
      </div>
      ${strengths.length ? `<div class="sec"><div class="lbl"><span class="dot" style="background:#667A54"></span>Key strengths</div>
        ${strengths.map((s) => `<div class="item"><span class="badge g">${ICON_CHECK}</span><p>${esc(s)}</p></div>`).join('')}</div>` : ''}
      ${suggestions.length ? `<div class="sec"><div class="lbl"><span class="dot" style="background:#A57A2C"></span>Suggestions</div>
        ${suggestions.map((s) => `<div class="item"><span class="badge a">!</span><p>${esc(s)}</p></div>`).join('')}</div>` : ''}`;
  }

  // Safely remember a selection inside a REAL editable field. We never capture
  // password values, invisible input types, or text inside our own Shadow DOM.
  function rememberEditable() {
    const el = document.activeElement;
    if (!el || el === host || (root && root.contains(el))) return;
    if ((el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) &&
        (el instanceof HTMLTextAreaElement || ['text','search','url','tel'].includes(el.type))) {
      const begin = el.selectionStart, end = el.selectionEnd;
      if (begin == null || end == null || end <= begin) return;
      const selected = el.value.slice(begin,end);
      if (!selected || selected.length > MAX_SEL) return;
      editableSnapshot = {kind:'input', el, begin, end, original:selected, originalValue:el.value};
      lastSelection = selected; lastCtx = captureContext(selected);
      return;
    }
    if (el.isContentEditable) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) return;
      const original = range.toString();
      if (!original || original.length > MAX_SEL) return;
      editableSnapshot = {kind:'rich', el, range:range.cloneRange(), original};
      lastSelection = original; lastCtx = captureContext(original);
    }
  }

  function applyToField(text) {
    const snap = editableSnapshot;
    if (!snap || !text) return 'Select some text in an editable field before using Apply.';
    const el = snap.el;
    if (!el.isConnected || el.disabled || el.readOnly) return 'The original editable field is no longer available.';
    try {
      if (snap.kind === 'input') {
        if (el.value !== snap.originalValue) return 'The field changed since selection. Select the text again.';
        el.focus();
        const nextVal = el.value.slice(0, snap.begin) + text + el.value.slice(snap.end);
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) {
          setter.call(el, nextVal);
          const caret = snap.begin + text.length;
          try { el.setSelectionRange(caret, caret); } catch (_) {}
        } else {
          el.setRangeText(text, snap.begin, snap.end, 'end');
        }
        el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertReplacementText' }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        if (!el.isContentEditable || !snap.range.commonAncestorContainer.isConnected ||
            snap.range.toString() !== snap.original) return 'The original selection changed. Select it again.';
        el.focus();
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(snap.range); }
        let inserted = false;
        try { inserted = document.execCommand('insertText', false, text); } catch (_) { inserted = false; }
        if (!inserted) {
          const range = snap.range.cloneRange();
          range.deleteContents();
          const node = document.createTextNode(text);
          range.insertNode(node);
          range.setStartAfter(node); range.collapse(true);
          if (sel) { sel.removeAllRanges(); sel.addRange(range); }
          el.dispatchEvent(new Event('input', { bubbles: true, inputType: 'insertReplacementText' }));
        }
      }
      editableSnapshot = null;
      updateStats();
      return 'Applied to the original writing field.';
    } catch (_) { return 'This editor blocks direct replacement. Use Copy instead.'; }
  }

  // ------------------------------------------------------- results interactions

  function onResultsClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;

    if (act === 'settings') {
      openOptions();
    } else if (act === 'replace') {
      const text = getTextFor(btn);
      const outcome = applyToField(text);
      showToast(outcome);
    } else if (act === 'copy') {
      const text = getTextFor(btn);
      copyText(text).then(() => {
        btn.innerHTML = ICON_CHECK;
        setTimeout(() => { btn.innerHTML = ICON_COPY; }, 1200);
      }).catch(() => showToast('Copy failed. Select the result and copy it manually.'));
    } else if (act === 'speak') {
      const task = btn.dataset.task;
      const i = parseInt(btn.dataset.i, 10) || 0;
      const d = results[task] && results[task].data;
      const opt = d && d.options && d.options[i];
      const detected = opt ? detectScriptLang(opt.text) : null;
      const lang = task === 'translate' ? curTarget : (detected || 'English');
      if (opt) toggleSpeak(opt.text, BCP47[lang] || 'en-US', btn);
    } else if (act === 'speak-word') {
      const d = results.define && results.define.data;
      if (d) toggleSpeak(`${d.word}. ${d.definition}`, 'en-US', btn);
    } else if (act === 'syn') {
      const w = btn.dataset.word;
      if (w) {
        input.value = w;
        lastSelection = w;
        autoGrow();
        runTask('define');
      }
    }
  }

  function getTextFor(btn) {
    const task = btn.dataset.task;
    const i = parseInt(btn.dataset.i, 10) || 0;
    const d = results[task] && results[task].data;
    if (d && d.options && d.options[i]) return d.options[i].text || '';
    return '';
  }

  function openOptions() {
    try { chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }); } catch (_) { /* extension context is gone */ }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
    }
    return Promise.resolve().then(() => legacyCopy(text));
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    if (!ok) throw new Error('Clipboard copy was not allowed.');
  }

  // ------------------------------------------------------------------ speech

  function clearSpeakState() {
    if (speakBtn) {
      speakBtn.classList.remove('speaking');
      speakBtn = null;
    }
  }

  function toggleSpeak(text, lang, btn) {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;

    if (synth.speaking || synth.pending) {
      synth.cancel();
      const wasBtn = speakBtn === btn;
      clearSpeakState();
      if (wasBtn) return; // second click = stop
    }

    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1;
    u.onend = u.onerror = () => clearSpeakState();
    speakBtn = btn;
    btn.classList.add('speaking');
    synth.speak(u);
  }

  // ------------------------------------------------------------------- toast

  function showToast(message, opts) {
    if (!toastEl) return;
    opts = opts || {};
    clearTimeout(toastTimer);
    toastEl.innerHTML = `<span>${esc(message)}</span>` + (opts.undo ? `<button>Undo</button>` : '');
    if (opts.undo) {
      toastEl.querySelector('button').addEventListener('click', () => {
        opts.undo();
        toastEl.classList.remove('show');
      });
    }
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => { toastEl.classList.remove('show'); }, 6000);
  }

  // -------------------------------------------------------------- global wiring

  // Track page selections so the bubble can auto-fill, and capture smart context.
  let selTimer = null;
  document.addEventListener('keyup', rememberEditable, true);
  document.addEventListener('mouseup', rememberEditable, true);
  document.addEventListener('select', rememberEditable, true);
  document.addEventListener('selectionchange', () => {
    rememberEditable();
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      let s = '';
      let rect = null;
      try {
        const sel = window.getSelection();
        s = String(sel || '');
        if (sel && sel.rangeCount && !sel.isCollapsed && !(root && root.contains(sel.anchorNode))) {
          rect = sel.getRangeAt(0).getBoundingClientRect();
        }
      } catch (_) {}
      s = s.trim();
      if (s && !(root && root.contains(window.getSelection()?.anchorNode))) {
        lastSelection = s.length > MAX_SEL ? s.slice(0, MAX_SEL) : s;
        lastCtx = captureContext(lastSelection);
        if (rect && !isSitePaused()) {
          if (!host && settings.showBubble) mount();
          showSelBarAt(rect);
        }
      } else {
        hideSelBar();
      }
    }, 200);
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) {
      closePanel();
      e.stopPropagation();
    }
  }, true);

  window.addEventListener('resize', () => {
    if (bubble && settings.showBubble) {
      clampPos();
      bubble.style.left = curX + 'px';
      bubble.style.top = curY + 'px';
    }
    if (panelOpen) positionPanel();
  });

  // Toolbar icon → TOGGLE_PANEL or context menu → RUN_CONTEXT_TASK.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return undefined;
    if (msg.type === 'TOGGLE_PANEL') {
      if (panelOpen) closePanel();
      else openPanel({ autoTranslate: true });
      sendResponse({ ok: true });
    } else if (msg.type === 'RUN_CONTEXT_TASK' && msg.task) {
      if (msg.text) lastSelection = String(msg.text).slice(0, MAX_SEL);
      hideSelBar();
      openPanel({ autoTranslate: false });
      setTab(msg.task);
      if (input.value.trim()) runTask(msg.task);
      sendResponse({ ok: true });
    }
    return undefined;
  });
})();
