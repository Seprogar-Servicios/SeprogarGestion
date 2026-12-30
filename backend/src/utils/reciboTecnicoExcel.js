const ExcelJS = require('exceljs');

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDE = { left: THIN, right: THIN, top: THIN, bottom: THIN };
const FORMATO_MONEDA = '"$"#,##0.00';
const FORMATO_FECHA = 'd/m/yyyy';
const FILAS_MINIMAS = 38;

const parseFecha = (raw) => {
  const m = String(raw || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return {
    y: Number(m[1]),
    m: Number(m[2]),
    d: Number(m[3]),
    date: new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])),
  };
};

const enQuincena = (liquidacion, quincena) => {
  const fecha = parseFecha(liquidacion?.tarea?.fechaEjecucion);
  if (!fecha) return false;
  if (quincena === 'q1') return fecha.d >= 1 && fecha.d <= 15;
  if (quincena === 'q2') return fecha.d >= 16;
  return true;
};

const etiquetaQuincena = (mes, quincena) => {
  const [anio, mesNum] = String(mes).split('-').map(Number);
  const nombreMes = MESES[mesNum - 1] || mes;
  const ultimoDia = new Date(anio, mesNum, 0).getDate();
  if (quincena === 'q1') return `1 al 15 de ${nombreMes} de ${anio}`;
  if (quincena === 'q2') return `16 al ${ultimoDia} de ${nombreMes} de ${anio}`;
  return `${nombreMes} de ${anio}`;
};

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

const motivoFila = (liquidacion) => {
  const numero = liquidacion?.tarea?.numero ? `#${liquidacion.tarea.numero}` : '';
  const cliente = String(liquidacion?.tarea?.cliente || '').trim();
  return [numero, cliente].filter(Boolean).join(' · ') || '—';
};

const aplicarBorde = (cell) => {
  cell.border = BORDE;
  cell.font = { name: 'Arial', size: 11, color: { argb: 'FF000000' } };
};

