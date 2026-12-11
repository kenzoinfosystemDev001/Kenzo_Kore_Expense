import type { Expense } from '../types';

/**
 * Expense export helpers: CSV, Excel (.xlsx), PDF and Print.
 * The heavy libraries (jspdf, write-excel-file) are loaded on demand so they
 * don't slow down the initial page load.
 */

export interface ExportMeta {
  /** Inclusive range in YYYY-MM-DD; empty string = open-ended. */
  from: string;
  to: string;
  generatedBy: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseYmd = (ymd: string) => {
  const [y, m, d] = (ymd || '').split('-').map(Number);
  return y && m && d ? { y, m, d } : null;
};

/** 2026-07-29 -> 29-07-2026 */
export const formatDateDmy = (ymd: string) => {
  const p = parseYmd(ymd);
  return p ? `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}` : ymd || '';
};

/**
 * 2026-07-29 -> 29-Jul-2026.
 * Used in CSV: Excel reads it as a real date and shows it as "29-Jul-26",
 * which fits the default column width (dd-mm-yyyy shows up as "########").
 */
const formatDateCsv = (ymd: string) => {
  const p = parseYmd(ymd);
  return p ? `${String(p.d).padStart(2, '0')}-${MONTHS[p.m - 1]}-${p.y}` : ymd || '';
};

/** Expenses whose date falls inside [from, to] (inclusive, either bound optional). */
export const filterByDateRange = (expenses: Expense[], from: string, to: string) =>
  expenses.filter(e => (!from || e.date >= from) && (!to || e.date <= to));

const rangeLabel = (from: string, to: string) => {
  if (!from && !to) return 'All dates';
  if (from && to) return `${formatDateDmy(from)} to ${formatDateDmy(to)}`;
  return from ? `From ${formatDateDmy(from)}` : `Up to ${formatDateDmy(to)}`;
};

const fileStem = (from: string, to: string) => {
  const part = from || to ? `_${from || 'start'}_to_${to || 'today'}` : '';
  return `Kenzo_Kore_Expenses${part}`;
};

const sortByDate = (expenses: Expense[]) => [...expenses].sort((a, b) => a.date.localeCompare(b.date));

const total = (expenses: Expense[], key: 'amount' | 'taxAmount') =>
  expenses.reduce((sum, e) => sum + (Number(e[key]) || 0), 0);

const triggerDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const HEADERS = ['Date', 'Employee', 'Title', 'Merchant', 'Category', 'Amount (INR)', 'Tax (INR)', 'Payment', 'Status', 'Reference / ID'];

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------
const csvCell = (value: string | number) => {
  let s = String(value ?? '');
  // Text typed by employees that starts like a formula (=, +, -, @) would run in Excel: neutralise it
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?[\d,]+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const exportCsv = (expenses: Expense[], meta: ExportMeta) => {
  const rows = sortByDate(expenses).map(e => [
    formatDateCsv(e.date),
    e.employeeName,
    e.title,
    e.merchant,
    e.category,
    (Number(e.amount) || 0).toFixed(2),
    (Number(e.taxAmount) || 0).toFixed(2),
    e.paymentMethod,
    e.status,
    e.referenceNumber || e.id,
  ]);
  const csv = [HEADERS, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
  // UTF-8 BOM so Excel shows names with non-ASCII characters correctly
  triggerDownload(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), `${fileStem(meta.from, meta.to)}.csv`);
};

// ---------------------------------------------------------------------------
// Excel (.xlsx)
// ---------------------------------------------------------------------------
export const exportExcel = async (expenses: Expense[], meta: ExportMeta) => {
  const { default: writeXlsxFile } = await import('write-excel-file/universal-single-thread');

  const sorted = sortByDate(expenses);
  const header = HEADERS.map(h => ({ value: h, fontWeight: 'bold' as const, backgroundColor: '#DDEBF7' }));

  const dataRows = sorted.map(e => {
    const p = parseYmd(e.date);
    return [
      p
        ? { value: new Date(Date.UTC(p.y, p.m - 1, p.d)), type: Date, format: 'dd-mm-yyyy' }
        : { value: e.date || '', type: String },
      { value: e.employeeName || '', type: String },
      { value: e.title || '', type: String },
      { value: e.merchant || '', type: String },
      { value: e.category || '', type: String },
      { value: Number(e.amount) || 0, type: Number, format: '#,##0.00' },
      { value: Number(e.taxAmount) || 0, type: Number, format: '#,##0.00' },
      { value: e.paymentMethod || '', type: String },
      { value: e.status || '', type: String },
      { value: e.referenceNumber || e.id, type: String },
    ];
  });

  const totalRow = [
    { value: 'TOTAL', fontWeight: 'bold' as const },
    null, null, null, null,
    { value: total(sorted, 'amount'), type: Number, format: '#,##0.00', fontWeight: 'bold' as const },
    { value: total(sorted, 'taxAmount'), type: Number, format: '#,##0.00', fontWeight: 'bold' as const },
    null, null, null,
  ];

  const blob = await writeXlsxFile([header, ...dataRows, [], totalRow] as any, {
    sheet: 'Expenses',
    // Column widths (in characters) so nothing - especially the date - is hidden
    columns: [{ width: 13 }, { width: 22 }, { width: 32 }, { width: 26 }, { width: 18 }, { width: 14 }, { width: 12 }, { width: 14 }, { width: 16 }, { width: 40 }],
    stickyRowsCount: 1,
  }).toBlob();

  triggerDownload(blob, `${fileStem(meta.from, meta.to)}.xlsx`);
};

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
export const exportPdf = async (expenses: Expense[], meta: ExportMeta) => {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);

  const sorted = sortByDate(expenses);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(16);
  doc.text('Kenzo Kore - Expense Report', 40, 40);
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(
    `Period: ${rangeLabel(meta.from, meta.to)}   |   Records: ${sorted.length}   |   Generated by ${meta.generatedBy} on ${formatDateDmy(new Date().toISOString().slice(0, 10))}`,
    40,
    58,
  );

  // Standard PDF fonts have no rupee glyph, so amounts are labelled "INR".
  autoTable(doc, {
    startY: 72,
    head: [HEADERS.slice(0, 9)],
    body: sorted.map(e => [
      formatDateDmy(e.date),
      e.employeeName,
      e.title,
      e.merchant,
      e.category,
      (Number(e.amount) || 0).toFixed(2),
      (Number(e.taxAmount) || 0).toFixed(2),
      e.paymentMethod,
      e.status,
    ]),
    foot: [['TOTAL', '', '', '', '', total(sorted, 'amount').toFixed(2), total(sorted, 'taxAmount').toFixed(2), '', '']],
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [0, 119, 182] },
    footStyles: { fillColor: [230, 240, 250], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 62 }, 5: { halign: 'right' }, 6: { halign: 'right' } },
    showFoot: 'lastPage',
  });

  doc.save(`${fileStem(meta.from, meta.to)}.pdf`);
};

