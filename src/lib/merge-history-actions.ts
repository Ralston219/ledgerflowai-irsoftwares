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
// LedgerFlow — Merge History Server Actions
// src/lib/merge-history-actions.ts
//
// Reads from audit_logs and joins to current loan/borrower state
// to render the merge history page. Supports both loan-level
// (MERGE_LOAN) and borrower-level (MERGE_BORROWERS) events.
// ============================================================

import { z } from 'zod';
import { createClient } from '@/db/supabase/server';
import { friendlyDbError, friendlyError } from './error-utils';
import type { ActionResult } from '@/types';

export type MergeEventKind = 'LOAN' | 'BORROWER';

export interface MergeHistoryEvent {
  id:               string;
  kind:             MergeEventKind;
  createdAt:        string;
  performedById:    string | null;
  performedByName:  string | null;

  // Source
  sourceId:         string;          // loan_id OR borrower_id
  sourceName:       string;          // borrower name OR loan label
  sourceRoute:      number | null;
  sourceBalance:    number;

  // Target
  targetId:         string | null;
  targetName:       string | null;
  targetRoute:      number | null;
  targetBalance:    number;
  targetBorrowerId: string | null;   // for navigation links

  // Common
  topUp:            number;
  newBalance:       number | null;
  notes:            string;

  // Borrower-merge-only counts
  loansReassigned:        number;
  collectionsReassigned:  number;
  aliasesReassigned:      number;
}

export interface MergeHistoryStats {
  total30d:      number;
  loanMerges30d: number;
  borrowerMerges30d: number;
  totalAllTime:  number;
}

const FilterSchema = z.object({
  kind:      z.enum(['LOAN', 'BORROWER', 'ALL']).optional().default('ALL'),
  showAll:   z.boolean().optional().default(false),     // false = last 30 days
  fromDate:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit:     z.number().int().min(1).max(500).optional().default(200),
});

