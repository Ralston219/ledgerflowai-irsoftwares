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
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { History, FileClock, CheckCircle2, AlertTriangle, XCircle, Trash2, Loader2 } from 'lucide-react';
import { deleteImportAction } from '@/lib/actions';

interface ImportItem {
  id: string;
  report_date: string;
  status: string;
  total_rows: number | null;
  matched_rows: number | null;
  total_amount: number | null;
  updated_at: string;
  agent: { id: string; name: string; alias: string | null } | null;
}

function inr(n: number | null | undefined): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
}

function statusBadge(s: string) {
  switch (s) {
    case 'committed': return { cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30', Icon: CheckCircle2 };
    case 'reviewing': return { cls: 'bg-amber-500/10 text-amber-400 border-amber-500/30', Icon: FileClock };
    case 'pending':   return { cls: 'bg-blue-500/10 text-blue-400 border-blue-500/30', Icon: FileClock };
    case 'failed':    return { cls: 'bg-red-500/10 text-red-400 border-red-500/30', Icon: XCircle };
    default:          return { cls: 'bg-muted text-muted-foreground border-border', Icon: AlertTriangle };
  }
}

export default function HistoryClient({ imports }: { imports: ImportItem[] }) {
  const router = useRouter();
  const [isDeleting, startDelete] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  }

  function handleDelete(imp: ImportItem) {
    const isCommitted = imp.status === 'committed';
    const message = isCommitted
      ? `⚠️ DELETE COMMITTED IMPORT\n\nAgent: ${imp.agent?.name ?? '—'}\nDate: ${imp.report_date}\nAmount: ${inr(imp.total_amount)}\n\nThis will:\n• Reverse all ${imp.matched_rows ?? 0} collections\n• Restore loan balances to pre-import state\n• Delete the daily report\n\nThis action CANNOT be undone. Proceed?`
      : `Delete this draft import?\n\nAgent: ${imp.agent?.name ?? '—'}\nDate: ${imp.report_date}\n\nThis will remove the draft and its parsed rows.`;

    if (!confirm(message)) return;

    setDeletingId(imp.id);
    startDelete(async () => {
      const res = await deleteImportAction(imp.id);
      setDeletingId(null);
      if (res.success) {
        const colCount = res.data?.deletedCollections ?? 0;
        showToast(
          colCount > 0
            ? `Import deleted. ${colCount} collections reversed.`
            : 'Import deleted.',
          true,
        );
        router.refresh();
      } else {
        showToast(res.error ?? 'Delete failed', false);
      }
    });
  }

  const committed = imports.filter(i => i.status === 'committed');
  const drafts = imports.filter(i => i.status === 'reviewing' || i.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-sm text-xs font-bold uppercase tracking-widest shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-destructive text-white'}`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary flex items-center gap-3">
            <History size={22} /> Import History
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {imports.length} total imports · {committed.length} committed · {drafts.length} pending drafts
          </p>
        </div>
        <Link
          href="/import"
          className="flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          New Import →
        </Link>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-4 py-3 border-b border-border">Report Date</th>
                <th className="px-4 py-3 border-b border-border">Agent</th>
                <th className="px-4 py-3 border-b border-border">Status</th>
                <th className="px-4 py-3 border-b border-border text-right">Rows</th>
                <th className="px-4 py-3 border-b border-border text-right">Matched</th>
                <th className="px-4 py-3 border-b border-border text-right">Total</th>
                <th className="px-4 py-3 border-b border-border">Updated</th>
                <th className="px-4 py-3 border-b border-border text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {imports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-16 text-center text-muted-foreground">
                    <History size={28} className="mx-auto mb-2 opacity-30 stroke-1" />
                    <p className="text-sm">No imports yet.</p>
                    <Link href="/import" className="text-secondary underline mt-1 text-sm">
                      Start your first import →
                    </Link>
                  </td>
                </tr>
              ) : imports.map(imp => {
                const { cls, Icon } = statusBadge(imp.status);
                const isBeingDeleted = deletingId === imp.id;
                return (
                  <tr key={imp.id} className={`hover:bg-muted/20 transition-colors ${isBeingDeleted ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3 font-mono text-xs font-bold">{imp.report_date}</td>
                    <td className="px-4 py-3 text-sm">
                      {imp.agent?.name ?? '—'}
                      {imp.agent?.alias && <span className="text-muted-foreground font-mono text-[10px] ml-1">@{imp.agent.alias}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold px-2 py-0.5 rounded-sm border ${cls}`}>
                        <Icon size={10} /> {imp.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{imp.total_rows ?? 0}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-emerald-400">{imp.matched_rows ?? 0}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-chart-3">
                      {inr(Number(imp.total_amount ?? 0))}
                    </td>
                    <td className="px-4 py-3 text-[10px] text-muted-foreground font-mono">
                      {new Date(imp.updated_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        {imp.status === 'committed' && (
                          <Link
                            href={`/reports/${imp.report_date}`}
                            className="text-[10px] uppercase tracking-widest font-bold text-secondary hover:text-primary border border-secondary/30 hover:border-primary rounded-sm px-2.5 py-1 transition-colors"
                          >
                            View
                          </Link>
                        )}
                        {imp.status === 'reviewing' && (
                          <Link
                            href={`/import?resume=${imp.id}`}
                            className="text-[10px] uppercase tracking-widest font-bold text-amber-400 hover:text-amber-300 border border-amber-500/30 hover:border-amber-400 rounded-sm px-2.5 py-1 transition-colors"
                          >
                            Resume
                          </Link>
                        )}
                        <button
                          onClick={() => handleDelete(imp)}
                          disabled={isDeleting}
                          className="p-1.5 text-muted-foreground hover:text-red-400 hover:bg-red-500/10 rounded-sm transition-colors disabled:opacity-50"
                          title={imp.status === 'committed' ? 'Delete import (reverses collections)' : 'Delete draft'}
                        >
                          {isBeingDeleted ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        </button>
                      </div>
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
