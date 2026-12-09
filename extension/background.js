importScripts('bubble.js');

const APP_URL = chrome.runtime.getURL('app.html');
const CS_ID = 'myloom-bubble';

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

// ---------- in-page camera bubble ----------
// app.js writes { on, cam } to chrome.storage.session.bubbleState.
// While on: every tab you look at gets the bubble and KEEPS it (so switching back
// is instant, no restart of the camera), and pages that load get it right away.

const pageTab = (t) => t && t.url && /^(https?|file):/.test(t.url);

async function injectInto(tabId) {
  const { bubbleSrc, bubblePos = null } = await chrome.storage.local.get(['bubbleSrc', 'bubblePos']);
  if (!bubbleSrc) return;
  await chrome.scripting.executeScript({ target: { tabId }, func: mlInjectBubble, args: [bubbleSrc, bubblePos] }).catch(() => {});
}

async function turnOn(cam) {
  const bubbleSrc = chrome.runtime.getURL('camera.html') + '?cam=' + encodeURIComponent(cam || '');
  await chrome.storage.local.set({ bubbleSrc });
  const reg = await chrome.scripting.getRegisteredContentScripts({ ids: [CS_ID] }).catch(() => []);
  if (reg.length) await chrome.scripting.unregisterContentScripts({ ids: [CS_ID] }).catch(() => {});
  await chrome.scripting.registerContentScripts([{
    id: CS_ID, matches: ['<all_urls>'], js: ['bubble.js', 'bubble-cs.js'], runAt: 'document_end', persistAcrossSessions: false,
  }]).catch(() => {});
  // tabs visible right now (one per window)
  const tabs = await chrome.tabs.query({ active: true });
  for (const t of tabs) if (pageTab(t)) await injectInto(t.id);
}

async function turnOff() {
  await chrome.storage.local.remove('bubbleSrc');
  await chrome.scripting.unregisterContentScripts({ ids: [CS_ID] }).catch(() => {});
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.filter(pageTab).map((t) =>
    chrome.scripting.executeScript({ target: { tabId: t.id }, func: mlRemoveBubble }).catch(() => {})));
}

let chain = Promise.resolve();
function apply(state) {
  chain = chain.then(() => (state && state.on ? turnOn(state.cam) : turnOff())).catch(() => {});
  return chain;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session' || !changes.bubbleState) return;
  const n = changes.bubbleState.newValue || {}, o = changes.bubbleState.oldValue || {};
  if (!!n.on !== !!o.on || (n.on && n.cam !== o.cam)) {
    // camera changed while on: rebuild the bubbles with the new camera
    if (n.on && o.on) chain = chain.then(turnOff);
    apply(n);
  }
});

// A tab that was already open before the bubble turned on gets it the first time you look at it.
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const { bubbleState } = await chrome.storage.session.get('bubbleState');
  if (!bubbleState || !bubbleState.on) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (pageTab(tab)) injectInto(tabId);
});

// Recorder tab closed -> turn the bubble off.
chrome.tabs.onRemoved.addListener(async () => {
  const open = await chrome.tabs.query({ url: APP_URL });
  if (!open.length) await chrome.storage.session.set({ bubbleState: { on: false } });
});

// Service worker restarted with bubble off: make sure nothing is left registered.
chrome.runtime.onStartup.addListener(() => apply({ on: false }));
chrome.runtime.onInstalled.addListener(() => chrome.storage.session.set({ bubbleState: { on: false } }));
