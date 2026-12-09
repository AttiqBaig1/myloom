importScripts('bubble.js');

const APP_URL = chrome.runtime.getURL('app.html');

// Icon click (or Alt+Shift+R) -> open the recorder tab, or focus it if already open.
chrome.action.onClicked.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: APP_URL });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: APP_URL });
  }
});

// ---------- camera bubble that follows you to whichever tab is open ----------
// app.js writes { on, cam } to chrome.storage.session.bubbleState.
// We keep exactly one bubble: in the active tab of the last focused Chrome window.

let syncing = Promise.resolve();
function sync() { syncing = syncing.then(doSync, doSync); return syncing; }

async function doSync() {
  const { bubbleState = { on: false }, bubbleTabs = [] } = await chrome.storage.session.get(['bubbleState', 'bubbleTabs']);
  let target = null;
  if (bubbleState.on) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && tab.url && /^(https?|file):/.test(tab.url)) target = tab.id;
  }
  for (const id of bubbleTabs) {
    if (id !== target) await chrome.scripting.executeScript({ target: { tabId: id }, func: mlRemoveBubble }).catch(() => {});
  }
  if (target != null) {
    const { bubblePos = null } = await chrome.storage.local.get('bubblePos');
    const src = chrome.runtime.getURL('camera.html') + '?cam=' + encodeURIComponent(bubbleState.cam || '');
    await chrome.scripting.executeScript({ target: { tabId: target }, func: mlInjectBubble, args: [src, bubblePos] }).catch(() => {});
  }
  await chrome.storage.session.set({ bubbleTabs: target != null ? [target] : [] });
}

chrome.tabs.onActivated.addListener(sync);
chrome.windows.onFocusChanged.addListener((id) => { if (id !== chrome.windows.WINDOW_ID_NONE) sync(); });
chrome.tabs.onUpdated.addListener((tabId, info, tab) => { if (info.status === 'complete' && tab.active) sync(); });
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'session' && changes.bubbleState) sync(); });

// Recorder tab closed -> turn the bubble off.
chrome.tabs.onRemoved.addListener(async () => {
  const open = await chrome.tabs.query({ url: APP_URL });
  if (!open.length) await chrome.storage.session.set({ bubbleState: { on: false } });
});
