import React, { useEffect, useState } from 'react';
import api from '../../config/api';
import { Trash2, Eye, Image as ImageIcon } from 'lucide-react';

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
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl = '';

    const load = async () => {
      try {
        const res = await api.get(
          `/tareas/${taskId}/informe-seguro/fotos/${encodeURIComponent(filename)}`,
          { responseType: 'blob' }
        );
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
  }, [taskId, filename]);

  return (
    <div className="group relative aspect-square rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900">
      {blobUrl ? (
        <img
          src={blobUrl}
          alt={originalName || filename}
          className="w-full h-full object-cover cursor-pointer"
          onClick={() => onPreview?.(blobUrl, originalName || filename)}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-gray-400">
          {failed ? (
            <span className="text-xs px-2 text-center">Error al cargar</span>
          ) : (
            <ImageIcon className="h-6 w-6 animate-pulse" />
          )}
        </div>
      )}

      <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {blobUrl && onPreview && (
          <button
            type="button"
            onClick={() => onPreview(blobUrl, originalName || filename)}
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
