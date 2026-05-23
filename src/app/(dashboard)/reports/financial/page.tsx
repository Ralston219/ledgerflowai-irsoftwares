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

import { createClient }               from '@/db/supabase/server';
import { getFinancialReportDataAction } from '@/lib/financial-report-actions';
import FinancialReportClient          from './financial-client';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{
    agent?:   string;
    status?:  string;
    closed?:  string;
    from?:    string;
    to?:      string;
  }>;
}

export default async function FinancialReportPage({ searchParams }: Props) {
  const params = await searchParams;
  const supabase = await createClient();

  const [reportRes, agentsRes] = await Promise.all([
    getFinancialReportDataAction({
      agentId:       params.agent || undefined,
      status:        (params.status as 'ACTIVE' | 'CLOSED' | 'MERGED_CLOSED' | 'DEFAULTED') || undefined,
      includeClosed: params.closed === '1',
      fromDate:      params.from || undefined,
      toDate:        params.to || undefined,
    }),
    supabase.from('agents').select('id, name, alias').eq('is_active', true).order('name'),
  ]);

  const reportData = reportRes.success && reportRes.data ? reportRes.data : { kpi: null, rows: [] };
  const agents     = agentsRes.data ?? [];

  return (
    <FinancialReportClient
      initialRows={reportData.rows}
      initialKpi={reportData.kpi}
      agents={agents}
      filter={{
        agent:  params.agent ?? '',
        status: params.status ?? '',
        closed: params.closed === '1' ? '1' : '',
        from:   params.from ?? '',
        to:     params.to ?? '',
      }}
      error={!reportRes.success ? reportRes.error : undefined}
    />
  );
}
