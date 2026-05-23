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


import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { GitMerge, X, Loader2, Search, AlertTriangle } from 'lucide-react';
import { mergeBorrowersAction, searchMergeTargetsAction } from '@/lib/borrower-actions';

interface SourceBorrower {
  id:               string;
  name:             string;
  agentName:        string | null;
  activeLoanCount:  number;
  activeBalance:    number;
  routeNumbers:     number[];
}

interface MergeTarget {
  id:               string;
  name:             string;
  phone:            string | null;
  agentId:          string | null;
  agentName:        string | null;
  activeLoanCount:  number;
  activeBalance:    number;
  routeNumbers:     number[];
}

interface Props {
  source: SourceBorrower;
}

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export default function MergeBorrowersModal({ source }: Props) {
  const router = useRouter();
  const [open, setOpen]               = useState(false);
  const [query, setQuery]             = useState('');
  const [targets, setTargets]         = useState<MergeTarget[]>([]);
  const [selected, setSelected]       = useState<MergeTarget | null>(null);
  const [topUp, setTopUp]             = useState('');
  const [remarks, setRemarks]         = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isPending, start]            = useTransition();
  const [error, setError]             = useState<string | null>(null);

  // Debounced search when query changes
  useEffect(() => {
    if (!open) return;
    setIsSearching(true);
    const handle = setTimeout(async () => {
      const res = await searchMergeTargetsAction({
        sourceBorrowerId: source.id,
        query,
        limit:            20,
      });
      if (res.success && res.data) setTargets(res.data);
      setIsSearching(false);
    }, 250);
    return () => clearTimeout(handle);
  }, [query, open, source.id]);

  function reset() {
    setQuery('');
    setSelected(null);
    setTopUp('');
    setRemarks('');
    setError(null);
  }

  function handleClose() {
    if (isPending) return;
    setOpen(false);
    reset();
  }

  function handleConfirm() {
    if (!selected) return;
    if (selected.activeLoanCount === 0 && source.activeLoanCount > 1) {
      setError('Target has no active loan. Source must have at most 1 active loan to move.');
      return;
    }
    if (source.activeLoanCount > 1) {
      setError('Source has more than 1 active loan. Close or merge extras first.');
      return;
    }
    const ok = confirm(
      `Merge "${source.name}" into "${selected.name}"?\n\n` +
      `This is one-way. The source borrower will be deactivated and all history reassigned.`,
    );
    if (!ok) return;

    setError(null);
    start(async () => {
      const topUpAmount = topUp.trim() === '' ? 0 : parseFloat(topUp.replace(/,/g, ''));
      if (!Number.isFinite(topUpAmount) || topUpAmount < 0) {
        setError('Top-up amount must be a non-negative number.');
        return;
      }

      const res = await mergeBorrowersAction({
        sourceBorrowerId: source.id,
        targetBorrowerId: selected.id,
        topUpAmount,
        remarks:          remarks.trim(),
      });

      if (!res.success) {
        setError(res.error ?? 'Merge failed.');
        return;
      }

      // Navigate to the surviving target borrower
      router.push(`/borrowers/${selected.id}`);
      router.refresh();
    });
  }

  // Block if source has more than 1 active loan (defaults rule #1)
  const sourceTooManyActiveLoans = source.activeLoanCount > 1;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2 border border-blue-500/30 text-blue-400 hover:bg-blue-500 hover:text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
      >
        <GitMerge size={14} /> Merge Into Another Borrower
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />
          <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-2xl z-10 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border sticky top-0 bg-card z-10">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <GitMerge size={16} className="text-blue-400" />
                Merge &ldquo;{source.name}&rdquo; into another borrower
              </h3>
              <button
                onClick={handleClose}
                disabled={isPending}
                className="p-1.5 hover:bg-muted rounded-lg transition-colors text-muted-foreground"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Source summary */}
              <div className="bg-amber-500/5 border border-amber-500/30 rounded-sm p-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-400 mb-1">
                  This borrower will be DEACTIVATED
                </p>
                <p className="text-sm font-semibold text-foreground">{source.name}</p>
                <p className="text-[11px] text-muted-foreground font-mono">
                  Agent: {source.agentName ?? '—'} ·
                  {' '}{source.activeLoanCount} active loan{source.activeLoanCount !== 1 ? 's' : ''}
                  {source.routeNumbers.length > 0 && ` (#${source.routeNumbers.join(', #')})`} ·
                  {' '}Bal {inr(source.activeBalance)}
                </p>
                {sourceTooManyActiveLoans && (
                  <p className="text-[11px] text-destructive font-bold mt-2 flex items-center gap-1">
                    <AlertTriangle size={11} /> Close or merge the extra active loans before borrower-merge.
                  </p>
                )}
              </div>

              {/* Search target */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">
                  Target borrower (the one to KEEP)
                </label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search by name…"
                    autoFocus
                    className="w-full pl-9 bg-background border border-border text-foreground text-sm px-3 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                </div>
              </div>

              {/* Target list */}
              <div className="border border-border rounded-sm max-h-64 overflow-y-auto">
                {isSearching ? (
                  <p className="text-xs text-muted-foreground p-3 text-center">Searching…</p>
                ) : targets.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-3 text-center italic">
                    {query ? 'No matches.' : 'Type at least 2 characters to search.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {targets.map(t => {
                      const isSelected = selected?.id === t.id;
                      return (
                        <li key={t.id}>
                          <button
                            onClick={() => setSelected(t)}
                            disabled={sourceTooManyActiveLoans}
                            className={`w-full text-left px-3 py-2 transition-colors ${
                              isSelected
                                ? 'bg-blue-500/10 border-l-4 border-blue-500'
                                : 'hover:bg-muted/30 border-l-4 border-transparent'
                            } disabled:opacity-50 disabled:cursor-not-allowed`}
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <p className="text-sm font-semibold text-foreground">{t.name}</p>
                                <p className="text-[10px] text-muted-foreground font-mono">
                                  {t.agentName ?? '—'}
                                  {t.routeNumbers.length > 0 && ` · #${t.routeNumbers.join(', #')}`}
                                  {' · Bal '}{inr(t.activeBalance)}
                                  {t.activeLoanCount === 0 && ' (no active loans)'}
                                </p>
                              </div>
                              {isSelected && (
                                <span className="text-[9px] font-bold uppercase tracking-widest bg-blue-500 text-white px-2 py-0.5 rounded-sm">
                                  Selected
                                </span>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Top-up + remarks (only when target picked) */}
              {selected && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">
                        Top-up amount (optional)
                      </label>
                      <input
                        type="number"
                        value={topUp}
                        onChange={e => setTopUp(e.target.value)}
                        placeholder="0"
                        min="0"
                        className="w-full bg-background border border-border text-foreground text-sm px-3 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">
                        Remarks (optional)
                      </label>
                      <input
                        value={remarks}
                        onChange={e => setRemarks(e.target.value)}
                        placeholder="Why are you merging?"
                        className="w-full bg-background border border-border text-foreground text-sm px-3 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                      />
                    </div>
                  </div>

                  {/* Preview */}
                  <div className="bg-emerald-500/5 border border-emerald-500/30 rounded-sm p-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 mb-2">After merge:</p>
                    <ul className="text-xs text-emerald-200 space-y-1 list-none">
                      {source.activeLoanCount === 1 && selected.activeLoanCount === 1 && (
                        <li>
                          ✓ {selected.name}&rsquo;s loan balance: {inr(selected.activeBalance)} +{' '}
                          {inr(source.activeBalance)}
                          {topUp.trim() && ` + ${inr(parseFloat(topUp) || 0)}`}
                          {' = '}
                          <strong>
                            {inr(selected.activeBalance + source.activeBalance + (parseFloat(topUp) || 0))}
                          </strong>
                        </li>
                      )}
                      {source.activeLoanCount === 1 && selected.activeLoanCount === 0 && (
                        <li>
                          ✓ {source.name}&rsquo;s active loan moves to {selected.name} (no balance merge)
                        </li>
                      )}
                      <li>✓ All historical loans of {source.name} reassigned to {selected.name}</li>
                      <li>✓ All collections reassigned (agent attribution preserved)</li>
                      <li>✓ &ldquo;{source.name}&rdquo; added as alias of {selected.name}</li>
                      <li>✓ {source.name} deactivated</li>
                    </ul>
                  </div>
                </div>
              )}

              {error && (
                <div className="bg-destructive/10 border border-destructive/30 text-destructive text-xs px-3 py-2 rounded-sm">
                  {error}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-border flex gap-3 justify-end sticky bottom-0 bg-card">
              <button
                onClick={handleClose}
                disabled={isPending}
                className="px-4 py-2 border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                disabled={!selected || isPending || sourceTooManyActiveLoans}
                className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-lg transition-colors"
              >
                {isPending ? <Loader2 size={13} className="animate-spin" /> : <GitMerge size={13} />}
                {isPending ? 'Merging…' : 'Confirm Merge'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
