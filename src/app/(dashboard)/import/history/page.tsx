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

import { createClient } from '@/db/supabase/server';
import HistoryClient from './history-client';

export const dynamic = 'force-dynamic';

export default async function ImportHistoryPage() {
  const supabase = await createClient();

  const { data: imports, error } = await supabase
    .from('imports')
    .select(`
      id, agent_id, report_date, status, total_rows, matched_rows, total_amount,
      created_at, updated_at,
      agent:agents(id, name, alias)
    `)
    .order('updated_at', { ascending: false })
    .limit(200);

  if (error) {
    return (
      <div className="p-6 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
        Database error: {error.message}
      </div>
    );
  }

  // Normalize the agent join (Supabase returns array for single FK joins sometimes)
  const list = (imports ?? []).map(imp => ({
    ...imp,
    agent: Array.isArray(imp.agent) ? imp.agent[0] ?? null : imp.agent ?? null,
  }));

  return <HistoryClient imports={list} />;
}
