// Photos from the phone's camera are several MB. Before they go anywhere they are
// shrunk here, on the phone: the logo to a 256 px square (about 20 KB), the shop
// front to at most 1280 px wide (about 150 KB). JPEG on a white background, so a
// transparent PNG logo doesn't turn black.

function load(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad_image')); };
    img.src = url;
  });
}

/**
 * @param file  a File from <input type="file">
 * @param opts  { square: true, size: 256 } for a logo; { max: 1280 } for a photo
 * @returns a data URL (image/jpeg)
 */
export async function shrinkImage(file, { square = false, size = 256, max = 1280, quality = 0.8, limit = 600 * 1024 } = {}) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('bad_image');
  const img = await load(file);
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  if (!w0 || !h0) throw new Error('bad_image');
  let sx = 0, sy = 0, sw = w0, sh = h0, w, h;
  if (square) {
    const side = Math.min(w0, h0);
    sx = (w0 - side) / 2; sy = (h0 - side) / 2; sw = sh = side;
    w = h = Math.min(size, side);
  } else {
    const k = Math.min(1, max / Math.max(w0, h0));
    w = Math.round(w0 * k); h = Math.round(h0 * k);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  // step the quality down until it fits
  let q = quality, url = canvas.toDataURL('image/jpeg', q);
  while (url.length > limit && q > 0.4) { q -= 0.1; url = canvas.toDataURL('image/jpeg', q); }
  if (url.length > limit) throw new Error('too_large');
  return url;
}

/** Load a data URL as an image, for drawing it into the PDF. */
export function imageFrom(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
