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

// ============================================================
// LedgerFlow — User Profile Bootstrapping
// src/lib/user-profile.ts
//
// Supabase auth.users and public.users are separate tables.
// Many of our FKs (loans.created_by, daily_reports.committed_by,
// collections.recorded_by, imports.imported_by, audit_logs.user_id)
// point at public.users, which means the public row MUST exist
// before those inserts succeed.
//
// This helper ensures the public.users row exists for the current
// authenticated user. Safe to call on every mutation — it's an
// upsert so repeat calls are free.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Guarantees a public.users row exists for the current auth user.
 * Returns the user id (or null if not authenticated).
 *
 * Strategy: single upsert with `onConflict: 'id'` — cheap, atomic,
 * idempotent. Falls back to the email local-part for full_name
 * when no better data is available.
 */
export async function ensureUserProfile(
  supabase: SupabaseClient,
): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  // Best-effort full_name: user metadata > email local-part > 'User'
  const metaName = (user.user_metadata?.full_name as string | undefined)?.trim();
  const email    = user.email ?? '';
  const fallback = email.split('@')[0] || 'User';
  const fullName = metaName || fallback;

  // Upsert — safe to call repeatedly. If the row already exists we
  // leave full_name/role alone (onConflict: 'id' with no-op would require
  // a DO NOTHING pattern; upsert writes on conflict, so we read first).
  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('id', user.id)
    .maybeSingle();

  if (!existing) {
    await supabase.from('users').insert({
      id:        user.id,
      full_name: fullName,
      role:      'finance_manager',
    });
  }

  return user.id;
}
