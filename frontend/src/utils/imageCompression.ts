/**
 * Compresión de imágenes en el navegador antes de subir por red móvil (4G).
 * Reduce fotos de cámara de 5-12 MB a ~150-350 KB (máx. 1600px, JPEG 80%)
 * sin romper PDFs, GIFs ni archivos que ya sean livianos.
 */

const COMPRESSIBLE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MIN_BYTES_TO_COMPRESS = 250 * 1024; // 250 KB

interface CompressOptions {
  maxDimension?: number;
  quality?: number;
}

const loadImageElement = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });

export async function compressImageFile(
  file: File,
  { maxDimension = 1600, quality = 0.8 }: CompressOptions = {}
): Promise<File> {
  if (!file || !COMPRESSIBLE_TYPES.has(file.type.toLowerCase())) {
    return file;
  }
  if (file.size <= MIN_BYTES_TO_COMPRESS) {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    let srcW = 0;
    let srcH = 0;
    let drawSource: CanvasImageSource;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      srcW = bitmap.width;
      srcH = bitmap.height;
      drawSource = bitmap;
    } else {
      const img = await loadImageElement(file);
      srcW = img.naturalWidth || img.width;
      srcH = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (!srcW || !srcH) return file;

    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // Fondo blanco por si el PNG original tenía transparencia al convertir a JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );

    if (!blob || blob.size === 0 || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    // Nunca romper una subida si el navegador no soporta canvas/bitmap para algún formato
    return file;
  } finally {
    bitmap?.close();
  }
}

/** Comprime múltiples imágenes en lotes pequeños (2 a la vez) para no saturar RAM en celulares. */
export async function compressImageFiles(
  files: FileList | File[],
  options?: CompressOptions
): Promise<File[]> {
  const list = Array.from(files);
  const out: File[] = [];
  const batchSize = 2;
  for (let i = 0; i < list.length; i += batchSize) {
    const batch = list.slice(i, i + batchSize);
    const compressed = await Promise.all(batch.map((f) => compressImageFile(f, options)));
    out.push(...compressed);
  }
  return out;
}
