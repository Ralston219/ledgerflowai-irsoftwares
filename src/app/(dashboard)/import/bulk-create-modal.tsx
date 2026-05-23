"use client";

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


import { useState, useEffect, useTransition } from "react";
import {
  X, UserPlus, Loader2, AlertTriangle, CheckCircle2, Edit2, Trash2,
} from "lucide-react";
import { checkDuplicateBorrowersAction } from "@/lib/actions";

export interface BulkCreateRow {
  lineNumber:  number;
  name:        string;
  routeNumber: number | null;
  amount:      number;  // parsed collection amount — used as default principal
  rawLine:     string;
}

interface Props {
  rows:       BulkCreateRow[];
  onConfirm:  (rows: BulkCreateRow[]) => void;
  onCancel:   () => void;
  isCreating: boolean;
}

export function BulkCreatePreviewModal({ rows: initialRows, onConfirm, onCancel, isCreating }: Props) {
  const [editableRows, setEditableRows] = useState<BulkCreateRow[]>(initialRows);
  const [duplicates, setDuplicates] = useState<Record<string, { id: string; name: string; agentName: string }[]>>({});
  const [isChecking, startCheck] = useTransition();
  const [selectAll, setSelectAll] = useState(true);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());

  // Run duplicate check on mount
  useEffect(() => {
    startCheck(async () => {
      const names = initialRows.map(r => r.name);
      const res = await checkDuplicateBorrowersAction(names);
      if (res.success && res.data) {
        setDuplicates(res.data);
      }
    });
  }, [initialRows]);

  function updateRow(lineNumber: number, field: keyof BulkCreateRow, value: string | number | null) {
    setEditableRows(prev => prev.map(r =>
      r.lineNumber === lineNumber ? { ...r, [field]: value } : r
    ));
  }

  function toggleExclude(lineNumber: number) {
    setExcluded(prev => {
      const next = new Set(prev);
      if (next.has(lineNumber)) next.delete(lineNumber);
      else next.add(lineNumber);
      return next;
    });
  }

  function toggleAll() {
    if (selectAll) {
      setExcluded(new Set(editableRows.map(r => r.lineNumber)));
    } else {
      setExcluded(new Set());
    }
    setSelectAll(!selectAll);
  }

  const activeRows = editableRows.filter(r => !excluded.has(r.lineNumber));
  const totalPrincipal = activeRows.reduce((sum, r) => sum + r.amount, 0);
  const duplicateCount = activeRows.filter(r => duplicates[r.name]?.length).length;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-lg shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center">
              <UserPlus size={18} className="text-blue-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Bulk Create Borrowers — Preview</h2>
              <p className="text-[11px] text-muted-foreground">
                Review and edit before creating. Principal defaults to ₹0 — edit from the borrower page later.
              </p>
            </div>
          </div>
          <button onClick={onCancel} className="p-2 text-muted-foreground hover:text-foreground rounded-lg transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Duplicate warning */}
        {isChecking && (
          <div className="px-6 py-2 bg-amber-500/5 border-b border-amber-500/20 flex items-center gap-2">
            <Loader2 size={12} className="animate-spin text-amber-400" />
            <span className="text-[11px] text-amber-300">Checking for duplicate names...</span>
          </div>
        )}
        {!isChecking && duplicateCount > 0 && (
          <div className="px-6 py-2 bg-amber-500/5 border-b border-amber-500/20 flex items-center gap-2">
            <AlertTriangle size={12} className="text-amber-400" />
            <span className="text-[11px] text-amber-300">
              {duplicateCount} name{duplicateCount > 1 ? 's' : ''} may already exist in the system (marked with ⚠️). Review before proceeding.
            </span>
          </div>
        )}

        {/* Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold sticky top-0 z-10">
              <tr>
                <th className="px-3 py-2.5 border-b border-border w-8">
                  <input
                    type="checkbox"
                    checked={selectAll && excluded.size === 0}
                    onChange={toggleAll}
                    className="rounded border-border"
                  />
                </th>
                <th className="px-3 py-2.5 border-b border-border w-10">#</th>
                <th className="px-3 py-2.5 border-b border-border">Name</th>
                <th className="px-3 py-2.5 border-b border-border w-20">Route</th>
                <th className="px-3 py-2.5 border-b border-border w-32 text-right">Principal (₹)</th>
                <th className="px-3 py-2.5 border-b border-border w-40">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {editableRows.map(row => {
                const isExcluded = excluded.has(row.lineNumber);
                const dupes = duplicates[row.name] ?? [];
                const hasDupe = dupes.length > 0;

                return (
                  <tr
                    key={row.lineNumber}
                    className={`transition-colors ${isExcluded ? 'opacity-40 bg-muted/20' : hasDupe ? 'bg-amber-500/5' : 'hover:bg-muted/20'}`}
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={!isExcluded}
                        onChange={() => toggleExclude(row.lineNumber)}
                        className="rounded border-border"
                      />
                    </td>
                    <td className="px-3 py-2 text-[10px] text-muted-foreground font-mono">{row.lineNumber}</td>
                    <td className="px-3 py-2">
                      <input
                        value={row.name}
                        onChange={e => updateRow(row.lineNumber, 'name', e.target.value)}
                        disabled={isExcluded}
                        className="w-full bg-transparent border-b border-border/50 focus:border-primary text-xs font-semibold px-1 py-0.5 focus:outline-none disabled:opacity-50"
                      />
                      {hasDupe && !isExcluded && (
                        <p className="text-[9px] text-amber-400 mt-0.5 flex items-center gap-1">
                          <AlertTriangle size={9} />
                          Similar: {dupes.map(d => `${d.name} (${d.agentName})`).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        value={row.routeNumber ?? ''}
                        onChange={e => updateRow(row.lineNumber, 'routeNumber', e.target.value ? parseInt(e.target.value) : null)}
                        disabled={isExcluded}
                        className="w-full bg-transparent border-b border-border/50 focus:border-primary text-xs font-mono px-1 py-0.5 focus:outline-none disabled:opacity-50"
                        placeholder="—"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        value={row.amount}
                        onChange={e => updateRow(row.lineNumber, 'amount', parseFloat(e.target.value) || 0)}
                        disabled={isExcluded}
                        className="w-full bg-transparent border-b border-border/50 focus:border-primary text-xs font-mono font-bold text-right px-1 py-0.5 focus:outline-none disabled:opacity-50"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {isExcluded ? (
                        <span className="text-[10px] text-muted-foreground italic">Excluded</span>
                      ) : hasDupe ? (
                        <span className="text-[10px] text-amber-400 font-bold flex items-center gap-1">
                          <AlertTriangle size={10} /> Possible duplicate
                        </span>
                      ) : (
                        <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 size={10} /> Ready
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border bg-muted/30 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-6 text-xs">
            <span className="text-muted-foreground">
              <strong className="text-foreground font-mono">{activeRows.length}</strong> of {editableRows.length} will be created
            </span>
            <span className="text-muted-foreground">
              Total Principal: <strong className="text-emerald-400 font-mono">₹{totalPrincipal.toLocaleString('en-IN')}</strong>
            </span>
            {duplicateCount > 0 && (
              <span className="text-amber-400">
                ⚠️ {duplicateCount} possible duplicate{duplicateCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onCancel}
              disabled={isCreating}
              className="px-4 py-2 text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-foreground border border-border rounded-sm transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={() => onConfirm(activeRows)}
              disabled={isCreating || activeRows.length === 0}
              className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
            >
              {isCreating ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
              {isCreating ? 'Creating...' : `Create ${activeRows.length} Borrowers`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
