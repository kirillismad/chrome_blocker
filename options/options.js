'use strict';

// ─── Crypto ────────────────────────────────────────────────────────────────

async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Validation ────────────────────────────────────────────────────────────

const DOMAIN_RE = /^(\*\.)?([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

function isValidDomain(input) {
  return DOMAIN_RE.test(input);
}

// ─── declarativeNetRequest ─────────────────────────────────────────────────

const RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script',
  'image', 'font', 'object', 'xmlhttprequest',
  'ping', 'media', 'websocket', 'other',
];

async function rebuildRules(sites) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map(r => r.id);

  const addRules = sites.map((site, i) => ({
    id: i + 1,
    priority: 1,
    action: { type: 'block' },
    condition: {
      urlFilter: `||${site}`,
      resourceTypes: RESOURCE_TYPES,
    },
  }));

  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
}

// ─── Storage ───────────────────────────────────────────────────────────────

async function getSites() {
  const { blockedSites = [] } = await chrome.storage.local.get('blockedSites');
  return blockedSites;
}

async function saveSites(sites) {
  await chrome.storage.local.set({ blockedSites: sites });
  await rebuildRules(sites);
}

// ─── UI helpers ────────────────────────────────────────────────────────────

function showSection(id) {
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

function showError(id, msg) {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError(id) {
  document.getElementById(id).classList.add('hidden');
}

// ─── Site list rendering ───────────────────────────────────────────────────

function renderSites(sites) {
  const list = document.getElementById('site-list');
  const empty = document.getElementById('empty-state');

  list.innerHTML = '';

  if (sites.length === 0) {
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');

  sites.forEach(site => {
    const li = document.createElement('li');
    li.className = 'site-item';

    const span = document.createElement('span');
    span.textContent = site;

    const btn = document.createElement('button');
    btn.className = 'btn btn-remove';
    btn.textContent = '×';
    btn.title = 'Remove';
    btn.addEventListener('click', async () => {
      const confirmed = await confirmPassword();
      if (!confirmed) return;
      const current = await getSites();
      const updated = current.filter(s => s !== site);
      await saveSites(updated);
      renderSites(updated);
    });

    li.append(span, btn);
    list.appendChild(li);
  });
}

// ─── Setup form ────────────────────────────────────────────────────────────

function initSetupForm() {
  document.getElementById('form-setup').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError('setup-error');

    const password = document.getElementById('setup-password').value;
    const confirm = document.getElementById('setup-confirm').value;

    if (password.length < 4) {
      showError('setup-error', 'Password must be at least 4 characters');
      return;
    }
    if (password !== confirm) {
      showError('setup-error', 'Passwords do not match');
      return;
    }

    const hash = await sha256(password);
    await chrome.storage.local.set({ passwordHash: hash });
    openMain();
  });
}

// ─── Password modal ────────────────────────────────────────────────────────

// Resolves with true if password correct, false if cancelled.
function confirmPassword() {
  return new Promise((resolve) => {
    const overlay = document.getElementById('modal-overlay');
    const form    = document.getElementById('form-modal');
    const input   = document.getElementById('modal-password');
    const cancel  = document.getElementById('modal-cancel');

    input.value = '';
    hideError('modal-error');
    overlay.classList.remove('hidden');
    input.focus();

    function cleanup() {
      overlay.classList.add('hidden');
      form.removeEventListener('submit', onSubmit);
      cancel.removeEventListener('click', onCancel);
    }

    async function onSubmit(e) {
      e.preventDefault();
      hideError('modal-error');
      const { passwordHash } = await chrome.storage.local.get('passwordHash');
      const hash = await sha256(input.value);
      if (hash !== passwordHash) {
        showError('modal-error', 'Incorrect password');
        input.value = '';
        input.focus();
        return;
      }
      cleanup();
      resolve(true);
    }

    function onCancel() {
      cleanup();
      resolve(false);
    }

    form.addEventListener('submit', onSubmit);
    cancel.addEventListener('click', onCancel);
  });
}

// ─── Import / Export ───────────────────────────────────────────────────────

function exportSites(sites) {
  const content = sites.join('\n');
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'blocked-sites.txt';
  a.click();
  URL.revokeObjectURL(url);
}

async function importSites(file) {
  const text = await file.text();
  let lines;

  // Support both plain text (one domain per line) and JSON array
  const trimmed = text.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) throw new Error();
      lines = parsed.map(String);
    } catch {
      return { error: 'Invalid JSON — expected an array of domains' };
    }
  } else {
    lines = trimmed.split(/\r?\n/);
  }

  const valid = [];
  const invalid = [];
  for (const line of lines) {
    const domain = line.trim().toLowerCase();
    if (!domain) continue;
    if (isValidDomain(domain)) valid.push(domain);
    else invalid.push(domain);
  }

  if (valid.length === 0) {
    return { error: 'No valid domains found in the file' };
  }

  const current = await getSites();
  const merged = [...new Set([...current, ...valid])];
  await saveSites(merged);

  return {
    added: merged.length - current.length,
    skipped: valid.length - (merged.length - current.length) + invalid.length,
  };
}

// ─── Main section ──────────────────────────────────────────────────────────

async function openMain() {
  showSection('section-main');
  const sites = await getSites();
  renderSites(sites);

  document.getElementById('form-add').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError('add-error');

    const input = document.getElementById('site-input');
    const domain = input.value.trim().toLowerCase();

    if (!isValidDomain(domain)) {
      showError('add-error', 'Invalid format — use example.com or *.example.com');
      return;
    }

    const current = await getSites();
    if (current.includes(domain)) {
      showError('add-error', 'This site is already in the list');
      return;
    }

    const confirmed = await confirmPassword();
    if (!confirmed) return;

    try {
      const updated = [...current, domain];
      await saveSites(updated);
      renderSites(updated);
      input.value = '';
    } catch (err) {
      showError('add-error', 'Failed to save: ' + err.message);
    }
  });

  document.getElementById('btn-export').addEventListener('click', async () => {
    const sites = await getSites();
    exportSites(sites);
  });

  document.getElementById('file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    hideError('import-error');

    const confirmed = await confirmPassword();
    if (!confirmed) return;

    const result = await importSites(file);
    if (result.error) {
      showError('import-error', result.error);
      return;
    }

    const updated = await getSites();
    renderSites(updated);
    showError('import-error', `Imported: ${result.added} added, ${result.skipped} skipped`);
    document.getElementById('import-error').style.color = '#1a73e8';
  });
}

// ─── Init ──────────────────────────────────────────────────────────────────

async function init() {
  const { passwordHash } = await chrome.storage.local.get('passwordHash');
  if (!passwordHash) {
    showSection('section-setup');
    initSetupForm();
  } else {
    openMain();
  }
}

init();
