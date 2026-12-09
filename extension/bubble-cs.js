// Registered content script (only while the bubble is on): puts the bubble on
// every page as soon as it loads, but only once the tab is actually seen,
// so background tabs don't each start the camera.
(() => {
  const go = () => {
    chrome.storage.local.get(['bubbleSrc', 'bubblePos'], ({ bubbleSrc, bubblePos }) => {
      if (bubbleSrc) mlInjectBubble(bubbleSrc, bubblePos || null);
    });
  };
  if (document.visibilityState === 'visible') go();
  else document.addEventListener('visibilitychange', function once() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', once);
    go();
  });
})();
