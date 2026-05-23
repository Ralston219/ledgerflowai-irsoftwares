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
import Link             from 'next/link';
import { Banknote, Search, AlertTriangle } from 'lucide-react';
import type { DbLoan } from '@/types';

export const dynamic = 'force-dynamic';

function inr(n: number | null | undefined): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
}

function statusBadge(s: string) {
  switch (s) {
    case 'ACTIVE':        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
    case 'CLOSED':        return 'bg-muted text-muted-foreground border-border';
    case 'MERGED_CLOSED': return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
    case 'DEFAULTED':     return 'bg-red-500/10 text-red-400 border-red-500/30';
    default:              return 'bg-muted text-muted-foreground border-border';
  }
}

interface Props {
  searchParams: Promise<{ status?: string; agent?: string }>;
}

export default async function LoansPage({ searchParams }: Props) {
  const { status = 'ACTIVE', agent } = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from('loans')
    .select(`
      id, route_number, frequency_tag,
      principal_amount, total_payable, daily_installment,
      opening_balance, current_balance, status,
      start_date, end_date, closed_date,
      borrower:borrowers(id, name, phone),
      agent:agents(id, name, alias)
    `)
    .order('route_number', { ascending: true, nullsFirst: false })
    .limit(500);

  if (status && status !== 'all') query = query.eq('status', status);
  if (agent)                      query = query.eq('agent_id', agent);

  const { data: loans, error } = await query;
  if (error) {
    return (
      <div className="p-6 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
        Database error: {error.message}
      </div>
    );
  }

  const { data: agents } = await supabase
    .from('agents')
    .select('id, name, alias')
    .eq('is_active', true)
    .order('name');

  const list = (loans ?? []) as unknown as DbLoan[];
  const totalBalance = list.reduce((s, l) => s + Number(l.current_balance ?? 0), 0);
  const totalPortfolio = list.reduce((s, l) => s + Number(l.total_payable ?? 0), 0);

  const statusTabs = [
    { key: 'ACTIVE',        label: 'Active' },
    { key: 'CLOSED',        label: 'Closed' },
    { key: 'MERGED_CLOSED', label: 'Merged' },
    { key: 'DEFAULTED',     label: 'Defaulted' },
    { key: 'all',           label: 'All' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary flex items-center gap-3">
            <Banknote size={22} /> Loans
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {list.length} loan{list.length !== 1 ? 's' : ''} · Outstanding {inr(totalBalance)} · Portfolio {inr(totalPortfolio)}
          </p>
        </div>
      </div>

      {/* Tabs + agent filter */}
      <div className="bg-card border border-border rounded-none px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          {statusTabs.map(t => {
            const params = new URLSearchParams();
            if (t.key !== 'ACTIVE') params.set('status', t.key);
            if (agent)              params.set('agent',  agent);
            const href = params.toString() ? `/loans?${params.toString()}` : '/loans';
            const active = (t.key === status) || (t.key === 'ACTIVE' && !status);
            return (
              <Link
                key={t.key}
                href={href}
                className={`text-[10px] uppercase tracking-widest font-bold px-3 py-1.5 rounded-sm transition-colors border ${
                  active ? 'bg-primary text-white border-primary' : 'border-border text-muted-foreground hover:border-primary/50'
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-2 text-xs">
          <Search size={14} className="text-muted-foreground" />
          <form action="/loans" className="flex items-center gap-2">
            {status !== 'ACTIVE' && <input type="hidden" name="status" value={status} />}
            <select
              name="agent"
              defaultValue={agent ?? ''}
              className="bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary"
            >
              <option value="">All agents</option>
              {(agents ?? []).map(a => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <button className="text-[10px] uppercase tracking-widest font-bold px-3 py-1.5 rounded-sm border border-border text-muted-foreground hover:border-primary hover:text-primary">
              Apply
            </button>
          </form>
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-4 py-3 border-b border-border">Route</th>
                <th className="px-4 py-3 border-b border-border">Borrower</th>
                <th className="px-4 py-3 border-b border-border">Agent</th>
                <th className="px-4 py-3 border-b border-border text-right">Principal</th>
                <th className="px-4 py-3 border-b border-border text-right">Total Payable</th>
                <th className="px-4 py-3 border-b border-border text-right">Outstanding</th>
                <th className="px-4 py-3 border-b border-border">Status</th>
                <th className="px-4 py-3 border-b border-border text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-16 text-center text-muted-foreground">
                    <AlertTriangle size={28} className="mx-auto mb-2 opacity-30 stroke-1" />
                    <p className="text-sm">No loans match these filters.</p>
                  </td>
                </tr>
              ) : list.map(l => (
                <tr key={l.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-3 font-mono font-bold">
                    {l.route_number ? `#${l.route_number}` : <span className="text-muted-foreground/50 italic">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    {l.borrower ? (
                      <Link href={`/borrowers/${l.borrower.id}`} className="text-primary hover:underline font-semibold">
                        {l.borrower.name}
                      </Link>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{l.agent?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs">{inr(l.principal_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs">{inr(l.total_payable)}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    <span className={l.current_balance > 0 ? 'text-destructive' : 'text-emerald-400'}>
                      {inr(l.current_balance)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-sm border ${statusBadge(l.status)}`}>
                      {l.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Link
                      href={`/loans/${l.id}`}
                      className="text-[10px] uppercase tracking-widest font-bold text-secondary hover:text-primary border border-secondary/30 hover:border-primary rounded-sm px-2.5 py-1 transition-colors"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
