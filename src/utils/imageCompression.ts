/**
 * Center-crops an uploaded image file or canvas to a square and compresses it
 * into a compact WebP data URL (falling back to JPEG if WebP encoding isn't supported).
 */
export async function compressImageToWebP(
  source: File | HTMLCanvasElement,
  maxSize = 512,
  maxDataUrlBytes = 140_000,
): Promise<string> {
  const { drawSource, srcWidth, srcHeight, cleanup } = await loadDrawableSource(source);
  try {
    const side = Math.min(srcWidth, srcHeight);
    const sx = (srcWidth - side) * 0.5;
    const sy = (srcHeight - side) * 0.5;

    const sizeSteps = maxSize > 384 ? [maxSize, 384] : [maxSize];
    const qualitySteps = [0.8, 0.65, 0.5];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context');

    let best = '';
    for (const targetSize of sizeSteps) {
      canvas.width = targetSize;
      canvas.height = targetSize;
      ctx.clearRect(0, 0, targetSize, targetSize);
      ctx.drawImage(drawSource, sx, sy, side, side, 0, 0, targetSize, targetSize);

      for (const quality of qualitySteps) {
        let encoded = canvas.toDataURL('image/webp', quality);
        if (!encoded.startsWith('data:image/webp')) {
          encoded = canvas.toDataURL('image/jpeg', quality);
        }
        best = encoded;
        if (encoded.length <= maxDataUrlBytes) {
          return encoded;
        }
      }
    }
    return best;
  } finally {
    cleanup();
  }
}

interface LoadedDrawable {
  drawSource: CanvasImageSource;
  srcWidth: number;
  srcHeight: number;
  cleanup: () => void;
}

async function loadDrawableSource(source: File | HTMLCanvasElement): Promise<LoadedDrawable> {
  if (source instanceof HTMLCanvasElement) {
    return {
      drawSource: source,
      srcWidth: source.width,
      srcHeight: source.height,
      cleanup: () => undefined,
    };
  }

  const objectUrl = URL.createObjectURL(source);
  const img = new Image();
  img.decoding = 'async';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load selected image'));
    img.src = objectUrl;
  }).catch((err) => {
    URL.revokeObjectURL(objectUrl);
    throw err;
  });

  return {
    drawSource: img,
    srcWidth: img.naturalWidth || img.width,
    srcHeight: img.naturalHeight || img.height,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}