const agregarHojaRecibo = (workbook, { sheetName, tecnicoNombre, liquidacionLabel, items }) => {
  const ws = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
    },
    pageMargins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0, footer: 0 },
  });

  ws.getColumn(1).width = 3;
  ws.getColumn(2).width = 14;
  ws.getColumn(3).width = 36;
  ws.getColumn(4).width = 18;
  ws.getColumn(5).width = 18;
  ws.getColumn(6).width = 24;
  ws.getColumn(7).width = 16;
  ws.getColumn(8).width = 16;

  ws.getRow(1).height = 30;
  for (let r = 2; r <= 8; r += 1) ws.getRow(r).height = 18;

  ws.mergeCells('B3:H3');
  ws.mergeCells('B4:H4');
  ws.mergeCells('B5:H5');

  const titulo = ws.getCell('B3');
  titulo.value = 'SEPROGAR SRL';
  titulo.font = { name: 'Arial', size: 18, bold: true, color: { argb: 'FF351C75' } };
  titulo.alignment = { vertical: 'middle' };

  const tecnico = ws.getCell('B4');
  tecnico.value = `Técnico: ${tecnicoNombre || ''}`;
  tecnico.font = { name: 'Arial', size: 11, color: { argb: 'FF000000' } };

  const liquidacion = ws.getCell('B5');
  liquidacion.value = `Liquidación: ${liquidacionLabel}`;
  liquidacion.font = { name: 'Arial', size: 11, color: { argb: 'FF000000' } };

  const encabezados = [
    ['B6', 'Fecha'],
    ['C6', 'ID / Motivo Dto'],
    ['D6', 'Mano de obra'],
    ['E6', 'Material'],
    ['F6', 'Haberes Remunerativos'],
    ['G6', 'Descuentos'],
    ['H6', 'Neto'],
  ];
  encabezados.forEach(([ref, texto]) => {
    const cell = ws.getCell(ref);
    cell.value = texto;
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD0E0E3' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = BORDE;
  });
  ws.getRow(6).height = 22;

  const ordenadas = [...items].sort((a, b) => {
    const fa = String(a?.tarea?.fechaEjecucion || '');
    const fb = String(b?.tarea?.fechaEjecucion || '');
    if (fa !== fb) return fa.localeCompare(fb);
    return String(a?.tarea?.numero || '').localeCompare(String(b?.tarea?.numero || ''), 'es', { numeric: true });
  });

  const filasGrilla = Math.max(ordenadas.length, FILAS_MINIMAS);
  const primera = 7;
  const ultima = primera + filasGrilla - 1;

  for (let i = 0; i < filasGrilla; i += 1) {
    const rowNumber = primera + i;
    const item = ordenadas[i];
    const row = ws.getRow(rowNumber);
    row.height = 18;

    const fechaCell = row.getCell(2);
    const motivoCell = row.getCell(3);
    const manoCell = row.getCell(4);
    const materialCell = row.getCell(5);
    const haberesCell = row.getCell(6);
    const descuentoCell = row.getCell(7);
    const netoCell = row.getCell(8);

    [fechaCell, motivoCell, manoCell, materialCell, haberesCell, descuentoCell, netoCell].forEach(aplicarBorde);

    fechaCell.numFmt = FORMATO_FECHA;
    fechaCell.alignment = { horizontal: 'center', vertical: 'middle' };
    motivoCell.alignment = { horizontal: 'left', vertical: 'middle' };
    manoCell.numFmt = FORMATO_MONEDA;
    materialCell.numFmt = FORMATO_MONEDA;
    haberesCell.numFmt = FORMATO_MONEDA;
    descuentoCell.numFmt = FORMATO_MONEDA;
    netoCell.numFmt = FORMATO_MONEDA;
    manoCell.alignment = { horizontal: 'right', vertical: 'middle' };
    materialCell.alignment = { horizontal: 'right', vertical: 'middle' };
    haberesCell.alignment = { horizontal: 'right', vertical: 'middle' };
    descuentoCell.alignment = { horizontal: 'right', vertical: 'middle' };
    netoCell.alignment = { horizontal: 'right', vertical: 'middle' };

    if (!item) continue;

    const fecha = parseFecha(item.tarea?.fechaEjecucion);
    if (fecha) fechaCell.value = fecha.date;
    motivoCell.value = motivoFila(item);
    // Mano de obra: lo que le corresponde al técnico por la mano de obra.
    manoCell.value = money(item.pagoTecnico);
    // Material: material real. Sin factura el sistema ya lo deja en 0.
    materialCell.value = money(item.materialReal);
    haberesCell.value = { formula: `D${rowNumber}+E${rowNumber}` };
    netoCell.value = { formula: `F${rowNumber}-G${rowNumber}` };
  }

  const totalRowNumber = ultima + 1;
  ws.mergeCells(`B${totalRowNumber}:C${totalRowNumber}`);
  const totalRow = ws.getRow(totalRowNumber);
  totalRow.height = 20;
  for (let col = 2; col <= 8; col += 1) {
    const cell = totalRow.getCell(col);
    aplicarBorde(cell);
    cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF000000' } };
  }
  totalRow.getCell(2).value = 'TOTALES';
  ['D', 'E', 'F', 'G'].forEach((col) => {
    const cell = totalRow.getCell(col);
    cell.value = { formula: `SUM(${col}${primera}:${col}${ultima})` };
    cell.numFmt = FORMATO_MONEDA;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  const netoTotal = totalRow.getCell(8);
  netoTotal.value = { formula: `F${totalRowNumber}-G${totalRowNumber}` };
  netoTotal.numFmt = FORMATO_MONEDA;
  netoTotal.alignment = { horizontal: 'right', vertical: 'middle' };

  const firmaRow = totalRowNumber + 2;
  ws.mergeCells(`G${firmaRow}:H${firmaRow}`);
  const firma = ws.getCell(`G${firmaRow}`);
  firma.value = 'FIRMA DEL EMPLEADOR';
  firma.font = { name: 'Arial', size: 11, color: { argb: 'FF000000' } };
  firma.alignment = { horizontal: 'center' };
  firma.border = { top: THIN };

  const fechaFirmaRow = firmaRow + 1;
  ws.mergeCells(`B${fechaFirmaRow}:D${fechaFirmaRow}`);
  const fechaFirma = ws.getCell(`B${fechaFirmaRow}`);
  const hoy = new Date();
  fechaFirma.value = `Fecha: ${hoy.toLocaleDateString('es-AR')}`;
  fechaFirma.font = { name: 'Arial', size: 11, color: { argb: 'FF000000' } };

  ws.pageSetup.printArea = `B3:H${fechaFirmaRow}`;
  return ws;
};

/**
 * Arma el Excel de recibo de sueldo del técnico con el formato simple de SEPROGAR.
 * Devuelve null si no hay tareas en la quincena pedida.
 */
async function generarReciboTecnicoExcel({ tecnicoNombre, mes, quincena, liquidaciones }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Seprogar';
  workbook.created = new Date();

  const grupos = quincena === 'ambas' ? ['q1', 'q2'] : [quincena];
  let hojas = 0;

  for (const grupo of grupos) {
    const items = (liquidaciones || []).filter(
      (liquidacion) =>
        String(liquidacion?.tarea?.fechaEjecucion || '').startsWith(mes) && enQuincena(liquidacion, grupo)
    );
    if (items.length === 0) continue;

    const sheetName = quincena === 'ambas' ? (grupo === 'q1' ? '1 al 15' : '16 al fin') : 'Recibo';
    agregarHojaRecibo(workbook, {
      sheetName,
      tecnicoNombre,
      liquidacionLabel: etiquetaQuincena(mes, grupo),
      items,
    });
    hojas += 1;
  }

  if (hojas === 0) return null;
  return workbook.xlsx.writeBuffer();
}

module.exports = {
  generarReciboTecnicoExcel,
  etiquetaQuincena,
};
