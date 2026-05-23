'use client';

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


import { useState, useTransition } from 'react';
import { Download, FileText, Loader2 } from 'lucide-react';

interface AgentInfo { id?: string; name?: string; alias?: string | null; route_area?: string | null }
interface BorrowerInfo { id: string; name: string }
interface LoanInfo { id: string; route_number: number | null }

export interface DailyReportRow {
  id:               string;
  total_collected:  number | null;
  cash_total:       number | null;
  gpay_total:       number | null;
  fuel_expense:     number | null;
  net_cash_balance: number | null;
  collected_count:  number | null;
  pending_count:    number | null;
  total_borrowers:  number | null;
  agent:            AgentInfo | AgentInfo[] | null;
}

export interface CollectionRow {
  id:              string;
  amount_paid:     number;
  payment_method:  string;
  is_pending:      boolean;
  notes:           string | null;
  report_id:       string;
  borrower:        BorrowerInfo | BorrowerInfo[] | null;
  loan:            LoanInfo | LoanInfo[] | null;
}

interface Props {
  date:        string;
  reports:     DailyReportRow[];
  collections: CollectionRow[];
}

function getAgent(a: AgentInfo | AgentInfo[] | null | undefined): AgentInfo | null {
  if (!a) return null;
  return Array.isArray(a) ? (a[0] ?? null) : a;
}
function getBorrower(b: BorrowerInfo | BorrowerInfo[] | null | undefined): BorrowerInfo | null {
  if (!b) return null;
  return Array.isArray(b) ? (b[0] ?? null) : b;
}
function getLoan(l: LoanInfo | LoanInfo[] | null | undefined): LoanInfo | null {
  if (!l) return null;
  return Array.isArray(l) ? (l[0] ?? null) : l;
}

