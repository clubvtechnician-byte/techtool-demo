// On-device photo compression. Always re-encodes, which also strips EXIF and GPS location.

// Size that fits the long side within maxSide, never scaling up.
export function fitWithin(w, h, maxSide) {
  const long = Math.max(w, h);
  if (long <= maxSide) return { width: w, height: h };
  const k = maxSide / long;
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

// Older Safari takes no options object here and throws a TypeError: decode with the browser's own
// defaults instead, so the photo is still sent. Any other error is a real one.
async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    return createImageBitmap(file);
  }
}

export async function compressImage(file, { maxSide = 1600, quality = 0.8 } = {}) {
  const bitmap = await decode(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    if (typeof OffscreenCanvas === 'function') {
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
      return await canvas.convertToBlob({ type: 'image/jpeg', quality });
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('Could not process this photo.');
    return blob;
  } finally {
    bitmap.close?.();
  }
}
