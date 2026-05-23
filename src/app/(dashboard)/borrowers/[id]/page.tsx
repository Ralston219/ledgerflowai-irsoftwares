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
import { ArrowLeft, Banknote, RotateCcw, Calendar } from 'lucide-react';
import Link              from 'next/link';
import MergeLoanModal    from './merge-loan-modal';
import AddLoanModal      from './add-loan-modal';
import EditableLedger    from './editable-ledger';
import MergeBorrowersModal from './merge-borrowers-modal';
import type { DbBorrower, DbLoan } from '@/types';

export const dynamic = 'force-dynamic';

interface Props { params: Promise<{ id: string }> }

export default async function BorrowerDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: borrower } = await supabase
    .from('borrowers')
    .select(`
      *,
      agent:agents(id, name, alias, route_area),
      aliases:borrower_aliases(id, alias_name),
      loans(
        id, route_number, frequency_tag,
        principal_amount, total_payable, daily_installment,
        opening_balance, current_balance,
        status, start_date, end_date, closed_date,
        merged_into_loan_id, remarks, created_at
      )
    `)
    .eq('id', id)
    .single();

  if (!borrower) notFound();

  // Fetch agents for Add Loan modal + collections in parallel
  const [agentsRes, collectionsRes] = await Promise.all([
    supabase
      .from('agents')
      .select('id, name, alias, route_area')
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('collections')
      .select(`
        id, collection_date, amount_paid, payment_method, is_pending, notes,
        loan:loans(id, route_number),
        agent:agents(id, name)
      `)
      .eq('borrower_id', id)
      .gte('collection_date', new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0])
      .order('collection_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const agents = agentsRes.data ?? [];
  const collections = collectionsRes.data ?? [];

  const b            = borrower as DbBorrower;
  const loans        = (b.loans ?? []) as DbLoan[];
  const activeLoans  = loans.filter(l => l.status === 'ACTIVE');
  const closedLoans  = loans.filter(l => l.status !== 'ACTIVE');
  const totalBalance = activeLoans.reduce((s, l) => s + (l.current_balance ?? 0), 0);

  function statusBadge(s: string) {
    switch (s) {
      case 'ACTIVE':        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
      case 'CLOSED':        return 'bg-muted text-muted-foreground border-border';
      case 'MERGED_CLOSED': return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
      case 'DEFAULTED':     return 'bg-red-500/10 text-red-400 border-red-500/30';
      default:              return 'bg-muted text-muted-foreground border-border';
    }
  }

  return (
    <div className="space-y-6">
      {/* Back */}
      <Link href="/borrowers"
        className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary mb-2 uppercase tracking-widest font-bold transition-colors">
        <ArrowLeft size={14} /> Back to Borrowers
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center text-xl font-black">
            {b.name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{b.name}</h1>
            <p className="text-sm text-muted-foreground">
              Agent: <span className="font-semibold">{(b.agent as {name?: string})?.name ?? '—'}</span>
              {b.phone && <> · {b.phone}</>}
              {b.address && <> · {b.address}</>}
            </p>
            {(b.aliases ?? []).length > 0 && (
              <div className="flex gap-1 mt-1 flex-wrap">
                {(b.aliases ?? []).map((a: {id: string; alias_name: string}) => (
                  <span key={a.id} className="text-[10px] bg-muted px-2 py-0.5 rounded-full text-muted-foreground font-mono">{a.alias_name}</span>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Outstanding Balance</p>
          <p className={`text-3xl font-black tabular-nums ${totalBalance > 0 ? 'text-destructive' : 'text-emerald-400'}`}>
            ₹{totalBalance.toLocaleString('en-IN')}
          </p>
          <div className="mt-3">
            <MergeBorrowersModal
              source={{
                id:               b.id,
                name:             b.name,
                agentName:        (b.agent as { name?: string })?.name ?? null,
                activeLoanCount:  activeLoans.length,
                activeBalance:    totalBalance,
                routeNumbers:     activeLoans.map(l => l.route_number).filter((r): r is number => r !== null),
              }}
            />
          </div>
        </div>
      </div>

      {/* Active Loans */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold uppercase tracking-widest text-primary flex items-center gap-2">
            <Banknote size={14} /> Active Loans ({activeLoans.length})
          </h2>
          <AddLoanModal
            borrowerId={b.id}
            agentId={(b.agent as {id?: string})?.id ?? ''}
            agents={agents}
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeLoans.length === 0 ? (
            <div className="col-span-full bg-card border border-dashed border-border rounded-lg p-8 text-center">
              <Banknote size={32} className="mx-auto mb-2 text-muted-foreground/30 stroke-1" />
              <p className="text-sm text-muted-foreground">No active loans for this borrower.</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Click &ldquo;Add Loan&rdquo; to create one.</p>
            </div>
          ) : activeLoans.map(loan => {
            const progress = loan.total_payable > 0
              ? Math.min(100, ((loan.total_payable - loan.current_balance) / loan.total_payable) * 100)
              : 0;
            return (
              <Link key={loan.id} href={`/loans/${loan.id}`} className="bg-card border border-border rounded-none p-5 space-y-4 relative overflow-hidden hover:border-primary/50 transition-colors cursor-pointer block">
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-chart-3" />
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground">Route</p>
                    <p className="text-2xl font-black text-primary">#{loan.route_number ?? '—'}</p>
                  </div>
                  <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded-sm border ${statusBadge(loan.status)}`}>
                    {loan.frequency_tag}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-muted-foreground">Opening Bal.</p><p className="font-mono font-bold">₹{loan.opening_balance?.toLocaleString('en-IN')}</p></div>
                  <div><p className="text-muted-foreground">Current Bal.</p><p className="font-mono font-bold text-destructive">₹{loan.current_balance?.toLocaleString('en-IN')}</p></div>
                  <div><p className="text-muted-foreground">Daily EMI</p><p className="font-mono font-bold">₹{loan.daily_installment?.toLocaleString('en-IN')}</p></div>
                  <div><p className="text-muted-foreground">Start Date</p><p className="font-mono font-bold">{loan.start_date}</p></div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
                    <span>Repayment Progress</span><span>{progress.toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-linear-to-r from-chart-3 to-emerald-500 rounded-full" style={{ width: `${progress}%` }} />
                  </div>
                </div>
                {activeLoans.length >= 2 && (
                  <MergeLoanModal sourceLoan={loan} targetLoans={activeLoans.filter(l => l.id !== loan.id)} />
                )}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Collection Timeline (last 30 days) */}
      {collections.length > 0 && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-widest text-primary mb-3 flex items-center gap-2">
            <Calendar size={14} /> Collection Timeline (last 30 days)
          </h2>
          <div className="bg-card border border-border overflow-hidden rounded-none">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                  <tr>
                    <th className="px-4 py-3 border-b border-border">Date</th>
                    <th className="px-4 py-3 border-b border-border">Route</th>
                    <th className="px-4 py-3 border-b border-border">Agent</th>
                    <th className="px-4 py-3 border-b border-border text-right">Amount</th>
                    <th className="px-4 py-3 border-b border-border">Method</th>
                    <th className="px-4 py-3 border-b border-border">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {collections.map(c => {
                    const loan  = (Array.isArray(c.loan)  ? c.loan[0]  : c.loan)  as { id: string; route_number: number | null } | null;
                    const agent = (Array.isArray(c.agent) ? c.agent[0] : c.agent) as { id: string; name: string } | null;
                    return (
                      <tr key={c.id} className={c.is_pending ? 'opacity-60' : 'hover:bg-muted/20 transition-colors'}>
                        <td className="px-4 py-2.5 font-mono">{c.collection_date}</td>
                        <td className="px-4 py-2.5">
                          {loan ? (
                            <Link href={`/loans/${loan.id}`} className="font-mono text-muted-foreground hover:text-primary">
                              #{loan.route_number ?? '?'}
                            </Link>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{agent?.name ?? '—'}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold">
                          {c.is_pending
                            ? <span className="text-amber-500 italic">PENDING</span>
                            : <span className="text-chart-3">₹{Number(c.amount_paid ?? 0).toLocaleString('en-IN')}</span>}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-sm ${
                            c.is_pending ? 'bg-amber-500/10 text-amber-500' :
                            c.payment_method === 'GPAY' ? 'bg-blue-500/10 text-blue-400' :
                            'bg-emerald-500/10 text-emerald-400'
                          }`}>
                            {c.is_pending ? 'PENDING' : c.payment_method}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground max-w-xs truncate" title={c.notes ?? ''}>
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
      )}

      {/* Loan History */}
      {closedLoans.length > 0 && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-2">
            <RotateCcw size={14} /> Loan History ({closedLoans.length})
          </h2>
          <div className="bg-card border border-border overflow-hidden rounded-none">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                <tr>
                  {['Route', 'Status', 'Opening Bal.', 'Total Paid', 'Closed Date', 'Remarks'].map(h => (
                    <th key={h} className="px-4 py-3 border-b border-border">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {closedLoans.map(loan => (
                  <tr key={loan.id} className="opacity-60 hover:opacity-100 transition-opacity">
                    <td className="px-4 py-3 font-mono font-bold">{loan.route_number ? `#${loan.route_number}` : '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-sm border ${statusBadge(loan.status)}`}>
                        {loan.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">₹{loan.opening_balance?.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 font-mono text-emerald-600">
                      ₹{(loan.total_payable - loan.current_balance).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono">{loan.closed_date ?? '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground max-w-xs truncate" title={loan.remarks ?? ''}>{loan.remarks ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Editable Ledger (inline edit + Excel export) ─── */}
      <EditableLedger
        borrower={{
          id:         b.id,
          name:       b.name,
          phone:      b.phone ?? null,
          address:    b.address ?? null,
          agent_name: (b.agent as { name?: string })?.name ?? null,
        }}
        loans={loans.map(l => ({
          id:                l.id,
          route_number:      l.route_number,
          frequency_tag:     l.frequency_tag ?? 'DAILY',
          principal_amount:  Number(l.principal_amount ?? 0),
          total_payable:     Number(l.total_payable ?? 0),
          daily_installment: Number(l.daily_installment ?? 0),
          opening_balance:   Number(l.opening_balance ?? 0),
          current_balance:   Number(l.current_balance ?? 0),
          status:            l.status,
          start_date:        l.start_date,
          end_date:          l.end_date ?? null,
          closed_date:       l.closed_date ?? null,
          remarks:           l.remarks ?? null,
        }))}
        collections={collections.map(c => {
          const loan  = (Array.isArray(c.loan)  ? c.loan[0]  : c.loan)  as { id: string; route_number: number | null } | null;
          const agent = (Array.isArray(c.agent) ? c.agent[0] : c.agent) as { id: string; name: string } | null;
          return {
            id:              c.id,
            collection_date: c.collection_date,
            amount_paid:     Number(c.amount_paid ?? 0),
            payment_method:  (c.payment_method ?? 'CASH') as 'CASH' | 'GPAY' | 'PENDING',
            is_pending:      !!c.is_pending,
            notes:           c.notes ?? null,
            loan_id:         loan?.id ?? '',
            loan_route:      loan?.route_number ?? null,
            agent_name:      agent?.name ?? null,
          };
        })}
      />
    </div>
  );
}
