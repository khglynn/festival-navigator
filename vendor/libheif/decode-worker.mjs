// Ours, not upstream's: one HEIC photo in, one bitmap out, off the page's
// thread (js/v3/attach.js heicBitmap). A 12-megapixel photo is a second or
// more of solid work, and the page would freeze through it. A worker is also
// the only way to stop a decode that has gone wrong, and the only way to give
// wasm's memory back: attach.js ends this one after every photo.
import libheif from './libheif-bundle.mjs';

// `maxPixels`: a 48-megapixel photo is 190 MB of raw pixels. It is made
// smaller here, before it crosses to the page.
self.onmessage = async ({ data: { bytes, maxPixels } }) => {
  try {
    const heif = await libheif();
    const found = new heif.HeifDecoder().decode(bytes);
    if (!found || !found.length) throw new Error('no image');
    // File order, so a grid's tile or a depth map can come before the photo.
    const image = found.find((i) => i.is_primary()) || found[0];
    const w = image.get_width();
    const h = image.get_height();
    const pixels = new ImageData(w, h);
    await new Promise((resolve, reject) => {
      image.display(pixels, (done) => (done ? resolve() : reject(new Error('decode failed'))));
    });
    const k = Math.min(1, Math.sqrt(maxPixels / (w * h)));
    const small = k < 1
      ? { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'high' }
      : undefined;
    const bitmap = await (small ? createImageBitmap(pixels, small) : createImageBitmap(pixels));
    self.postMessage({ bitmap }, [bitmap]);
  } catch (e) {
    self.postMessage({ error: String((e && e.message) || e) });
  }
};
