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
// LedgerFlow — Download Helpers
// src/lib/download-helpers.ts
//
// Pure client-side utilities for turning action payloads into
// downloadable files. No 'use server' — safe to import from
// client components.
// ============================================================

/**
 * Escape a value for safe CSV output. Wraps fields containing
 * commas, quotes, or newlines in double-quotes, and escapes
 * embedded quotes by doubling them.
 */
function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : String(v);
  if (/[,"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Convert an array of row objects into a CSV string.
 * Column order is taken from the `columns` array, which also
 * provides human-readable headers.
 */
export function rowsToCsv<T extends object>(
  rows: T[],
  columns: Array<{ key: keyof T; label: string }>,
): string {
  const header = columns.map(c => csvEscape(c.label)).join(',');
  const lines  = rows.map(r =>
    columns.map(c => csvEscape(r[c.key])).join(','),
  );
  return [header, ...lines].join('\n');
}

/**
 * Group rows by a string key (typically `agentName`) and emit
 * one CSV section per group, separated by a header line. Each
 * section gets its own column header. Empty/null group values
 * are bucketed into "Unassigned".
 *
 * Output shape:
 *   === Agent: Ramesh ===
 *   Date,Borrower,Amount
 *   2026-05-01,Ravi,500
 *   2026-05-02,Suresh,300
 *
 *   === Agent: Suresh ===
 *   Date,Borrower,Amount
 *   ...
 *
 * If `subtotals` is provided, a Subtotal row is appended after
 * each group with sums of those numeric columns.
 */
export function rowsToCsvByGroup<T extends object>(
  rows:        T[],
  columns:     Array<{ key: keyof T; label: string }>,
  groupKey:    keyof T,
  options?: {
    groupLabel?: string;
    subtotals?:  Array<keyof T>;
    sortGroups?: boolean;
  },
): string {
  const groupLabel = options?.groupLabel ?? 'Agent';
  const sortGroups = options?.sortGroups !== false; // default true

  // Bucket rows by group value
  const buckets = new Map<string, T[]>();
  for (const r of rows) {
    const raw  = r[groupKey];
    const name = (raw === null || raw === undefined || raw === '') ? 'Unassigned' : String(raw);
    const arr  = buckets.get(name) ?? [];
    arr.push(r);
    buckets.set(name, arr);
  }

  const groupNames = sortGroups
    ? [...buckets.keys()].sort((a, b) => a.localeCompare(b))
    : [...buckets.keys()];

  const sections: string[] = [];
  for (const name of groupNames) {
    const groupRows = buckets.get(name) ?? [];
    const header    = columns.map(c => csvEscape(c.label)).join(',');
    const lines     = groupRows.map(r => columns.map(c => csvEscape(r[c.key])).join(','));

    sections.push(`=== ${groupLabel}: ${name} ===`);
    sections.push(`Records: ${groupRows.length}`);
    sections.push(header);
    sections.push(...lines);

    if (options?.subtotals && options.subtotals.length > 0) {
      const subtotalCells = columns.map(c => {
        if (options.subtotals!.includes(c.key)) {
          const sum = groupRows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0);
          return csvEscape(sum);
        }
        // First column gets the "Subtotal" label, others empty
        if (c === columns[0]) return 'Subtotal';
        return '';
      });
      sections.push(subtotalCells.join(','));
    }

    sections.push(''); // blank line between groups
  }

  return sections.join('\n');
}

/**
 * Trigger a browser download for the given content.
 * Creates an anchor with an object URL, clicks it, then revokes
 * the URL after a short delay so Chrome/Firefox don't cancel
 * the download mid-stream.
 */
export function downloadBlob(
  content: BlobPart,
  filename: string,
  mimeType: string = 'text/csv;charset=utf-8;',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href      = url;
  link.download  = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Today's date as yyyy-mm-dd for filenames. */
export function todayStamp(): string {
  return new Date().toISOString().split('T')[0];
}
