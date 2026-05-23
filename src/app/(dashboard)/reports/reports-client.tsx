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
import Link from 'next/link';
import { BarChart3, Download, FileText, Loader2 } from 'lucide-react';

interface AgentInfo { id?: string; name?: string; alias?: string }

interface DailyReportRow {
  id:               string;
  report_date:      string;
  total_collected:  number | null;
  cash_total:       number | null;
  gpay_total:       number | null;
  fuel_expense:     number | null;
  net_cash_balance: number | null;
  collected_count:  number | null;
  pending_count:    number | null;
  total_borrowers:  number | null;
  committed_at:     string | null;
  agent:            AgentInfo | AgentInfo[] | null;
}

interface Props {
  reports: DailyReportRow[];
}

function inr(n: number | null | undefined): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
}

function getAgent(a: AgentInfo | AgentInfo[] | null | undefined): AgentInfo | null {
  if (!a) return null;
  return Array.isArray(a) ? (a[0] ?? null) : a;
}

export default function ReportsClient({ reports }: Props) {
  const [busy, startBusy] = useTransition();
  const [busyAction, setBusyAction] = useState<'excel' | 'pdf' | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  function flash(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  // Group reports by date
  const byDate = reports.reduce<Record<string, DailyReportRow[]>>((acc, r) => {
    acc[r.report_date] = acc[r.report_date] ?? [];
    acc[r.report_date].push(r);
    return acc;
  }, {});
  const dates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));

  const grandTotal = reports.reduce((s, r) => s + (r.total_collected ?? 0), 0);
  const grandCash  = reports.reduce((s, r) => s + (r.cash_total ?? 0), 0);
  const grandGpay  = reports.reduce((s, r) => s + (r.gpay_total ?? 0), 0);
  const grandFuel  = reports.reduce((s, r) => s + (r.fuel_expense ?? 0), 0);
  const grandNet   = reports.reduce((s, r) => s + (r.net_cash_balance ?? 0), 0);
  const grandCollected = reports.reduce((s, r) => s + (r.collected_count ?? 0), 0);
  const grandPending   = reports.reduce((s, r) => s + (r.pending_count ?? 0), 0);

  // ── Excel Export ──
  function handleExcelExport() {
    setBusyAction('excel');
    startBusy(async () => {
      try {
        const { downloadStyledExcel } = await import('@/lib/excel-helpers');
        const { todayStamp } = await import('@/lib/download-helpers');

        // Build rows: one entry per agent-date
        const rows = reports.map(r => {
          const agent = getAgent(r.agent);
          return {
            date:           r.report_date,
            agentName:      agent?.name ?? 'Unknown',
            agentAlias:     agent?.alias ?? '',
            totalCollected: Number(r.total_collected ?? 0),
            cashTotal:      Number(r.cash_total ?? 0),
            gpayTotal:      Number(r.gpay_total ?? 0),
            fuelExpense:    Number(r.fuel_expense ?? 0),
            netCash:        Number(r.net_cash_balance ?? 0),
            totalBorrowers: r.total_borrowers ?? 0,
            collectedCount: r.collected_count ?? 0,
            pendingCount:   r.pending_count ?? 0,
            coverage:       (r.collected_count ?? 0) + (r.pending_count ?? 0) > 0
                              ? Math.round(((r.collected_count ?? 0) / ((r.collected_count ?? 0) + (r.pending_count ?? 0))) * 100) + '%'
                              : '—',
            committedAt:    r.committed_at ? new Date(r.committed_at).toLocaleString('en-IN') : '',
          };
        });

        await downloadStyledExcel({
          filename: `ledgerflow-reports-${todayStamp()}.xlsx`,
          title: 'LedgerFlow — Financial Reports',
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')} | Period: Last ${dates.length} days`,
          summaryData: [
            ['Reporting Period', `${dates[dates.length - 1] ?? '—'} to ${dates[0] ?? '—'}`],
            ['Total Days', dates.length],
            ['Total Reports', reports.length],
            ['Grand Total Collected', grandTotal],
            ['Total Cash', grandCash],
            ['Total GPay', grandGpay],
            ['Total Fuel', grandFuel],
            ['Total Net Cash', grandNet],
            ['Borrowers Collected', grandCollected],
            ['Borrowers Pending', grandPending],
          ],
          sheets: [{
            name: 'Daily Reports',
            columns: [
              { key: 'date',           label: 'Date',           width: 12 },
              { key: 'agentAlias',     label: 'Alias',          width: 12 },
              { key: 'totalCollected', label: 'Total Collected', width: 16, format: 'currency' },
              { key: 'cashTotal',      label: 'Cash',           width: 12, format: 'currency' },
              { key: 'gpayTotal',      label: 'GPay',           width: 12, format: 'currency' },
              { key: 'fuelExpense',    label: 'Fuel',           width: 10, format: 'currency' },
              { key: 'netCash',        label: 'Net Cash',       width: 14, format: 'currency' },
              { key: 'totalBorrowers', label: 'Borrowers',      width: 11, format: 'number' },
              { key: 'collectedCount', label: 'Collected',      width: 10, format: 'number' },
              { key: 'pendingCount',   label: 'Pending',        width: 10, format: 'number' },
              { key: 'coverage',       label: 'Coverage',       width: 10 },
              { key: 'committedAt',    label: 'Committed At',   width: 20 },
            ],
            rows,
            group: {
              groupKey: 'agentName',
              groupLabel: 'Agent',
              subtotalKeys: ['totalCollected', 'cashTotal', 'gpayTotal', 'fuelExpense', 'netCash', 'collectedCount', 'pendingCount'],
            },
          }],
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

        const doc = new JsPDFCtor({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();

        // Title
        doc.setFontSize(16);
        doc.setTextColor(31, 78, 121);
        doc.setFont('helvetica', 'bold');
        doc.text('LedgerFlow — Financial Reports', pageWidth / 2, 15, { align: 'center' });

        doc.setFontSize(9);
        doc.setTextColor(100, 100, 100);
        doc.setFont('helvetica', 'normal');
        doc.text(
          `Generated: ${new Date().toLocaleString('en-IN')} | Period: Last ${dates.length} days | Total Reports: ${reports.length}`,
          pageWidth / 2, 22, { align: 'center' },
        );

        // Summary band
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'bold');
        const summaryText = [
          `Total Collected: ₹${grandTotal.toLocaleString('en-IN')}`,
          `Cash: ₹${grandCash.toLocaleString('en-IN')}`,
          `GPay: ₹${grandGpay.toLocaleString('en-IN')}`,
          `Fuel: ₹${grandFuel.toLocaleString('en-IN')}`,
          `Net: ₹${grandNet.toLocaleString('en-IN')}`,
        ].join('  |  ');
        doc.text(summaryText, pageWidth / 2, 30, { align: 'center' });

        // Group rows by agent for the table
        const sortedReports = [...reports].sort((a, b) => {
          const an = getAgent(a.agent)?.name ?? '';
          const bn = getAgent(b.agent)?.name ?? '';
          return an.localeCompare(bn) || b.report_date.localeCompare(a.report_date);
        });

        // Build agent-grouped body with subtotal rows.
        // Every data row has the Agent name as first column for clarity.
        type Row = (string | number | { content: string | number; colSpan?: number; styles?: Record<string, unknown> })[];
        const body: Row = [] as unknown as Row;
        const buckets = new Map<string, DailyReportRow[]>();
        for (const r of sortedReports) {
          const agentName = getAgent(r.agent)?.name ?? 'Unknown';
          const arr = buckets.get(agentName) ?? [];
          arr.push(r);
          buckets.set(agentName, arr);
        }

        const agentNames = [...buckets.keys()].sort((a, b) => a.localeCompare(b));
        for (const name of agentNames) {
          const groupRows = buckets.get(name) ?? [];

          // Data rows — Agent name as first column on every row
          let sub = { total: 0, cash: 0, gpay: 0, fuel: 0, net: 0, collected: 0, pending: 0 };
          for (const r of groupRows) {
            const total = Number(r.total_collected ?? 0);
            const cash  = Number(r.cash_total ?? 0);
            const gpay  = Number(r.gpay_total ?? 0);
            const fuel  = Number(r.fuel_expense ?? 0);
            const net   = Number(r.net_cash_balance ?? 0);
            const cc    = r.collected_count ?? 0;
            const pc    = r.pending_count ?? 0;
            sub = {
              total: sub.total + total, cash: sub.cash + cash, gpay: sub.gpay + gpay,
              fuel: sub.fuel + fuel, net: sub.net + net,
              collected: sub.collected + cc, pending: sub.pending + pc,
            };
            (body as unknown as unknown[][]).push([
              name,
              r.report_date,
              `Rs.${total.toLocaleString('en-IN')}`,
              `Rs.${cash.toLocaleString('en-IN')}`,
              `Rs.${gpay.toLocaleString('en-IN')}`,
              `Rs.${fuel.toLocaleString('en-IN')}`,
              `Rs.${net.toLocaleString('en-IN')}`,
              cc,
              pc,
              cc + pc > 0 ? `${Math.round((cc / (cc + pc)) * 100)}%` : '—',
            ]);
          }

          // Subtotal row for this agent (highlighted)
          const subStyle = { fontStyle: 'bold', fillColor: [220, 230, 245], textColor: [31, 78, 121] };
          (body as unknown as unknown[][]).push([
            { content: `${name} — Subtotal`, styles: { ...subStyle, halign: 'left' } },
            { content: `${groupRows.length} report${groupRows.length > 1 ? 's' : ''}`, styles: { ...subStyle, halign: 'center' } },
            { content: `Rs.${sub.total.toLocaleString('en-IN')}`, styles: subStyle },
            { content: `Rs.${sub.cash.toLocaleString('en-IN')}`,  styles: subStyle },
            { content: `Rs.${sub.gpay.toLocaleString('en-IN')}`,  styles: subStyle },
            { content: `Rs.${sub.fuel.toLocaleString('en-IN')}`,  styles: subStyle },
            { content: `Rs.${sub.net.toLocaleString('en-IN')}`,   styles: subStyle },
            { content: sub.collected, styles: subStyle },
            { content: sub.pending,   styles: subStyle },
            { content: '', styles: subStyle },
          ]);
        }

        // Grand total row
        const grandStyle = { fontStyle: 'bold', fillColor: [31, 78, 121], textColor: [255, 255, 255] };
        (body as unknown as unknown[][]).push([
          { content: 'GRAND TOTAL', styles: { ...grandStyle, halign: 'left' } },
          { content: `${reports.length} reports`, styles: { ...grandStyle, halign: 'center' } },
          { content: `Rs.${grandTotal.toLocaleString('en-IN')}`, styles: grandStyle },
          { content: `Rs.${grandCash.toLocaleString('en-IN')}`,  styles: grandStyle },
          { content: `Rs.${grandGpay.toLocaleString('en-IN')}`,  styles: grandStyle },
          { content: `Rs.${grandFuel.toLocaleString('en-IN')}`,  styles: grandStyle },
          { content: `Rs.${grandNet.toLocaleString('en-IN')}`,   styles: grandStyle },
          { content: grandCollected, styles: grandStyle },
          { content: grandPending,   styles: grandStyle },
          { content: '', styles: grandStyle },
        ]);

        // Render table — Agent is now the first column
        (autoTable as unknown as (d: InstanceType<typeof JsPDFCtor>, opts: unknown) => void)(doc, {
          head: [['Agent', 'Date', 'Total', 'Cash', 'GPay', 'Fuel', 'Net Cash', 'Collected', 'Pending', 'Coverage']],
          body,
          startY: 35,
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
            cellPadding: 2,
            overflow: 'linebreak',
          },
          columnStyles: {
            0: { cellWidth: 30, halign: 'left',   fontStyle: 'bold' },
            1: { cellWidth: 22, halign: 'center' },
            2: { cellWidth: 26, halign: 'right' },
            3: { cellWidth: 24, halign: 'right' },
            4: { cellWidth: 24, halign: 'right' },
            5: { cellWidth: 20, halign: 'right' },
            6: { cellWidth: 26, halign: 'right' },
            7: { cellWidth: 20, halign: 'center' },
            8: { cellWidth: 20, halign: 'center' },
            9: { cellWidth: 20, halign: 'center' },
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          margin: { left: 8, right: 8 },
          didDrawPage: () => {
            const pageHeight = doc.internal.pageSize.getHeight();
            doc.setFontSize(8);
            doc.setTextColor(150, 150, 150);
            doc.text(
              'irsoftwares.in | LedgerFlow — Financial Reports',
              8, pageHeight - 5,
            );
            const pages = doc.getNumberOfPages();
            doc.text(
              `Page ${doc.getCurrentPageInfo().pageNumber} of ${pages}`,
              pageWidth - 8, pageHeight - 5, { align: 'right' },
            );
          },
        });

        const today = new Date().toISOString().split('T')[0];
        doc.save(`ledgerflow-reports-${today}.pdf`);
        flash('PDF report downloaded.', true);
      } catch (err) {
        flash(err instanceof Error ? err.message : 'PDF export failed.', false);
      } finally {
        setBusyAction(null);
      }
    });
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-sm text-xs font-bold uppercase tracking-widest shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-destructive text-white'}`}>
          {toast.msg}
        </div>
      )}

      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Financial Reports</h1>
          <p className="text-sm text-muted-foreground mt-1">Daily collection summaries across all agents</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/reports/financial"
            className="flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            <BarChart3 size={14} /> Financial Ledger
          </Link>
          <Link
            href="/reports/monthly"
            className="flex items-center gap-2 px-4 py-2.5 border border-border text-muted-foreground hover:text-primary hover:border-primary text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            <BarChart3 size={14} /> Monthly View
          </Link>
          <button
            onClick={handleExcelExport}
            disabled={busy || reports.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            {busy && busyAction === 'excel' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Excel
          </button>
          <button
            onClick={handlePdfExport}
            disabled={busy || reports.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            {busy && busyAction === 'pdf' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
            PDF
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: 'Total Collected',   value: inr(grandTotal), color: 'text-chart-3' },
          { label: 'Cash',              value: inr(grandCash),  color: 'text-primary' },
          { label: 'GPay',              value: inr(grandGpay),  color: 'text-blue-400' },
          { label: 'Fuel',              value: inr(grandFuel),  color: 'text-amber-500' },
          { label: 'Net Cash',          value: inr(grandNet),   color: 'text-emerald-400' },
        ].map(s => (
          <div key={s.label} className="bg-card border border-border rounded-none p-4">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">{s.label}</p>
            <p className={`text-lg font-black tabular-nums ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Daily breakdown */}
      <div className="space-y-4">
        {dates.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground bg-card border border-border">
            <BarChart3 size={48} className="mb-4 stroke-1 opacity-30" />
            <p>No reports yet. Import collection data to see reports.</p>
          </div>
        ) : dates.map(date => {
          const dayReports  = byDate[date];
          const dayTotal    = dayReports.reduce((s, r) => s + (r.total_collected ?? 0), 0);
          const dayCash     = dayReports.reduce((s, r) => s + (r.cash_total ?? 0), 0);
          const dayGpay     = dayReports.reduce((s, r) => s + (r.gpay_total ?? 0), 0);
          const dayFuel     = dayReports.reduce((s, r) => s + (r.fuel_expense ?? 0), 0);
          const dayNet      = dayReports.reduce((s, r) => s + (r.net_cash_balance ?? 0), 0);
          const dayCollected = dayReports.reduce((s, r) => s + (r.collected_count ?? 0), 0);
          const dayPending   = dayReports.reduce((s, r) => s + (r.pending_count ?? 0), 0);

          const dateObj  = new Date(date + 'T00:00:00');
          const dayLabel = dateObj.toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });

          return (
            <div key={date} className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-border bg-muted/30 flex flex-wrap justify-between items-center gap-3">
                <div className="flex items-center gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-primary">{dayLabel}</h3>
                    <p className="text-[11px] text-muted-foreground">{dayReports.length} agent report{dayReports.length > 1 ? 's' : ''} · {dayCollected} collected · {dayPending} pending</p>
                  </div>
                  <Link
                    href={`/reports/${date}`}
                    className="text-[10px] uppercase tracking-widest font-bold text-secondary hover:text-primary border border-secondary/30 hover:border-primary rounded-sm px-2.5 py-1 transition-colors"
                  >
                    View Detail →
                  </Link>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono flex-wrap">
                  <span className="text-muted-foreground">Cash: <strong className="text-foreground">{inr(dayCash)}</strong></span>
                  <span className="text-muted-foreground">GPay: <strong className="text-blue-400">{inr(dayGpay)}</strong></span>
                  <span className="text-muted-foreground">Fuel: <strong className="text-amber-500">{inr(dayFuel)}</strong></span>
                  <span className="text-muted-foreground">Net: <strong className="text-emerald-400">{inr(dayNet)}</strong></span>
                  <span className="text-lg font-black text-chart-3">{inr(dayTotal)}</span>
                </div>
              </div>

              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-muted/30 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                  <tr>
                    <th className="px-5 py-2 border-b border-border">Agent</th>
                    <th className="px-5 py-2 border-b border-border text-right">Collected</th>
                    <th className="px-5 py-2 border-b border-border text-right">Cash</th>
                    <th className="px-5 py-2 border-b border-border text-right">GPay</th>
                    <th className="px-5 py-2 border-b border-border text-right">Fuel</th>
                    <th className="px-5 py-2 border-b border-border text-right">Net Cash</th>
                    <th className="px-5 py-2 border-b border-border text-center">Coverage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {dayReports.map(r => {
                    const agent = getAgent(r.agent);
                    const total = (r.collected_count ?? 0) + (r.pending_count ?? 0);
                    const pct   = total > 0 ? Math.round(((r.collected_count ?? 0) / total) * 100) : 0;
                    return (
                      <tr key={r.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-foreground">{agent?.name ?? '—'}</p>
                          {agent?.alias && <p className="text-[10px] text-muted-foreground font-mono">@{agent.alias}</p>}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-chart-3">{inr(r.total_collected)}</td>
                        <td className="px-5 py-3 text-right font-mono text-sm">{inr(r.cash_total)}</td>
                        <td className="px-5 py-3 text-right font-mono text-sm text-blue-400">{inr(r.gpay_total)}</td>
                        <td className="px-5 py-3 text-right font-mono text-sm text-amber-500">{inr(r.fuel_expense)}</td>
                        <td className="px-5 py-3 text-right font-mono text-sm text-emerald-400">{inr(r.net_cash_balance)}</td>
                        <td className="px-5 py-3 text-center">
                          <div className="flex items-center gap-2 justify-center">
                            <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-[10px] font-mono font-bold text-muted-foreground">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}
