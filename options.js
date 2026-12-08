// Options page: provider selection (Gemini / OpenAI-compatible), auto model
// fetching, key testing, languages, bubble + smart-context toggles.

'use strict';

const LANGS = ['English', 'Nepali', 'Nepal Bhasa (Newari)', 'Hindi', 'Spanish', 'French', 'German', 'Chinese', 'Japanese'];

// Must match BUBBLE_THEMES in content.js and THEMES in tools/gen-icons.cjs
const ICON_THEMES = [
  { id: 'black',   label: 'Black',   css: 'linear-gradient(135deg,#2E2A23,#0A0908)', fg: '#F6F0E3' },
  { id: 'white',   label: 'White',   css: 'linear-gradient(135deg,#FFFFFF,#E7DFD0)', fg: '#171512' },
  { id: 'indigo',  label: 'Indigo',  css: 'linear-gradient(135deg,#818CF8,#4F46E5)', fg: '#FFFFFF' },
  { id: 'sky',     label: 'Sky',     css: 'linear-gradient(135deg,#38BDF8,#0284C7)', fg: '#FFFFFF' },
  { id: 'emerald', label: 'Emerald', css: 'linear-gradient(135deg,#34D399,#059669)', fg: '#FFFFFF' },
  { id: 'rose',    label: 'Rose',    css: 'linear-gradient(135deg,#FB7185,#E11D48)', fg: '#FFFFFF' },
  { id: 'amber',   label: 'Amber',   css: 'linear-gradient(135deg,#FBBF24,#D97706)', fg: '#FFFFFF' }
];

const BUBBLE_SIZE_DEFAULT = 48;
const BUBBLE_SIZE_MIN = 36;
const BUBBLE_SIZE_MAX = 64;

let selectedTheme = 'indigo';

const $ = (id) => document.getElementById(id);

function clampBubbleSize(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? Math.min(BUBBLE_SIZE_MAX, Math.max(BUBBLE_SIZE_MIN, Math.round(numeric)))
    : BUBBLE_SIZE_DEFAULT;
}

function renderSizePreview() {
  const range = $('bubbleSize');
  if (!range) return;
  const size = clampBubbleSize(range.value);
  const pct = ((size - BUBBLE_SIZE_MIN) / (BUBBLE_SIZE_MAX - BUBBLE_SIZE_MIN)) * 100;
  $('bubbleSizeValue').textContent = size + ' px';
  range.style.setProperty('--p', pct.toFixed(1) + '%');

  const theme = ICON_THEMES.find((t) => t.id === selectedTheme) || ICON_THEMES[0];
  const preview = $('sizePreview');
  preview.style.width = size + 'px';
  preview.style.height = size + 'px';
  preview.style.background = theme.css;
  preview.style.color = theme.fg || '#fff';
  const icon = preview.querySelector('svg');
  const iconSize = Math.round(size * 0.48);
  icon.style.width = iconSize + 'px';
  icon.style.height = iconSize + 'px';
}

function renderSwatches() {
  $('swatches').innerHTML = ICON_THEMES.map((t) => `
    <button class="swatch ${t.id === selectedTheme ? 'on' : ''}" data-theme="${t.id}" type="button"
      aria-pressed="${t.id === selectedTheme}" title="${t.label} theme">
      <div class="chip" style="background:${t.css}"></div>
      <span>${t.label}</span>
    </button>`).join('');
  $('swatches').querySelectorAll('.swatch').forEach((b) =>
    b.addEventListener('click', () => {
      selectedTheme = b.dataset.theme;
      renderSwatches();
      renderSizePreview();
      markDirty();
    }));
}

