// ============================================================================
// LedgerFlow — Finance Collection Operations Platform
// Project Reference: IRS-2026-LF-002   |   Licence Date: 2026-05-23
//
// © 2026 IR Softwares — irsoftwares.in   |   MSME UDYAM-TN-37-0055088
// Founder: Ralston Selva N K   |   Chennai, Tamil Nadu, India
//
// Licensed to: Sam Yesudas (PERSONAL USE ONLY)
//
// PROHIBITED:
//   • Resale, sublicensing, or SaaS deployment to third parties
//   • Commercial use of any kind without IR Softwares' written consent
//   • Removing, altering, or obscuring this licence header
//
// Commercial licensing pricing: 15× base cost (Rs. 3,08,970) +
//   custom features at cost + 25% PM fee. Contact irsoftwares.in
//
// Violations are subject to legal action under the Indian Contract Act 1872,
// Copyright Act 1957, and IT Act 2000. See LedgerFlow_Final_Closing_Agreement.docx
// for full terms.
// ============================================================================

// ============================================================
// LedgerFlow — Styled Excel Export Helpers (ExcelJS)
// src/lib/excel-helpers.ts
//
// Produces professional .xlsx files with REAL cell styling:
//   • Dark blue header row with bold white text + thick borders
//   • Agent separator rows in lighter blue, merged across all columns
//   • Subtotal rows in pale blue with bold dark-blue text
//   • Grand total row in dark blue with bold white text
//   • Currency cells formatted as Rs. with thousand separators
//   • Alternating row stripes for readability
//   • Auto-filter on header row
//   • Frozen header row
//   • Auto-width columns
//   • Summary sheet with KPIs at the top
//
// Uses `exceljs` which supports full XLSX styling (xlsx community
// edition does not).
// ============================================================

// ── Types ────────────────────────────────────────────────────────

export interface ExcelColumn<T> {
  key:       keyof T;
  label:     string;
  width?:    number;       // character width (default auto)
  format?:   'number' | 'currency' | 'date' | 'text';
}

export interface ExcelGroupOptions<T> {
  groupKey:       keyof T;
  groupLabel?:    string;       // e.g. "Agent" (default)
  subtotalKeys?:  Array<keyof T>;  // numeric columns to sum per group
  highlightRow?:  (row: T) => 'merged' | 'topup' | 'warning' | null;
}

export interface ExcelSheetConfig<T> {
  name:       string;
  columns:    ExcelColumn<T>[];
  rows:       T[];
  group?:     ExcelGroupOptions<T>;
}

export interface StyledExcelOptions {
  filename:    string;
  title?:      string;
  subtitle?:   string;
  // Each sheet can have its own row type — use `any` here so callers can
  // mix typed sheets in one workbook without TypeScript widening errors.
  // The buildDataSheet implementation re-asserts T at use-time.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sheets:      ExcelSheetConfig<any>[];
  summaryData?: Array<[string, string | number]>;
}

// ── Color palette (matches the rest of the app) ──
const COLOR = {
  primary:        '1F4E79',  // dark blue header
  primaryLight:   '4472C4',  // section header
  pale:           'D9E2F3',  // subtotal row
  paleAlt:        'F2F7FB',  // alternating row stripe
  grandTotal:     '1F4E79',
  white:          'FFFFFF',
  border:         '8FAACC',
  textDark:       '1F4E79',
  warningPale:    'FFF2CC',  // yellow tint for merged
  successPale:    'E2EFDA',  // green tint for top-up
};

const CURRENCY_FMT = '"Rs."#,##0.00;"Rs."-#,##0.00';
const NUMBER_FMT = '#,##0';

// ── Cell style helpers ──
function headerCellStyle() {
  return {
    font: { bold: true, color: { argb: COLOR.white }, size: 11 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR.primary } },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const, wrapText: true },
    border: {
      top:    { style: 'thin' as const, color: { argb: COLOR.primary } },
      bottom: { style: 'medium' as const, color: { argb: COLOR.primary } },
      left:   { style: 'thin' as const, color: { argb: COLOR.primary } },
      right:  { style: 'thin' as const, color: { argb: COLOR.primary } },
    },
  };
}

function dataCellBorder() {
  return {
    top:    { style: 'thin' as const, color: { argb: COLOR.border } },
    bottom: { style: 'thin' as const, color: { argb: COLOR.border } },
    left:   { style: 'thin' as const, color: { argb: COLOR.border } },
    right:  { style: 'thin' as const, color: { argb: COLOR.border } },
  };
}

function sectionHeaderStyle() {
  return {
    font: { bold: true, color: { argb: COLOR.white }, size: 12 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR.primaryLight } },
    alignment: { horizontal: 'left' as const, vertical: 'middle' as const, indent: 1 },
    border: dataCellBorder(),
  };
}

