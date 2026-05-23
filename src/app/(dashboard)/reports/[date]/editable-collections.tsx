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
import { Edit2, Save, X, Trash2, Loader2 } from 'lucide-react';
import { editCollectionAction, deleteCollectionAction } from '@/lib/borrower-actions';

interface CollectionRow {
  id:              string;
  amount_paid:     number;
  payment_method:  string;
  is_pending:      boolean;
  notes:           string | null;
  collection_date: string;
  report_id:       string;
  loan_id:         string;
  borrower_id:     string;
  borrower:        { id: string; name: string } | null;
  loan:            { id: string; route_number: number | null } | null;
}

interface EditState {
  collectionId:   string;
  collectionDate: string;
  amountPaid:     string;
  paymentMethod:  'CASH' | 'GPAY' | 'PENDING';
  isPending:      boolean;
  notes:          string;
}

function inr(n: number | null | undefined): string {
  return `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
}

export default function EditableCollections({ collections }: { collections: CollectionRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [edit, setEdit] = useState<EditState | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  function startEdit(c: CollectionRow) {
    setEdit({
      collectionId:   c.id,
      collectionDate: c.collection_date,
      amountPaid:     c.amount_paid.toString(),
      paymentMethod:  (c.payment_method as 'CASH' | 'GPAY' | 'PENDING') ?? 'CASH',
      isPending:      c.is_pending,
      notes:          c.notes ?? '',
    });
  }

  function saveEdit() {
    if (!edit) return;
    const amount = parseFloat(edit.amountPaid);
    if (!Number.isFinite(amount) || amount < 0) {
      showToast('Invalid amount', false);
      return;
    }
    startTransition(async () => {
      const res = await editCollectionAction({
        collectionId:   edit.collectionId,
        collectionDate: edit.collectionDate,
        amountPaid:     amount,
        paymentMethod:  edit.paymentMethod,
        isPending:      edit.isPending,
        notes:          edit.notes.trim() || null,
      });
      if (res.success) {
        showToast('Collection updated', true);
        setEdit(null);
        router.refresh();
      } else {
        showToast(res.error ?? 'Update failed', false);
      }
    });
  }

  function handleDelete(c: CollectionRow) {
    const message = `Delete this collection?\n\nBorrower: ${c.borrower?.name ?? '—'}\nAmount: ${inr(c.amount_paid)}\nMethod: ${c.payment_method}\n\nThe loan balance will be restored. This cannot be undone.`;
    if (!confirm(message)) return;

    setDeletingId(c.id);
    startTransition(async () => {
      const res = await deleteCollectionAction(c.id);
      setDeletingId(null);
      if (res.success) {
        showToast('Collection deleted, balance restored', true);
        router.refresh();
      } else {
        showToast(res.error ?? 'Delete failed', false);
      }
    });
  }

  return (
    <>
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-sm text-xs font-bold uppercase tracking-widest shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-destructive text-white'}`}>
          {toast.msg}
        </div>
      )}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
          <h3 className="font-bold text-xs uppercase tracking-widest text-primary">
            All Collections ({collections.length})
          </h3>
          <p className="text-[10px] text-muted-foreground italic">Click ✏️ to edit · 🗑️ to delete</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-5 py-3 border-b border-border">Borrower</th>
                <th className="px-5 py-3 border-b border-border">Route</th>
                <th className="px-5 py-3 border-b border-border">Date</th>
                <th className="px-5 py-3 border-b border-border text-right">Amount</th>
                <th className="px-5 py-3 border-b border-border">Method</th>
                <th className="px-5 py-3 border-b border-border">Notes</th>
                <th className="px-5 py-3 border-b border-border text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {collections.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">
                    No individual collections recorded.
                  </td>
                </tr>
              ) : collections.map(c => {
                const isEditing = edit?.collectionId === c.id;
                const isBeingDeleted = deletingId === c.id;
                return (
                  <tr key={c.id} className={`${c.is_pending ? 'opacity-60' : 'hover:bg-muted/20 transition-colors'} ${isBeingDeleted ? 'opacity-40' : ''}`}>
                    <td className="px-5 py-3 text-sm">
                      {c.borrower ? (
                        <Link href={`/borrowers/${c.borrower.id}`} className="text-primary hover:underline font-semibold">
                          {c.borrower.name}
                        </Link>
                      ) : '—'}
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {c.loan ? (
                        <Link href={`/loans/${c.loan.id}`} className="font-mono text-muted-foreground hover:text-primary">
                          #{c.loan.route_number ?? '?'}
                        </Link>
                      ) : '—'}
                    </td>
                    <td className="px-5 py-3 text-xs font-mono">
                      {isEditing ? (
                        <input
                          type="date"
                          value={edit!.collectionDate}
                          onChange={e => setEdit({ ...edit!, collectionDate: e.target.value })}
                          className="bg-muted border border-border px-1.5 py-0.5 text-xs rounded-sm text-primary"
                        />
                      ) : (
                        <span className="text-muted-foreground">{c.collection_date}</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-bold">
                      {isEditing ? (
                        <input
                          type="number"
                          value={edit!.amountPaid}
                          onChange={e => setEdit({ ...edit!, amountPaid: e.target.value })}
                          disabled={edit!.isPending}
                          className="bg-muted border border-border px-1.5 py-0.5 text-xs w-24 text-right rounded-sm text-primary disabled:opacity-50"
                          min="0"
                          step="1"
                        />
                      ) : c.is_pending ? (
                        <span className="text-[10px] text-amber-500 italic">PENDING</span>
                      ) : (
                        <span className="text-chart-3">{inr(Number(c.amount_paid))}</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {isEditing ? (
                        <select
                          value={edit!.isPending ? 'PENDING' : edit!.paymentMethod}
                          onChange={e => {
                            const v = e.target.value;
                            if (v === 'PENDING') {
                              setEdit({ ...edit!, isPending: true, paymentMethod: 'PENDING' });
                            } else {
                              setEdit({ ...edit!, isPending: false, paymentMethod: v as 'CASH' | 'GPAY' });
                            }
                          }}
                          className="bg-muted border border-border text-xs px-1.5 py-0.5 rounded-sm text-primary"
                        >
                          <option value="CASH">CASH</option>
                          <option value="GPAY">GPAY</option>
                          <option value="PENDING">PENDING</option>
                        </select>
                      ) : (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-sm ${
                          c.is_pending ? 'bg-amber-500/10 text-amber-500' :
                          c.payment_method === 'GPAY' ? 'bg-blue-500/10 text-blue-400' :
                          'bg-emerald-500/10 text-emerald-400'
                        }`}>
                          {c.is_pending ? 'PENDING' : c.payment_method}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground max-w-xs">
                      {isEditing ? (
                        <input
                          type="text"
                          value={edit!.notes}
                          onChange={e => setEdit({ ...edit!, notes: e.target.value })}
                          placeholder="Notes (optional)"
                          className="bg-muted border border-border px-1.5 py-0.5 text-xs w-full rounded-sm text-primary"
                          maxLength={500}
                        />
                      ) : (
                        <span className="truncate block" title={c.notes ?? ''}>{c.notes ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {isEditing ? (
                          <>
                            <button
                              onClick={saveEdit}
                              disabled={pending}
                              className="p-1.5 text-emerald-500 hover:bg-emerald-500/10 rounded-sm disabled:opacity-50"
                              title="Save"
                            >
                              {pending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                            </button>
                            <button
                              onClick={() => setEdit(null)}
                              disabled={pending}
                              className="p-1.5 text-destructive hover:bg-destructive/10 rounded-sm"
                              title="Cancel"
                            >
                              <X size={13} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => startEdit(c)}
                              disabled={pending || edit !== null}
                              className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-sm disabled:opacity-50"
                              title="Edit collection"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => handleDelete(c)}
                              disabled={pending || edit !== null}
                              className="p-1.5 text-muted-foreground hover:text-red-400 hover:bg-red-500/10 rounded-sm disabled:opacity-50"
                              title="Delete collection (restores balance)"
                            >
                              {isBeingDeleted ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
