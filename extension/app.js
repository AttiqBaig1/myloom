'use strict';
/* MyLoom - screen + camera + mic recorder that uploads to your own GitHub. */

const $ = (s) => document.querySelector(s);
const RELEASE_TAG = 'videos';

// ---------- storage (chrome.storage in the extension, localStorage when opened as a plain page) ----------
const hasChrome = !!(globalThis.chrome && chrome.storage && chrome.storage.local);
const store = {
  async get(keys) {
    if (hasChrome) return chrome.storage.local.get(keys);
    const out = {};
    for (const k of keys) { const v = localStorage.getItem('myloom_' + k); if (v != null) out[k] = JSON.parse(v); }
    return out;
  },
  async set(obj) {
    if (hasChrome) return chrome.storage.local.set(obj);
    for (const [k, v] of Object.entries(obj)) localStorage.setItem('myloom_' + k, JSON.stringify(v));
  },
};

// ---------- tabs ----------
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
function showView(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  if (name === 'videos') renderVideos();
  if (name === 'settings') fillDevices();
  else { stopStream(testStream); testStream = null; }
}

// ---------- format ----------
const FORMATS = [
  { label: 'MP4 (sab jagah chalti hai)', ext: 'mp4', types: ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4'] },
  { label: 'WebM (VP9, chhoti file)', ext: 'webm', types: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] },
];
const fmtSel = $('#optFormat');
FORMATS.forEach((f, i) => {
  const supported = f.types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!supported) return;
  f.mime = supported;
  const o = document.createElement('option');
  o.value = i; o.textContent = f.label;
  fmtSel.appendChild(o);
});

// ---------- devices ----------
let savedDev = { cam: '', mic: '' };
async function fillDevices() {
  let devs = [];
  try { devs = await navigator.mediaDevices.enumerateDevices(); } catch (e) { /* ignore */ }
  const fill = (sel, kind, fallback, want) => {
    const prev = sel.value || want;
    sel.innerHTML = '';
    const def = document.createElement('option'); def.value = ''; def.textContent = fallback; sel.appendChild(def);
    devs.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications').forEach((d, i) => {
      const o = document.createElement('option'); o.value = d.deviceId;
      o.textContent = d.label || (kind === 'videoinput' ? 'Camera ' : 'Microphone ') + (i + 1);
      sel.appendChild(o);
    });
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
  };
  fill($('#camSelect'), 'videoinput', 'Default camera', savedDev.cam);
  fill($('#setCam'), 'videoinput', 'Default camera', savedDev.cam);
  fill($('#micSelect'), 'audioinput', 'Default microphone', savedDev.mic);
  fill($('#setMic'), 'audioinput', 'Default microphone', savedDev.mic);
  const nCam = devs.filter((d) => d.kind === 'videoinput').length;
  const labelled = devs.some((d) => d.label);
  const st = $('#devStatus');
  if (st) st.textContent = !labelled
    ? 'Camera/mic ke naam dekhne ke liye pehle "Allow camera & mic" dabayein.'
    : `${nCam} camera mile. Jo chahiye woh chunein, wahi har recording mein use hoga.`;
}
navigator.mediaDevices?.addEventListener?.('devicechange', fillDevices);

// Plain-language reason + fix for every camera/mic error
function mediaErrorText(e, what) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError')
    return `${what} ki permission band hai.\nNeeche "Permission settings kholein" dabayein → Camera aur Microphone ko "Allow" karein → ye tab reload karein.\nAgar wahan Allow hai to Windows Settings → Privacy & security → Camera/Microphone → "Let desktop apps access" ON karein.`;
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError')
    return `${what} koi doosri app use kar rahi hai (Zoom, Teams, WhatsApp, Camera app...). Woh band karein phir dobara try karein.\nYa Windows Settings → Privacy & security → Camera → "Let desktop apps access your camera" ON karein.`;
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError')
    return `Koi ${what} nahi mila. Device laga hai to Settings → Camera & Mic mein "Refresh devices" dabayein.`;
  return `${what} nahi khul saka: ${e && e.message ? e.message : e}`;
}

