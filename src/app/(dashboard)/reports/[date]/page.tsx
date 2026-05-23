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

import { createClient } from '@/db/supabase/server';
import { notFound }     from 'next/navigation';
import Link             from 'next/link';
import {
  ArrowLeft, Calendar, Banknote, TrendingDown, Flame, CheckCircle2,
} from 'lucide-react';
import DayExportButtons from './export-buttons';
import EditableCollections from './editable-collections';

export const dynamic = 'force-dynamic';

interface Props { params: Promise<{ date: string }> }

function inr(n: number | null | undefined): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
}

export default async function ReportDetailPage({ params }: Props) {
  const { date } = await params;

  // Validate date param
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();

  const supabase = await createClient();

  const { data: reports, error } = await supabase
    .from('daily_reports')
    .select(`
      id, report_date, total_collected, cash_total, gpay_total, fuel_expense,
      net_cash_balance, total_borrowers, collected_count, pending_count,
      committed_at,
      agent:agents(id, name, alias, route_area)
    `)
    .eq('report_date', date)
    .order('agent_id');

  if (error) {
    return (
      <div className="p-6 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
        Database error: {error.message}
      </div>
    );
  }

  const reportList = reports ?? [];
  const reportIds  = reportList.map(r => r.id);

  // Fetch all collections for the day
  const { data: collections } = reportIds.length > 0
    ? await supabase
        .from('collections')
        .select(`
          id, amount_paid, payment_method, is_pending, notes,
          collection_date, report_id, loan_id, borrower_id,
          borrower:borrowers(id, name),
          loan:loans(id, route_number)
        `)
        .in('report_id', reportIds)
        .order('created_at', { ascending: true })
    : { data: [] as [] };

  const coll = collections ?? [];

  // Aggregate day-level totals
  const dayTotal     = reportList.reduce((s, r) => s + Number(r.total_collected ?? 0), 0);
  const dayCash      = reportList.reduce((s, r) => s + Number(r.cash_total      ?? 0), 0);
  const dayGpay      = reportList.reduce((s, r) => s + Number(r.gpay_total      ?? 0), 0);
  const dayFuel      = reportList.reduce((s, r) => s + Number(r.fuel_expense    ?? 0), 0);
  const dayNet       = reportList.reduce((s, r) => s + Number(r.net_cash_balance?? 0), 0);
  const dayCollected = reportList.reduce((s, r) => s + (r.collected_count ?? 0), 0);
  const dayPending   = reportList.reduce((s, r) => s + (r.pending_count   ?? 0), 0);
  const dayBorrowers = reportList.reduce((s, r) => s + (r.total_borrowers ?? 0), 0);

  const dateObj  = new Date(date + 'T00:00:00');
  const dayLabel = dateObj.toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  // Navigation to previous/next dated report.
  // Limit to last 365 distinct dates so we don't pull thousands of rows
  // once the table has years of history. Plenty for prev/next nav.
  const { data: neighbours } = await supabase
    .from('daily_reports')
    .select('report_date')
    .order('report_date', { ascending: false })
    .limit(365);

  const allDates = [...new Set((neighbours ?? []).map(r => r.report_date))].sort((a, b) => b.localeCompare(a));
  const idx      = allDates.indexOf(date);
  const prevDate = idx >= 0 && idx < allDates.length - 1 ? allDates[idx + 1] : null;
  const nextDate = idx > 0 ? allDates[idx - 1] : null;

  return (
    <div className="space-y-6">
      {/* Back + nav */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link
          href="/reports"
          className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary uppercase tracking-widest font-bold transition-colors"
        >
          <ArrowLeft size={14} /> Back to Reports
        </Link>
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
          {prevDate ? (
            <Link href={`/reports/${prevDate}`} className="px-3 py-1.5 border border-border text-muted-foreground hover:text-primary hover:border-primary rounded-sm">
              ← {prevDate}
            </Link>
          ) : (
            <span className="px-3 py-1.5 border border-border/40 text-muted-foreground/40 rounded-sm">← —</span>
          )}
          {nextDate ? (
            <Link href={`/reports/${nextDate}`} className="px-3 py-1.5 border border-border text-muted-foreground hover:text-primary hover:border-primary rounded-sm">
              {nextDate} →
            </Link>
          ) : (
            <span className="px-3 py-1.5 border border-border/40 text-muted-foreground/40 rounded-sm">— →</span>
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
            <h1 className="text-2xl font-bold text-foreground">{dayLabel}</h1>
            <p className="text-sm text-muted-foreground">
              {reportList.length} agent report{reportList.length !== 1 ? 's' : ''} ·
              {' '}{dayBorrowers} borrowers · {dayCollected} collected · {dayPending} pending
            </p>
          </div>
        </div>
        <DayExportButtons
          date={date}
          reports={reportList}
          collections={coll}
        />
      </div>

      {reportList.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground bg-card border border-border">
          <Calendar size={48} className="mb-4 stroke-1 opacity-30" />
          <p>No reports committed for {date}.</p>
          <Link href="/import" className="text-secondary underline mt-2 text-sm">
            Import a report →
          </Link>
        </div>
      ) : (
        <>
          {/* Day summary */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: 'Total Collected', value: inr(dayTotal), icon: Banknote,      color: 'text-chart-3' },
              { label: 'Cash',            value: inr(dayCash),  icon: Banknote,      color: 'text-primary' },
              { label: 'GPay',            value: inr(dayGpay),  icon: TrendingDown,  color: 'text-blue-400' },
              { label: 'Fuel',            value: inr(dayFuel),  icon: Flame,         color: 'text-amber-400' },
              { label: 'Net Cash',        value: inr(dayNet),   icon: CheckCircle2,  color: 'text-emerald-400' },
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

          {/* Per-agent breakdown */}
          <div>
            <h2 className="text-sm font-bold uppercase tracking-widest text-primary mb-3">Per-Agent Breakdown</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {reportList.map(r => {
                const agent = r.agent as { id?: string; name?: string; alias?: string; route_area?: string } | null;
                const total  = (r.collected_count ?? 0) + (r.pending_count ?? 0);
                const pct    = total > 0 ? Math.round(((r.collected_count ?? 0) / total) * 100) : 0;
                return (
                  <div key={r.id} className="bg-card border border-border rounded-none p-5 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Agent</p>
                        <p className="text-lg font-black text-primary">{agent?.name ?? '—'}</p>
                        {agent?.route_area && <p className="text-[10px] text-muted-foreground font-mono">{agent.route_area}</p>}
                      </div>
                      <p className="text-2xl font-black text-chart-3 tabular-nums">{inr(r.total_collected)}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div><p className="text-muted-foreground">Cash</p><p className="font-mono font-bold">{inr(r.cash_total)}</p></div>
                      <div><p className="text-muted-foreground">GPay</p><p className="font-mono font-bold text-blue-400">{inr(r.gpay_total)}</p></div>
                      <div><p className="text-muted-foreground">Fuel</p><p className="font-mono font-bold text-amber-400">{inr(r.fuel_expense)}</p></div>
                      <div><p className="text-muted-foreground">Net Cash</p><p className="font-mono font-bold text-emerald-400">{inr(r.net_cash_balance)}</p></div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
                        <span>Coverage</span>
                        <span>{r.collected_count}/{total} ({pct}%)</span>
                      </div>
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* All collections table — editable */}
          <EditableCollections
            collections={coll.map(c => ({
              id:              c.id,
              amount_paid:     Number(c.amount_paid ?? 0),
              payment_method:  c.payment_method ?? 'CASH',
              is_pending:      Boolean(c.is_pending),
              notes:           c.notes ?? null,
              collection_date: c.collection_date,
              report_id:       c.report_id,
              loan_id:         c.loan_id,
              borrower_id:     c.borrower_id,
              borrower:        Array.isArray(c.borrower) ? (c.borrower[0] ?? null) : (c.borrower ?? null),
              loan:            Array.isArray(c.loan) ? (c.loan[0] ?? null) : (c.loan ?? null),
            }))}
          />
        </>
      )}
    </div>
  );
}