export async function getMergeHistoryAction(
  rawFilter: z.input<typeof FilterSchema> = {},
): Promise<ActionResult<{ events: MergeHistoryEvent[]; stats: MergeHistoryStats }>> {
  const parse = FilterSchema.safeParse(rawFilter);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const f = parse.data;

  try {
    const supabase = await createClient();

    // Build base audit_logs query
    let query = supabase
      .from('audit_logs')
      .select('id, action, created_at, user_id, old_data, new_data, record_id')
      .in('action', ['MERGE_LOAN', 'MERGE_BORROWERS'])
      .order('created_at', { ascending: false })
      .limit(f.limit);

    if (f.kind === 'LOAN')      query = query.eq('action', 'MERGE_LOAN');
    if (f.kind === 'BORROWER')  query = query.eq('action', 'MERGE_BORROWERS');

    if (f.fromDate) query = query.gte('created_at', f.fromDate);
    if (f.toDate)   query = query.lte('created_at', f.toDate + 'T23:59:59');
    if (!f.showAll && !f.fromDate && !f.toDate) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      query = query.gte('created_at', cutoff.toISOString());
    }

    const { data: logs, error: logsErr } = await query;
    if (logsErr) return { success: false, error: friendlyDbError(logsErr.message, 'Failed to load merge history.') };

    // Collect all user / loan / borrower ids referenced so we can hydrate them in 3 parallel queries
    const userIds:     Set<string> = new Set();
    const loanIds:     Set<string> = new Set();
    const borrowerIds: Set<string> = new Set();
    for (const r of logs ?? []) {
      if (r.user_id) userIds.add(r.user_id);
      const old = (r.old_data ?? {}) as Record<string, unknown>;
      const newD = (r.new_data ?? {}) as Record<string, unknown>;

      if (r.action === 'MERGE_LOAN') {
        if (typeof old.source_loan_id === 'string') loanIds.add(old.source_loan_id);
        if (typeof old.target_loan_id === 'string') loanIds.add(old.target_loan_id);
      } else if (r.action === 'MERGE_BORROWERS') {
        if (typeof old.source_borrower_id === 'string') borrowerIds.add(old.source_borrower_id);
        if (typeof old.target_borrower_id === 'string') borrowerIds.add(old.target_borrower_id);
        if (typeof old.source_loan_id === 'string') loanIds.add(old.source_loan_id);
        if (typeof old.target_loan_id === 'string') loanIds.add(old.target_loan_id);
      }
      void newD; // referenced below
    }

    const [usersRes, loansRes, borrowersRes] = await Promise.all([
      userIds.size > 0
        ? supabase.from('users').select('id, full_name').in('id', [...userIds])
        : Promise.resolve({ data: [] as Array<{ id: string; full_name: string }> }),
      loanIds.size > 0
        ? supabase.from('loans').select('id, route_number, status, borrower_id').in('id', [...loanIds])
        : Promise.resolve({ data: [] as Array<{ id: string; route_number: number | null; status: string; borrower_id: string }> }),
      borrowerIds.size > 0
        ? supabase.from('borrowers').select('id, name, is_active').in('id', [...borrowerIds])
        : Promise.resolve({ data: [] as Array<{ id: string; name: string; is_active: boolean }> }),
    ]);

    const userById     = new Map((usersRes.data ?? []).map(u => [u.id, u.full_name]));
    const loanById     = new Map((loansRes.data ?? []).map(l => [l.id, l]));
    const borrowerById = new Map((borrowersRes.data ?? []).map(b => [b.id, b]));

    // Borrower names for loans, derived via the loans table
    const borrowerIdsFromLoans = new Set<string>();
    for (const l of loansRes.data ?? []) borrowerIdsFromLoans.add(l.borrower_id);
    const missingBorrowerIds = [...borrowerIdsFromLoans].filter(id => !borrowerById.has(id));
    if (missingBorrowerIds.length > 0) {
      const { data: extraBorrowers } = await supabase
        .from('borrowers')
        .select('id, name, is_active')
        .in('id', missingBorrowerIds);
      for (const b of extraBorrowers ?? []) borrowerById.set(b.id, b);
    }

    const events: MergeHistoryEvent[] = [];

    for (const r of logs ?? []) {
      const old = (r.old_data ?? {}) as Record<string, unknown>;
      const nw  = (r.new_data ?? {}) as Record<string, unknown>;

      if (r.action === 'MERGE_LOAN') {
        const sourceLoan = typeof old.source_loan_id === 'string' ? loanById.get(old.source_loan_id) : undefined;
        const targetLoan = typeof old.target_loan_id === 'string' ? loanById.get(old.target_loan_id) : undefined;
        const sourceBorrower = sourceLoan ? borrowerById.get(sourceLoan.borrower_id) : undefined;
        const targetBorrower = targetLoan ? borrowerById.get(targetLoan.borrower_id) : undefined;

        // Prefer the snapshotted route numbers from the audit payload
        // (migration 005), fall back to current loan state for older
        // events that don't have the snapshot.
        const snapshottedSourceRoute = typeof old.source_route_number === 'number' ? old.source_route_number : null;
        const snapshottedTargetRoute = typeof old.target_route_number === 'number' ? old.target_route_number : null;

        events.push({
          id:               r.id,
          kind:             'LOAN',
          createdAt:        r.created_at,
          performedById:    r.user_id,
          performedByName:  r.user_id ? (userById.get(r.user_id) ?? null) : null,
          sourceId:         (old.source_loan_id as string) ?? '',
          sourceName:       sourceBorrower?.name ?? '—',
          sourceRoute:      snapshottedSourceRoute ?? sourceLoan?.route_number ?? null,
          sourceBalance:    Number(old.source_balance ?? 0),
          targetId:         (old.target_loan_id as string) ?? null,
          targetName:       targetBorrower?.name ?? null,
          targetRoute:      snapshottedTargetRoute ?? targetLoan?.route_number ?? null,
          targetBalance:    Number(old.target_balance ?? 0),
          targetBorrowerId: targetLoan?.borrower_id ?? null,
          topUp:            Number(old.top_up_amount ?? 0),
          newBalance:       typeof nw.new_balance === 'number' ? nw.new_balance : null,
          notes:            typeof nw.note === 'string' ? nw.note : '',
          loansReassigned:        0,
          collectionsReassigned:  0,
          aliasesReassigned:      0,
        });
      } else if (r.action === 'MERGE_BORROWERS') {
        const sourceBorrowerId = typeof old.source_borrower_id === 'string' ? old.source_borrower_id : '';
        const targetBorrowerId = typeof old.target_borrower_id === 'string' ? old.target_borrower_id : '';
        const sourceBorrower   = borrowerById.get(sourceBorrowerId);
        const targetBorrower   = borrowerById.get(targetBorrowerId);
        const sourceLoan       = typeof old.source_loan_id === 'string' ? loanById.get(old.source_loan_id) : undefined;
        const targetLoan       = typeof old.target_loan_id === 'string' ? loanById.get(old.target_loan_id) : undefined;

        const snapshottedSourceRoute = typeof old.source_route_number === 'number' ? old.source_route_number : null;
        const snapshottedTargetRoute = typeof old.target_route_number === 'number' ? old.target_route_number : null;

        events.push({
          id:               r.id,
          kind:             'BORROWER',
          createdAt:        r.created_at,
          performedById:    r.user_id,
          performedByName:  r.user_id ? (userById.get(r.user_id) ?? null) : null,
          sourceId:         sourceBorrowerId,
          sourceName:       sourceBorrower?.name ?? (typeof old.source_name === 'string' ? old.source_name : '—'),
          sourceRoute:      snapshottedSourceRoute ?? sourceLoan?.route_number ?? null,
          sourceBalance:    Number(old.source_balance ?? 0),
          targetId:         targetBorrowerId || null,
          targetName:       targetBorrower?.name ?? (typeof old.target_name === 'string' ? old.target_name : null),
          targetRoute:      snapshottedTargetRoute ?? targetLoan?.route_number ?? null,
          targetBalance:    Number(old.target_balance_before ?? 0),
          targetBorrowerId: targetBorrowerId || null,
          topUp:            Number(old.top_up_amount ?? 0),
          newBalance:       typeof nw.new_target_balance === 'number' ? nw.new_target_balance : null,
          notes:            typeof nw.note === 'string' ? nw.note : '',
          loansReassigned:        Number(nw.loans_reassigned ?? 0),
          collectionsReassigned:  Number(nw.collections_reassigned ?? 0),
          aliasesReassigned:      Number(nw.aliases_reassigned ?? 0),
        });
      }
    }

    // Stats — separate, count-only query for the last 30 days
    const cutoff30 = new Date();
    cutoff30.setDate(cutoff30.getDate() - 30);
    const cutoffISO = cutoff30.toISOString();

    const [recentRes, allTimeRes] = await Promise.all([
      supabase
        .from('audit_logs')
        .select('action', { count: 'exact' })
        .in('action', ['MERGE_LOAN', 'MERGE_BORROWERS'])
        .gte('created_at', cutoffISO),
      supabase
        .from('audit_logs')
        .select('action', { count: 'exact', head: true })
        .in('action', ['MERGE_LOAN', 'MERGE_BORROWERS']),
    ]);

    let loan30 = 0, borrower30 = 0;
    for (const r of recentRes.data ?? []) {
      if (r.action === 'MERGE_LOAN') loan30++;
      else borrower30++;
    }
    const stats: MergeHistoryStats = {
      total30d:          (recentRes.count ?? 0),
      loanMerges30d:     loan30,
      borrowerMerges30d: borrower30,
      totalAllTime:      (allTimeRes.count ?? 0),
    };

    return { success: true, data: { events, stats } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to load merge history.') };
  }
}
