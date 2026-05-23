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

import { createClient }   from '@/db/supabase/server';
import { listUsersAction } from '@/lib/settings-actions';
import SettingsClient     from './settings-client';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // ── Fetch settings ───────────────────────────────────────────
  const { data: settingsRows } = await supabase
    .from('system_settings')
    .select('key, value');

  const settings: Record<string, string> = {};
  for (const row of settingsRows ?? []) {
    settings[row.key] = row.value;
  }

  // ── Fetch user profile ───────────────────────────────────────
  const { data: profile } = await supabase
    .from('users')
    .select('full_name, role')
    .eq('id', user?.id ?? '')
    .maybeSingle();

  const resolvedProfile = profile
    ? { fullName: profile.full_name, email: user?.email ?? '', role: profile.role }
    : { fullName: user?.email?.split('@')[0] ?? 'Admin', email: user?.email ?? '', role: 'finance_manager' };

  // ── Fetch agents ─────────────────────────────────────────────
  const { data: agents } = await supabase
    .from('agents')
    .select('id, name, alias, route_area, phone, is_active')
    .order('name');

  // ── Fetch users (for User Management tab) ───────────────────
  const usersRes = await listUsersAction();
  const users    = usersRes.success && usersRes.data ? usersRes.data : [];

  const isAdmin = resolvedProfile.role === 'admin';

  return (
    <SettingsClient
      initialSettings={settings}
      initialProfile={resolvedProfile}
      agents={agents ?? []}
      users={users}
      currentUserId={user?.id ?? ''}
      isAdmin={isAdmin}
    />
  );
}