function fillSelect(sel, values, selected) {
  sel.innerHTML = values.map((v) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${v}</option>`).join('');
}

// Populates a model dropdown: defaults + fetched list + whatever is saved.
function fillModels(sel, models, saved, defaultLabel) {
  const opts = [];
  if (defaultLabel) opts.push({ v: '', label: defaultLabel });
  if (saved) opts.push({ v: saved, label: saved }); // keep saved value even if not in the fetched list
  for (const m of models || []) {
    if (m !== saved) opts.push({ v: m, label: m });
  }
  sel.replaceChildren(...opts.map((o) => { const el = document.createElement('option'); el.value = o.v; el.textContent = o.label; el.selected = o.v === (saved || ''); return el; }));
}

function currentProvider() {
  return document.querySelector('.prov-tab.on').dataset.prov;
}

function setProvider(prov) {
  document.querySelectorAll('.prov-tab').forEach((t) => {
    const on = t.dataset.prov === prov;
    t.classList.toggle('on', on);
    t.setAttribute('aria-pressed', String(on));
  });
  $('geminiSection').style.display = prov === 'gemini' ? '' : 'none';
  $('openaiSection').style.display = prov === 'openai' ? '' : 'none';
}

// Section navigation: one settings group visible at a time.
function setSection(id) {
  document.querySelectorAll('.nav-item').forEach((b) => {
    const on = b.dataset.sec === id;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.panel[data-panel]').forEach((p) => {
    p.hidden = p.dataset.panel !== id;
  });
  try { localStorage.setItem('aiwaOptionsSection', id); } catch (_) { /* storage may be unavailable */ }
}

function markDirty() {
  const hint = $('saveHint');
  if (!hint || hint.dataset.dirty === 'true') return;
  hint.dataset.dirty = 'true';
  hint.classList.add('is-dirty');
  hint.textContent = 'You have unsaved changes.';
}

function markClean() {
  const hint = $('saveHint');
  if (!hint) return;
  hint.dataset.dirty = 'false';
  hint.classList.remove('is-dirty');
  hint.textContent = 'Keys remain device-local; preferences can sync.';
}

async function migrateSecrets() {
  const [local, synced] = await Promise.all([
    chrome.storage.local.get(['apiKey','openaiApiKey']),
    chrome.storage.sync.get(['apiKey','openaiApiKey'])
  ]);
  const moved = {};
  for (const k of ['apiKey','openaiApiKey']) if (!local[k] && synced[k]) moved[k] = synced[k];
  if (Object.keys(moved).length) await chrome.storage.local.set(moved);
  await chrome.storage.sync.remove(['apiKey','openaiApiKey']);
}

async function load() {
  await migrateSecrets();
  const [syncSettings, localSecrets] = await Promise.all([chrome.storage.sync.get({
    provider: 'gemini',
    apiKey: '',
    model: '',
    coachModel: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiApiKey: '',
    openaiModel: '',
    openaiCoachModel: '',
    sourceLang: 'Auto-detect',
    targetLang: 'Nepali',
    showBubble: true,
    smartContext: false,
    iconTheme: 'indigo',
    bubbleSize: BUBBLE_SIZE_DEFAULT
  }), chrome.storage.local.get({apiKey:'', openaiApiKey:''})]);
  const s = {...syncSettings, ...localSecrets};

  setProvider(s.provider);
  $('apiKey').value = s.apiKey || '';
  fillModels($('model'), null, s.model, 'Default (gemini-3.8-flash)');
  fillModels($('coachModel'), null, s.coachModel, 'Default (gemini-3.8-flash)');
  $('openaiBaseUrl').value = s.openaiBaseUrl || '';
  $('openaiApiKey').value = s.openaiApiKey || '';
  fillModels($('openaiModel'), null, s.openaiModel, '— fetch models —');
  fillModels($('openaiCoachModel'), null, s.openaiCoachModel, 'Same as above');

  fillSelect($('sourceLang'), ['Auto-detect', ...LANGS], s.sourceLang);
  fillSelect($('targetLang'), LANGS, s.targetLang);
  $('showBubble').checked = s.showBubble !== false;
  $('smartContext').checked = s.smartContext !== false;
  selectedTheme = ICON_THEMES.some((t) => t.id === s.iconTheme) ? s.iconTheme : 'indigo';
  renderSwatches();
  $('bubbleSize').value = String(clampBubbleSize(s.bubbleSize));
  renderSizePreview();

  // Best-effort auto-fetch so dropdowns are populated on first open.
  if (s.provider === 'gemini') fetchGeminiModels(true);
  else if (s.openaiApiKey) fetchOpenaiModels(true);
}

async function save() {
  await chrome.storage.sync.set({
    provider: currentProvider(),
    model: $('model').value,
    coachModel: $('coachModel').value,
    openaiBaseUrl: $('openaiBaseUrl').value.trim() || 'https://api.openai.com/v1',
    openaiModel: $('openaiModel').value,
    openaiCoachModel: $('openaiCoachModel').value,
    sourceLang: $('sourceLang').value,
    targetLang: $('targetLang').value,
    showBubble: $('showBubble').checked,
    smartContext: $('smartContext').checked,
    iconTheme: selectedTheme,
    bubbleSize: clampBubbleSize($('bubbleSize').value)
  });
  await chrome.storage.local.set({apiKey: $('apiKey').value.trim(), openaiApiKey: $('openaiApiKey').value.trim()});
  await chrome.storage.sync.remove(['apiKey','openaiApiKey']);
  markClean();
  const note = $('saveNote');
  note.classList.add('show');
  setTimeout(() => note.classList.remove('show'), 1600);
}

// ---------------------------------------------------------------- key tests

async function testKey(provider) {
  const status = provider === 'gemini' ? $('geminiStatus') : $('openaiStatus');
  const btn = provider === 'gemini' ? $('testGeminiBtn') : $('testOpenaiBtn');
  status.className = 'status busy';
  status.textContent = 'Testing…';
  btn.disabled = true;
  try {
    const msg = { type: 'TEST_KEY', provider };
    if (provider === 'gemini') msg.apiKey = $('apiKey').value;
    else { msg.apiKey = $('openaiApiKey').value; msg.baseUrl = $('openaiBaseUrl').value.trim(); }
    const res = await chrome.runtime.sendMessage(msg);
    if (res && res.ok) {
      status.className = 'status ok';
      status.textContent = `✓ ${res.info || 'Key works.'}`;
    } else {
      status.className = 'status err';
      status.textContent = '✗ ' + ((res && res.error) || 'Failed');
    }
  } catch (e) {
    status.className = 'status err';
    status.textContent = '✗ ' + ((e && e.message) || String(e));
  } finally {
    btn.disabled = false;
  }
}

// ------------------------------------------------------------- model fetching

async function fetchGeminiModels(silent) {
  const status = $('geminiStatus');
  if (!silent) { status.className = 'status busy'; status.textContent = 'Fetching models…'; }
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'FETCH_MODELS', provider: 'gemini', apiKey: $('apiKey').value
    });
    if (!res || !res.ok) throw new Error((res && res.error) || 'Failed');
    const savedModel = $('model').value;
    const savedCoach = $('coachModel').value;
    fillModels($('model'), res.models, savedModel, 'Default (gemini-3.8-flash)');
    fillModels($('coachModel'), res.models, savedCoach, 'Default (gemini-3.8-flash)');
    status.className = 'status ok';
    status.textContent = `✓ ${res.models.length} models fetched`;
  } catch (e) {
    status.className = 'status err';
    status.textContent = '✗ ' + ((e && e.message) || String(e));
  }
}

async function fetchOpenaiModels(silent) {
  const status = $('openaiStatus');
  if (!silent) { status.className = 'status busy'; status.textContent = 'Fetching models…'; }
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'FETCH_MODELS', provider: 'openai',
      apiKey: $('openaiApiKey').value,
      baseUrl: $('openaiBaseUrl').value.trim() || 'https://api.openai.com/v1'
    });
    if (!res || !res.ok) throw new Error((res && res.error) || 'Failed');
    const savedModel = $('openaiModel').value;
    const savedCoach = $('openaiCoachModel').value;
    fillModels($('openaiModel'), res.models, savedModel, '');
    fillModels($('openaiCoachModel'), res.models, savedCoach, 'Same as above');
    status.className = 'status ok';
    status.textContent = `✓ ${res.models.length} models fetched`;
  } catch (e) {
    status.className = 'status err';
    status.textContent = '✗ ' + ((e && e.message) || String(e));
  }
}

// ---------------------------------------------------------------------- misc

async function resetPos() {
  await chrome.storage.local.remove('bubblePos');
  const btn = $('resetPosBtn');
  const old = btn.textContent;
  btn.textContent = 'Position reset ✓';
  setTimeout(() => { btn.textContent = old; }, 1500);
}

document.addEventListener('DOMContentLoaded', () => {
  load().catch((e) => { $('geminiStatus').className = 'status err'; $('geminiStatus').textContent = 'Settings could not load: ' + e.message; });

  const navItems = [...document.querySelectorAll('.nav-item')];
  let saved = 'provider';
  try { saved = localStorage.getItem('aiwaOptionsSection') || 'provider'; } catch (_) { /* ignore */ }
  setSection(navItems.some((n) => n.dataset.sec === saved) ? saved : 'provider');
  navItems.forEach((btn, idx) => {
    btn.addEventListener('click', () => setSection(btn.dataset.sec));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1;
        const next = (idx + dir + navItems.length) % navItems.length;
        navItems[next].focus();
        setSection(navItems[next].dataset.sec);
      }
    });
  });

  document.addEventListener('input', markDirty, true);
  document.addEventListener('change', markDirty, true);

  document.querySelectorAll('.prov-tab').forEach((t) =>
    t.addEventListener('click', () => {
      setProvider(t.dataset.prov);
      markDirty();
      if (t.dataset.prov === 'gemini' && $('model').options.length <= 1) fetchGeminiModels(true);
      if (t.dataset.prov === 'openai' && $('openaiModel').options.length <= 1) fetchOpenaiModels(true);
    }));

  document.querySelectorAll('.preset').forEach((b) =>
    b.addEventListener('click', () => { $('openaiBaseUrl').value = b.dataset.url; markDirty(); }));

  document.querySelectorAll('.eye').forEach((btn) =>
    btn.addEventListener('click', () => {
      const field = $(btn.dataset.for);
      if (!field) return;
      const show = field.type === 'password';
      field.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Hide API key' : 'Show API key');
    }));

  $('saveBtn').addEventListener('click', save);
  $('testGeminiBtn').addEventListener('click', () => testKey('gemini'));
  $('testOpenaiBtn').addEventListener('click', () => testKey('openai'));
  $('fetchGeminiBtn').addEventListener('click', () => fetchGeminiModels(false));
  $('fetchOpenaiBtn').addEventListener('click', () => fetchOpenaiModels(false));
  $('resetPosBtn').addEventListener('click', resetPos);
  $('bubbleSize').addEventListener('input', renderSizePreview);
  $('apiKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') testKey('gemini'); });
  $('openaiApiKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') testKey('openai'); });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  });
});
