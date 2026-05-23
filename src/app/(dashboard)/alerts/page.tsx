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
import AlertsClient    from './alerts-client';

export const dynamic = 'force-dynamic';

export default async function AlertsPage() {
  const supabase = await createClient();

  const { data: alerts, error } = await supabase
    .from('pending_alerts')
    .select(`
      id, type, severity, message, is_resolved,
      resolved_at, created_at,
      loan_id, borrower_id, agent_id,
      loan:loans(id, route_number, current_balance, status),
      borrower:borrowers(id, name),
      agent:agents(id, name, alias)
    `)
    .order('is_resolved',  { ascending: true })
    .order('created_at',   { ascending: false })
    .limit(500);

  if (error) {
    return (
      <div className="p-6 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
        Database error: {error.message}
      </div>
    );
  }

  const { data: agents } = await supabase
    .from('agents')
    .select('id, name, alias')
    .eq('is_active', true)
    .order('name');

  return <AlertsClient alerts={alerts ?? []} agents={agents ?? []} />;
}
