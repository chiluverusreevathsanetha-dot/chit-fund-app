/**
 * Lazy-loaded PDF & Excel (.xlsx) Export Engine (Phase 6).
 * Export libraries (jspdf, jspdf-autotable, xlsx) are loaded via dynamic import()
 * only when exporting, keeping initial application bundle size lean.
 *
 * Never exports internal idempotency keys, secrets, or unnecessary private data.
 */

const pdfInrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatPdfCurrency(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return 'INR 0';
  const rounded = Math.round(n);
  if (rounded < 0) {
    return `-INR ${pdfInrFormatter.format(Math.abs(rounded))}`;
  }
  return `INR ${pdfInrFormatter.format(rounded)}`;
}

/**
 * Build a jsPDF document instance (testable in Node & browser).
 */
export async function buildPdfDocument({
  organizationName = 'ChitManager',
  title,
  subtitle = '',
  generatedAt = new Date().toISOString().slice(0, 10),
  metadataPairs = [],
  columns = [],
  rows = [],
  totalsRow = null,
}) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default || autoTableModule;

  const orientation = columns.length >= 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(23, 36, 58); // #17243A
  doc.text(String(organizationName), marginX, 38);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(32, 43, 60); // #202B3C
  doc.text(String(title || 'Financial Report'), marginX, 58);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(119, 131, 151); // #778397
  if (subtitle) {
    doc.text(String(subtitle), marginX, 73);
  }
  doc.text(`Generated: ${generatedAt}`, pageWidth - marginX, 38, { align: 'right' });

  // Active Filter / Scope Metadata
  let cursorY = subtitle ? 90 : 76;
  if (metadataPairs.length > 0) {
    const metaText = metadataPairs.map(([k, v]) => `${k}: ${v}`).join('   |   ');
    const wrapped = doc.splitTextToSize(metaText, pageWidth - marginX * 2);
    doc.setFontSize(8.5);
    doc.setTextColor(75, 85, 101);
    doc.text(wrapped, marginX, cursorY);
    cursorY += wrapped.length * 11 + 8;
  }

  const head = [columns.map((c) => c.header)];
  const body = rows.map((r) => columns.map((c) => String(r[c.key] ?? '—')));
  const foot = totalsRow ? [columns.map((c) => String(totalsRow[c.key] ?? ''))] : undefined;

  const columnStyles = {};
  columns.forEach((c, idx) => {
    if (c.align === 'right') {
      columnStyles[idx] = { halign: 'right' };
    }
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 38 },
    head,
    body,
    foot,
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      textColor: [32, 43, 60],
      lineColor: [229, 233, 240],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [23, 36, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [245, 247, 250],
      textColor: [32, 43, 60],
      fontStyle: 'bold',
    },
    columnStyles,
    didDrawPage: () => {
      const pageCount = doc.internal.getNumberOfPages();
      const currentPage = doc.internal.getCurrentPageInfo().pageNumber;
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(119, 131, 151);
      doc.text(
        `${organizationName} — ${title}`,
        marginX,
        pageHeight - 18
      );
      doc.text(
        `Page ${currentPage} of ${pageCount}`,
        pageWidth - marginX,
        pageHeight - 18,
        { align: 'right' }
      );
    },
  });

  return doc;
}

/**
 * Trigger browser PDF download.
 */
export async function exportReportToPdf(options) {
  const doc = await buildPdfDocument(options);
  const safeName = (options.filename || 'chitmanager-report').replace(/\.pdf$/i, '');
  doc.save(`${safeName}.pdf`);
  return doc;
}

/**
 * Build an XLSX workbook object (testable in Node & browser).
 */
export async function buildExcelWorkbook({
  organizationName = 'ChitManager',
  sheetName = 'Report',
  title,
  subtitle = '',
  generatedAt = new Date().toISOString().slice(0, 10),
  metadataPairs = [],
  columns = [],
  rows = [],
  totalsRow = null,
}) {
  const XLSX = await import('xlsx');

  const aoa = [];
  aoa.push([`${organizationName} — ${title || 'Report'}`]);
  if (subtitle) aoa.push([subtitle]);
  aoa.push([`Generated on: ${generatedAt}`]);
  metadataPairs.forEach(([k, v]) => {
    aoa.push([k, v]);
  });
  aoa.push([]);

  // Headers
  aoa.push(columns.map((c) => c.header));

  // Data rows
  rows.forEach((r) => {
    aoa.push(
      columns.map((c) => {
        const val = r[c.excelKey || c.key];
        return val === undefined || val === null ? '' : val;
      })
    );
  });

  // Totals row
  if (totalsRow) {
    aoa.push(
      columns.map((c) => {
        const val = totalsRow[c.excelKey || c.key];
        return val === undefined || val === null ? '' : val;
      })
    );
  }

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = columns.map((c) => ({
    wch: Math.max(String(c.header).length + 4, c.width || 16),
  }));

  const workbook = XLSX.utils.book_new();
  const cleanSheetName = String(sheetName || 'Report')
    .replace(/[\\/?*[\]:]/g, '')
    .slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, worksheet, cleanSheetName || 'Report');

  return { workbook, XLSX };
}

/**
 * Trigger browser .xlsx download.
 */
export async function exportReportToExcel(options) {
  const { workbook, XLSX } = await buildExcelWorkbook(options);
  const safeName = (options.filename || 'chitmanager-report').replace(/\.xlsx$/i, '');
  XLSX.writeFile(workbook, `${safeName}.xlsx`);
  return workbook;
}