// Open a device; if the chosen one is gone, fall back to the default one.
async function openDevice(kind, id, extra) {
  const base = kind === 'video' ? { width: { ideal: 640 }, height: { ideal: 640 } } : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  const c = (dev) => (kind === 'video' ? { video: { ...base, ...(dev ? { deviceId: { exact: dev } } : {}) }, audio: false } : { audio: { ...base, ...(dev ? { deviceId: { exact: dev } } : {}) }, video: false });
  try { return await navigator.mediaDevices.getUserMedia(c(id)); } catch (e) {
    if (id && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError' || e.name === 'NotReadableError')) return navigator.mediaDevices.getUserMedia(c(''));
    throw e;
  }
}

// ---------- saved options ----------
const OPT_IDS = ['optMic', 'optCam', 'optSys', 'optCountdown', 'optAutoUpload', 'optSelfView'];
const VAL_IDS = ['optQuality', 'optFormat', 'optCamCorner', 'optCamSize'];
async function loadOptions() {
  const { opts = {} } = await store.get(['opts']);
  savedDev = { cam: opts.camSelect || '', mic: opts.micSelect || '' };
  OPT_IDS.forEach((id) => { if (id in opts) $('#' + id).checked = opts[id]; });
  VAL_IDS.forEach((id) => { if (opts[id] != null && [...$('#' + id).options].some((o) => o.value === String(opts[id]))) $('#' + id).value = opts[id]; });
  await fillDevices();
  if ($('#optCam').checked) startCamPreview();
  updateBubble();
}
function saveOptions() {
  const opts = {};
  OPT_IDS.forEach((id) => (opts[id] = $('#' + id).checked));
  VAL_IDS.forEach((id) => (opts[id] = $('#' + id).value));
  opts.camSelect = savedDev.cam; opts.micSelect = savedDev.mic;
  store.set({ opts });
}
[...OPT_IDS, ...VAL_IDS].forEach((id) => $('#' + id).addEventListener('change', saveOptions));

// camera / mic pickers exist twice (Record tab + Settings tab): keep them in step
function pickDevice(kind, value) {
  if (kind === 'cam') { savedDev.cam = value; $('#camSelect').value = value; $('#setCam').value = value; }
  else { savedDev.mic = value; $('#micSelect').value = value; $('#setMic').value = value; }
  saveOptions();
}
$('#camSelect').addEventListener('change', (e) => { pickDevice('cam', e.target.value); if ($('#optCam').checked) startCamPreview(); updateBubble(); });
$('#setCam').addEventListener('change', (e) => { pickDevice('cam', e.target.value); testCamera(); if ($('#optCam').checked) startCamPreview(); updateBubble(); });
$('#micSelect').addEventListener('change', (e) => pickDevice('mic', e.target.value));
$('#setMic').addEventListener('change', (e) => pickDevice('mic', e.target.value));

// ---------- camera preview ----------
let camStream = null;
let camGen = 0; // every start/stop bumps this; a slow start that was overtaken closes its own stream
async function startCamPreview() {
  const my = ++camGen;
  stopStream(camStream); camStream = null;
  showSetupError('');
  try {
    const st = await openDevice('video', savedDev.cam);
    if (my !== camGen) { stopStream(st); return; }
    camStream = st;
    $('#camPreview').srcObject = camStream;
    $('#camPreviewWrap').hidden = false;
    await fillDevices();
    updateBubble();
  } catch (e) {
    if (my !== camGen) return;
    $('#optCam').checked = false; saveOptions(); updateBubble();
    $('#camPreviewWrap').hidden = true;
    showSetupError(mediaErrorText(e, 'Camera'), true);
  }
}
function stopCamPreview() {
  camGen++;
  stopStream(camStream); camStream = null;
  $('#camPreview').srcObject = null;
  $('#camPreviewWrap').hidden = true;
}
$('#optCam').addEventListener('change', () => ($('#optCam').checked ? startCamPreview() : stopCamPreview()));
$('#optMic').addEventListener('change', async () => {
  if (!$('#optMic').checked) return;
  try { const s = await openDevice('audio', savedDev.mic); stopStream(s); fillDevices(); } catch (e) { showSetupError(mediaErrorText(e, 'Microphone'), true); }
});

// ---------- Settings > Camera & Mic ----------
let testStream = null, testGen = 0;
async function testCamera() {
  const my = ++testGen;
  stopStream(testStream); testStream = null;
  const msg = $('#devMsg'); msg.textContent = 'Camera khol raha hoon...';
  try {
    const st = await openDevice('video', savedDev.cam);
    if (my !== testGen || !$('#view-settings').classList.contains('active')) { stopStream(st); return; }
    testStream = st;
    $('#devPreview').srcObject = testStream; $('#devPreview').hidden = false;
    msg.textContent = '✓ Camera chal raha hai: ' + (testStream.getVideoTracks()[0].label || 'Default camera');
    $('#btnPerm').hidden = true;
  } catch (e) {
    $('#devPreview').hidden = true;
    msg.textContent = '✗ ' + mediaErrorText(e, 'Camera');
    $('#btnPerm').hidden = false;
  }
  await fillDevices();
}
$('#btnAllow').addEventListener('click', async () => {
  const msg = $('#devMsg'); msg.textContent = 'Chrome permission maang raha hai, "Allow" dabayein...';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    stopStream(s);
    await fillDevices();
    testCamera();
  } catch (e) {
    // maybe only one of them is blocked: try each alone for a precise message
    let vErr = null, aErr = null;
    try { stopStream(await navigator.mediaDevices.getUserMedia({ video: true })); } catch (x) { vErr = x; }
    try { stopStream(await navigator.mediaDevices.getUserMedia({ audio: true })); } catch (x) { aErr = x; }
    await fillDevices();
    msg.textContent = [vErr && '✗ ' + mediaErrorText(vErr, 'Camera'), aErr && '✗ ' + mediaErrorText(aErr, 'Microphone')].filter(Boolean).join('\n\n') || '✓ Allowed';
    $('#btnPerm').hidden = !(vErr || aErr);
    if (!vErr) testCamera();
  }
});
$('#btnRefreshDev').addEventListener('click', () => { fillDevices(); testCamera(); });
function openPermissionSettings() {
  const url = 'chrome://settings/content/siteDetails?site=' + encodeURIComponent(location.origin);
  if (hasChrome && chrome.tabs) chrome.tabs.create({ url }); else window.open(url);
}
$('#btnPerm').addEventListener('click', openPermissionSettings);
$('#btnPermSetup').addEventListener('click', openPermissionSettings);

