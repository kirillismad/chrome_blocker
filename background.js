'use strict';

// ─── declarativeNetRequest ─────────────────────────────────────────────────

const RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script',
  'image', 'font', 'object', 'xmlhttprequest',
  'ping', 'media', 'websocket', 'other',
];

async function getSites() {
  const { blockedSites = [] } = await chrome.storage.local.get('blockedSites');
  return blockedSites;
}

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

async function saveSites(sites) {
  await chrome.storage.local.set({ blockedSites: sites });
  await rebuildRules(sites);
}

// ─── Install ────────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) {
    chrome.runtime.openOptionsPage();
  }

  chrome.contextMenus.create({
    id: 'block-site',
    title: 'Add to block list',
    contexts: ['page', 'link'],
  });
});

// ─── Context menu ───────────────────────────────────────────────────────────

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== 'block-site') return;

  // If password not yet set — open settings first
  const { passwordHash } = await chrome.storage.local.get('passwordHash');
  if (!passwordHash) {
    chrome.runtime.openOptionsPage();
    return;
  }

  const rawUrl = info.linkUrl || info.pageUrl;
  let hostname;
  try {
    hostname = new URL(rawUrl).hostname;
  } catch {
    return;
  }

  // Strip www. to match how domains are stored
  hostname = hostname.replace(/^www\./, '');

  const current = await getSites();
  if (current.includes(hostname)) return;

  await saveSites([...current, hostname]);
});