function subtotalStyle() {
  return {
    font: { bold: true, color: { argb: COLOR.textDark }, size: 11 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR.pale } },
    alignment: { vertical: 'middle' as const },
    border: {
      top:    { style: 'medium' as const, color: { argb: COLOR.primary } },
      bottom: { style: 'thin' as const, color: { argb: COLOR.border } },
      left:   { style: 'thin' as const, color: { argb: COLOR.border } },
      right:  { style: 'thin' as const, color: { argb: COLOR.border } },
    },
  };
}

function grandTotalStyle() {
  return {
    font: { bold: true, color: { argb: COLOR.white }, size: 12 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR.grandTotal } },
    alignment: { vertical: 'middle' as const },
    border: {
      top:    { style: 'medium' as const, color: { argb: COLOR.primary } },
      bottom: { style: 'medium' as const, color: { argb: COLOR.primary } },
      left:   { style: 'thin' as const, color: { argb: COLOR.primary } },
      right:  { style: 'thin' as const, color: { argb: COLOR.primary } },
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getColFormat(col: ExcelColumn<any>): string | undefined {
  if (col.format === 'currency') return CURRENCY_FMT;
  if (col.format === 'number')   return NUMBER_FMT;
  return undefined;
}

function formatCellValue(value: unknown, format?: string): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (format === 'currency' || format === 'number') {
    const n = Number(value);
    return isNaN(n) ? String(value) : n;
  }
  return String(value);
}

// ── Trigger download in the browser ──
function triggerDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ── Main export function ──
export async function downloadStyledExcel(
  options: StyledExcelOptions,
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'LedgerFlow';
  wb.lastModifiedBy = 'LedgerFlow';
  wb.created = new Date();
  wb.modified = new Date();

  // ── Summary sheet ──
  if (options.summaryData && options.summaryData.length > 0) {
    const ws = wb.addWorksheet('Summary', {
      properties: { tabColor: { argb: COLOR.primary } },
    });

    // Title
    ws.getCell('A1').value = options.title ?? 'LedgerFlow Report';
    ws.getCell('A1').font = { bold: true, size: 18, color: { argb: COLOR.primary } };
    ws.mergeCells('A1:B1');

    // Subtitle
    if (options.subtitle) {
      ws.getCell('A2').value = options.subtitle;
      ws.getCell('A2').font = { italic: true, size: 10, color: { argb: '666666' } };
      ws.mergeCells('A2:B2');
    }

    // Headers
    const startRow = 4;
    ws.getCell(`A${startRow}`).value = 'Metric';
    ws.getCell(`B${startRow}`).value = 'Value';
    ws.getRow(startRow).eachCell(cell => Object.assign(cell, headerCellStyle()));

    // Data rows
    options.summaryData.forEach(([label, value], i) => {
      const row = startRow + 1 + i;
      const labelCell = ws.getCell(`A${row}`);
      const valueCell = ws.getCell(`B${row}`);
      labelCell.value = label;
      valueCell.value = value;
      labelCell.font = { bold: true };
      labelCell.alignment = { vertical: 'middle' };
      labelCell.border = dataCellBorder();
      valueCell.border = dataCellBorder();
      valueCell.alignment = { vertical: 'middle' };
      // Format numeric values as currency if they look like money
      if (typeof value === 'number' && (label.toLowerCase().includes('total') || label.toLowerCase().includes('balance') || label.toLowerCase().includes('cash') || label.toLowerCase().includes('gpay') || label.toLowerCase().includes('fuel') || label.toLowerCase().includes('outstanding') || label.toLowerCase().includes('collected'))) {
        valueCell.numFmt = CURRENCY_FMT;
      } else if (typeof value === 'number') {
        valueCell.numFmt = NUMBER_FMT;
      }
      // Stripe rows
      if (i % 2 === 0) {
        labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.paleAlt } };
        valueCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.paleAlt } };
      }
    });

    ws.getColumn('A').width = 30;
    ws.getColumn('B').width = 22;
    ws.views = [{ state: 'frozen', ySplit: startRow }];
  }

  // ── Data sheets ──
  for (const sheet of options.sheets) {
    await buildDataSheet(wb, sheet);
  }

  // ── Generate and trigger download ──
  const buffer = await wb.xlsx.writeBuffer();
  triggerDownload(buffer as ArrayBuffer, options.filename);
}

