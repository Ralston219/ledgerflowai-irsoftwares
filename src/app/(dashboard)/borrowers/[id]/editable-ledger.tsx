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
import {
  Edit2, Save, X, Trash2, Plus, Download, Loader2,
  CheckCircle2, AlertTriangle, Banknote, Calendar,
} from 'lucide-react';
import {
  editLoanAction,
  editCollectionAction,
  addManualCollectionAction,
  deleteCollectionAction,
} from '@/lib/borrower-actions';

// ── Types ────────────────────────────────────────────────────────
interface LoanData {
  id: string;
  route_number: number | null;
  frequency_tag: string;
  principal_amount: number;
  total_payable: number;
  daily_installment: number;
  opening_balance: number;
  current_balance: number;
  status: string;
  start_date: string;
  end_date: string | null;
  closed_date: string | null;
  remarks: string | null;
}

interface CollectionData {
  id: string;
  collection_date: string;
  amount_paid: number;
  payment_method: 'CASH' | 'GPAY' | 'PENDING';
  is_pending: boolean;
  notes: string | null;
  loan_id: string;
  loan_route: number | null;
  agent_name: string | null;
}

interface BorrowerInfo {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  agent_name: string | null;
}

interface Props {
  borrower:    BorrowerInfo;
  loans:       LoanData[];
  collections: CollectionData[];
}