// ---------- floating camera window (Document Picture-in-Picture) ----------
// Used when the whole screen is recorded: an always-on-top window that never
// reloads or moves when you switch tabs or apps, and is captured with the screen.
let pipWin = null;
async function openCamBubble() {
  if (!camStream || !window.documentPictureInPicture || pipWin) return false;
  try {
    pipWin = await documentPictureInPicture.requestWindow({ width: 240, height: 240 });
    const d = pipWin.document;
    d.title = 'MyLoom camera';
    d.body.style.cssText = 'margin:0;background:#0f1020;overflow:hidden';
    const v = d.createElement('video');
    v.autoplay = true; v.muted = true; v.playsInline = true; v.srcObject = camStream;
    v.style.cssText = 'width:100vw;height:100vh;object-fit:cover;transform:scaleX(-1);display:block';
    d.body.appendChild(v);
    const w = pipWin;
    w.addEventListener('pagehide', () => { if (pipWin === w) { pipWin = null; updateBubble(); } });
    return true;
  } catch (e) { console.warn('Floating camera window failed', e); pipWin = null; return false; }
}
function closeCamBubble() {
  const w = pipWin; pipWin = null;
  try { if (w) w.close(); } catch (e) { /* ignore */ }
  updateBubble();
}

// ---------- recording ----------
let compositor = null, displayStream = null, micStream = null, audioCtx = null, recorder = null, chunks = [];
let recBlob = null, recExt = 'webm', recMime = '';
let startedAt = 0, pausedTotal = 0, pausedAt = 0, timerId = null, cancelled = false;

function stopStream(s) { if (s) s.getTracks().forEach((t) => t.stop()); }
function showSetupError(msg, perm) { const p = $('#setupError'); p.textContent = msg; p.hidden = !msg; $('#btnPermSetup').hidden = !(msg && perm); }
function show(id) {
  ['setup', 'recording', 'review'].forEach((x) => ($('#' + x).hidden = x !== id));
  updateBubble();
}

