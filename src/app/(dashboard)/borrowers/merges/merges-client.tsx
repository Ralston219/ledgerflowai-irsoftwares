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


import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  GitMerge, ArrowRight, Filter, ArrowLeft, Users, Banknote,
  AlertTriangle, Calendar, X,
} from 'lucide-react';
import type { MergeHistoryEvent, MergeHistoryStats } from '@/lib/merge-history-actions';

interface Props {
  initial: { events: MergeHistoryEvent[]; stats: MergeHistoryStats };
  filter:  { kind: 'LOAN' | 'BORROWER' | 'ALL'; showAll: boolean; from: string; to: string };
  error?:  string;
}

function inr(n: number | null): string {
  if (n === null) return '—';
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export default function MergesClient({ initial, filter, error }: Props) {
  const router = useRouter();
  const [local, setLocal] = useState(filter);

  function applyFilters() {
    const params = new URLSearchParams();
    if (local.kind !== 'ALL') params.set('kind', local.kind);
    if (local.showAll)        params.set('showAll', '1');
    if (local.from)           params.set('from', local.from);
    if (local.to)             params.set('to', local.to);
    const qs = params.toString();
    router.push(qs ? `/borrowers/merges?${qs}` : '/borrowers/merges');
  }

  function clearFilters() {
    setLocal({ kind: 'ALL', showAll: false, from: '', to: '' });
    router.push('/borrowers/merges');
  }

  const hasActiveFilters = filter.kind !== 'ALL' || filter.showAll || filter.from || filter.to;

  return (
    <div className="space-y-6">
      {/* Back */}
      <Link
        href="/borrowers"
        className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary uppercase tracking-widest font-bold transition-colors"
      >
        <ArrowLeft size={14} /> Back to Borrowers
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary flex items-center gap-3">
            <GitMerge size={22} /> Merge History
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            All loan + borrower merges, chronological. Read-only audit trail.
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Last 30 Days',    value: initial.stats.total30d.toString(),          color: 'text-primary' },
          { label: 'Loan Merges (30d)', value: initial.stats.loanMerges30d.toString(),     color: 'text-emerald-400' },
          { label: 'Borrower Merges (30d)', value: initial.stats.borrowerMerges30d.toString(), color: 'text-blue-400' },
          { label: 'All-Time Total',  value: initial.stats.totalAllTime.toString(),       color: 'text-muted-foreground' },
        ].map(s => (
          <div key={s.label} className="bg-card border border-border rounded-none p-4">
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">{s.label}</p>
            <p className={`text-2xl font-black tabular-nums ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="bg-card border border-border rounded-none p-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter size={14} className="text-muted-foreground" />
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Filters</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={local.kind}
            onChange={e => setLocal(p => ({ ...p, kind: e.target.value as 'LOAN' | 'BORROWER' | 'ALL' }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="ALL">All merges</option>
            <option value="LOAN">Loan merges only</option>
            <option value="BORROWER">Borrower merges only</option>
          </select>
          <input
            type="date"
            value={local.from}
            onChange={e => setLocal(p => ({ ...p, from: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          />
          <input
            type="date"
            value={local.to}
            onChange={e => setLocal(p => ({ ...p, to: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          />
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={local.showAll}
              onChange={e => setLocal(p => ({ ...p, showAll: e.target.checked }))}
              className="accent-primary"
            />
            Show all-time (otherwise last 30 days)
          </label>
          <div className="flex gap-2">
            <button
              onClick={applyFilters}
              className="flex-1 px-3 py-2 bg-primary hover:bg-secondary text-white text-[10px] font-bold uppercase tracking-widest rounded-sm transition-colors"
            >
              Apply
            </button>
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="px-2 py-2 border border-border text-muted-foreground hover:text-destructive rounded-sm"
                title="Clear filters"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive text-sm px-4 py-3 rounded-lg flex items-start gap-3">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Events table */}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-4 py-3 border-b border-border">Date / Time</th>
                <th className="px-4 py-3 border-b border-border">Type</th>
                <th className="px-4 py-3 border-b border-border">Source</th>
                <th className="px-4 py-3 border-b border-border">Target</th>
                <th className="px-4 py-3 border-b border-border text-right">Top-up</th>
                <th className="px-4 py-3 border-b border-border text-right">New Balance</th>
                <th className="px-4 py-3 border-b border-border">Reassigned</th>
                <th className="px-4 py-3 border-b border-border">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {initial.events.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-16 text-center text-muted-foreground">
                    <GitMerge size={28} className="mx-auto mb-2 opacity-30 stroke-1" />
                    <p className="text-sm">No merges in this period.</p>
                    {!filter.showAll && (
                      <button
                        onClick={() => { setLocal(p => ({ ...p, showAll: true })); setTimeout(applyFilters, 0); }}
                        className="mt-2 text-xs text-secondary underline"
                      >
                        Show all-time history →
                      </button>
                    )}
                  </td>
                </tr>
              ) : initial.events.map(ev => (
                <tr key={ev.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {new Date(ev.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold px-2 py-0.5 rounded-sm border ${
                      ev.kind === 'LOAN'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                    }`}>
                      {ev.kind === 'LOAN' ? <Banknote size={10} /> : <Users size={10} />}
                      {ev.kind === 'LOAN' ? 'Loan' : 'Borrower'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-foreground">{ev.sourceName}</p>
                    <p className="text-[10px] font-mono text-muted-foreground">
                      {ev.sourceRoute !== null && `#${ev.sourceRoute} · `}{inr(ev.sourceBalance)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {ev.targetName ? (
                      <>
                        <div className="flex items-center gap-1">
                          <ArrowRight size={11} className="text-muted-foreground" />
                          {ev.targetBorrowerId ? (
                            <Link
                              href={`/borrowers/${ev.targetBorrowerId}`}
                              className="text-xs font-semibold text-primary hover:underline"
                            >
                              {ev.targetName}
                            </Link>
                          ) : (
                            <span className="text-xs font-semibold text-foreground">{ev.targetName}</span>
                          )}
                        </div>
                        <p className="text-[10px] font-mono text-muted-foreground">
                          {ev.targetRoute !== null && `#${ev.targetRoute} · `}was {inr(ev.targetBalance)}
                        </p>
                      </>
                    ) : (
                      <span className="text-[11px] text-muted-foreground italic">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {ev.topUp > 0 ? inr(ev.topUp) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-bold text-chart-3">
                    {inr(ev.newBalance)}
                  </td>
                  <td className="px-4 py-3 text-[10px] text-muted-foreground">
                    {ev.kind === 'BORROWER' ? (
                      <div className="space-y-0.5">
                        {ev.loansReassigned > 0       && <div>{ev.loansReassigned} loans</div>}
                        {ev.collectionsReassigned > 0 && <div>{ev.collectionsReassigned} collections</div>}
                        {ev.aliasesReassigned > 0     && <div>{ev.aliasesReassigned} aliases</div>}
                        {ev.loansReassigned + ev.collectionsReassigned + ev.aliasesReassigned === 0 && '—'}
                      </div>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3 text-[10px] text-muted-foreground">
                    {ev.performedByName ?? <span className="italic">system</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {initial.events.length > 0 && (
        <div className="text-[11px] text-muted-foreground text-center font-mono">
          Showing {initial.events.length} event{initial.events.length !== 1 ? 's' : ''}.
          {!filter.showAll && ' Use "Show all-time" to see older merges.'}
        </div>
      )}
    </div>
  );
}
