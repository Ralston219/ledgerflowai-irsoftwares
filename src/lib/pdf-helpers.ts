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
// LedgerFlow — Styled PDF Export Helpers (jsPDF + autoTable)
// src/lib/pdf-helpers.ts
//
// Produces professional .pdf reports with:
//   - Title + subtitle band at the top
//   - Optional summary KPI strip
//   - Agent column on every data row (always visible across pages)
//   - Subtotal rows highlighted in pale blue
//   - Grand total row in dark blue with white text
//   - Auto page breaks, page footer with branding
//   - Currency right-aligned, automatic Rs. formatting
//
// Library is dynamically imported so it doesn't bloat the client bundle.
// ============================================================

export interface PdfColumn<T> {
  key:    keyof T;
  label:  string;
  width?: number;   // mm
  align?: 'left' | 'center' | 'right';
  format?: 'currency' | 'number' | 'text';
}

export interface PdfGroupOptions<T> {
  groupKey:      keyof T;
  groupLabel?:   string;     // 'Agent' default
  subtotalKeys?: Array<keyof T>;
}

export interface PdfExportOptions<T> {
  filename:    string;
  title:       string;
  subtitle?:   string;
  summaryStrip?: string;     // e.g. "Total: Rs.71,150 | Cash: Rs.65,050 | GPay: Rs.6,100"
  columns:     PdfColumn<T>[];
  rows:        T[];
  group?:      PdfGroupOptions<T>;
  orientation?: 'portrait' | 'landscape';
}

function formatCurrency(n: number): string {
  return `Rs.${Math.round(n).toLocaleString('en-IN')}`;
}

function formatCell(v: unknown, format?: string): string {
  if (v === null || v === undefined) return '';
  if (format === 'currency' && typeof v === 'number') return formatCurrency(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return v.toLocaleString('en-IN');
  return String(v);
}

export async function downloadStyledPdf<T extends object>(
  options: PdfExportOptions<T>,
): Promise<void> {
  const jsPDFModule = await import('jspdf');
  const autoTableModule = await import('jspdf-autotable');
  const JsPDFCtor = jsPDFModule.default;
  const autoTable = autoTableModule.default;

  const orientation = options.orientation ?? 'landscape';
  const doc = new JsPDFCtor({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // ── Title ──
  doc.setFontSize(16);
  doc.setTextColor(31, 78, 121);
  doc.setFont('helvetica', 'bold');
  doc.text(options.title, pageWidth / 2, 14, { align: 'center' });

  if (options.subtitle) {
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.setFont('helvetica', 'normal');
    doc.text(options.subtitle, pageWidth / 2, 21, { align: 'center' });
  }

  if (options.summaryStrip) {
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.text(options.summaryStrip, pageWidth / 2, 28, { align: 'center' });
  }

  // Build table head + body
  const head = options.group
    ? [[options.group.groupLabel ?? 'Agent', ...options.columns.map(c => c.label)]]
    : [options.columns.map(c => c.label)];

  type Cell = string | number | { content: string | number; styles?: Record<string, unknown> };
  const body: Cell[][] = [];

  if (!options.group) {
    for (const row of options.rows) {
      body.push(options.columns.map(c => formatCell(row[c.key], c.format)));
    }
  } else {
    // Group rows by groupKey
    const groupKey = options.group.groupKey;
    const buckets = new Map<string, T[]>();
    for (const row of options.rows) {
      const raw = row[groupKey];
      const name = raw === null || raw === undefined || raw === '' ? 'Unassigned' : String(raw);
      const arr = buckets.get(name) ?? [];
      arr.push(row);
      buckets.set(name, arr);
    }

    const subStyle = { fontStyle: 'bold', fillColor: [220, 230, 245], textColor: [31, 78, 121] };
    const grandStyle = { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255] };

    const groupNames = [...buckets.keys()].sort((a, b) => a.localeCompare(b));
    const grandSums: Partial<Record<keyof T, number>> = {};

    for (const name of groupNames) {
      const groupRows = buckets.get(name) ?? [];
      // Group subtotals
      const subSums: Partial<Record<keyof T, number>> = {};
      for (const row of groupRows) {
        body.push([
          name,
          ...options.columns.map(c => formatCell(row[c.key], c.format)),
        ]);
        if (options.group.subtotalKeys) {
          for (const k of options.group.subtotalKeys) {
            subSums[k] = (subSums[k] ?? 0) + Number(row[k] ?? 0);
            grandSums[k] = (grandSums[k] ?? 0) + Number(row[k] ?? 0);
          }
        }
      }

      // Subtotal row
      if (options.group.subtotalKeys && options.group.subtotalKeys.length > 0) {
        const subCells: Cell[] = [
          { content: `${name} - Subtotal`, styles: { ...subStyle, halign: 'left' } },
          ...options.columns.map((c, i) => {
            if (options.group!.subtotalKeys!.includes(c.key)) {
              return { content: formatCell(subSums[c.key] ?? 0, c.format), styles: subStyle };
            }
            if (i === 0) return { content: `${groupRows.length} record${groupRows.length === 1 ? '' : 's'}`, styles: subStyle };
            return { content: '', styles: subStyle };
          }),
        ];
        body.push(subCells);
      }
    }

    // Grand total row
    if (options.group.subtotalKeys && options.group.subtotalKeys.length > 0) {
      const grandCells: Cell[] = [
        { content: 'GRAND TOTAL', styles: { ...grandStyle, halign: 'left' } },
        ...options.columns.map((c, i) => {
          if (options.group!.subtotalKeys!.includes(c.key)) {
            return { content: formatCell(grandSums[c.key] ?? 0, c.format), styles: grandStyle };
          }
          if (i === 0) return { content: `${options.rows.length} records`, styles: grandStyle };
          return { content: '', styles: grandStyle };
        }),
      ];
      body.push(grandCells);
    }
  }

  // Column styles
  const columnStyles: Record<number, Record<string, unknown>> = {};
  if (options.group) {
    columnStyles[0] = { cellWidth: 28, halign: 'left', fontStyle: 'bold' };
  }
  options.columns.forEach((c, i) => {
    const idx = options.group ? i + 1 : i;
    columnStyles[idx] = {
      cellWidth: c.width ?? 'auto',
      halign: c.align ?? (c.format === 'currency' || c.format === 'number' ? 'right' : 'left'),
    };
  });

  // Render table
  (autoTable as unknown as (d: InstanceType<typeof JsPDFCtor>, opts: unknown) => void)(doc, {
    head,
    body,
    startY: options.summaryStrip ? 33 : (options.subtitle ? 26 : 19),
    theme: 'grid',
    headStyles: {
      fillColor: [31, 78, 121],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 9,
    },
    styles: {
      fontSize: 8,
      cellPadding: 1.8,
      overflow: 'linebreak',
    },
    columnStyles,
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 8, right: 8 },
    didDrawPage: () => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.setFont('helvetica', 'normal');
      doc.text('irsoftwares.in | LedgerFlow', 8, pageHeight - 5);
      const pages = doc.getNumberOfPages();
      doc.text(
        `Page ${doc.getCurrentPageInfo().pageNumber} of ${pages}`,
        pageWidth - 8, pageHeight - 5, { align: 'right' },
      );
    },
  });

  doc.save(options.filename);
}