// ---------- fixed camera bubble on every tab (background.js moves it to whichever tab is active) ----------
// Bubble on other tabs only while recording (before/after: camera stays off outside this tab).
function bubbleWanted() { return false; } // camera is now drawn into the video itself (see compositor)
function updateBubble() {
  const on = bubbleWanted();
  const state = { on, cam: savedDev.cam || '' };
  try { if (hasChrome && chrome.storage.session) chrome.storage.session.set({ bubbleState: state }); } catch (e) { /* ignore */ }
  // this recorder tab itself: show the bubble only while recording (setup already has a preview)
  const recordingNow = !$('#recording').hidden;
  if (on && recordingNow && typeof mlInjectBubble === 'function') {
    const src = (hasChrome ? chrome.runtime.getURL('camera.html') : 'camera.html') + '?cam=' + encodeURIComponent(state.cam);
    store.get(['bubblePos']).then(({ bubblePos }) => mlInjectBubble(src, bubblePos || null));
  } else if (typeof mlRemoveBubble === 'function') mlRemoveBubble();
}
$('#optCam').addEventListener('change', updateBubble);

$('#btnStart').addEventListener('click', startRecording);
async function startRecording() {
  showSetupError('');
  const btn = $('#btnStart'); btn.disabled = true;
  try {
    // 1. camera bubble first (needs the click's user activation)
    // open the floating camera window now (Chrome only allows it right after a click); dropped below if not needed
    if ($('#optCam').checked) { if (!camStream) await startCamPreview(); if ($('#optSelfView').checked) await openCamBubble(); }

    // 2. screen / window / tab picker
    const h = +$('#optQuality').value;
    const wantSys = $('#optSys').checked;
    displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 30 }, height: { ideal: h }, width: { ideal: Math.round(h * 16 / 9) } },
      audio: wantSys ? { suppressLocalAudioPlayback: false } : false,
      systemAudio: wantSys ? 'include' : 'exclude',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      monitorTypeSurfaces: 'include',
    });


    // 3. microphone
    if ($('#optMic').checked) {
      try { micStream = await openDevice('audio', savedDev.mic); }
      catch (e) { alert(mediaErrorText(e, 'Microphone') + '\n\nRecording bina mic ke hogi.'); }
    }

    // 4. mix audio
    const audioSources = [displayStream, micStream].filter((s) => s && s.getAudioTracks().length);
    let audioTracks = [];
    if (audioSources.length === 1) audioTracks = audioSources[0].getAudioTracks();
    else if (audioSources.length > 1) {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      audioSources.forEach((s) => audioCtx.createMediaStreamSource(s).connect(dest));
      audioTracks = dest.stream.getAudioTracks();
    }
    // 5. camera: drawn into every frame of the video at a fixed corner, so it never moves or
    //    disappears whatever tab/app is on screen. The floating window is only your own mirror.
    let videoTrack = displayStream.getVideoTracks()[0];
    const camTrack = $('#optCam').checked && camStream ? camStream.getVideoTracks()[0] : null;
    if (camTrack && window.MediaStreamTrackProcessor && window.MediaStreamTrackGenerator) {
      compositor = startCompositor(videoTrack, camTrack, { corner: $('#optCamCorner').value, size: +$('#optCamSize').value });
      videoTrack = compositor.track;
    }
    const finalStream = new MediaStream([videoTrack, ...audioTracks]);

    // user pressed Chrome's "Stop sharing"
    displayStream.getVideoTracks()[0].addEventListener('ended', () => { if (recorder && recorder.state !== 'inactive') recorder.stop(); });

    // 5. countdown
    if ($('#optCountdown').checked) await countdown(3);

    // 6. record
    const f = FORMATS[+fmtSel.value] || FORMATS.find((x) => x.mime);
    recMime = f.mime; recExt = f.ext;
    const bitrate = h >= 1440 ? 8e6 : h >= 1080 ? 5e6 : 2.5e6;
    recorder = new MediaRecorder(finalStream, { mimeType: recMime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 128000 });
    chunks = []; cancelled = false;
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = onRecordingStopped;
    recName = makeName(recExt);
    recorder.start(1000);
    prepareLiveLink();
    startedAt = Date.now(); pausedTotal = 0; pausedAt = 0;
    timerId = setInterval(tick, 250); tick();
    $('#recording').classList.remove('paused');
    $('#btnPause').textContent = '❚❚ Pause';
    $('#recStatus').textContent = 'Recording... ye tab band na karein.';
    document.title = '● REC - MyLoom';
    show('recording');
  } catch (e) {
    cleanupStreams();
    if (e.name !== 'NotAllowedError') showSetupError('Recording start nahi hui: ' + e.message);
  } finally {
    btn.disabled = false;
  }
}

