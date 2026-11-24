/**
 * Draw a loaded Image/ImageBitmap into a square white-padded PNG data URI
 * with object-contain framing and optional zoom applied.
 */
function renderSquarePng(source, iw, ih, zoom, size) {
  if (!iw || !ih) return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const safeZoom = Math.max(1, Number(zoom) || 1);
  const pad = size * 0.04;
  const avail = size - pad * 2;
  const baseScale = Math.min(avail / iw, avail / ih);
  const drawW = iw * baseScale * safeZoom;
  const drawH = ih * baseScale * safeZoom;
  const dx = (size - drawW) / 2;
  const dy = (size - drawH) / 2;

  ctx.drawImage(source, dx, dy, drawW, drawH);
  return canvas.toDataURL('image/png');
}

function renderPlaceholderPng(size = 32) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = Math.max(7, Math.round(size * 0.25));
  ctx.font = `700 ${fontSize}px Arial, sans-serif`;
  ctx.fillText('NO', size / 2, size * 0.38);
  ctx.fillText('IMG', size / 2, size * 0.66);

  return canvas.toDataURL('image/png');
}

function loadImageToPng(src, zoom, size, timeoutMs, useCors = false) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const timer = setTimeout(() => finish(''), timeoutMs);

    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      clearTimeout(timer);
      try {
        const png = renderSquarePng(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          zoom,
          size
        );
        finish(png);
      } catch {
        finish('');
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish('');
    };
    img.src = src;
  });
}

/**
 * Bake a hardware image (data URI or CORS-enabled URL) into a square white-padded
 * PNG data URI with object-contain framing and optional zoom applied.
 * Falls back to a "NO IMG" placeholder PNG if the image cannot be read (e.g. CORS).
 */
export async function bakeSquareThumbnail(src, zoom = 1, size = 32, timeoutMs = 1500) {
  const cleanSrc = String(src || '').trim();
  if (!cleanSrc) return '';

  if (/^data:/i.test(cleanSrc)) {
    const baked = await loadImageToPng(cleanSrc, zoom, size, timeoutMs, false);
    return baked || renderPlaceholderPng(size);
  }

  // For http(s) URLs, fetch with mode:'cors' and cache:'no-store' first so a
  // previously cached non-CORS <img> response doesn't trigger a false CORS failure.
  if (typeof fetch === 'function') {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), timeoutMs);
    try {
      const res = await fetch(cleanSrc, {
        mode: 'cors',
        cache: 'no-store',
        signal: controller?.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
          const baked = await loadImageToPng(objectUrl, zoom, size, timeoutMs, false);
          if (baked) return baked;
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  const corsBaked = await loadImageToPng(cleanSrc, zoom, size, timeoutMs, true);
  return corsBaked || renderPlaceholderPng(size);
}
