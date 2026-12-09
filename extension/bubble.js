// Camera bubble that sits fixed in a corner of a page. Used three ways:
// injected by background.js, run as a registered content script (bubble-cs.js),
// and called directly by app.html. Must stay self-contained.

function mlInjectBubble(src, pos) {
  if (document.getElementById('__myloom_bubble')) return;
  const SIZE = 190;
  const host = document.createElement('div');
  host.id = '__myloom_bubble';
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;width:' + SIZE + 'px;height:' + SIZE + 'px;' +
    'border-radius:50%;overflow:hidden;background:#1a1a2e;border:3px solid #635bff;box-shadow:0 8px 28px rgba(0,0,0,.4);' +
    'cursor:grab;touch-action:none;user-select:none;box-sizing:border-box;';
  const clampL = (v) => Math.min(Math.max(0, v), Math.max(0, window.innerWidth - SIZE));
  const clampB = (v) => Math.min(Math.max(0, v), Math.max(0, window.innerHeight - SIZE));
  const place = (p) => {
    p = p || {};
    host.style.left = clampL(p.left != null ? p.left : 24) + 'px';
    host.style.bottom = clampB(p.bottom != null ? p.bottom : 24) + 'px';
  };
  place(pos);

  const frame = document.createElement('iframe');
  frame.src = src;
  frame.allow = 'camera';
  frame.setAttribute('aria-label', 'MyLoom camera');
  frame.style.cssText = 'all:initial;border:0;width:100%;height:100%;display:block;pointer-events:none;';
  host.appendChild(frame);

  let drag = null;
  host.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, l: parseFloat(host.style.left), b: parseFloat(host.style.bottom) };
    host.setPointerCapture(e.pointerId);
    host.style.cursor = 'grabbing';
    e.preventDefault();
  });
  host.addEventListener('pointermove', (e) => {
    if (!drag) return;
    host.style.left = clampL(drag.l + (e.clientX - drag.x)) + 'px';
    host.style.bottom = clampB(drag.b - (e.clientY - drag.y)) + 'px';
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    host.style.cursor = 'grab';
    try { chrome.storage.local.set({ bubblePos: { left: parseFloat(host.style.left), bottom: parseFloat(host.style.bottom) } }); } catch (err) { /* ignore */ }
  };
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => place({ left: parseFloat(host.style.left), bottom: parseFloat(host.style.bottom) }));
  // moved in another tab -> move here too, so it sits in the same spot everywhere
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch.bubblePos && !drag && document.getElementById('__myloom_bubble') === host) place(ch.bubblePos.newValue);
    });
  } catch (err) { /* ignore */ }
  (document.body || document.documentElement).appendChild(host);
}

function mlRemoveBubble() {
  const el = document.getElementById('__myloom_bubble');
  if (el) el.remove();
}
