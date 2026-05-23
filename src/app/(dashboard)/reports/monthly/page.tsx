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

import { getMonthlySummaryAction } from '@/lib/analytics-actions';
import MonthlyReportsClient from './monthly-client';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{ month?: string }>;
}

function currentMonthISO(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default async function MonthlyReportsPage({ searchParams }: Props) {
  const { month } = await searchParams;
  const selectedMonth = month && /^\d{4}-\d{2}$/.test(month) ? month : currentMonthISO();

  const res = await getMonthlySummaryAction(selectedMonth);
  const summary = res.success && res.data ? res.data : null;

  return (
    <MonthlyReportsClient
      selectedMonth={selectedMonth}
      summary={summary}
      error={!res.success ? res.error : undefined}
    />
  );
}
