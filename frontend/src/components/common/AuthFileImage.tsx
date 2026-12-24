import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, RefreshCw } from 'lucide-react';
import api from '../../config/api';
import { showError } from '../../utils/toastUtils';
import {
  acquireAuthBlobUrl,
  releaseAuthBlobUrl,
  withThumbParam,
} from '../../utils/authBlobCache';

/**
 * Descarga un archivo protegido (PDF, imagen, etc.) usando JWT y lo abre en una pestaña nueva.
 */
export const openAuthenticatedFile = async (apiPath: string): Promise<void> => {
  try {
    const res = await api.get(apiPath, { responseType: 'blob' });
    const blobUrl = window.URL.createObjectURL(res.data);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
  } catch {
    showError('No se pudo abrir el archivo');
  }
};

interface AuthFileImageProps {
  apiPath: string;
  alt: string;
  className?: string;
  onClickOpen?: boolean;
  /** Por defecto pide ?thumb=1 para previsualización liviana y abre el original al hacer clic. */
  useThumb?: boolean;
}

/**
 * Renderiza una imagen protegida por JWT con carga diferida (IntersectionObserver),
 * miniatura liviana (?thumb=1) y caché en memoria para no re-descargar en 4G.
 */
export const AuthFileImage: React.FC<AuthFileImageProps> = ({
  apiPath,
  alt,
  className = '',
  onClickOpen = true,
  useThumb = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState<boolean>(false);
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [failed, setFailed] = useState<boolean>(false);
  const [retryKey, setRetryKey] = useState<number>(0);

  const previewPath = useThumb ? withThumbParam(apiPath) : apiPath;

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
    if (!visible || !previewPath) return;
    let active = true;
    let acquired = false;
    setFailed(false);

    acquireAuthBlobUrl(previewPath)
      .then((url) => {
        if (!active) {
          releaseAuthBlobUrl(previewPath);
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
      if (acquired) releaseAuthBlobUrl(previewPath);
    };
  }, [visible, previewPath, retryKey]);

  const handleOpenOriginal = () => {
    if (!onClickOpen) return;
    openAuthenticatedFile(apiPath);
  };

  if (!blobUrl) {
    return (
      <div
        ref={containerRef}
        className={`flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-400 rounded-lg ${className}`}
      >
        {failed ? (
          <button
            type="button"
            onClick={() => setRetryKey((k) => k + 1)}
            className="inline-flex flex-col items-center gap-1 text-[11px] px-1 text-center text-gray-500 hover:text-blue-600"
            title="Reintentar carga"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        ) : (
          <ImageIcon className="h-5 w-5 animate-pulse" />
        )}
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onClick={onClickOpen ? handleOpenOriginal : undefined}
    />
  );
};

export default AuthFileImage;
