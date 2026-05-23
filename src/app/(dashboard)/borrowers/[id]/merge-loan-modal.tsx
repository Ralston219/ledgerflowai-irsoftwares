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


import { useState, useTransition } from "react";
import { GitMerge, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import { mergeLoanAction } from "@/lib/actions";
import type { DbLoan } from "@/types";
import { useRouter } from "next/navigation";

interface Props {
  sourceLoan:  DbLoan;
  targetLoans: DbLoan[];
}

export default function MergeLoanModal({ sourceLoan, targetLoans }: Props) {
  const [open, setOpen]             = useState(false);
  const [targetId, setTargetId]     = useState(targetLoans[0]?.id ?? "");
  const [topUp, setTopUp]           = useState("0");
  const [remarks, setRemarks]       = useState("");
  const [result, setResult]         = useState<{ success: boolean; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleMerge() {
    const topUpAmount = parseFloat(topUp.replace(/,/g, "")) || 0;
    startTransition(async () => {
      const res = await mergeLoanAction({
        sourceLoanId: sourceLoan.id,
        targetLoanId: targetId,
        topUpAmount,
        remarks,
      });
      if (res.success && res.data) {
        setResult({
          success: true,
          message: `Merged! New balance: ₹${res.data.newBalance.toLocaleString("en-IN")}`,
        });
        setTimeout(() => { setOpen(false); router.refresh(); }, 2000);
      } else {
        setResult({ success: false, message: res.error ?? "Merge failed" });
      }
    });
  }

  const selectedTarget = targetLoans.find(l => l.id === targetId);
  const topUpNum       = parseFloat(topUp.replace(/,/g, "")) || 0;
  const previewBalance = (selectedTarget?.current_balance ?? 0) + sourceLoan.current_balance + topUpNum;

  return (
    <>
      <button
        onClick={() => { setOpen(true); setResult(null); }}
        className="w-full flex items-center justify-center gap-2 px-4 py-2 border border-blue-500/30 text-blue-400 hover:bg-blue-500/10 text-[11px] font-bold uppercase tracking-widest rounded-sm transition-colors"
      >
        <GitMerge size={13} /> Merge This Loan
      </button>

      {open && (
        <div className="fixed inset-0 z-200 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !isPending && setOpen(false)} />

          {/* Modal */}
          <div className="relative z-10 bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="h-1 w-full bg-linear-to-r from-blue-600 via-primary to-chart-3" />

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
                  <GitMerge size={16} className="text-blue-400" />
                </div>
                <div>
                  <h2 className="font-bold text-foreground">Merge Loan</h2>
                  <p className="text-[11px] text-muted-foreground">Route #{sourceLoan.route_number} will be closed</p>
                </div>
              </div>
              <button onClick={() => !isPending && setOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <X size={18} />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">
              {/* Source loan info */}
              <div className="bg-muted/40 rounded-lg p-4 border border-border">
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2">Source Loan (will be CLOSED)</p>
                <div className="flex justify-between items-center">
                  <div>
                    <p className="font-bold text-foreground">Route #{sourceLoan.route_number}</p>
                    <p className="text-xs text-muted-foreground">{sourceLoan.frequency_tag}</p>
                  </div>
                  <p className="text-lg font-black text-destructive font-mono">₹{sourceLoan.current_balance?.toLocaleString("en-IN")}</p>
                </div>
              </div>

              {/* Target loan selector */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">
                  Merge Into (Target Loan)
                </label>
                <select
                  value={targetId}
                  onChange={e => setTargetId(e.target.value)}
                  disabled={isPending}
                  className="w-full bg-background border border-border rounded-lg px-4 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-secondary/50"
                >
                  {targetLoans.map(l => (
                    <option key={l.id} value={l.id}>
                      Route #{l.route_number} — Balance: ₹{l.current_balance?.toLocaleString("en-IN")}
                    </option>
                  ))}
                </select>
              </div>

              {/* Top-up amount */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">
                  Top-Up Amount (Optional New Disbursement)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={topUp}
                    onChange={e => setTopUp(e.target.value)}
                    disabled={isPending}
                    placeholder="0"
                    className="w-full pl-7 pr-4 py-2.5 bg-background border border-border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-secondary/50"
                  />
                </div>
              </div>

              {/* Preview */}
              <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-4">
                <p className="text-[10px] uppercase tracking-widest text-blue-400 mb-3">Merge Preview</p>
                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Source Balance (Route #{sourceLoan.route_number})</span>
                    <span>₹{sourceLoan.current_balance?.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Target Balance (Route #{selectedTarget?.route_number})</span>
                    <span>₹{selectedTarget?.current_balance?.toLocaleString("en-IN")}</span>
                  </div>
                  {topUpNum > 0 && (
                    <div className="flex justify-between text-chart-3">
                      <span>Top-Up Amount</span>
                      <span>+ ₹{topUpNum.toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-foreground border-t border-blue-500/20 pt-2">
                    <span>New Target Balance</span>
                    <span className="text-destructive">₹{previewBalance.toLocaleString("en-IN")}</span>
                  </div>
                </div>
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">Remarks (Optional)</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={e => setRemarks(e.target.value)}
                  disabled={isPending}
                  placeholder="Reason for merge..."
                  className="w-full bg-background border border-border rounded-lg px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-secondary/50"
                />
              </div>

              {/* Warning */}
              <div className="flex items-start gap-2 bg-amber-500/5 border border-amber-500/20 rounded-lg p-3">
                <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-300">
                  This action is <strong>irreversible</strong>. Route #{sourceLoan.route_number} will be marked MERGED_CLOSED and freed for a new borrower.
                </p>
              </div>

              {/* Result */}
              {result && (
                <div className={`flex items-center gap-2 rounded-lg p-3 border ${result.success ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" : "bg-destructive/10 border-destructive/30 text-destructive"}`}>
                  {result.success ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  <p className="text-sm font-medium">{result.message}</p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border bg-muted/20">
              <button
                onClick={() => setOpen(false)}
                disabled={isPending}
                className="px-5 py-2.5 border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase tracking-widest rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleMerge}
                disabled={isPending || !targetId}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-muted disabled:text-muted-foreground text-white text-xs font-bold uppercase tracking-widest rounded-lg transition-colors flex items-center gap-2"
              >
                <GitMerge size={14} />
                {isPending ? "Merging…" : "Confirm Merge"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
