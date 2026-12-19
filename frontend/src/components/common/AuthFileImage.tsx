import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import api from '../../config/api';
import { showError } from '../../utils/toastUtils';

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
}

/**
 * Renderiza una imagen protegida por JWT obteniéndola vía axios como Blob.
 */
export const AuthFileImage: React.FC<AuthFileImageProps> = ({
  apiPath,
  alt,
  className = '',
  onClickOpen = true,
}) => {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    const load = async () => {
      try {
        const res = await api.get(apiPath, { responseType: 'blob' });
        if (!active) return;
        createdUrl = window.URL.createObjectURL(res.data);
        setBlobUrl(createdUrl);
      } catch {
        if (active) setFailed(true);
      }
    };

    load();
    return () => {
      active = false;
      if (createdUrl) window.URL.revokeObjectURL(createdUrl);
    };
  }, [apiPath]);

  if (!blobUrl) {
    return (
      <div
        className={`flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-400 rounded-lg ${className}`}
      >
        {failed ? (
          <span className="text-[11px] px-1 text-center">Sin vista previa</span>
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
      className={className}
      onClick={
        onClickOpen
          ? () => window.open(blobUrl, '_blank', 'noopener,noreferrer')
          : undefined
      }
    />
  );
};

export default AuthFileImage;
