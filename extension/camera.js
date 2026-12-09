// Live camera inside the bubble iframe.
(async () => {
  const cam = new URLSearchParams(location.search).get('cam');
  const c = (id) => ({ video: { width: { ideal: 480 }, height: { ideal: 480 }, ...(id ? { deviceId: { exact: id } } : {}) }, audio: false });
  let s;
  try {
    try { s = await navigator.mediaDevices.getUserMedia(c(cam)); }
    catch (e) { if (cam) s = await navigator.mediaDevices.getUserMedia(c('')); else throw e; }
    document.getElementById('v').srcObject = s;
    window.addEventListener('pagehide', () => s.getTracks().forEach((t) => t.stop()));
  } catch (e) {
    document.body.style.cssText = 'margin:0;height:100%;display:flex;align-items:center;justify-content:center;color:#fff;background:#222;font:13px/1.3 sans-serif;text-align:center;padding:22px;box-sizing:border-box';
    document.body.textContent = e.name === 'NotAllowedError'
      ? 'Camera blocked. MyLoom → Settings → Allow camera'
      : e.name === 'NotReadableError' ? 'Camera doosri app use kar rahi hai' : 'Camera nahi mila';
  }
})();
