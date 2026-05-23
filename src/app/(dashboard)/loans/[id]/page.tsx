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

import { createClient }  from '@/db/supabase/server';
import { notFound }      from 'next/navigation';
import Link              from 'next/link';
import {
  ArrowLeft, Banknote, TrendingDown, Calendar, AlertTriangle, FileText,
  ArrowRightLeft,
} from 'lucide-react';
import type { DbLoan } from '@/types';
import CloseLoanButton from './close-loan-button';

export const dynamic = 'force-dynamic';

interface Props { params: Promise<{ id: string }> }

function statusBadge(s: string) {
  switch (s) {
    case 'ACTIVE':        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
    case 'CLOSED':        return 'bg-muted text-muted-foreground border-border';
    case 'MERGED_CLOSED': return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
    case 'DEFAULTED':     return 'bg-red-500/10 text-red-400 border-red-500/30';
    default:              return 'bg-muted text-muted-foreground border-border';
  }
}

function inr(n: number | null | undefined): string {
  return `₹${(n ?? 0).toLocaleString('en-IN')}`;
}

export default async function LoanDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: loan, error: loanErr } = await supabase
    .from('loans')
    .select(`
      *,
      borrower:borrowers(id, name, phone, address),
      agent:agents(id, name, alias, route_area),
      merged_into_loan:loans!merged_into_loan_id(id, route_number, status, borrower_id)
    `)
    .eq('id', id)
    .maybeSingle();

  if (loanErr) {
    return (
      <div className="p-6 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
        Database error: {loanErr.message}
      </div>
    );
  }
  if (!loan) notFound();

  const l = loan as DbLoan & { merged_into_loan?: { id: string; route_number: number | null; status: string; borrower_id: string } };

  // All collections against this loan, with running balance
  const { data: collections } = await supabase
    .from('collections')
    .select(`
      id, collection_date, amount_paid, payment_method, is_pending,
      balance_before, balance_after, notes, created_at,
      agent:agents(id, name, alias)
    `)
    .eq('loan_id', id)
    .order('collection_date', { ascending: false })
    .order('created_at',      { ascending: false });

  const coll = collections ?? [];
  const totalCollected = coll
    .filter(c => !c.is_pending)
    .reduce((s, c) => s + Number(c.amount_paid ?? 0), 0);
  const pctPaid = l.total_payable > 0
    ? Math.min(100, (totalCollected / l.total_payable) * 100)
    : 0;
  const cashPaid = coll.filter(c => !c.is_pending && c.payment_method === 'CASH')
    .reduce((s, c) => s + Number(c.amount_paid ?? 0), 0);
  const gpayPaid = coll.filter(c => !c.is_pending && c.payment_method === 'GPAY')
    .reduce((s, c) => s + Number(c.amount_paid ?? 0), 0);
  const pendingCount = coll.filter(c => c.is_pending).length;

  return (
    <div className="space-y-6">
      {/* Back */}
      <Link
        href={l.borrower_id ? `/borrowers/${l.borrower_id}` : '/borrowers'}
        className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary uppercase tracking-widest font-bold transition-colors"
      >
        <ArrowLeft size={14} /> Back to Borrower
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-chart-3/10 text-chart-3 flex items-center justify-center text-xl font-black">
            #{l.route_number ?? '—'}
          </div>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground">
                {l.borrower?.name ?? 'Unknown borrower'}
              </h1>
              <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded-sm border ${statusBadge(l.status)}`}>
                {l.status.replace('_', ' ')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Agent: <span className="font-semibold">{l.agent?.name ?? '—'}</span>
              {l.frequency_tag && <> · Frequency: <span className="font-mono">{l.frequency_tag}</span></>}
              {l.start_date && <> · Started: <span className="font-mono">{l.start_date}</span></>}
              {l.end_date   && <> · Expected: <span className="font-mono">{l.end_date}</span></>}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Current Balance</p>
          <p className={`text-3xl font-black tabular-nums ${l.current_balance > 0 ? 'text-destructive' : 'text-emerald-400'}`}>
            {inr(l.current_balance)}
          </p>
        </div>
      </div>

      {/* Merged-into banner */}
      {l.status === 'MERGED_CLOSED' && l.merged_into_loan && (
        <div className="flex items-center gap-3 bg-blue-500/10 border border-blue-500/30 rounded-none px-4 py-3">
          <ArrowRightLeft size={16} className="text-blue-400 shrink-0" />
          <p className="text-sm text-blue-300">
            This loan was merged into{' '}
            <Link
              href={`/loans/${l.merged_into_loan.id}`}
              className="font-bold underline hover:text-blue-200"
            >
              loan #{l.merged_into_loan.route_number ?? '?'}
            </Link>
            .
          </p>
        </div>
      )}

      {/* Financial summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Principal',       value: inr(l.principal_amount), icon: Banknote,      color: 'text-chart-1' },
          { label: 'Total Payable',   value: inr(l.total_payable),    icon: FileText,      color: 'text-chart-2' },
          { label: 'Daily EMI',       value: inr(l.daily_installment), icon: TrendingDown, color: 'text-chart-3' },
          { label: 'Outstanding',     value: inr(l.current_balance),  icon: AlertTriangle, color: 'text-destructive' },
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

      {/* Repayment progress */}
      <div className="bg-card border border-border rounded-none p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-primary">Repayment Progress</h3>
          <span className="text-xs font-mono text-muted-foreground">
            {inr(totalCollected)} of {inr(l.total_payable)} ({pctPaid.toFixed(1)}%)
          </span>
        </div>
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-linear-to-r from-chart-3 to-emerald-500 rounded-full transition-all"
            style={{ width: `${pctPaid}%` }}
          />
        </div>
        <div className="grid grid-cols-3 gap-4 mt-4 text-xs">
          <div>
            <p className="text-muted-foreground">Cash Paid</p>
            <p className="font-mono font-bold text-primary">{inr(cashPaid)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">GPay Paid</p>
            <p className="font-mono font-bold text-blue-400">{inr(gpayPaid)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Pending Days</p>
            <p className="font-mono font-bold text-amber-400">{pendingCount}</p>
          </div>
        </div>
      </div>

      {/* Action bar */}
      {l.status === 'ACTIVE' && (
        <div className="flex flex-wrap gap-3">
          <CloseLoanButton loanId={l.id} borrowerId={l.borrower_id} />
          <Link
            href={`/borrowers/${l.borrower_id}`}
            className="flex items-center gap-2 px-4 py-2 border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            Merge or Add Loan (on Borrower page)
          </Link>
        </div>
      )}

      {/* Remarks */}
      {l.remarks && (
        <div className="bg-card border border-border rounded-none p-5">
          <h3 className="text-xs font-bold uppercase tracking-widest text-primary mb-2 flex items-center gap-2">
            <FileText size={12} /> Remarks
          </h3>
          <pre className="text-xs text-muted-foreground font-mono whitespace-pre-wrap">{l.remarks}</pre>
        </div>
      )}

      {/* Collection history */}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
          <h3 className="font-bold text-xs uppercase tracking-widest text-primary flex items-center gap-2">
            <Calendar size={14} /> Collection History ({coll.length})
          </h3>
          <span className="text-[10px] text-muted-foreground font-mono">
            Newest first
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-5 py-3 border-b border-border">Date</th>
                <th className="px-5 py-3 border-b border-border">Agent</th>
                <th className="px-5 py-3 border-b border-border text-right">Amount</th>
                <th className="px-5 py-3 border-b border-border">Method</th>
                <th className="px-5 py-3 border-b border-border text-right">Before</th>
                <th className="px-5 py-3 border-b border-border text-right">After</th>
                <th className="px-5 py-3 border-b border-border">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {coll.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-muted-foreground text-sm">
                    No collections recorded against this loan yet.
                  </td>
                </tr>
              ) : coll.map(c => {
                const agent = c.agent as { name?: string; alias?: string } | null;
                return (
                  <tr key={c.id} className={c.is_pending ? 'opacity-60' : 'hover:bg-muted/20 transition-colors'}>
                    <td className="px-5 py-3 font-mono text-xs">{c.collection_date}</td>
                    <td className="px-5 py-3 text-xs">{agent?.name ?? '—'}</td>
                    <td className="px-5 py-3 text-right font-mono font-bold">
                      {c.is_pending
                        ? <span className="text-[10px] text-amber-500 italic">PENDING</span>
                        : <span className="text-chart-3">{inr(Number(c.amount_paid))}</span>}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-sm ${
                        c.is_pending ? 'bg-amber-500/10 text-amber-500' :
                        c.payment_method === 'GPAY' ? 'bg-blue-500/10 text-blue-400' :
                        'bg-emerald-500/10 text-emerald-400'
                      }`}>
                        {c.is_pending ? 'PENDING' : c.payment_method}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-muted-foreground">
                      {inr(Number(c.balance_before ?? 0))}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs">
                      {inr(Number(c.balance_after ?? 0))}
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground max-w-xs truncate" title={c.notes ?? ''}>
                      {c.notes ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
