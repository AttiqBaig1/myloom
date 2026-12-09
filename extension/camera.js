// Live camera inside the bubble iframe.
(async () => {
  const cam = new URLSearchParams(location.search).get('cam');
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 480 }, height: { ideal: 480 }, ...(cam ? { deviceId: { exact: cam } } : {}) },
      audio: false,
    });
    document.getElementById('v').srcObject = s;
    window.addEventListener('pagehide', () => s.getTracks().forEach((t) => t.stop()));
  } catch (e) {
    document.body.style.cssText = 'display:flex;align-items:center;justify-content:center;color:#fff;font:12px sans-serif;text-align:center;padding:20px';
    document.body.textContent = 'Camera blocked';
  }
})();