export default function DayExportButtons({ date, reports, collections }: Props) {
  const [busy, startBusy] = useTransition();
  const [busyAction, setBusyAction] = useState<'excel' | 'pdf' | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  function flash(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  // ── Build agent buckets with their collections ──
  function buildAgentBuckets() {
    // Map report_id → agent
    const reportToAgent = new Map<string, AgentInfo & { agent_id: string }>();
    for (const r of reports) {
      const agent = getAgent(r.agent);
      if (agent) {
        reportToAgent.set(r.id, { ...agent, agent_id: agent.id ?? '' });
      }
    }

    // Group collections by agent name
    const buckets = new Map<string, {
      agent: AgentInfo;
      report: DailyReportRow;
      rows: Array<{
        route:    number | string;
        borrower: string;
        amount:   number;
        method:   string;
        pending:  string;
        notes:    string;
      }>;
    }>();

    for (const r of reports) {
      const agent = getAgent(r.agent);
      const name  = agent?.name ?? 'Unknown';
      buckets.set(name, { agent: agent ?? {}, report: r, rows: [] });
    }

    for (const c of collections) {
      const agent = reportToAgent.get(c.report_id);
      const name  = agent?.name ?? 'Unknown';
      const b     = buckets.get(name);
      if (!b) continue;
      const borrower = getBorrower(c.borrower);
      const loan     = getLoan(c.loan);
      b.rows.push({
        route:    loan?.route_number ?? '—',
        borrower: borrower?.name ?? '—',
        amount:   c.is_pending ? 0 : Number(c.amount_paid ?? 0),
        method:   c.is_pending ? 'PENDING' : c.payment_method,
        pending:  c.is_pending ? 'Yes' : 'No',
        notes:    c.notes ?? '',
      });
    }

    // Sort entries within each bucket by route#
    for (const b of buckets.values()) {
      b.rows.sort((x, y) => {
        const xr = typeof x.route === 'number' ? x.route : 9999;
        const yr = typeof y.route === 'number' ? y.route : 9999;
        return xr - yr;
      });
    }

    return [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }

  // Day totals
  const dayTotal = reports.reduce((s, r) => s + Number(r.total_collected ?? 0), 0);
  const dayCash  = reports.reduce((s, r) => s + Number(r.cash_total ?? 0), 0);
  const dayGpay  = reports.reduce((s, r) => s + Number(r.gpay_total ?? 0), 0);
  const dayFuel  = reports.reduce((s, r) => s + Number(r.fuel_expense ?? 0), 0);
  const dayNet   = reports.reduce((s, r) => s + Number(r.net_cash_balance ?? 0), 0);

  // ── Excel Export ──
  function handleExcelExport() {
    setBusyAction('excel');
    startBusy(async () => {
      try {
        const { downloadStyledExcel } = await import('@/lib/excel-helpers');
        const buckets = buildAgentBuckets();

        await downloadStyledExcel({
          filename: `ledgerflow-day-report-${date}.xlsx`,
          title: `LedgerFlow — Daily Report (${date})`,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')} | ${buckets.length} agents | ${collections.length} collections`,
          summaryData: [
            ['Date', date],
            ['Agents', buckets.length],
            ['Total Collections', collections.length],
            ['Day Total', dayTotal],
            ['Day Cash', dayCash],
            ['Day GPay', dayGpay],
            ['Day Fuel', dayFuel],
            ['Day Net Cash', dayNet],
          ],
          // One sheet per agent — full borrower-level breakdown
          sheets: buckets.map(([name, bucket]) => ({
            name: name.slice(0, 31),
            columns: [
              { key: 'route' as const,    label: 'Route#',   width: 8 },
              { key: 'borrower' as const, label: 'Borrower', width: 25 },
              { key: 'amount' as const,   label: 'Amount',   width: 12, format: 'currency' as const },
              { key: 'method' as const,   label: 'Method',   width: 10 },
              { key: 'pending' as const,  label: 'Pending',  width: 9 },
              { key: 'notes' as const,    label: 'Notes',    width: 30 },
            ],
            rows: bucket.rows,
          })),
        });
        flash('Excel report downloaded.', true);
      } catch (err) {
        flash(err instanceof Error ? err.message : 'Excel export failed.', false);
      } finally {
        setBusyAction(null);
      }
    });
  }

  // ── PDF Export ──
  function handlePdfExport() {
    setBusyAction('pdf');
    startBusy(async () => {
      try {
        const jsPDFModule = await import('jspdf');
        const autoTableModule = await import('jspdf-autotable');
        const JsPDFCtor = jsPDFModule.default;
        const autoTable = autoTableModule.default;
        const buckets = buildAgentBuckets();

        const doc = new JsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();

        // Title
        doc.setFontSize(16);
        doc.setTextColor(31, 78, 121);
        doc.setFont('helvetica', 'bold');
        doc.text('LedgerFlow — Daily Report', pageWidth / 2, 15, { align: 'center' });

        doc.setFontSize(11);
        doc.setTextColor(0, 0, 0);
        doc.text(date, pageWidth / 2, 22, { align: 'center' });

        doc.setFontSize(9);
        doc.setTextColor(100, 100, 100);
        doc.setFont('helvetica', 'normal');
        doc.text(
          `Generated: ${new Date().toLocaleString('en-IN')} | ${buckets.length} agents | ${collections.length} collections`,
          pageWidth / 2, 28, { align: 'center' },
        );

        // Day summary
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        const summaryText = `Total: Rs.${dayTotal.toLocaleString('en-IN')} | Cash: Rs.${dayCash.toLocaleString('en-IN')} | GPay: Rs.${dayGpay.toLocaleString('en-IN')} | Fuel: Rs.${dayFuel.toLocaleString('en-IN')} | Net: Rs.${dayNet.toLocaleString('en-IN')}`;
        doc.text(summaryText, pageWidth / 2, 35, { align: 'center' });

        let yPos = 42;

        for (const [agentName, bucket] of buckets) {
          const r = bucket.report;
          const total = Number(r.total_collected ?? 0);
          const cash  = Number(r.cash_total ?? 0);
          const gpay  = Number(r.gpay_total ?? 0);
          const fuel  = Number(r.fuel_expense ?? 0);
          const net   = Number(r.net_cash_balance ?? 0);
          const alias = bucket.agent.alias ? ` (${bucket.agent.alias})` : '';

          // Agent header band — taller and cleaner so the name is unmissable
          if (yPos > 240) { doc.addPage(); yPos = 15; }

          // Agent name banner (top half of band, larger text)
          doc.setFillColor(31, 78, 121);
          doc.rect(8, yPos, pageWidth - 16, 7, 'F');
          doc.setTextColor(255, 255, 255);
          doc.setFontSize(13);
          doc.setFont('helvetica', 'bold');
          doc.text(`AGENT: ${agentName}${alias}`, 11, yPos + 5);
          // Right-aligned record count
          doc.setFontSize(9);
          doc.setFont('helvetica', 'normal');
          doc.text(
            `${bucket.rows.length} record${bucket.rows.length === 1 ? '' : 's'}`,
            pageWidth - 11, yPos + 5, { align: 'right' },
          );
          yPos += 7;

          // Totals strip (bottom half — light blue band)
          doc.setFillColor(220, 230, 245);
          doc.rect(8, yPos, pageWidth - 16, 6, 'F');
          doc.setTextColor(31, 78, 121);
          doc.setFontSize(9);
          doc.setFont('helvetica', 'bold');
          doc.text(
            `Total: Rs.${total.toLocaleString('en-IN')}  |  Cash: Rs.${cash.toLocaleString('en-IN')}  |  GPay: Rs.${gpay.toLocaleString('en-IN')}  |  Fuel: Rs.${fuel.toLocaleString('en-IN')}  |  Net: Rs.${net.toLocaleString('en-IN')}`,
            pageWidth / 2, yPos + 4.2, { align: 'center' },
          );
          yPos += 8;

          // Collections table
          if (bucket.rows.length === 0) {
            doc.setFontSize(9);
            doc.setTextColor(150, 150, 150);
            doc.setFont('helvetica', 'italic');
            doc.text('No collections recorded.', 11, yPos + 4);
            yPos += 8;
          } else {
            const body = bucket.rows.map(row => [
              String(row.route),
              row.borrower,
              row.pending === 'Yes' ? 'PENDING' : `Rs.${row.amount.toLocaleString('en-IN')}`,
              row.method,
              row.notes,
            ]);

            (autoTable as unknown as (d: InstanceType<typeof JsPDFCtor>, opts: unknown) => void)(doc, {
              head: [['Route#', 'Borrower', 'Amount', 'Method', 'Notes']],
              body,
              startY: yPos,
              theme: 'grid',
              headStyles: {
                fillColor: [70, 100, 140],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                halign: 'center',
                fontSize: 8,
              },
              styles: {
                fontSize: 8,
                cellPadding: 1.5,
                overflow: 'linebreak',
              },
              columnStyles: {
                0: { cellWidth: 18, halign: 'center' },
                1: { cellWidth: 60, halign: 'left' },
                2: { cellWidth: 28, halign: 'right' },
                3: { cellWidth: 22, halign: 'center' },
                4: { cellWidth: 'auto', halign: 'left' },
              },
              alternateRowStyles: { fillColor: [248, 250, 252] },
              margin: { left: 8, right: 8 },
            });

            // @ts-expect-error autotable adds lastAutoTable to doc
            yPos = (doc.lastAutoTable?.finalY ?? yPos) + 6;
          }
        }

        // Footer on every page
        const pageCount = doc.getNumberOfPages();
        for (let i = 1; i <= pageCount; i++) {
          doc.setPage(i);
          const pageHeight = doc.internal.pageSize.getHeight();
          doc.setFontSize(8);
          doc.setTextColor(150, 150, 150);
          doc.text('irsoftwares.in | LedgerFlow', 8, pageHeight - 5);
          doc.text(`Page ${i} of ${pageCount}`, pageWidth - 8, pageHeight - 5, { align: 'right' });
        }

        doc.save(`ledgerflow-day-report-${date}.pdf`);
        flash('PDF report downloaded.', true);
      } catch (err) {
        flash(err instanceof Error ? err.message : 'PDF export failed.', false);
      } finally {
        setBusyAction(null);
      }
    });
  }

  return (
    <>
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-sm text-xs font-bold uppercase tracking-widest shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-destructive text-white'}`}>
          {toast.msg}
        </div>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleExcelExport}
          disabled={busy || reports.length === 0}
          className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          {busy && busyAction === 'excel' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          Excel
        </button>
        <button
          type="button"
          onClick={handlePdfExport}
          disabled={busy || reports.length === 0}
          className="flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          {busy && busyAction === 'pdf' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
          PDF
        </button>
      </div>
    </>
  );
}
