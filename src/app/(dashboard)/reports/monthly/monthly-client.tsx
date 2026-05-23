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


import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, Calendar, Download, TrendingUp, Banknote, Flame, CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import type { MonthlySummary } from '@/lib/analytics-actions';

interface Props {
  selectedMonth: string;             // yyyy-mm
  summary:       MonthlySummary | null;
  error?:        string;
}

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

function compactINR(n: number): string {
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000)   return `₹${(n / 1000).toFixed(1)}k`;
  return `₹${n}`;
}

function monthLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function prevMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function nextMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function currentMonthISO(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default function MonthlyReportsClient({ selectedMonth, summary, error }: Props) {
  const router = useRouter();

  const label   = monthLabel(selectedMonth);
  const isCurrent = selectedMonth === currentMonthISO();

  const byDayChart = useMemo(() => {
    return (summary?.byDay ?? []).map(d => {
      const day = Number(d.date.split('-')[2]);
      return { day: String(day), date: d.date, total: d.total };
    });
  }, [summary]);

  function downloadCSV() {
    if (!summary) return;
    const rows: string[] = [];
    rows.push('# Monthly Report — ' + label);
    rows.push('# Exported ' + new Date().toLocaleString('en-IN'));
    rows.push('');

    rows.push('Summary');
    rows.push('Metric,Value');
    rows.push(`Total Collected,${summary.totalCollected}`);
    rows.push(`Cash Total,${summary.cashTotal}`);
    rows.push(`GPay Total,${summary.gpayTotal}`);
    rows.push(`Fuel Expense,${summary.fuelTotal}`);
    rows.push(`Net Cash,${summary.netCashTotal}`);
    rows.push(`Collections,${summary.collectedCount}`);
    rows.push(`Pending,${summary.pendingCount}`);
    rows.push(`Reports Committed,${summary.reportsCount}`);
    rows.push('');

    rows.push('Daily Breakdown');
    rows.push('Date,Total Collected');
    for (const d of summary.byDay) rows.push(`${d.date},${d.total}`);
    rows.push('');

    rows.push('Per-Agent Breakdown');
    rows.push('Agent,Alias,Total,Cash,GPay,Collections,Pending');
    for (const a of summary.byAgent) {
      // Basic CSV safety: escape commas/quotes in names
      const esc = (s: string | null) =>
        s == null ? '' : /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      rows.push(`${esc(a.name)},${esc(a.alias)},${a.total},${a.cash},${a.gpay},${a.collected},${a.pending}`);
    }

    const csv  = rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ledgerflow-monthly-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Back + month picker */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link
          href="/reports"
          className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary uppercase tracking-widest font-bold transition-colors"
        >
          <ArrowLeft size={14} /> Back to Reports
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href={`/reports/monthly?month=${prevMonth(selectedMonth)}`}
            className="px-3 py-1.5 border border-border text-muted-foreground hover:text-primary hover:border-primary text-[10px] font-bold uppercase tracking-widest rounded-sm"
          >
            ← {monthLabel(prevMonth(selectedMonth))}
          </Link>
          <input
            type="month"
            value={selectedMonth}
            max={currentMonthISO()}
            onChange={e => router.push(`/reports/monthly?month=${e.target.value}`)}
            className="bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary"
          />
          {!isCurrent && (
            <Link
              href={`/reports/monthly?month=${nextMonth(selectedMonth)}`}
              className="px-3 py-1.5 border border-border text-muted-foreground hover:text-primary hover:border-primary text-[10px] font-bold uppercase tracking-widest rounded-sm"
            >
              {monthLabel(nextMonth(selectedMonth))} →
            </Link>
          )}
        </div>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-chart-3/10 text-chart-3 flex items-center justify-center">
            <Calendar size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{label}</h1>
            <p className="text-sm text-muted-foreground">
              {summary ? `${summary.reportsCount} agent-day reports · ${summary.collectedCount} collections · ${summary.pendingCount} pending` : 'Loading…'}
            </p>
          </div>
        </div>
        <button
          onClick={downloadCSV}
          disabled={!summary || summary.reportsCount === 0}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          <Download size={14} /> Export CSV
        </button>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {!summary || summary.reportsCount === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground bg-card border border-border">
          <Calendar size={48} className="mb-4 stroke-1 opacity-30" />
          <p>No reports committed for {label}.</p>
          <Link href="/import" className="text-secondary underline mt-2 text-sm">
            Import a report →
          </Link>
        </div>
      ) : (
        <>
          {/* Summary tiles */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: 'Total Collected', value: inr(summary.totalCollected), icon: Banknote,     color: 'text-chart-3' },
              { label: 'Cash',            value: inr(summary.cashTotal),      icon: Banknote,     color: 'text-primary' },
              { label: 'GPay',            value: inr(summary.gpayTotal),      icon: TrendingUp,   color: 'text-blue-400' },
              { label: 'Fuel',            value: inr(summary.fuelTotal),      icon: Flame,        color: 'text-amber-400' },
              { label: 'Net Cash',        value: inr(summary.netCashTotal),   icon: CheckCircle2, color: 'text-emerald-400' },
            ].map(s => (
              <div key={s.label} className="bg-card border border-border rounded-none p-4 flex items-center gap-3">
                <div className={`p-2 bg-muted rounded-sm ${s.color}`}>
                  <s.icon size={16} />
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{s.label}</p>
                  <p className={`text-lg font-black tabular-nums ${s.color}`}>{s.value}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Daily trend */}
          <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
              <TrendingUp size={14} className="text-primary" />
              <h3 className="font-bold text-xs uppercase tracking-widest text-primary">Daily Collections in {label}</h3>
            </div>
            <div className="p-5">
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={byDayChart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.4} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
                    tickFormatter={compactINR}
                    width={60}
                  />
                  <Tooltip
                    formatter={(v) => [inr(Number(v)), 'Total']}
                    labelFormatter={(label) => {
                      const pt = byDayChart.find(p => p.day === String(label));
                      return pt?.date ?? String(label);
                    }}
                    labelStyle={{ color: 'var(--foreground)', fontSize: 12, fontWeight: 600 }}
                    contentStyle={{
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: 0,
                      fontSize: 12,
                    }}
                  />
                  <Line type="monotone" dataKey="total" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Per-agent table */}
          <div className="bg-card rounded-none shadow-sm overflow-hidden border border-border">
            <div className="px-5 py-4 border-b border-border bg-muted/30">
              <h3 className="font-bold text-xs uppercase tracking-widest text-primary">Per-Agent Breakdown</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                  <tr>
                    <th className="px-5 py-3 border-b border-border">Agent</th>
                    <th className="px-5 py-3 border-b border-border text-right">Total Collected</th>
                    <th className="px-5 py-3 border-b border-border text-right">Cash</th>
                    <th className="px-5 py-3 border-b border-border text-right">GPay</th>
                    <th className="px-5 py-3 border-b border-border text-right">Collections</th>
                    <th className="px-5 py-3 border-b border-border text-right">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {summary.byAgent.map(a => (
                    <tr key={a.agentId} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-foreground">{a.name}</p>
                        {a.alias && <p className="text-[10px] text-muted-foreground font-mono">@{a.alias}</p>}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold text-chart-3">{inr(a.total)}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm">{inr(a.cash)}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm text-blue-400">{inr(a.gpay)}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm text-emerald-400">{a.collected}</td>
                      <td className="px-5 py-3 text-right font-mono text-sm text-amber-400">{a.pending}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
