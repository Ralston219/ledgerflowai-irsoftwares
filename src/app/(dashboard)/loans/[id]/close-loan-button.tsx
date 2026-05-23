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
import { XCircle, Loader2 } from 'lucide-react';
import { closeLoanAction } from '@/lib/borrower-actions';

interface Props {
  loanId:     string;
  borrowerId: string;
}

export default function CloseLoanButton({ loanId, borrowerId }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [error, setError]  = useState<string | null>(null);

  function handleClose() {
    const ok = confirm(
      'Close this loan?\n\nThis sets the balance to 0 and marks the loan as CLOSED. ' +
      'It cannot be un-closed from the UI.',
    );
    if (!ok) return;
    const remarks = prompt('Closure remarks (optional):') ?? 'Manually closed';
    setError(null);
    start(async () => {
      const res = await closeLoanAction(loanId, remarks);
      if (!res.success) {
        setError(res.error ?? 'Failed to close loan.');
        return;
      }
      router.push(`/borrowers/${borrowerId}`);
      router.refresh();
    });
  }

  return (
    <>
      <button
        onClick={handleClose}
        disabled={isPending}
        className="flex items-center gap-2 px-4 py-2 bg-destructive/10 border border-destructive/30 text-destructive hover:bg-destructive hover:text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors disabled:opacity-60"
      >
        {isPending ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
        {isPending ? 'Closing…' : 'Close Loan'}
      </button>
      {error && (
        <span className="text-xs text-destructive flex items-center">{error}</span>
      )}
    </>
  );
}
