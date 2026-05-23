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


import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Users, Plus, TrendingDown, Merge, GitMerge,
  Search, X, Filter,
} from 'lucide-react';

// ── Types (subset of DbBorrower the page actually uses) ──
interface AgentRef { id: string; name: string; alias?: string | null }
interface LoanRef {
  id:               string;
  route_number:     number | null;
  current_balance:  number | null;
  status:           string;
  frequency_tag:    string | null;
}
interface BorrowerRow {
  id:    string;
  name:  string;
  phone: string | null;
  agent: AgentRef | AgentRef[] | null;
  loans: LoanRef[] | null;
}

interface AgentOption { id: string; name: string; alias?: string | null }

interface Props {
  borrowers: BorrowerRow[];
  agents:    AgentOption[];
}

function getAgent(a: AgentRef | AgentRef[] | null | undefined): AgentRef | null {
  if (!a) return null;
  return Array.isArray(a) ? (a[0] ?? null) : a;
}

export default function BorrowersClient({ borrowers, agents }: Props) {
  const [searchText,    setSearchText]    = useState('');
  const [filterAgent,   setFilterAgent]   = useState<string>('all');
  const [filterStatus,  setFilterStatus]  = useState<'all' | 'with-balance' | 'no-balance'>('all');

  // ── Filter logic ──
  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return borrowers.filter(b => {
      // Agent filter
      if (filterAgent !== 'all') {
        const agent = getAgent(b.agent);
        if (agent?.id !== filterAgent) return false;
      }

      // Build active loans list once for status + balance + route checks
      const active = (b.loans ?? []).filter(l => l.status === 'ACTIVE');
      const balance = active.reduce((s, l) => s + (l.current_balance ?? 0), 0);

      if (filterStatus === 'with-balance' && balance <= 0) return false;
      if (filterStatus === 'no-balance'   && balance >  0) return false;

      // Search filter — name, phone, route number, or agent name
      if (q) {
        const agent = getAgent(b.agent);
        const routeStr = active.map(l => `#${l.route_number ?? ''}`).join(' ');
        const haystack = `${b.name} ${b.phone ?? ''} ${agent?.name ?? ''} ${agent?.alias ?? ''} ${routeStr}`.toLowerCase();
        // Also match plain route numbers without the # prefix (e.g. "201")
        const routeNumbers = active.map(l => String(l.route_number ?? '')).join(' ');
        if (!haystack.includes(q) && !routeNumbers.includes(q)) return false;
      }
      return true;
    });
  }, [borrowers, searchText, filterAgent, filterStatus]);

  // ── Stats (computed on filtered list so they reflect what's shown) ──
  const filteredActiveLoans = filtered.flatMap(b => (b.loans ?? []).filter(l => l.status === 'ACTIVE'));
  const filteredBalance = filteredActiveLoans.reduce((s, l) => s + (l.current_balance ?? 0), 0);

  // Total stats (full list, for header line)
  const totalActiveLoans = borrowers.flatMap(b => (b.loans ?? []).filter(l => l.status === 'ACTIVE'));
  const totalBalance = totalActiveLoans.reduce((s, l) => s + (l.current_balance ?? 0), 0);

  const hasFilters = searchText !== '' || filterAgent !== 'all' || filterStatus !== 'all';

  function clearFilters() {
    setSearchText('');
    setFilterAgent('all');
    setFilterStatus('all');
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Borrowers</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {borrowers.length} active borrowers · {totalActiveLoans.length} active loans · Portfolio ₹{totalBalance.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/borrowers/merges"
            className="flex items-center gap-2 px-4 py-2.5 border border-border text-muted-foreground hover:text-primary hover:border-primary text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            <GitMerge size={14} /> Merge History
          </Link>
          <Link
            href="/borrowers/new"
            className="flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            <Plus size={14} /> Add Borrower
          </Link>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Borrowers',  value: borrowers.length,         icon: Users,        color: 'text-chart-1' },
          { label: 'Active Loans',     value: totalActiveLoans.length,  icon: TrendingDown, color: 'text-chart-2' },
          { label: 'Portfolio Balance', value: `₹${totalBalance.toLocaleString('en-IN')}`, icon: TrendingDown, color: 'text-chart-3' },
          { label: 'Pending Loans',    value: totalActiveLoans.filter(l => (l.current_balance ?? 0) > 0).length, icon: Merge, color: 'text-destructive' },
        ].map(s => (
          <div key={s.label} className="bg-card border border-border rounded-none p-4 flex items-center gap-4">
            <div className={`p-2 bg-muted rounded-sm ${s.color}`}>
              <s.icon size={18} />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{s.label}</p>
              <p className={`text-lg font-black tabular-nums ${s.color}`}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="bg-card border border-border rounded-none px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[240px]">
            <Search size={14} className="text-muted-foreground" />
            <input
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="Search by name, phone, route number, or agent..."
              className="flex-1 bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary"
            />
            {searchText && (
              <button onClick={() => setSearchText('')} className="text-muted-foreground hover:text-foreground" aria-label="Clear search">
                <X size={12} />
              </button>
            )}
          </div>
          <select
            value={filterAgent}
            onChange={e => setFilterAgent(e.target.value)}
            className="bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary min-w-[150px]"
          >
            <option value="all">All agents</option>
            {agents.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}{a.alias ? ` (${a.alias})` : ''}
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value as 'all' | 'with-balance' | 'no-balance')}
            className="bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary min-w-[140px]"
          >
            <option value="all">Any balance</option>
            <option value="with-balance">With balance &gt; 0</option>
            <option value="no-balance">No balance</option>
          </select>
        </div>

        {(hasFilters || filtered.length !== borrowers.length) && (
          <div className="flex items-center gap-3 text-xs">
            <Filter size={12} className="text-muted-foreground" />
            <span className="text-muted-foreground">
              Showing <strong className="text-foreground">{filtered.length}</strong> of {borrowers.length} borrowers
              {filtered.length !== borrowers.length && (
                <> · Balance: <strong className="text-foreground">₹{filteredBalance.toLocaleString('en-IN')}</strong></>
              )}
            </span>
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="text-muted-foreground hover:text-primary flex items-center gap-1"
              >
                Clear all <X size={11} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-card border border-border shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-border bg-muted/30">
          <h3 className="font-bold text-xs uppercase tracking-widest text-primary">
            {hasFilters ? 'Filtered Borrowers' : 'All Borrowers'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-5 py-3 border-b border-border">Borrower</th>
                <th className="px-5 py-3 border-b border-border">Agent</th>
                <th className="px-5 py-3 border-b border-border">Active Loans</th>
                <th className="px-5 py-3 border-b border-border text-right">Outstanding Balance</th>
                <th className="px-5 py-3 border-b border-border text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-muted-foreground text-sm">
                    {hasFilters ? (
                      <>
                        No borrowers match the current filters.{' '}
                        <button onClick={clearFilters} className="text-secondary underline">Clear filters</button>
                      </>
                    ) : (
                      <>No borrowers found. <Link href="/borrowers/new" className="text-secondary underline">Add the first borrower.</Link></>
                    )}
                  </td>
                </tr>
              ) : filtered.map(borrower => {
                const agent = getAgent(borrower.agent);
                const active = (borrower.loans ?? []).filter(l => l.status === 'ACTIVE');
                const balance = active.reduce((s, l) => s + (l.current_balance ?? 0), 0);
                const initials = borrower.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
                return (
                  <tr key={borrower.id} className="hover:bg-muted/20 transition-colors group cursor-pointer">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[11px] font-black shrink-0">
                          {initials}
                        </div>
                        <div>
                          <p className="font-semibold text-foreground text-sm">{borrower.name}</p>
                          {borrower.phone && <p className="text-[10px] text-muted-foreground font-mono">{borrower.phone}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-sm text-muted-foreground">
                      {agent?.name ?? '—'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">
                        {active.length === 0 ? (
                          <span className="text-[10px] text-muted-foreground italic">No active loans</span>
                        ) : active.map(l => (
                          <span key={l.id} className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-sm">
                            #{l.route_number}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className={`font-mono font-bold text-sm ${balance > 0 ? 'text-destructive' : 'text-emerald-500'}`}>
                        ₹{balance.toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-center">
                      <Link
                        href={`/borrowers/${borrower.id}`}
                        className="text-[10px] uppercase tracking-widest font-bold text-secondary hover:text-primary transition-colors px-3 py-1.5 border border-secondary/30 hover:border-primary rounded-sm"
                      >
                        View Details
                      </Link>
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
