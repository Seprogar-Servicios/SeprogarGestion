import api from '../config/api';

const mensajeDesdeBlob = async (data: unknown) => {
  if (!(data instanceof Blob)) return null;
  try {
    const parsed = JSON.parse(await data.text());
    return typeof parsed?.message === 'string' ? parsed.message : null;
  } catch {
    return null;
  }
};

export async function descargarReciboTecnicoExcel(opts: {
  tecnicoId: string;
  mes: string;
  quincena: 'q1' | 'q2' | 'ambas';
  nombreArchivo: string;
}) {
  try {
    const response = await api.get(`/liquidaciones/tecnico/${opts.tecnicoId}/recibo`, {
      params: { mes: opts.mes, quincena: opts.quincena },
      responseType: 'blob',
    });
    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', opts.nombreArchivo);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (error: any) {
    const message = await mensajeDesdeBlob(error?.response?.data);
    throw new Error(message || 'No se pudo descargar el recibo');
  }
}
