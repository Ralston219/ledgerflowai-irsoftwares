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
// LedgerFlow — Error Utilities
// src/lib/error-utils.ts
//
// Maps raw database/Supabase errors to user-friendly messages.
// Prevents leaking internal schema details (table names,
// constraint names, column names) to the client.
// ============================================================

/**
 * Converts a raw Supabase/Postgres error message into a
 * user-friendly string. Falls back to a generic message
 * if the error doesn't match any known pattern.
 *
 * When debugging, set `DEBUG_DB_ERRORS=1` in the environment
 * to log the raw error text server-side before mapping.
 */
export function friendlyDbError(raw: string | undefined | null, fallback?: string): string {
  if (!raw) return fallback ?? 'An unexpected error occurred. Please try again.';

  // Log the raw error server-side so ops can diagnose issues without
  // exposing internal schema details to the client.
  if (typeof process !== 'undefined' && process.env?.DEBUG_DB_ERRORS) {
    console.warn('[friendlyDbError] raw:', raw);
  }

  const lower = raw.toLowerCase();

  // Unique constraint violations
  if (lower.includes('duplicate key') || lower.includes('unique constraint') || lower.includes('already exists')) {
    if (lower.includes('alias'))        return 'This alias is already in use by another borrower.';
    if (lower.includes('route_number')) return 'This route number is already assigned to an active loan for this agent.';
    if (lower.includes('agent_date'))   return 'A report for this agent on this date already exists.';
    if (lower.includes('email'))        return 'This email address is already registered.';
    return 'A record with these details already exists.';
  }

  // Foreign key violations.
  // Postgres errors look like: "insert or update on table X violates foreign
  // key constraint Y_Z_fkey". The constraint name encodes the referenced
  // table, so we also match constraint-name fragments like `_agent_id_fkey`.
  if (lower.includes('foreign key') || lower.includes('violates foreign key')) {
    // User-profile FK failures happen when auth user has no row in public.users.
    // Check these first since they're the most common cause on fresh sign-ins.
    if (lower.includes('committed_by') || lower.includes('recorded_by') ||
        lower.includes('created_by')   || lower.includes('imported_by') ||
        lower.includes('resolved_by')  || lower.includes('user_id')     ||
        (lower.includes('users_') && !lower.includes('daily_reports_users')))
      return 'Your user profile is missing. Please sign out, sign in again, and then retry.';

    if (lower.includes('agent_id')    || lower.includes('agents_')   || lower.includes('_agent_'))
      return 'The selected agent was not found or has been deactivated. Please refresh the page and try again.';
    if (lower.includes('borrower_id') || lower.includes('borrowers_') || lower.includes(' borrower ') || lower.includes('_borrower_'))
      return 'The selected borrower was not found. Please refresh the page and try again.';
    if (lower.includes('loan_id')     || lower.includes('loans_')    || lower.includes(' loan ')     || lower.includes('_loan_'))
      return 'The referenced loan was not found. It may have been closed or merged.';
    if (lower.includes('import_id')   || lower.includes('imports_'))
      return 'This import session is no longer available. Please re-parse the message.';
    if (lower.includes('report_id')   || lower.includes('daily_reports_'))
      return 'The referenced report was not found.';
    return 'A referenced record does not exist. Please refresh and try again.';
  }

  // Not-null violations
  if (lower.includes('not-null') || lower.includes('null value in column')) {
    return 'A required field is missing. Please fill in all required fields.';
  }

  // Check constraint violations
  if (lower.includes('check constraint') || lower.includes('violates check')) {
    return 'One of the values is outside the allowed range.';
  }

  // RPC / function errors (from commit_import, merge_loans)
  if (lower.includes('not found'))    return 'The record was not found. It may have been deleted.';
  if (lower.includes('not active'))   return 'This loan is no longer active.';
  if (lower.includes('already been committed')) return 'This import has already been committed.';

  // Connection / timeout
  if (lower.includes('timeout') || lower.includes('connection'))
    return 'Database connection issue. Please try again in a moment.';

  // Permission
  if (lower.includes('permission') || lower.includes('policy') || lower.includes('rls'))
    return 'You do not have permission to perform this action.';

  // Generic fallback — don't leak the raw message
  return fallback ?? 'Something went wrong. Please try again or contact support.';
}

/**
 * Wraps a caught error into a user-friendly string.
 * Handles both Error instances and unknown thrown values.
 */
export function friendlyError(err: unknown, fallback?: string): string {
  if (err instanceof Error) {
    return friendlyDbError(err.message, fallback);
  }
  return fallback ?? 'An unexpected error occurred.';
}
