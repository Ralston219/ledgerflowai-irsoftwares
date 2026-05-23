'use server';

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
// LedgerFlow — Settings Server Actions
// src/lib/settings-actions.ts
// ============================================================

import { revalidatePath } from 'next/cache';
import { z }             from 'zod';
import { createClient }  from '@/db/supabase/server';
import type { ActionResult } from '@/types';
import type { UserRow } from './settings-constants';

// ── Schemas ─────────────────────────────────────────────────────

const UpdateProfileSchema = z.object({
  fullName: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email:    z.string().email('Invalid email'),
});

const ChangePasswordSchema = z.object({
  newPassword:    z.string().min(8, 'Password must be at least 8 characters'),
  confirmPassword: z.string(),
}).refine(d => d.newPassword === d.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

const AddAgentSchema = z.object({
  name:      z.string().min(2).max(100),
  alias:     z.string().min(1).max(50),
  routeArea: z.string().max(100).optional(),
  phone:     z.string().max(20).optional(),
});

const UpdateAgentSchema = z.object({
  agentId:   z.string().uuid(),
  name:      z.string().min(2).max(100),
  alias:     z.string().min(1).max(50),
  routeArea: z.string().max(100).optional(),
  phone:     z.string().max(20).optional(),
  isActive:  z.boolean(),
});

const LoanParametersSchema = z.object({
  defaultInterestRate:   z.number().min(0).max(100),
  defaultTenureDays:     z.number().int().min(1).max(3650),
  lateFeePercentage:     z.number().min(0).max(100),
  gracePeriosDays:       z.number().int().min(0).max(30),
  maxLoanAmount:         z.number().min(0),
  minLoanAmount:         z.number().min(0),
});

export type SettingKey =
  | 'default_interest_rate'
  | 'default_tenure_days'
  | 'late_fee_pct'
  | 'grace_period_days'
  | 'max_loan_amount'
  | 'min_loan_amount'
  | 'alert_pending_days'
  | 'alert_large_balance'
  | 'session_timeout_minutes';

// ── Get all settings ────────────────────────────────────────────
export async function getSettingsAction(): Promise<
  ActionResult<{ settings: Record<string, string>; profile: { fullName: string; email: string; role: string } | null }>
> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: settings } = await supabase
      .from('system_settings')
      .select('key, value');

    const { data: profile } = await supabase
      .from('users')
      .select('full_name, role')
      .eq('id', user.id)
      .maybeSingle();

    const settingsMap: Record<string, string> = {};
    for (const row of settings ?? []) {
      settingsMap[row.key] = row.value;
    }

    return {
      success: true,
      data: {
        settings: settingsMap,
        profile: profile
          ? { fullName: profile.full_name, email: user.email ?? '', role: profile.role }
          : { fullName: user.email?.split('@')[0] ?? 'User', email: user.email ?? '', role: 'finance_manager' },
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Update Profile ───────────────────────────────────────────────
export async function updateProfileAction(
  rawInput: { fullName: string; email: string }
): Promise<ActionResult> {
  const parse = UpdateProfileSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    if (parse.data.email !== user.email) {
      const { error: authErr } = await supabase.auth.updateUser({ email: parse.data.email });
      if (authErr) return { success: false, error: authErr.message };
    }

    await supabase.from('users').upsert({
      id:        user.id,
      full_name: parse.data.fullName,
      role:      'finance_manager',
    }, { onConflict: 'id' });

    revalidatePath('/settings');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Change Password ──────────────────────────────────────────────
export async function changePasswordAction(
  rawInput: { newPassword: string; confirmPassword: string }
): Promise<ActionResult> {
  const parse = ChangePasswordSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: parse.data.newPassword });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Save Loan Parameters ─────────────────────────────────────────
export async function saveLoanParametersAction(
  rawInput: z.infer<typeof LoanParametersSchema>
): Promise<ActionResult> {
  const parse = LoanParametersSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    // BUG-07 FIX: server-side admin guard (UI hides these tabs, but actions are directly callable)
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') return { success: false, error: 'Admin access required' };

    const upserts: { key: string; value: string }[] = [
      { key: 'default_interest_rate', value: String(d.defaultInterestRate) },
      { key: 'default_tenure_days',   value: String(d.defaultTenureDays) },
      { key: 'late_fee_pct',          value: String(d.lateFeePercentage) },
      { key: 'grace_period_days',     value: String(d.gracePeriosDays) },
      { key: 'max_loan_amount',       value: String(d.maxLoanAmount) },
      { key: 'min_loan_amount',       value: String(d.minLoanAmount) },
    ];

    const { error } = await supabase
      .from('system_settings')
      .upsert(upserts, { onConflict: 'key' });

    if (error) return { success: false, error: error.message };

    revalidatePath('/settings');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Save Alert Thresholds ────────────────────────────────────────
const AlertThresholdsSchema = z.object({
  pendingDays:    z.number().int().min(1).max(365),
  largeBalance:   z.number().min(0),
  sessionTimeout: z.number().int().min(5).max(1440),
});

export async function saveAlertThresholdsAction(
  rawInput: z.infer<typeof AlertThresholdsSchema>
): Promise<ActionResult> {
  const parse = AlertThresholdsSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    // BUG-07 FIX: server-side admin guard
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') return { success: false, error: 'Admin access required' };

    const upserts = [
      { key: 'alert_pending_days',      value: String(d.pendingDays) },
      { key: 'alert_large_balance',     value: String(d.largeBalance) },
      { key: 'session_timeout_minutes', value: String(d.sessionTimeout) },
    ];
    const { error } = await supabase
      .from('system_settings')
      .upsert(upserts, { onConflict: 'key' });
    if (error) return { success: false, error: error.message };
    revalidatePath('/settings');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Add Agent ────────────────────────────────────────────────────
export async function addAgentAction(
  rawInput: z.infer<typeof AddAgentSchema>
): Promise<ActionResult<{ agentId: string }>> {
  const parse = AddAgentSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data, error } = await supabase
      .from('agents')
      .insert({
        name:       parse.data.name,
        alias:      parse.data.alias,
        route_area: parse.data.routeArea || null,
        phone:      parse.data.phone || null,
        created_by: user?.id ?? null,
      })
      .select('id')
      .single();

    if (error) return { success: false, error: error.message };

    revalidatePath('/settings');
    revalidatePath('/agents');
    return { success: true, data: { agentId: data.id } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Update Agent ─────────────────────────────────────────────────
export async function updateAgentAction(
  rawInput: z.infer<typeof UpdateAgentSchema>
): Promise<ActionResult> {
  const parse = UpdateAgentSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from('agents')
      .update({
        name:       d.name,
        alias:      d.alias,
        route_area: d.routeArea || null,
        phone:      d.phone || null,
        is_active:  d.isActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', d.agentId);

    if (error) return { success: false, error: error.message };

    revalidatePath('/settings');
    revalidatePath('/agents');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Export Data ──────────────────────────────────────────────────
export async function exportDataAction(): Promise<
  ActionResult<{ borrowers: number; loans: number; collections: number }>
> {
  try {
    const supabase = await createClient();

    const [b, l, c] = await Promise.all([
      supabase.from('borrowers').select('id', { count: 'exact', head: true }),
      supabase.from('loans').select('id', { count: 'exact', head: true }),
      supabase.from('collections').select('id', { count: 'exact', head: true }),
    ]);

    return {
      success: true,
      data: {
        borrowers:   b.count ?? 0,
        loans:       l.count ?? 0,
        collections: c.count ?? 0,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Get loan defaults for calculator (lightweight) ──────────────
export async function getLoanDefaultsAction(): Promise<
  ActionResult<{ interestRate: number; tenureDays: number; minLoan: number; maxLoan: number }>
> {
  try {
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from('system_settings')
      .select('key, value')
      .in('key', [
        'default_interest_rate',
        'default_tenure_days',
        'min_loan_amount',
        'max_loan_amount',
      ]);
    if (error) return { success: false, error: error.message };

    const map: Record<string, string> = {};
    for (const r of rows ?? []) map[r.key] = r.value;

    const num = (k: string, fallback: number) => {
      const raw = map[k];
      if (raw === undefined || raw === null || raw === '') return fallback;
      const n = Number(raw);
      return Number.isFinite(n) ? n : fallback;
    };

    return {
      success: true,
      data: {
        interestRate: num('default_interest_rate', 20),
        tenureDays:   num('default_tenure_days',   100),
        minLoan:      num('min_loan_amount',       0),
        maxLoan:      num('max_loan_amount',       0), // 0 = no cap
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// ── General Settings (business name, currency, timezone) ────
// ============================================================

const GeneralSettingsSchema = z.object({
  businessName:  z.string().min(1).max(100),
  currencySymbol: z.string().min(1).max(5),
  timezone:      z.string().min(1).max(64),
  dateFormat:    z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']),
});

export async function saveGeneralSettingsAction(
  rawInput: z.infer<typeof GeneralSettingsSchema>,
): Promise<ActionResult> {
  const parse = GeneralSettingsSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    // BUG-07 FIX: server-side admin guard
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') return { success: false, error: 'Admin access required' };

    const upserts = [
      { key: 'business_name',    value: d.businessName },
      { key: 'currency_symbol',  value: d.currencySymbol },
      { key: 'timezone',         value: d.timezone },
      { key: 'date_format',      value: d.dateFormat },
    ];
    const { error } = await supabase
      .from('system_settings')
      .upsert(upserts, { onConflict: 'key' });
    if (error) return { success: false, error: error.message };
    revalidatePath('/settings');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// ── AI Parser Settings ──────────────────────────────────────
// ============================================================

const AIParserSettingsSchema = z.object({
  parserMode:   z.enum(['auto', 'ai', 'regex']),
  aiModel:      z.string().min(2).max(200),
});

export async function saveAIParserSettingsAction(
  rawInput: z.infer<typeof AIParserSettingsSchema>,
): Promise<ActionResult> {
  const parse = AIParserSettingsSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    // BUG-07 FIX: server-side admin guard
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') return { success: false, error: 'Admin access required' };

    const upserts = [
      { key: 'parser_mode', value: d.parserMode },
      { key: 'ai_model',    value: d.aiModel },
    ];
    const { error } = await supabase
      .from('system_settings')
      .upsert(upserts, { onConflict: 'key' });
    if (error) return { success: false, error: error.message };
    revalidatePath('/settings');
    revalidatePath('/import');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

/**
 * Read parser-mode + model in a single query.
 * Used by the WhatsApp import action so the finance manager's choice is honored.
 */
export async function getParserConfigAction(): Promise<
  ActionResult<{ parserMode: 'auto' | 'ai' | 'regex'; aiModel: string }>
> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('system_settings')
      .select('key, value')
      .in('key', ['parser_mode', 'ai_model']);
    if (error) return { success: false, error: error.message };

    const map: Record<string, string> = {};
    for (const r of data ?? []) map[r.key] = r.value;

    const rawMode = (map.parser_mode ?? 'auto').toLowerCase();
    const parserMode: 'auto' | 'ai' | 'regex' =
      rawMode === 'ai' || rawMode === 'regex' ? rawMode : 'auto';

    return {
      success: true,
      data: {
        parserMode,
        aiModel: map.ai_model ?? 'google/gemini-2.0-flash-exp:free',
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// ── User Management ─────────────────────────────────────────
// ============================================================

export async function listUsersAction(): Promise<ActionResult<UserRow[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, role, is_active, created_at')
      .order('created_at', { ascending: true });

    if (error) return { success: false, error: error.message };

    const rows: UserRow[] = (data ?? []).map(u => ({
      id:        u.id,
      fullName:  u.full_name,
      role:      u.role,
      isActive:  u.is_active,
      createdAt: u.created_at,
    }));
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

const UpdateUserRoleSchema = z.object({
  userId:   z.string().uuid(),
  role:     z.enum(['admin', 'finance_manager', 'accountant']),
  isActive: z.boolean().optional(),
});

export async function updateUserRoleAction(
  rawInput: z.infer<typeof UpdateUserRoleSchema>,
): Promise<ActionResult> {
  const parse = UpdateUserRoleSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const patch: Record<string, unknown> = { role: d.role, updated_at: new Date().toISOString() };
    if (d.isActive !== undefined) patch.is_active = d.isActive;

    const { error } = await supabase
      .from('users')
      .update(patch)
      .eq('id', d.userId);

    if (error) return { success: false, error: error.message };
    revalidatePath('/settings');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

const InviteUserSchema = z.object({
  email:    z.string().email('Invalid email').max(254),
  fullName: z.string().min(2).max(100),
  role:     z.enum(['admin', 'finance_manager', 'accountant']).default('finance_manager'),
});

/**
 * Invite a user via Supabase magic-link OTP.
 *
 * Uses `signInWithOtp({ shouldCreateUser: true })` — works with the public
 * anon key (no service role needed) and emails a sign-in link. The `users`
 * profile row is created the first time the invitee signs in; we queue
 * `pending_invite` metadata here so the app can promote them to their
 * intended role on first login.
 *
 * NOTE: requires Supabase SMTP to be configured in the project settings.
 *       Returns a friendly error if email delivery fails.
 */
export async function inviteUserAction(
  rawInput: z.infer<typeof InviteUserSchema>,
): Promise<ActionResult<{ email: string }>> {
  const parse = InviteUserSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: d.email,
      options: {
        shouldCreateUser: true,
        data: {
          full_name:      d.fullName,
          pending_role:   d.role,
          invited_at:     new Date().toISOString(),
        },
      },
    });

    if (error) {
      // Most common cause in dev: SMTP not configured in Supabase.
      return { success: false, error: `Invite email failed: ${error.message}` };
    }

    revalidatePath('/settings');
    return { success: true, data: { email: d.email } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// ── Audit Log Viewer ────────────────────────────────────────
// ============================================================

export interface AuditLogRow {
  id:          string;
  userId:      string | null;
  userName:    string | null;
  action:      string;
  tableName:   string;
  recordId:    string;
  oldData:     Record<string, unknown> | null;
  newData:     Record<string, unknown> | null;
  createdAt:   string;
}

export interface AuditLogFilter {
  action?:    string;
  userId?:    string;
  tableName?: string;
  fromDate?:  string;  // yyyy-mm-dd
  toDate?:    string;  // yyyy-mm-dd
  limit?:     number;
}

export async function listAuditLogsAction(
  filter: AuditLogFilter = {},
): Promise<ActionResult<{ rows: AuditLogRow[]; actions: string[]; users: Array<{ id: string; name: string }> }>> {
  try {
    const supabase = await createClient();

    // Distinct action types and users for filter dropdowns (cheap — pulls most recent 500)
    const { data: metaRows } = await supabase
      .from('audit_logs')
      .select('action, user_id')
      .order('created_at', { ascending: false })
      .limit(500);

    const actionSet = new Set<string>();
    const userIdSet = new Set<string>();
    for (const r of metaRows ?? []) {
      if (r.action)  actionSet.add(r.action);
      if (r.user_id) userIdSet.add(r.user_id);
    }

    // Fetch display names for distinct users
    let userMap: Map<string, string> = new Map();
    if (userIdSet.size > 0) {
      const { data: usersData } = await supabase
        .from('users')
        .select('id, full_name')
        .in('id', [...userIdSet]);
      userMap = new Map((usersData ?? []).map(u => [u.id, u.full_name]));
    }

    // Main query
    let query = supabase
      .from('audit_logs')
      .select('id, user_id, action, table_name, record_id, old_data, new_data, created_at')
      .order('created_at', { ascending: false })
      .limit(Math.min(filter.limit ?? 200, 1000));

    if (filter.action)    query = query.eq('action',      filter.action);
    if (filter.tableName) query = query.eq('table_name',  filter.tableName);
    if (filter.userId)    query = query.eq('user_id',     filter.userId);
    if (filter.fromDate)  query = query.gte('created_at', filter.fromDate);
    if (filter.toDate)    query = query.lte('created_at', filter.toDate + 'T23:59:59');

    const { data, error } = await query;
    if (error) return { success: false, error: error.message };

    const rows: AuditLogRow[] = (data ?? []).map(r => ({
      id:         r.id,
      userId:     r.user_id,
      userName:   r.user_id ? (userMap.get(r.user_id) ?? null) : null,
      action:     r.action,
      tableName:  r.table_name,
      recordId:   r.record_id,
      oldData:    (r.old_data ?? null) as Record<string, unknown> | null,
      newData:    (r.new_data ?? null) as Record<string, unknown> | null,
      createdAt:  r.created_at,
    }));

    return {
      success: true,
      data: {
        rows,
        actions: [...actionSet].sort(),
        users:   [...userMap.entries()].map(([id, name]) => ({ id, name })),
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// ── Scheduled Export Settings ───────────────────────────────
// ============================================================

const ScheduledExportSchema = z.object({
  enabled:        z.boolean(),
  recipientEmail: z.string().email('Invalid email').max(254).or(z.literal('')),
  scheduleTime:   z.string().regex(/^\d{2}:\d{2}$/, 'Invalid time (HH:MM)'),
  includeDaily:   z.boolean().default(true),
  includeMonthly: z.boolean().default(true),
});

export async function saveScheduledExportSettingsAction(
  rawInput: z.infer<typeof ScheduledExportSchema>,
): Promise<ActionResult> {
  const parse = ScheduledExportSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  if (d.enabled && !d.recipientEmail) {
    return { success: false, error: 'Recipient email is required when scheduled exports are enabled.' };
  }

  try {
    const supabase = await createClient();
    const upserts = [
      { key: 'scheduled_export_enabled',   value: d.enabled ? '1' : '0' },
      { key: 'scheduled_export_email',     value: d.recipientEmail },
      { key: 'scheduled_export_time',      value: d.scheduleTime },
      { key: 'scheduled_export_daily',     value: d.includeDaily ? '1' : '0' },
      { key: 'scheduled_export_monthly',   value: d.includeMonthly ? '1' : '0' },
    ];
    const { error } = await supabase
      .from('system_settings')
      .upsert(upserts, { onConflict: 'key' });
    if (error) return { success: false, error: error.message };
    revalidatePath('/settings');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function getScheduledExportSettingsAction(): Promise<
  ActionResult<{
    enabled: boolean;
    recipientEmail: string;
    scheduleTime: string;
    includeDaily: boolean;
    includeMonthly: boolean;
    lastSentAt: string | null;
    lastStatus: string | null;
    lastError: string | null;
  }>
> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('system_settings')
      .select('key, value')
      .in('key', [
        'scheduled_export_enabled', 'scheduled_export_email',
        'scheduled_export_time', 'scheduled_export_daily', 'scheduled_export_monthly',
        'scheduled_export_last_sent_at', 'scheduled_export_last_status',
        'scheduled_export_last_error',
      ]);
    if (error) return { success: false, error: error.message };

    const map: Record<string, string> = {};
    for (const r of data ?? []) map[r.key] = r.value;

    return {
      success: true,
      data: {
        enabled:        map.scheduled_export_enabled === '1',
        recipientEmail: map.scheduled_export_email ?? '',
        scheduleTime:   map.scheduled_export_time ?? '07:00',
        includeDaily:   map.scheduled_export_daily !== '0',
        includeMonthly: map.scheduled_export_monthly !== '0',
        lastSentAt:     map.scheduled_export_last_sent_at ?? null,
        lastStatus:     map.scheduled_export_last_status  ?? null,
        lastError:      map.scheduled_export_last_error   ?? null,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// Trigger Scheduled Export Now (server-side test)
// Calls the cron route from the server so CRON_SECRET stays private.
// Optional `date` parameter to test with a specific report date
// (useful when yesterday has no data).
// ============================================================
export async function triggerScheduledExportAction(
  options?: { date?: string },
): Promise<ActionResult<{ message: string; emailId: string | null }>> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return { success: false, error: 'CRON_SECRET is not configured on the server. Add it to your environment variables before running a test.' };
  }

  // If no date specified, find the most recent date that has collections
  // so the test always has data to email.
  let testDate = options?.date;
  if (!testDate) {
    try {
      const supabase = await createClient();
      const { data } = await supabase
        .from('collections')
        .select('collection_date')
        .order('collection_date', { ascending: false })
        .limit(1);
      if (data && data.length > 0) {
        testDate = data[0].collection_date;
      }
    } catch { /* ignore — fall through to yesterday */ }
  }

  // Resolve the public site URL — works both on Vercel and locally.
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    'http://localhost:3000';

  const cronUrl = testDate
    ? `${siteUrl}/api/cron/daily-export?date=${testDate}`
    : `${siteUrl}/api/cron/daily-export`;

  try {
    const res = await fetch(cronUrl, {
      method:  'GET',
      headers: { Authorization: `Bearer ${cronSecret}` },
      cache:   'no-store',
    });
    const data = await res.json().catch(() => ({})) as Record<string, unknown>;

    if (!res.ok) {
      return { success: false, error: typeof data.error === 'string' ? data.error : `Cron returned ${res.status}` };
    }

    revalidatePath('/settings');
    return {
      success: true,
      data: {
        message: typeof data.message === 'string' ? data.message
                 : typeof data.success === 'boolean' && data.success ? 'Sent.' : 'Done.',
        emailId: typeof data.emailId === 'string' ? data.emailId : null,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Trigger failed.' };
  }
}
