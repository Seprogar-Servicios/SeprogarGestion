const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let sharp = null;
try {
  // sharp está instalado en dependencies; si fallara en algún entorno, degradamos sin romper subidas
  sharp = require('sharp');
  sharp.cache({ memory: 30, files: 10, items: 50 });
  sharp.concurrency(2);
} catch (err) {
  console.warn('[imageOptimizer] sharp no disponible, se servirán archivos originales:', err?.message);
}

const THUMBS_DIR = path.resolve(process.cwd(), 'uploads', '_thumbs');
const OPTIMIZABLE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);
const OPTIMIZABLE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const inFlightThumbs = new Map();

function isOptimizableImage(filePath, mimetype = '') {
  const mime = String(mimetype || '').toLowerCase();
  if (mime && OPTIMIZABLE_MIMES.has(mime)) return true;
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return OPTIMIZABLE_EXTS.has(ext);
}

/**
 * Optimiza en disco una imagen recién subida (respeta orientación EXIF, máx. 1600px).
 * Si falla o el archivo resultante no es más chico, conserva el original intacto.
 */
async function optimizeUploadedImage(filePath, mimetype = '', { maxDim = 1600, quality = 82 } = {}) {
  if (!sharp || !filePath || !isOptimizableImage(filePath, mimetype)) {
    return null;
  }
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(filePath);
  if (!fs.existsSync(abs)) return null;

  const originalStat = await fs.promises.stat(abs).catch(() => null);
  if (!originalStat || originalStat.size < 450 * 1024) {
    // Ya viene comprimida desde el cliente (< 450 KB): evitar doble compresión y ahorrar CPU en Render
    return { size: originalStat?.size || 0, optimized: false };
  }

  const ext = path.extname(abs).toLowerCase();
  const tmpPath = `${abs}.opt.tmp`;
  try {
    let pipeline = sharp(abs, { failOn: 'none' })
      .rotate()
      .resize({
        width: maxDim,
        height: maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      });

    if (ext === '.png') {
      pipeline = pipeline.png({ compressionLevel: 8, palette: true, quality: 85 });
    } else if (ext === '.webp') {
      pipeline = pipeline.webp({ quality });
    } else {
      pipeline = pipeline.jpeg({ quality, mozjpeg: true });
    }

    await pipeline.toFile(tmpPath);
    const newStat = await fs.promises.stat(tmpPath);
    if (newStat.size > 0 && newStat.size < originalStat.size) {
      await fs.promises.rename(tmpPath, abs);
      return { size: newStat.size, optimized: true };
    }
    await fs.promises.unlink(tmpPath).catch(() => undefined);
    return { size: originalStat.size, optimized: false };
  } catch (err) {
    await fs.promises.unlink(tmpPath).catch(() => undefined);
    console.warn('[imageOptimizer] No se pudo optimizar imagen:', err?.message);
    return { size: originalStat.size, optimized: false };
  }
}

function getThumbPath(absFilePath, width = 420) {
  const hash = crypto.createHash('sha1').update(`${absFilePath}::w${width}`).digest('hex');
  return path.join(THUMBS_DIR, `${hash}_w${width}.webp`);
}

/**
 * Obtiene (o genera una sola vez y cachea en disco) una miniatura WebP liviana (~20-40 KB).
 * Devuelve `{ filePath, contentType }` listos para res.sendFile().
 */
async function getOrCreateThumbnail(absFilePath, { width = 420, quality = 74 } = {}) {
  if (!sharp || !isOptimizableImage(absFilePath)) {
    return { filePath: absFilePath, contentType: null };
  }

  const thumbPath = getThumbPath(absFilePath, width);
  if (fs.existsSync(thumbPath)) {
    return { filePath: thumbPath, contentType: 'image/webp' };
  }

  if (inFlightThumbs.has(thumbPath)) {
    return inFlightThumbs.get(thumbPath);
  }

  const job = (async () => {
    try {
      await fs.promises.mkdir(THUMBS_DIR, { recursive: true });
      const tmp = `${thumbPath}.${process.pid}.${Date.now()}.tmp`;
      await sharp(absFilePath, { failOn: 'none' })
        .rotate()
        .resize({
          width,
          height: width,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality })
        .toFile(tmp);
      await fs.promises.rename(tmp, thumbPath);
      return { filePath: thumbPath, contentType: 'image/webp' };
    } catch (err) {
      console.warn('[imageOptimizer] Falló generación de miniatura:', err?.message);
      return { filePath: absFilePath, contentType: null };
    } finally {
      inFlightThumbs.delete(thumbPath);
    }
  })();

  inFlightThumbs.set(thumbPath, job);
  return job;
}

/** Elimina miniaturas cacheadas cuando se borra una imagen original. */
function deleteThumbnailsFor(absFilePath, widths = [420]) {
  if (!absFilePath) return;
  for (const w of widths) {
    const thumbPath = getThumbPath(absFilePath, w);
    fs.unlink(thumbPath, () => undefined);
  }
}

/** Envía un archivo protegido con cabeceras de caché privada para evitar re-descargas en 4G. */
function sendCachedFile(res, absFilePath, { contentType = null, maxAgeSeconds = 86400 } = {}) {
  res.setHeader('Cache-Control', `private, max-age=${maxAgeSeconds}, stale-while-revalidate=604800`);
  if (contentType) {
    res.setHeader('Content-Type', contentType);
  }
  return res.sendFile(absFilePath);
}

/**
 * Pequeño caché TTL en memoria para evitar golpear MongoDB 6 veces seguidas
 * al abrir una tarea con 6 fotos.
 */
function createShortTtlCache(ttlMs = 30_000, maxEntries = 300) {
  const store = new Map();
  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (Date.now() > entry.expiresAt) {
        store.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value) {
      if (store.size >= maxEntries) {
        const firstKey = store.keys().next().value;
        if (firstKey !== undefined) store.delete(firstKey);
      }
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
    invalidatePrefix(prefix) {
      for (const k of store.keys()) {
        if (k.startsWith(prefix)) store.delete(k);
      }
    },
  };
}

module.exports = {
  isOptimizableImage,
  optimizeUploadedImage,
  getOrCreateThumbnail,
  deleteThumbnailsFor,
  sendCachedFile,
  createShortTtlCache,
};
