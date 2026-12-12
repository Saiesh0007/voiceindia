// The customer's own "हाँ" for an udhaar entry: a short clip recorded on the
// phone and kept there (IndexedDB), so a later "I never took that" can be
// answered by playing it. Recording never runs at the same time as speech
// recognition: it starts only after the read-back is spoken.

export const canRecord = () => typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== 'undefined';

/** Start recording. Returns { done: Promise<{blob}|{error}>, stop(), abort() }. Stops by itself after maxMs. */
export function record(maxMs = 5000) {
  let rec = null, stream = null, timer = null, aborted = false, finish;
  const done = new Promise(r => { finish = r; });
  const cleanup = () => { clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); };
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (aborted) { cleanup(); return finish({ error: 'aborted' }); }
      const chunks = [];
      rec = new MediaRecorder(stream);
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        cleanup();
        if (aborted) return finish({ error: 'aborted' });
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        finish(blob.size ? { blob } : { error: 'empty' });
      };
      rec.start();
      timer = setTimeout(() => { try { rec.stop(); } catch (e) { /* already stopped */ } }, maxMs);
    } catch (e) {
      cleanup();
      finish({ error: e && e.name === 'NotAllowedError' ? 'denied' : 'failed' });
    }
  })();
  return {
    done,
    stop() { if (rec && rec.state === 'recording') rec.stop(); },
    abort() { aborted = true; if (rec && rec.state === 'recording') rec.stop(); else if (!rec) { /* getUserMedia still pending */ } }
  };
}

// ---------------------------------------------------------------- clip storage
const DB = 'bolokhata-clips', STORE = 'clips';
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); res(out && 'result' in out ? out.result : undefined); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}
export const putClip = (id, blob) => tx('readwrite', s => s.put(blob, id));
export const getClip = id => tx('readonly', s => s.get(id));
export const delClip = id => tx('readwrite', s => s.delete(id)).catch(() => {});

let playing = null;
/** Play a saved clip; resolves true if there was one. */
export async function playClip(id) {
  const blob = await getClip(id).catch(() => null);
  if (!blob) return false;
  if (playing) { playing.pause(); URL.revokeObjectURL(playing.src); }
  playing = new Audio(URL.createObjectURL(blob));
  await playing.play().catch(() => {});
  return true;
}
