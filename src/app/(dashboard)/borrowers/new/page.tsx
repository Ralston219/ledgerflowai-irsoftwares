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

import { createClient }         from '@/db/supabase/server';
import { getLoanDefaultsAction } from '@/lib/settings-actions';
import AddBorrowerClient        from './add-borrower-client';

export const dynamic = 'force-dynamic';

export default async function NewBorrowerPage() {
  const supabase = await createClient();

  const [agentsRes, defaultsRes] = await Promise.all([
    supabase
      .from('agents')
      .select('id, name, alias, route_area')
      .eq('is_active', true)
      .order('name'),
    getLoanDefaultsAction(),
  ]);

  const defaults = defaultsRes.success && defaultsRes.data
    ? defaultsRes.data
    : { interestRate: 20, tenureDays: 100, minLoan: 0, maxLoan: 0 };

  return <AddBorrowerClient agents={agentsRes.data ?? []} defaults={defaults} />;
}
