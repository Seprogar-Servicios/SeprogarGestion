import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Eye, Image as ImageIcon, RefreshCw } from 'lucide-react';
import {
  acquireAuthBlobUrl,
  releaseAuthBlobUrl,
  withThumbParam,
} from '../../utils/authBlobCache';

interface InformeSeguroFotoThumbProps {
  taskId: string;
  filename: string;
  originalName?: string;
  canDelete?: boolean;
  onDelete?: (filename: string) => void;
  onPreview?: (blobUrl: string, title: string) => void;
}

const InformeSeguroFotoThumb: React.FC<InformeSeguroFotoThumbProps> = ({
  taskId,
  filename,
  originalName,
  canDelete = false,
  onDelete,
  onPreview,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);
  const [loadingFull, setLoadingFull] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const fullPath = `/tareas/${taskId}/informe-seguro/fotos/${encodeURIComponent(filename)}`;
  const thumbPath = withThumbParam(fullPath);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let acquired = false;
    setFailed(false);

    acquireAuthBlobUrl(thumbPath)
      .then((url) => {
        if (!active) {
          releaseAuthBlobUrl(thumbPath);
          return;
        }
        acquired = true;
        setBlobUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (acquired) releaseAuthBlobUrl(thumbPath);
    };
  }, [visible, thumbPath, retryKey]);

  const handleOpenPreview = async () => {
    if (!onPreview) return;
    const title = originalName || filename;
    // Mostrar al instante la miniatura si ya está lista y en paralelo cargar la versión completa
    if (blobUrl) {
      onPreview(blobUrl, title);
    }
    if (loadingFull) return;
    try {
      setLoadingFull(true);
      const fullUrl = await acquireAuthBlobUrl(fullPath);
      onPreview(fullUrl, title);
      // Liberar el ref después de un margen amplio para que el caché LRU pueda gestionarlo
      setTimeout(() => releaseAuthBlobUrl(fullPath), 60_000);
    } catch {
      // Si falla full-res, queda visible la miniatura que ya abrimos
    } finally {
      setLoadingFull(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="group relative aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900"
    >
      {blobUrl ? (
        <img
          src={blobUrl}
          alt={originalName || filename}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover cursor-pointer"
          onClick={handleOpenPreview}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-gray-400">
          {failed ? (
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="inline-flex flex-col items-center gap-1 text-xs px-2 text-center text-gray-500 hover:text-blue-600"
              title="Reintentar carga"
            >
              <RefreshCw className="h-4 w-4" />
              Reintentar
            </button>
          ) : (
            <ImageIcon className="h-6 w-6 animate-pulse" />
          )}
        </div>
      )}

      <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {blobUrl && onPreview && (
          <button
            type="button"
            onClick={handleOpenPreview}
            className="p-1.5 rounded-md bg-gray-900/75 text-white hover:bg-gray-900"
            title="Ver foto"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        )}
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(filename)}
            className="p-1.5 rounded-md bg-red-600/90 text-white hover:bg-red-700"
            title="Eliminar foto"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

export default InformeSeguroFotoThumb;