const inputCls = "bg-background border border-border text-foreground text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:ring-1 focus:ring-primary/50 focus:border-primary w-full font-mono";
const labelCls = "text-[9px] font-bold uppercase tracking-widest text-muted-foreground";

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export default function EditableLedger({ borrower, loans, collections }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [toast, setToast]  = useState<{ msg: string; ok: boolean } | null>(null);

  // ── Loan editing state ─────────────────────────────────────
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const [loanDraft, setLoanDraft]         = useState<LoanData | null>(null);

  // ── Collection editing state ───────────────────────────────
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [colDraft, setColDraft]         = useState<CollectionData | null>(null);

  // ── Add manual collection state ────────────────────────────
  const [showAddCol, setShowAddCol]     = useState(false);
  const [newColLoan, setNewColLoan]     = useState(loans[0]?.id ?? '');
  const [newColDate, setNewColDate]     = useState(new Date().toISOString().split('T')[0]);
  const [newColAmt, setNewColAmt]       = useState('');
  const [newColMethod, setNewColMethod] = useState<'CASH' | 'GPAY'>('CASH');
  const [newColPending, setNewColPending] = useState(false);
  const [newColNotes, setNewColNotes]   = useState('');

  function flash(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  // ── Loan edit handlers ─────────────────────────────────────
  function startEditLoan(loan: LoanData) {
    setEditingLoanId(loan.id);
    setLoanDraft({ ...loan });
  }
  function cancelEditLoan() { setEditingLoanId(null); setLoanDraft(null); }
  function saveLoan() {
    if (!loanDraft) return;
    start(async () => {
      const res = await editLoanAction({
        loanId:           loanDraft.id,
        routeNumber:      loanDraft.route_number,
        frequencyTag:     (loanDraft.frequency_tag || 'DAILY').toUpperCase() as 'DAILY' | 'SAT' | 'WK' | 'MONTHLY',
        principalAmount:  loanDraft.principal_amount,
        totalPayable:     loanDraft.total_payable,
        dailyInstallment: loanDraft.daily_installment,
        openingBalance:   loanDraft.opening_balance,
        currentBalance:   loanDraft.current_balance,
        status:           loanDraft.status as 'ACTIVE' | 'CLOSED' | 'MERGED_CLOSED' | 'DEFAULTED',
        startDate:        loanDraft.start_date,
        endDate:          loanDraft.end_date,
        remarks:          loanDraft.remarks,
      });
      if (res.success) {
        flash('Loan updated.', true);
        cancelEditLoan();
        router.refresh();
      } else {
        flash(res.error ?? 'Failed to save.', false);
      }
    });
  }

  // ── Collection edit handlers ───────────────────────────────
  function startEditCol(col: CollectionData) {
    setEditingColId(col.id);
    setColDraft({ ...col });
  }
  function cancelEditCol() { setEditingColId(null); setColDraft(null); }
  function saveCol() {
    if (!colDraft) return;
    start(async () => {
      const res = await editCollectionAction({
        collectionId:   colDraft.id,
        collectionDate: colDraft.collection_date,
        amountPaid:     colDraft.amount_paid,
        paymentMethod:  colDraft.payment_method,
        isPending:      colDraft.is_pending,
        notes:          colDraft.notes,
      });
      if (res.success) {
        flash('Collection updated.', true);
        cancelEditCol();
        router.refresh();
      } else {
        flash(res.error ?? 'Failed to save.', false);
      }
    });
  }
  function deleteCol(id: string) {
    if (!confirm('Delete this collection entry? The amount will be refunded to the loan balance.')) return;
    start(async () => {
      const res = await deleteCollectionAction(id);
      if (res.success) {
        flash('Collection deleted.', true);
        router.refresh();
      } else {
        flash(res.error ?? 'Failed to delete.', false);
      }
    });
  }

  // ── Add manual collection ──────────────────────────────────
  function submitNewCol() {
    if (!newColLoan) { flash('Select a loan.', false); return; }
    start(async () => {
      const res = await addManualCollectionAction({
        loanId:         newColLoan,
        collectionDate: newColDate,
        amountPaid:     parseFloat(newColAmt) || 0,
        paymentMethod:  newColPending ? 'PENDING' : newColMethod,
        isPending:      newColPending,
        notes:          newColNotes.trim() || null,
      });
      if (res.success) {
        flash('Collection added.', true);
        setShowAddCol(false);
        setNewColAmt(''); setNewColNotes('');
        router.refresh();
      } else {
        flash(res.error ?? 'Failed to add.', false);
      }
    });
  }

  // ── Excel export ───────────────────────────────────────────
  async function downloadExcel() {
    const { downloadStyledExcel } = await import('@/lib/excel-helpers');

    const activeLoans = loans.filter(l => l.status === 'ACTIVE');
    const outstanding = activeLoans.reduce((s, l) => s + l.current_balance, 0);

    const loanRows = loans.map(l => ({
      route:       l.route_number ?? '—',
      status:      l.status,
      principal:   Number(l.principal_amount ?? 0),
      payable:     Number(l.total_payable ?? 0),
      daily:       Number(l.daily_installment ?? 0),
      opening:     Number(l.opening_balance ?? 0),
      current:     Number(l.current_balance ?? 0),
      startDate:   l.start_date ?? '',
      endDate:     l.end_date ?? '—',
      remarks:     l.remarks ?? '',
    }));

    const collectionRows = collections.map(c => ({
      date:     c.collection_date,
      route:    c.loan_route ?? '—',
      agent:    c.agent_name ?? '—',
      amount:   Number(c.amount_paid ?? 0),
      method:   c.payment_method,
      pending:  c.is_pending ? 'Yes' : 'No',
      notes:    c.notes ?? '',
    }));

    await downloadStyledExcel({
      filename: `${borrower.name.replace(/\s+/g, '_')}_ledger_${new Date().toISOString().split('T')[0]}.xlsx`,
      title: `LedgerFlow — ${borrower.name}`,
      subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
      summaryData: [
        ['Borrower', borrower.name],
        ['Phone', borrower.phone ?? '—'],
        ['Address', borrower.address ?? '—'],
        ['Agent', borrower.agent_name ?? '—'],
        ['Active Loans', activeLoans.length],
        ['Total Outstanding', outstanding],
      ],
      sheets: [
        {
          name: 'Loans',
          columns: [
            { key: 'route',     label: 'Route #',     width: 9 },
            { key: 'status',    label: 'Status',      width: 14 },
            { key: 'principal', label: 'Principal',   width: 13, format: 'currency' },
            { key: 'payable',   label: 'Total Payable', width: 14, format: 'currency' },
            { key: 'daily',     label: 'Daily EMI',   width: 11, format: 'currency' },
            { key: 'opening',   label: 'Opening Bal', width: 13, format: 'currency' },
            { key: 'current',   label: 'Current Bal', width: 13, format: 'currency' },
            { key: 'startDate', label: 'Start Date',  width: 12 },
            { key: 'endDate',   label: 'End Date',    width: 12 },
            { key: 'remarks',   label: 'Remarks',     width: 32 },
          ],
          rows: loanRows,
        },
        {
          name: 'Collections',
          columns: [
            { key: 'date',    label: 'Date',    width: 12 },
            { key: 'route',   label: 'Route #', width: 9 },
            { key: 'agent',   label: 'Agent',   width: 16 },
            { key: 'amount',  label: 'Amount',  width: 13, format: 'currency' },
            { key: 'method',  label: 'Method',  width: 10 },
            { key: 'pending', label: 'Pending', width: 9 },
            { key: 'notes',   label: 'Notes',   width: 32 },
          ],
          rows: collectionRows,
        },
      ],
    });
  }

  // ════════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════════
  return (
    <div className="space-y-6">
      {/* Action bar */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={downloadExcel}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          <Download size={14} /> Download Excel
        </button>
        <button
          onClick={() => setShowAddCol(v => !v)}
          className="flex items-center gap-2 px-4 py-2 border border-border text-muted-foreground hover:text-primary hover:border-primary text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          <Plus size={14} /> Add Manual Collection
        </button>
      </div>

      {/* Add manual collection form */}
      {showAddCol && (
        <div className="bg-card border border-border rounded-none p-5 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-widest text-primary flex items-center gap-2">
            <Plus size={12} /> New Manual Collection
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className={labelCls}>Loan</label>
              <select className={inputCls} value={newColLoan} onChange={e => setNewColLoan(e.target.value)}>
                {loans.filter(l => l.status === 'ACTIVE').map(l => (
                  <option key={l.id} value={l.id}>#{l.route_number ?? '?'} (Bal: {inr(l.current_balance)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input type="date" className={inputCls} value={newColDate} onChange={e => setNewColDate(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Amount (₹)</label>
              <input type="number" className={inputCls} value={newColAmt} onChange={e => setNewColAmt(e.target.value)} placeholder="0" min="0" />
            </div>
            <div>
              <label className={labelCls}>Method</label>
              <select className={inputCls} value={newColMethod} onChange={e => setNewColMethod(e.target.value as 'CASH' | 'GPAY')}>
                <option value="CASH">Cash</option>
                <option value="GPAY">GPay</option>
              </select>
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={newColPending} onChange={e => setNewColPending(e.target.checked)} />
                <span className="text-muted-foreground">Pending</span>
              </label>
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Notes</label>
              <input className={inputCls} value={newColNotes} onChange={e => setNewColNotes(e.target.value)} placeholder="Optional" />
            </div>
            <div className="flex items-end gap-2">
              <button onClick={submitNewCol} disabled={isPending}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-50">
                {isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Save
              </button>
              <button onClick={() => setShowAddCol(false)} className="px-3 py-1.5 border border-border text-muted-foreground text-[10px] font-bold uppercase rounded-sm">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Editable Loans ─────────────────────────────────── */}
      <div>
        <h2 className="text-sm font-bold uppercase tracking-widest text-primary mb-3 flex items-center gap-2">
          <Banknote size={14} /> Loans (click ✏️ to edit)
        </h2>
        <div className="bg-card border border-border rounded-none overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted/50 text-[9px] uppercase tracking-widest text-muted-foreground font-bold">
                <tr>
                  {['Route', 'Status', 'Principal', 'Total Payable', 'Daily EMI', 'Opening', 'Current Bal', 'Start', 'End', 'Remarks', ''].map(h => (
                    <th key={h} className="px-3 py-2.5 border-b border-border whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loans.map(loan => {
                  const isEditing = editingLoanId === loan.id;
                  const d = isEditing ? loanDraft! : loan;
                  return (
                    <tr key={loan.id} className={isEditing ? 'bg-primary/5' : 'hover:bg-muted/20 transition-colors'}>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-16'} value={d.route_number ?? ''} onChange={e => setLoanDraft({ ...d, route_number: e.target.value ? parseInt(e.target.value) : null })} />
                        ) : (
                          <span className="font-mono font-bold">#{loan.route_number ?? '—'}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <select className={inputCls + ' w-24'} value={d.status} onChange={e => setLoanDraft({ ...d, status: e.target.value })}>
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="CLOSED">CLOSED</option>
                            <option value="DEFAULTED">DEFAULTED</option>
                          </select>
                        ) : (
                          <span className="text-[9px] font-bold uppercase">{loan.status}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-20'} value={d.principal_amount} onChange={e => setLoanDraft({ ...d, principal_amount: parseFloat(e.target.value) || 0 })} />
                        ) : (
                          <span className="font-mono">{inr(loan.principal_amount)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-20'} value={d.total_payable} onChange={e => setLoanDraft({ ...d, total_payable: parseFloat(e.target.value) || 0 })} />
                        ) : (
                          <span className="font-mono">{inr(loan.total_payable)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-16'} value={d.daily_installment} onChange={e => setLoanDraft({ ...d, daily_installment: parseFloat(e.target.value) || 0 })} />
                        ) : (
                          <span className="font-mono">{inr(loan.daily_installment)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-20'} value={d.opening_balance} onChange={e => setLoanDraft({ ...d, opening_balance: parseFloat(e.target.value) || 0 })} />
                        ) : (
                          <span className="font-mono">{inr(loan.opening_balance)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-20'} value={d.current_balance} onChange={e => setLoanDraft({ ...d, current_balance: parseFloat(e.target.value) || 0 })} />
                        ) : (
                          <span className="font-mono font-bold text-destructive">{inr(loan.current_balance)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="date" className={inputCls + ' w-28'} value={d.start_date} onChange={e => setLoanDraft({ ...d, start_date: e.target.value })} />
                        ) : (
                          <span className="font-mono">{loan.start_date}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="date" className={inputCls + ' w-28'} value={d.end_date ?? ''} onChange={e => setLoanDraft({ ...d, end_date: e.target.value || null })} />
                        ) : (
                          <span className="font-mono">{loan.end_date ?? '—'}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 max-w-[120px]">
                        {isEditing ? (
                          <input className={inputCls} value={d.remarks ?? ''} onChange={e => setLoanDraft({ ...d, remarks: e.target.value || null })} />
                        ) : (
                          <span className="text-muted-foreground truncate block" title={loan.remarks ?? ''}>{loan.remarks ?? '—'}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <div className="flex gap-1">
                            <button onClick={saveLoan} disabled={isPending} className="p-1 text-emerald-500 hover:text-emerald-400" title="Save">
                              {isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                            </button>
                            <button onClick={cancelEditLoan} className="p-1 text-muted-foreground hover:text-destructive" title="Cancel">
                              <X size={13} />
                            </button>
                          </div>
                        ) : (
                          <button onClick={() => startEditLoan(loan)} className="p-1 text-muted-foreground hover:text-primary" title="Edit loan">
                            <Edit2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── Editable Collections ───────────────────────────── */}
      <div>
        <h2 className="text-sm font-bold uppercase tracking-widest text-primary mb-3 flex items-center gap-2">
          <Calendar size={14} /> Collections (click ✏️ to edit)
        </h2>
        <div className="bg-card border border-border rounded-none overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted/50 text-[9px] uppercase tracking-widest text-muted-foreground font-bold">
                <tr>
                  {['Date', 'Route', 'Agent', 'Amount', 'Method', 'Pending', 'Notes', ''].map(h => (
                    <th key={h} className="px-3 py-2.5 border-b border-border whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {collections.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground text-sm">
                      No collections in the last 30 days.
                    </td>
                  </tr>
                ) : collections.map(col => {
                  const isEditing = editingColId === col.id;
                  const d = isEditing ? colDraft! : col;
                  return (
                    <tr key={col.id} className={isEditing ? 'bg-primary/5' : 'hover:bg-muted/20 transition-colors'}>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="date" className={inputCls + ' w-28'} value={d.collection_date} onChange={e => setColDraft({ ...d, collection_date: e.target.value })} />
                        ) : (
                          <span className="font-mono">{col.collection_date}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {col.loan_route ? (
                          <Link href={`/loans/${col.loan_id}`} className="font-mono text-muted-foreground hover:text-primary">#{col.loan_route}</Link>
                        ) : '—'}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{col.agent_name ?? '—'}</td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="number" className={inputCls + ' w-20'} value={d.amount_paid} onChange={e => setColDraft({ ...d, amount_paid: parseFloat(e.target.value) || 0 })} min="0" />
                        ) : (
                          <span className="font-mono font-bold text-chart-3">{col.is_pending ? '—' : inr(col.amount_paid)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <select className={inputCls + ' w-20'} value={d.payment_method} onChange={e => setColDraft({ ...d, payment_method: e.target.value as 'CASH' | 'GPAY' | 'PENDING' })}>
                            <option value="CASH">CASH</option>
                            <option value="GPAY">GPAY</option>
                            <option value="PENDING">PENDING</option>
                          </select>
                        ) : (
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-sm ${
                            col.payment_method === 'GPAY' ? 'bg-blue-500/10 text-blue-400' :
                            col.is_pending ? 'bg-amber-500/10 text-amber-500' :
                            'bg-emerald-500/10 text-emerald-400'
                          }`}>{col.is_pending ? 'PENDING' : col.payment_method}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input type="checkbox" checked={d.is_pending} onChange={e => setColDraft({ ...d, is_pending: e.target.checked, payment_method: e.target.checked ? 'PENDING' : 'CASH' })} />
                        ) : (
                          col.is_pending ? <span className="text-amber-500 text-[9px] font-bold">YES</span> : ''
                        )}
                      </td>
                      <td className="px-3 py-2 max-w-[120px]">
                        {isEditing ? (
                          <input className={inputCls} value={d.notes ?? ''} onChange={e => setColDraft({ ...d, notes: e.target.value || null })} />
                        ) : (
                          <span className="text-muted-foreground truncate block" title={col.notes ?? ''}>{col.notes ?? '—'}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <div className="flex gap-1">
                            <button onClick={saveCol} disabled={isPending} className="p-1 text-emerald-500 hover:text-emerald-400" title="Save">
                              {isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                            </button>
                            <button onClick={cancelEditCol} className="p-1 text-muted-foreground hover:text-destructive" title="Cancel">
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <button onClick={() => startEditCol(col)} className="p-1 text-muted-foreground hover:text-primary" title="Edit">
                              <Edit2 size={12} />
                            </button>
                            <button onClick={() => deleteCol(col.id)} disabled={isPending} className="p-1 text-muted-foreground hover:text-destructive" title="Delete">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border text-sm font-medium max-w-sm
          ${toast.ok ? 'bg-emerald-950 border-emerald-500/40 text-emerald-300' : 'bg-red-950 border-red-500/40 text-red-300'}`}>
          {toast.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          {toast.msg}
        </div>
      )}
    </div>
  );
}
