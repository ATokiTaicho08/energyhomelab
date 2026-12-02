import type { CompressedPhotoResult } from '../types/energy';

const DEFAULT_MAX_DIMENSION = 1000;
const DEFAULT_TARGET_MAX_BYTES = 80 * 1024; // ~80 KB objetivo
const QUALITY_LADDER = [0.78, 0.68, 0.58, 0.48, 0.38] as const;

async function decodeImageSource(
  file: File,
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback al elemento Image si createImageBitmap falla con EXIF/formato
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    el.src = objectUrl;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Redimensiona a un lado máximo de 1000 px y convierte la imagen del medidor
 * a WebP optimizado (~50-80 KB) directamente en el navegador antes de subirla.
 */
export async function compressMeterPhotoToWebP(
  file: File,
  options?: { maxDimension?: number; targetMaxBytes?: number },
): Promise<CompressedPhotoResult> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const targetMaxBytes = options?.targetMaxBytes ?? DEFAULT_TARGET_MAX_BYTES;

  const decoded = await decodeImageSource(file);

  try {
    const longestSide = Math.max(decoded.width, decoded.height, 1);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(decoded.width * scale));
    const targetHeight = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto gráfico del navegador.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.draw(ctx, targetWidth, targetHeight);

    let bestBlob: Blob | null = null;
    let activeMime = 'image/webp';

    for (const quality of QUALITY_LADDER) {
      const candidate = await canvasToBlob(canvas, 'image/webp', quality);
      if (!candidate) continue;
      bestBlob = candidate;
      if (candidate.type === 'image/webp' && candidate.size <= targetMaxBytes) {
        break;
      }
      if (candidate.type !== 'image/webp') {
        activeMime = candidate.type;
        break;
      }
    }

    if (!bestBlob || bestBlob.type !== 'image/webp') {
      // Fallback limpio a JPEG si un navegador antiguo no soporta WebP en canvas
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.72);
      if (!jpegBlob) {
        throw new Error('No fue posible comprimir la fotografía del medidor.');
      }
      bestBlob = jpegBlob;
      activeMime = 'image/jpeg';
    }

    const previewUrl = URL.createObjectURL(bestBlob);

    return {
      blob: bestBlob,
      previewUrl,
      sizeKb: Math.max(1, Math.round(bestBlob.size / 1024)),
      width: targetWidth,
      height: targetHeight,
      mimeType: activeMime,
    };
  } finally {
    decoded.cleanup();
  }
}