function countdown(n) {
  return new Promise((resolve) => {
    const box = $('#countdown'), span = box.querySelector('span');
    box.hidden = false; span.textContent = n;
    const id = setInterval(() => {
      n -= 1;
      if (n <= 0) { clearInterval(id); box.hidden = true; setTimeout(resolve, 250); } else span.textContent = n; // let the screen repaint so the countdown is not in the video
    }, 1000);
  });
}

function elapsedMs() { return (pausedAt || Date.now()) - startedAt - pausedTotal; }
function fmtTime(ms) {
  const s = Math.floor(ms / 1000), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return (hh ? hh + ':' : '') + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
}
function tick() { $('#timer').textContent = fmtTime(elapsedMs()); }

$('#btnPause').addEventListener('click', () => {
  if (!recorder) return;
  if (recorder.state === 'recording') {
    recorder.pause(); pausedAt = Date.now();
    $('#btnPause').textContent = '▶ Resume'; $('#recStatus').textContent = 'Paused';
    $('#recording').classList.add('paused');
  } else if (recorder.state === 'paused') {
    recorder.resume(); pausedTotal += Date.now() - pausedAt; pausedAt = 0;
    $('#btnPause').textContent = '❚❚ Pause'; $('#recStatus').textContent = 'Recording... ye tab band na karein.';
    $('#recording').classList.remove('paused');
  }
});
$('#btnStop').addEventListener('click', () => { if (recorder && recorder.state !== 'inactive') recorder.stop(); });
$('#btnCancel').addEventListener('click', () => {
  if (!confirm('Ye recording delete kar dein?')) return;
  cancelled = true;
  if (recorder && recorder.state !== 'inactive') recorder.stop();
});

function cleanupStreams() {
  if (compositor) { compositor.stop(); compositor = null; }
  clearInterval(timerId); timerId = null;
  stopStream(displayStream); displayStream = null;
  stopStream(micStream); micStream = null;
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
  closeCamBubble();
  document.title = 'MyLoom Recorder';
}

function onRecordingStopped() {
  const durMs = elapsedMs();
  cleanupStreams();
  if (cancelled) { chunks = []; recorder = null; show('setup'); return; }
  recBlob = new Blob(chunks, { type: recMime.split(';')[0] });
  chunks = []; recorder = null;
  const url = URL.createObjectURL(recBlob);
  const player = $('#player');
  if (player.src) URL.revokeObjectURL(player.src);
  player.src = url;
  fixDuration(player);
  $('#fileMeta').textContent = `${fmtTime(durMs)} · ${(recBlob.size / 1048576).toFixed(1)} MB · ${recExt.toUpperCase()}`;
  $('#shareBox').hidden = true; $('#uploadBox').hidden = true; $('#reviewMsg').textContent = '';
  $('#btnUpload').disabled = false;
  show('review');
  if ($('#optAutoUpload').checked) {
    getSettings().then((s) => {
      if (s.repo && s.token) doUpload();
      else $('#reviewMsg').textContent = 'Auto-upload ke liye Settings mein GitHub repo aur token daalein. Abhi Download kar sakte hain.';
    });
  }
  // recording is over: switch the camera fully off (light goes off). It comes back on "New recording".
  stopCamPreview();
  stopStream(testStream); testStream = null;
}

// MediaRecorder files have no duration header; this trick makes the seek bar work.
function fixDuration(v) {
  v.addEventListener('loadedmetadata', function once() {
    v.removeEventListener('loadedmetadata', once);
    if (v.duration === Infinity || isNaN(v.duration)) {
      v.currentTime = 1e101;
      v.addEventListener('timeupdate', function back() { v.removeEventListener('timeupdate', back); v.currentTime = 0; });
    }
  });
}

let recName = '';
function makeName(ext) {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
  const id = Math.random().toString(36).slice(2, 8);
  return `${stamp}_${id}.${ext}`;
}
function fileName() { return recName || makeName(recExt); }

// Link is known before the video exists: it is built from the file name chosen at start.
async function prepareLiveLink() {
  $('#liveLinkBox').hidden = true; $('#liveLinkHint').hidden = true;
  if (!$('#optAutoUpload').checked) return;
  const s = await getSettings();
  if (!s.repo || !s.token) return;
  const link = shareUrl(s, recName);
  $('#liveLink').value = link;
  $('#liveLinkBox').hidden = false;
  const ok = await copy(link);
  $('#liveLinkHint').textContent = ok
    ? 'Link copy ho gaya. Client ko abhi bhej sakte hain, Stop ke baad upload hote hi video chal jayegi.'
    : 'Ye link client ko bhej dein. Stop ke baad upload hote hi video chal jayegi.';
  $('#liveLinkHint').hidden = false;
}
$('#btnCopyLive').addEventListener('click', () => copy($('#liveLink').value));