async function buildDataSheet<T extends object>(
  wb: import('exceljs').Workbook,
  config: ExcelSheetConfig<T>,
) {
  const ws = wb.addWorksheet(config.name.slice(0, 31), {
    properties: { tabColor: { argb: COLOR.primaryLight } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const { columns, rows, group } = config;

  // Column widths
  ws.columns = columns.map(c => ({
    header: c.label,
    key:    String(c.key),
    width:  c.width ?? Math.max(c.label.length + 2, 12),
  }));

  // Style header row
  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell(cell => Object.assign(cell, headerCellStyle()));

  // Apply column formats (default for the whole column — gets inherited by data cells)
  columns.forEach((col, i) => {
    const fmt = getColFormat(col);
    if (fmt) {
      ws.getColumn(i + 1).numFmt = fmt;
    }
  });

  let stripe = false;

  if (!group) {
    // Plain data dump
    for (const row of rows) {
      const dataRow = columns.map(c => formatCellValue(row[c.key], c.format));
      const r = ws.addRow(dataRow);
      r.eachCell(cell => {
        cell.border = dataCellBorder();
        cell.alignment = { vertical: 'middle', wrapText: true };
        if (stripe) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR.paleAlt } };
        }
      });
      stripe = !stripe;
    }
  } else {
    // Grouped output
    const groupLabel = group.groupLabel ?? 'Agent';
    const buckets = new Map<string, T[]>();
    for (const row of rows) {
      const raw = row[group.groupKey];
      const name = raw === null || raw === undefined || raw === '' ? 'Unassigned' : String(raw);
      const arr = buckets.get(name) ?? [];
      arr.push(row);
      buckets.set(name, arr);
    }

    const groupNames = [...buckets.keys()].sort((a, b) => a.localeCompare(b));

    for (const name of groupNames) {
      const groupRows = buckets.get(name) ?? [];

      // Section header row (merged across all columns)
      const sectionRow = ws.addRow([
        `${groupLabel}: ${name}  ·  ${groupRows.length} record${groupRows.length === 1 ? '' : 's'}`,
        ...Array(columns.length - 1).fill(null),
      ]);
      sectionRow.height = 22;
      ws.mergeCells(sectionRow.number, 1, sectionRow.number, columns.length);
      sectionRow.eachCell({ includeEmpty: true }, cell => Object.assign(cell, sectionHeaderStyle()));
      stripe = false;

      // Data rows for this group
      for (const row of groupRows) {
        const highlight = group.highlightRow?.(row);
        const dataRow = columns.map(c => formatCellValue(row[c.key], c.format));
        const r = ws.addRow(dataRow);
        r.eachCell(cell => {
          cell.border = dataCellBorder();
          cell.alignment = { vertical: 'middle', wrapText: true };
          // Default stripe
          let fill: string | null = stripe ? COLOR.paleAlt : null;
          if (highlight === 'merged')  fill = COLOR.warningPale;
          if (highlight === 'topup')   fill = COLOR.successPale;
          if (fill) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
          }
        });
        // Right-align currency/number columns by default
        columns.forEach((col, i) => {
          if (col.format === 'currency' || col.format === 'number') {
            r.getCell(i + 1).alignment = { vertical: 'middle', horizontal: 'right' };
          }
        });
        stripe = !stripe;
      }

      // Subtotal row
      if (group.subtotalKeys && group.subtotalKeys.length > 0) {
        const subtotalCells: (string | number | null)[] = columns.map((c, i) => {
          if (group.subtotalKeys!.includes(c.key)) {
            return groupRows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0);
          }
          if (i === 0) return `Subtotal (${name})`;
          return null;
        });
        const r = ws.addRow(subtotalCells);
        r.height = 20;
        r.eachCell({ includeEmpty: true }, (cell, i) => {
          Object.assign(cell, subtotalStyle());
          // Right-align numeric columns
          const col = columns[i - 1];
          if (col && (col.format === 'currency' || col.format === 'number')) {
            cell.alignment = { vertical: 'middle', horizontal: 'right' };
          }
        });
      }

      // Spacer row
      ws.addRow([]);
    }

    // Grand total
    if (group.subtotalKeys && group.subtotalKeys.length > 0) {
      const grandCells: (string | number | null)[] = columns.map((c, i) => {
        if (group.subtotalKeys!.includes(c.key)) {
          return rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0);
        }
        if (i === 0) return 'GRAND TOTAL';
        return null;
      });
      const r = ws.addRow(grandCells);
      r.height = 24;
      r.eachCell({ includeEmpty: true }, (cell, i) => {
        Object.assign(cell, grandTotalStyle());
        const col = columns[i - 1];
        if (col && (col.format === 'currency' || col.format === 'number')) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        }
      });
    }
  }

  // Auto-filter on header row
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to:   { row: 1, column: columns.length },
  };
}

/**
 * Convenience: download a simple single-sheet Excel with agent grouping.
 */
export async function downloadGroupedExcel<T extends object>(
  rows:       T[],
  columns:    ExcelColumn<T>[],
  groupKey:   keyof T,
  filename:   string,
  options?: {
    title?:         string;
    subtotalKeys?:  Array<keyof T>;
    highlightRow?:  (row: T) => 'merged' | 'topup' | 'warning' | null;
    summaryData?:   Array<[string, string | number]>;
  },
): Promise<void> {
  await downloadStyledExcel({
    filename,
    title: options?.title ?? 'LedgerFlow Export',
    subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
    summaryData: options?.summaryData,
    sheets: [{
      name: 'Data',
      columns,
      rows,
      group: {
        groupKey,
        groupLabel: 'Agent',
        subtotalKeys: options?.subtotalKeys,
        highlightRow: options?.highlightRow,
      },
    }],
  });
}
