const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const {
  COLORS,
  formatCurrency,
  formatDate,
  drawDocumentHeader,
  drawSectionLabel,
  drawDivider,
  drawDocumentFooter,
} = require('./documentPdfStyle');

const TIPO_RESOLUCION_LABELS = {
  '': 'Pendiente de aprobación',
  por_seguro: 'Aprobado — Por seguro',
  visita: 'Visita',
};

function ensureSpace(doc, needed = 90) {
  if (doc.y + needed > doc.page.height - 80) {
    doc.addPage();
    drawDocumentHeader(doc, {
      title: 'Informe de Presupuesto y Evidencia',
      subtitle: 'Continuación',
    });
  }
}

/**
 * Genera el PDF con la evidencia fotográfica, descripción de trabajos y presupuesto
 * para enviar al seguro y solicitar aprobación.
 */
function generateInformeSeguroPdf(tarea, outputStream) {
  const doc = new PDFDocument({
    margin: 48,
    size: 'A4',
    info: {
      Title: `Informe Seguro - Orden ${tarea.numero || ''}`,
      Author: 'Seprogar / Futurgas',
    },
  });

  doc.pipe(outputStream);

  const informe = tarea.informeSeguro || {};
  const fotos = Array.isArray(informe.fotos) ? informe.fotos : [];

  drawDocumentHeader(doc, {
    title: 'Informe de Presupuesto y Evidencia',
    subtitle: `Orden N° ${tarea.numero || '—'}  ·  Emitido el ${formatDate(new Date())}`,
  });

  // 1. Datos del servicio
  drawSectionLabel(doc, 'Datos del servicio');
  const infoRows = [
    ['N° de Orden', tarea.numero || '—'],
    ['Título / Servicio', tarea.titulo || '—'],
    ['Fecha de visita / ejecución', tarea.fechaEjecucion ? formatDate(tarea.fechaEjecucion) : '—'],
    ['Cliente / Titular', tarea.cliente || '—'],
    [
      'Dirección',
      [tarea.direccion, tarea.direccionExtra, tarea.entreCalles ? `(Entre ${tarea.entreCalles})` : '']
        .filter(Boolean)
        .join(' · ') || '—',
    ],
    ['Resolución', TIPO_RESOLUCION_LABELS[tarea.tipoResolucion || ''] || 'Pendiente de aprobación'],
  ];

  const left = 48;
  const labelW = 165;
  const valW = doc.page.width - left * 2 - labelW;

  infoRows.forEach(([label, val]) => {
    ensureSpace(doc, 22);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLORS.muted).text(label, left, y, { width: labelW });
    doc.font('Helvetica').fontSize(9.5).fillColor(COLORS.text).text(String(val), left + labelW, y, { width: valW });
    doc.moveDown(0.35);
  });

  doc.moveDown(0.4);
  drawDivider(doc);
  doc.moveDown(0.6);

  // 2. Presupuesto solicitado (bloque destacado)
  ensureSpace(doc, 75);
  drawSectionLabel(doc, 'Presupuesto estimado');
  const boxY = doc.y;
  const boxW = doc.page.width - left * 2;
  doc
    .save()
    .roundedRect(left, boxY, boxW, 44, 6)
    .fill('#EFF6FF')
    .stroke('#BFDBFE')
    .restore();

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text('MONTO TOTAL PRESUPUESTADO', left + 14, boxY + 9);
  doc
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor(COLORS.primary || '#1D4ED8')
    .text(formatCurrency(Number(informe.presupuesto) || 0), left + 14, boxY + 21);

  doc.y = boxY + 56;

  // 3. Descripción de los trabajos a realizar
  ensureSpace(doc, 70);
  drawSectionLabel(doc, 'Descripción de los trabajos a realizar');
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(COLORS.text)
    .text(
      (informe.descripcionTrabajo && informe.descripcionTrabajo.trim()) ||
        (tarea.descripcion && tarea.descripcion.trim()) ||
        'Sin descripción cargada.',
      left,
      doc.y,
      { width: boxW, lineGap: 3 }
    );
  doc.moveDown(0.8);

  // 4. Observaciones adicionales para el seguro (si existen)
  if (informe.observacionesSeguro && informe.observacionesSeguro.trim()) {
    ensureSpace(doc, 60);
    drawSectionLabel(doc, 'Observaciones adicionales');
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(COLORS.text)
      .text(informe.observacionesSeguro.trim(), left, doc.y, { width: boxW, lineGap: 2 });
    doc.moveDown(0.8);
  }

  // 5. Evidencia fotográfica
  const existingFotos = fotos.filter((f) => {
    if (!f || !f.path) return false;
    const abs = path.isAbsolute(f.path) ? f.path : path.resolve(f.path);
    return fs.existsSync(abs);
  });

  if (existingFotos.length > 0) {
    ensureSpace(doc, 220);
    drawDivider(doc);
    doc.moveDown(0.5);
    drawSectionLabel(doc, `Evidencia fotográfica (${existingFotos.length})`);

    const gap = 14;
    const colW = (boxW - gap) / 2;
    const imgH = 170;

    for (let i = 0; i < existingFotos.length; i += 2) {
      ensureSpace(doc, imgH + 34);
      const rowY = doc.y;

      for (let col = 0; col < 2; col++) {
        const foto = existingFotos[i + col];
        if (!foto) continue;
        const abs = path.isAbsolute(foto.path) ? foto.path : path.resolve(foto.path);
        const x = left + col * (colW + gap);

        // Marco sutil
        doc
          .save()
          .roundedRect(x, rowY, colW, imgH + 18, 4)
          .stroke('#E5E7EB')
          .restore();

        try {
          doc.image(abs, x + 6, rowY + 6, {
            fit: [colW - 12, imgH - 6],
            align: 'center',
            valign: 'center',
          });
        } catch (_imgErr) {
          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor(COLORS.muted)
            .text('No se pudo incrustar la imagen (formato no soportado por PDF).', x + 8, rowY + 70, {
              width: colW - 16,
              align: 'center',
            });
        }

        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor(COLORS.muted)
          .text(
            `Foto ${i + col + 1}${foto.originalName ? ` · ${foto.originalName}` : ''}`,
            x + 6,
            rowY + imgH + 4,
            { width: colW - 12, ellipsis: true, lineBreak: false }
          );
      }

      doc.y = rowY + imgH + 28;
    }
  }

  drawDocumentFooter(doc);
  doc.end();
}

module.exports = { generateInformeSeguroPdf };