$('#btnDownload').addEventListener('click', () => {
  if (!recBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(recBlob); a.download = fileName();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});
$('#btnNew').addEventListener('click', () => {
  if ($('#shareBox').hidden && recBlob && !confirm('Ye recording abhi save/upload nahi hui. Phir bhi nayi shuru karein?')) return;
  recBlob = null; show('setup');
  if ($('#optCam').checked && !camStream) startCamPreview();
});

// ---------- GitHub ----------
async function getSettings() {
  const { repo = '', token = '', pages = '' } = await store.get(['repo', 'token', 'pages']);
  return { repo: repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, ''), token: token.trim(), pages: pages.trim().replace(/\/$/, '') };
}
function pagesBase(s) {
  if (s.pages) return s.pages;
  const [owner, name] = s.repo.split('/');
  return `https://${owner.toLowerCase()}.github.io/${name}`;
}
function shareUrl(s, assetName) { return `${pagesBase(s)}/watch.html?v=${encodeURIComponent(assetName)}`; }

async function gh(s, path, opts = {}) {
  const res = await fetch('https://api.github.com' + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + s.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) },
  });
  return res;
}
async function ghError(res) {
  let msg = res.status + ' ' + res.statusText;
  try { const j = await res.json(); if (j.message) msg += ' - ' + j.message; } catch (e) { /* ignore */ }
  if (res.status === 401) msg += '\nToken galat ya expire hai.';
  if (res.status === 403 || res.status === 404) msg += '\nCheck karein: repo ka naam sahi hai aur token ko "Contents: Read and write" permission hai.';
  return new Error(msg);
}
async function getOrCreateRelease(s) {
  let r = await gh(s, `/repos/${s.repo}/releases/tags/${RELEASE_TAG}`);
  if (r.ok) return r.json();
  if (r.status !== 404) throw await ghError(r);
  r = await gh(s, `/repos/${s.repo}/releases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_name: RELEASE_TAG, name: 'Recordings', body: 'Videos uploaded by MyLoom.', make_latest: 'false' }),
  });
  if (!r.ok) throw await ghError(r);
  return r.json();
}
function uploadAsset(s, release, name, blob, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://uploads.github.com/repos/${s.repo}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`);
    xhr.setRequestHeader('Authorization', 'Bearer ' + s.token);
    xhr.setRequestHeader('Accept', 'application/vnd.github+json');
    xhr.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(new Error('Upload failed: ' + xhr.status + ' ' + xhr.responseText.slice(0, 200)));
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(blob);
  });
}

$('#btnUpload').addEventListener('click', () => doUpload());
let uploading = false;
async function doUpload() {
  if (!recBlob) return;
  const s = await getSettings();
  if (!s.repo || !s.token) { alert('Pehle Settings mein GitHub repo aur token daalein.'); showView('settings'); return; }
  if (recBlob.size > 2 * 1024 ** 3) { alert('GitHub par ek file 2 GB se chhoti honi chahiye. Ye video Download kar lein.'); return; }
  if (uploading) return;
  uploading = true;
  const btn = $('#btnUpload'); btn.disabled = true;
  $('#uploadBox').hidden = false; $('#reviewMsg').textContent = 'Uploading...';
  const prog = $('#uploadProg'), pct = $('#uploadPct');
  try {
    const rel = await getOrCreateRelease(s);
    const asset = await uploadAsset(s, rel, fileName(), recBlob, (f) => { prog.value = f * 100; pct.textContent = Math.round(f * 100) + '%'; });
    const link = shareUrl(s, asset.name);
    const { videos = [] } = await store.get(['videos']);
    videos.unshift({ id: asset.id, name: asset.name, title: asset.name.replace(/_[a-z0-9]{6}\.(mp4|webm)$/, '').replace('_', ' ').replace(/-(\d\d)-(\d\d)$/, ':$1:$2'), size: asset.size, date: asset.created_at, share: link, download: asset.browser_download_url });
    await store.set({ videos });
    $('#shareUrl').value = link; $('#shareOpen').href = link; $('#shareBox').hidden = false;
    $('#uploadBox').hidden = true;
    await copy(link);
    $('#reviewMsg').textContent = '✓ Upload ho gaya. Link clipboard mein hai, client ko bhej dein.';
  } catch (e) {
    btn.disabled = false; $('#uploadBox').hidden = true;
    $('#reviewMsg').textContent = '✗ ' + e.message + '\nDobara "Upload to GitHub" dabayein, ya Download kar lein.';
  } finally {
    uploading = false;
  }
}
$('#btnCopy').addEventListener('click', () => copy($('#shareUrl').value));
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* page not focused: fall back */ }
  try {
    const t = document.createElement('textarea');
    t.value = text; t.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch (e) { return false; }
}

