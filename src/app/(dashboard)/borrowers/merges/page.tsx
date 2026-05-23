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

import { getMergeHistoryAction } from '@/lib/merge-history-actions';
import MergesClient from './merges-client';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{
    kind?:   string;
    showAll?: string;
    from?:   string;
    to?:     string;
  }>;
}

export default async function MergeHistoryPage({ searchParams }: Props) {
  const params = await searchParams;

  const kind: 'LOAN' | 'BORROWER' | 'ALL' =
    params.kind === 'LOAN' || params.kind === 'BORROWER' ? params.kind : 'ALL';
  const showAll = params.showAll === '1';

  const res = await getMergeHistoryAction({
    kind,
    showAll,
    fromDate: params.from || undefined,
    toDate:   params.to || undefined,
  });

  return (
    <MergesClient
      initial={res.success && res.data ? res.data : { events: [], stats: { total30d: 0, loanMerges30d: 0, borrowerMerges30d: 0, totalAllTime: 0 } }}
      filter={{
        kind,
        showAll,
        from: params.from ?? '',
        to:   params.to ?? '',
      }}
      error={!res.success ? res.error : undefined}
    />
  );
}