// ---------------------------------------------------------------------------
// Print
// ---------------------------------------------------------------------------
const escapeHtml = (s: string | number) =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const printExpenses = (expenses: Expense[], meta: ExportMeta) => {
  const sorted = sortByDate(expenses);
  const money = (n: number) => `&#8377;${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const rows = sorted
    .map(
      e => `<tr>
        <td>${escapeHtml(formatDateDmy(e.date))}</td><td>${escapeHtml(e.employeeName)}</td><td>${escapeHtml(e.title)}</td>
        <td>${escapeHtml(e.merchant)}</td><td>${escapeHtml(e.category)}</td>
        <td class="num">${money(Number(e.amount) || 0)}</td><td class="num">${money(Number(e.taxAmount) || 0)}</td>
        <td>${escapeHtml(e.paymentMethod)}</td><td>${escapeHtml(e.status)}</td></tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Kenzo Kore - Expense Report</title>
    <style>
      @page { size: A4 landscape; margin: 12mm; }
      body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 11px; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .meta { color: #555; margin-bottom: 12px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #ccc; padding: 5px 6px; text-align: left; vertical-align: top; }
      th { background: #0077b6; color: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      tr { page-break-inside: avoid; }
      .num { text-align: right; white-space: nowrap; }
      td:first-child { white-space: nowrap; }
      tfoot td { font-weight: bold; background: #eef4fa; }
    </style></head><body>
    <h1>Kenzo Kore - Expense Report</h1>
    <div class="meta">Period: ${escapeHtml(rangeLabel(meta.from, meta.to))} &nbsp;|&nbsp; Records: ${sorted.length} &nbsp;|&nbsp; Generated by ${escapeHtml(meta.generatedBy)}</div>
    <table>
      <thead><tr>${HEADERS.slice(0, 9).map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows || '<tr><td colspan="9">No expenses in this period.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="5">TOTAL</td><td class="num">${money(total(sorted, 'amount'))}</td><td class="num">${money(total(sorted, 'taxAmount'))}</td><td colspan="2"></td></tr></tfoot>
    </table></body></html>`;

  // Print from a hidden iframe: no pop-up window for the browser to block
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  }, 250);
};