// ---------- videos list ----------
async function renderVideos() {
  const { videos = [] } = await store.get(['videos']);
  const list = $('#videoList'); list.innerHTML = '';
  if (!videos.length) { list.innerHTML = '<p class="muted">Abhi koi video upload nahi hui.</p>'; return; }
  for (const v of videos) {
    const el = document.createElement('div'); el.className = 'item';
    el.innerHTML = `<div class="info"><div class="name"></div><div class="hint"></div></div>
      <button data-a="copy">Copy link</button><button data-a="open">Open</button><button data-a="del" class="danger">Delete</button>`;
    el.querySelector('.name').textContent = v.title || v.name;
    el.querySelector('.hint').textContent = `${new Date(v.date).toLocaleString()} · ${(v.size / 1048576).toFixed(1)} MB`;
    el.querySelector('[data-a=copy]').onclick = async (e) => { await navigator.clipboard.writeText(v.share); e.target.textContent = 'Copied ✓'; };
    el.querySelector('[data-a=open]').onclick = () => window.open(v.share, '_blank');
    el.querySelector('[data-a=del]').onclick = async () => {
      if (!confirm(`"${v.title || v.name}" GitHub se hamesha ke liye delete karein?`)) return;
      const s = await getSettings();
      const r = await gh(s, `/repos/${s.repo}/releases/assets/${v.id}`, { method: 'DELETE' });
      if (!r.ok && r.status !== 404) { alert((await ghError(r)).message); return; }
      const { videos: cur = [] } = await store.get(['videos']);
      await store.set({ videos: cur.filter((x) => x.id !== v.id) });
      renderVideos();
    };
    list.appendChild(el);
  }
}
$('#btnRefresh').addEventListener('click', async () => {
  const s = await getSettings();
  if (!s.repo || !s.token) { alert('Pehle Settings mein GitHub repo aur token daalein.'); showView('settings'); return; }
  const r = await gh(s, `/repos/${s.repo}/releases/tags/${RELEASE_TAG}`);
  if (r.status === 404) { await store.set({ videos: [] }); return renderVideos(); }
  if (!r.ok) { alert((await ghError(r)).message); return; }
  const rel = await r.json();
  const { videos: old = [] } = await store.get(['videos']);
  const titles = Object.fromEntries(old.map((v) => [v.id, v.title]));
  const videos = rel.assets
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => ({ id: a.id, name: a.name, title: titles[a.id] || a.name, size: a.size, date: a.created_at, share: shareUrl(s, a.name), download: a.browser_download_url }));
  await store.set({ videos });
  renderVideos();
});

// ---------- settings ----------
async function loadSettings() {
  const s = await store.get(['repo', 'token', 'pages']);
  $('#setRepo').value = s.repo || ''; $('#setToken').value = s.token || ''; $('#setPages').value = s.pages || '';
}
$('#btnSave').addEventListener('click', async () => {
  await store.set({ repo: $('#setRepo').value.trim(), token: $('#setToken').value.trim(), pages: $('#setPages').value.trim() });
  $('#settingsMsg').textContent = '✓ Saved';
});
$('#btnTest').addEventListener('click', async () => {
  $('#btnSave').click();
  const s = await getSettings();
  const msg = $('#settingsMsg');
  if (!s.repo.includes('/') || !s.token) { msg.textContent = '✗ Repo (owner/repo) aur token dono chahiye.'; return; }
  msg.textContent = 'Checking...';
  try {
    const r = await gh(s, `/repos/${s.repo}`);
    if (!r.ok) throw await ghError(r);
    const j = await r.json();
    if (j.permissions && !j.permissions.push) throw new Error('Token se is repo mein likhne ki permission nahi hai.');
    msg.textContent = `✓ Connected to ${j.full_name} (${j.private ? 'private - share links sirf aap ke liye chalenge' : 'public'}). Share page: ${pagesBase(s)}`;
  } catch (e) { msg.textContent = '✗ ' + e.message; }
});

