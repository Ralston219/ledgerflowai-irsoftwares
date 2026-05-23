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

import { Sidebar }    from '@/components/layout/sidebar';
import { Topbar }     from '@/components/layout/topbar';
import { createClient } from '@/db/supabase/server';
import { cache }      from 'react';

// React's `cache` deduplicates calls within a single request render.
// Since auth + profile + alerts are needed by the layout AND can be reused
// by inner components (via re-call), wrapping the fetch in cache() prevents
// duplicate roundtrips and shaves ~80-150ms off cold renders.
const getLayoutData = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [profileRes, alertsRes] = await Promise.all([
    user
      ? supabase.from('users').select('full_name').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from('pending_alerts').select('id', { count: 'exact', head: true }).eq('is_resolved', false),
  ]);

  return {
    userName:    profileRes.data?.full_name ?? undefined,
    userEmail:   user?.email ?? undefined,
    alertsCount: alertsRes.count ?? 0,
  };
});

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { userName, userEmail, alertsCount } = await getLayoutData();

  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      <Sidebar userName={userName} userEmail={userEmail} alertsCount={alertsCount} />
      <Topbar />

      <main className="ml-[260px] pt-[64px] p-6 min-h-screen">
        <div className="max-w-[1440px] mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