// warn before closing mid-recording
window.addEventListener('beforeunload', (e) => {
  if ((recorder && recorder.state !== 'inactive') || uploading) { e.preventDefault(); e.returnValue = ''; }
});

loadOptions();
loadSettings();
(async () => { const s = await getSettings(); if (!s.repo || !s.token) $('#btnUpload').title = 'Settings mein GitHub set karein'; })();

// ---------- camera only runs when it is really needed ----------
// Setup screen: preview only while this tab is on screen. Leave the tab -> camera off.
document.addEventListener('visibilitychange', () => {
  if (!$('#setup').hidden) {
    if (document.hidden) stopCamPreview();
    else if ($('#optCam').checked && !camStream) startCamPreview();
  }
  if (document.hidden && testStream) { stopStream(testStream); testStream = null; }
});
// Header chip: is any camera open in this page right now?
setInterval(() => {
  const live = [camStream, testStream].some((st) => st && st.getVideoTracks().some((t) => t.readyState === 'live'));
  const chip = $('#camChip');
  chip.textContent = live ? '📷 Camera ON' : '📷 Camera OFF';
  chip.className = 'chip ' + (live ? 'on' : 'off');
}, 500);
try { $('#ver').textContent = 'v' + chrome.runtime.getManifest().version; } catch (e) { /* ignore */ }

// ---------- compositor: screen + round camera -> one video track ----------
// Driven by incoming frames (not timers), so it keeps running while this tab is in the background.
function startCompositor(screenTrack, camTrack, o) {
  const gen = new MediaStreamTrackGenerator({ kind: 'video' });
  const writer = gen.writable.getWriter();
  const canvas = new OffscreenCanvas(16, 16);
  const g = canvas.getContext('2d');
  let screen = null, cam = null, lastOut = 0, busy = false, stopped = false;

  const drawCam = (W, H) => {
    const base = Math.min(W, H);
    const d = Math.round(base * o.size), m = Math.round(base * 0.035);
    const x = o.corner.includes('right') ? W - d - m : m;
    const y = o.corner.includes('top') ? m : H - d - m;
    const cw = cam.displayWidth, ch = cam.displayHeight, sq = Math.min(cw, ch);
    g.save();
    g.beginPath(); g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); g.closePath(); g.clip();
    g.translate(x + d, y); g.scale(-1, 1); // mirror, like a selfie
    g.drawImage(cam, (cw - sq) / 2, (ch - sq) / 2, sq, sq, 0, 0, d, d);
    g.restore();
    g.beginPath(); g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
    g.lineWidth = Math.max(3, Math.round(d * 0.025)); g.strokeStyle = '#635bff'; g.stroke();
  };

  const render = async () => {
    if (stopped || busy || !screen) return;
    const now = performance.now();
    if (now - lastOut < 30) return; // ~30 fps max
    busy = true; lastOut = now;
    try {
      const W = screen.displayWidth, H = screen.displayHeight;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      g.drawImage(screen, 0, 0, W, H);
      if (cam) drawCam(W, H);
      await writer.write(new VideoFrame(canvas, { timestamp: Math.round(now * 1000) }));
    } catch (e) { console.warn('compositor', e); }
    busy = false;
  };

  const pump = async (track, keep) => {
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    try {
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        keep(value);
        render();
      }
    } catch (e) { /* track ended */ }
  };
  pump(screenTrack, (f) => { if (screen) screen.close(); screen = f; });
  pump(camTrack, (f) => { if (cam) cam.close(); cam = f; });

  // if the screen track ends (Chrome's "Stop sharing"), end ours too so the recorder stops
  screenTrack.addEventListener('ended', () => { try { gen.stop(); } catch (e) { /* ignore */ } });
  return {
    track: gen,
    stop() {
      stopped = true;
      try { if (screen) screen.close(); if (cam) cam.close(); } catch (e) { /* ignore */ }
      screen = cam = null;
      writer.close().catch(() => {});
      try { gen.stop(); } catch (e) { /* ignore */ }
    },
  };
}
