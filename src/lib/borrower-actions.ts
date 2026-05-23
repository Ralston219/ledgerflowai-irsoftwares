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
// LedgerFlow — Borrower Server Actions
// src/lib/borrower-actions.ts
// ============================================================

import { revalidatePath } from 'next/cache';
import { z }             from 'zod';
import { createClient }  from '@/db/supabase/server';
import { calculateLoan } from './loan-calculator';
import { friendlyDbError, friendlyError } from './error-utils';
import type { ActionResult } from '@/types';

// ── Schemas ─────────────────────────────────────────────────────
const LoanInputSchema = z.object({
  principalAmount: z.number().positive('Principal must be positive'),
  routeNumber:     z.number().int().positive().nullable(),
  interestRate:    z.number().min(0).max(100),
  tenureDays:      z.number().int().positive(),
  startDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remarks:         z.string().nullable(),
});

const CreateBorrowerSchema = z.object({
  name:        z.string().min(2, 'Name must be at least 2 characters').max(200),
  phone:       z.string().max(30).nullable(),
  address:     z.string().max(500).nullable(),
  agentId:     z.string().uuid().nullable(),
  routeNumber: z.number().int().positive().nullable().optional(),
  loan:        LoanInputSchema.nullable(),
});

export type CreateBorrowerInput = z.infer<typeof CreateBorrowerSchema>;

// ── Create Borrower (+ optional first loan) ───────────────────
export async function createBorrowerAction(
  rawInput: CreateBorrowerInput
): Promise<ActionResult<{ borrowerId: string }>> {
  const parse = CreateBorrowerSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // 1. Insert borrower
    const { data: borrower, error: bErr } = await supabase
      .from('borrowers')
      .insert({
        name:       d.name,
        phone:      d.phone,
        address:    d.address,
        agent_id:   d.agentId,
        created_by: user.id,
      })
      .select('id')
      .single();

    if (bErr || !borrower) return { success: false, error: bErr?.message ?? 'Failed to create borrower' };

    // 2. Insert first loan if provided
    if (d.loan) {
      const l = d.loan;
      const agentId = d.agentId;
      if (!agentId) return { success: false, error: 'Agent is required to create a loan' };

      // Top-level routeNumber overrides the loan's routeNumber if set
      const finalRouteNumber = d.routeNumber ?? l.routeNumber;

      const calc = calculateLoan({
        principal:    l.principalAmount,
        tenureDays:   l.tenureDays,
        interestRate: l.interestRate,
        startDate:    l.startDate,
      });

      const { error: lErr } = await supabase
        .from('loans')
        .insert({
          borrower_id:        borrower.id,
          agent_id:           agentId,
          route_number:       finalRouteNumber,
          frequency_tag:     'DAILY',
          principal_amount:   calc.principal,
          total_payable:      calc.totalPayable,
          daily_installment:  calc.dailyInstallment,
          opening_balance:    calc.openingBalance,
          current_balance:    calc.openingBalance,
          status:             'ACTIVE',
          start_date:         calc.startDate,
          end_date:           calc.endDate,
          remarks:            l.remarks,
          created_by:         user.id,
        });

      if (lErr) return { success: false, error: `Borrower created but loan failed: ${lErr.message}` };
    } else if (d.routeNumber && d.agentId) {
      // No full loan provided, but route number given — create a placeholder loan
      const today = new Date().toISOString().split('T')[0];
      const { error: lErr } = await supabase
        .from('loans')
        .insert({
          borrower_id:        borrower.id,
          agent_id:           d.agentId,
          route_number:       d.routeNumber,
          frequency_tag:     'DAILY',
          principal_amount:   0,
          total_payable:      0,
          daily_installment:  0,
          opening_balance:    0,
          current_balance:    0,
          status:             'ACTIVE',
          start_date:         today,
          remarks:            'Placeholder — edit to set real loan amounts.',
          created_by:         user.id,
        });

      if (lErr) return { success: false, error: `Borrower created but placeholder loan failed: ${lErr.message}` };
    }

    revalidatePath('/borrowers');
    revalidatePath('/dashboard');
    return { success: true, data: { borrowerId: borrower.id } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Add Loan to existing borrower ────────────────────────────
const AddLoanSchema = z.object({
  borrowerId:      z.string().uuid(),
  agentId:         z.string().uuid(),
  principalAmount: z.number().positive(),
  routeNumber:     z.number().int().positive().nullable(),
  interestRate:    z.number().min(0).max(100),
  tenureDays:      z.number().int().positive(),
  startDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remarks:         z.string().nullable(),
});

export async function addLoanAction(
  rawInput: z.infer<typeof AddLoanSchema>
): Promise<ActionResult<{ loanId: string }>> {
  const parse = AddLoanSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const calc = calculateLoan({
      principal:    d.principalAmount,
      tenureDays:   d.tenureDays,
      interestRate: d.interestRate,
      startDate:    d.startDate,
    });

    const { data: loan, error: lErr } = await supabase
      .from('loans')
      .insert({
        borrower_id:       d.borrowerId,
        agent_id:          d.agentId,
        route_number:      d.routeNumber,
        frequency_tag:     'DAILY',
        principal_amount:  calc.principal,
        total_payable:     calc.totalPayable,
        daily_installment: calc.dailyInstallment,
        opening_balance:   calc.openingBalance,
        current_balance:   calc.openingBalance,
        status:            'ACTIVE',
        start_date:        calc.startDate,
        end_date:          calc.endDate,
        remarks:           d.remarks,
        created_by:        user.id,
      })
      .select('id')
      .single();

    if (lErr || !loan) return { success: false, error: lErr?.message ?? 'Failed to create loan' };

    revalidatePath(`/borrowers/${d.borrowerId}`);
    revalidatePath('/borrowers');
    revalidatePath('/dashboard');
    return { success: true, data: { loanId: loan.id } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Update Borrower details ──────────────────────────────────
const UpdateBorrowerSchema = z.object({
  borrowerId: z.string().uuid(),
  name:       z.string().min(2).max(200),
  phone:      z.string().max(30).nullable(),
  address:    z.string().max(500).nullable(),
  agentId:    z.string().uuid().nullable(),
});

export async function updateBorrowerAction(
  rawInput: z.infer<typeof UpdateBorrowerSchema>
): Promise<ActionResult> {
  const parse = UpdateBorrowerSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    // BUG-06 FIX: authenticate before mutating any borrower record
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { error } = await supabase
      .from('borrowers')
      .update({
        name:       d.name,
        phone:      d.phone,
        address:    d.address,
        agent_id:   d.agentId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', d.borrowerId);

    if (error) return { success: false, error: error.message };

    revalidatePath(`/borrowers/${d.borrowerId}`);
    revalidatePath('/borrowers');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ── Close a loan ─────────────────────────────────────────────
// BUG-01 FIX: guard on status=ACTIVE prevents double-close
// BUG-04 FIX: adds auth check, route_number=null, and audit log
export async function closeLoanAction(
  loanId: string,
  remarks?: string
): Promise<ActionResult> {
  const validated = z.object({
    loanId:  z.string().uuid('Invalid loan ID'),
    remarks: z.string().max(500).optional(),
  }).safeParse({ loanId, remarks });
  if (!validated.success) return { success: false, error: validated.error.issues[0].message };

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // BUG-01: .eq('status','ACTIVE') prevents closing an already-CLOSED/MERGED loan
    const { error } = await supabase
      .from('loans')
      .update({
        status:          'CLOSED',
        closed_date:     new Date().toISOString().split('T')[0],
        current_balance: 0,
        route_number:    null,  // BUG-04: free the route slot for reuse
        remarks:         validated.data.remarks ?? 'Manually closed',
        updated_at:      new Date().toISOString(),
      })
      .eq('id', validated.data.loanId)
      .eq('status', 'ACTIVE'); // BUG-01 FIX

    if (error) return { success: false, error: error.message };

    // BUG-04: write audit log (matches canonical actions.ts version)
    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'CLOSE_LOAN',
      table_name: 'loans',
      record_id:  validated.data.loanId,
      new_data:   { status: 'CLOSED', remarks: validated.data.remarks },
    });

    revalidatePath('/borrowers');
    revalidatePath('/dashboard');
    revalidatePath('/loans');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to close loan.' };
  }
}

// ============================================================
// ── Manual Edit: Loan fields ────────────────────────────────
// ============================================================

const EditLoanSchema = z.object({
  loanId:            z.string().uuid(),
  routeNumber:       z.number().int().min(1).max(9999).nullable(),
  frequencyTag:      z.string().transform(v => v.toUpperCase()).pipe(z.enum(['DAILY', 'SAT', 'WK', 'MONTHLY'])),
  principalAmount:   z.number().min(0),
  totalPayable:      z.number().min(0),
  dailyInstallment:  z.number().min(0),
  openingBalance:    z.number().min(0),
  currentBalance:    z.number().min(0),
  status:            z.enum(['ACTIVE', 'CLOSED', 'MERGED_CLOSED', 'DEFAULTED']),
  startDate:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate:           z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  remarks:           z.string().max(1000).nullable(),
});

/**
 * Manually edit a loan's financial fields. Used by the Borrower Detail
 * page when the finance manager needs to correct a loan outside the
 * normal WhatsApp import / merge flow. Snapshots the old values to
 * audit_logs so the change is traceable.
 */
export async function editLoanAction(
  rawInput: z.infer<typeof EditLoanSchema>,
): Promise<ActionResult> {
  const parse = EditLoanSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  // Sanity: current_balance can't exceed total_payable
  if (d.currentBalance > d.totalPayable) {
    return { success: false, error: 'Current balance cannot exceed total payable.' };
  }
  // End date sanity
  if (d.endDate && d.endDate < d.startDate) {
    return { success: false, error: 'End date cannot be before start date.' };
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Snapshot previous values for audit trail
    const { data: before } = await supabase
      .from('loans')
      .select('*')
      .eq('id', d.loanId)
      .maybeSingle();

    if (!before) {
      return { success: false, error: 'Loan not found.' };
    }

    const patch: Record<string, unknown> = {
      route_number:      d.routeNumber,
      frequency_tag:     d.frequencyTag,
      principal_amount:  d.principalAmount,
      total_payable:     d.totalPayable,
      daily_installment: d.dailyInstallment,
      opening_balance:   d.openingBalance,
      current_balance:   d.currentBalance,
      status:            d.status,
      start_date:        d.startDate,
      end_date:          d.endDate,
      remarks:           d.remarks,
      updated_at:        new Date().toISOString(),
    };
    // If status moved to CLOSED / MERGED_CLOSED / DEFAULTED, stamp closed_date
    // AND null the route_number so the slot is freed for reuse (matches closeLoanAction behavior).
    if (d.status !== 'ACTIVE' && before.status === 'ACTIVE') {
      if (!before.closed_date) patch.closed_date = new Date().toISOString().split('T')[0];
      patch.route_number = null;
    }

    // Route uniqueness: if loan stays ACTIVE and route_number is non-null,
    // make sure no other ACTIVE loan at this agent already uses it.
    if (d.status === 'ACTIVE' && d.routeNumber !== null) {
      const { data: clash } = await supabase
        .from('loans')
        .select('id')
        .eq('agent_id', before.agent_id)
        .eq('route_number', d.routeNumber)
        .eq('status', 'ACTIVE')
        .neq('id', d.loanId)
        .maybeSingle();
      if (clash) {
        return { success: false, error: `Route #${d.routeNumber} is already assigned to another active loan for this agent.` };
      }
    }

    const { error } = await supabase
      .from('loans')
      .update(patch)
      .eq('id', d.loanId);

    if (error) return { success: false, error: friendlyDbError(error.message, 'Failed to update loan.') };

    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'EDIT_LOAN',
      table_name: 'loans',
      record_id:  d.loanId,
      old_data:   {
        route_number:      before.route_number,
        principal_amount:  before.principal_amount,
        total_payable:     before.total_payable,
        daily_installment: before.daily_installment,
        opening_balance:   before.opening_balance,
        current_balance:   before.current_balance,
        status:            before.status,
        start_date:        before.start_date,
        end_date:          before.end_date,
        remarks:           before.remarks,
      },
      new_data:   {
        route_number:      d.routeNumber,
        principal_amount:  d.principalAmount,
        total_payable:     d.totalPayable,
        daily_installment: d.dailyInstallment,
        opening_balance:   d.openingBalance,
        current_balance:   d.currentBalance,
        status:            d.status,
        start_date:        d.startDate,
        end_date:          d.endDate,
        remarks:           d.remarks,
      },
    });

    if (before.borrower_id) revalidatePath(`/borrowers/${before.borrower_id}`);
    revalidatePath('/borrowers');
    revalidatePath('/loans');
    revalidatePath(`/loans/${d.loanId}`);
    revalidatePath('/dashboard');
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to update loan.') };
  }
}

// ============================================================
// ── Manual Edit: Collection entry ───────────────────────────
// ============================================================

const EditCollectionSchema = z.object({
  collectionId:    z.string().uuid(),
  collectionDate:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amountPaid:      z.number().min(0),
  paymentMethod:   z.enum(['CASH', 'GPAY', 'PENDING']),
  isPending:       z.boolean(),
  notes:           z.string().max(500).nullable(),
});

/**
 * Edit a single collection entry. Recomputes the parent loan's
 * current_balance by applying the delta between old and new amount
 * (so editing a past collection doesn't break the ledger).
 */
export async function editCollectionAction(
  rawInput: z.infer<typeof EditCollectionSchema>,
): Promise<ActionResult> {
  const parse = EditCollectionSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Load the collection and its loan so we can apply the balance delta
    const { data: before } = await supabase
      .from('collections')
      .select('id, loan_id, borrower_id, amount_paid, is_pending, payment_method, collection_date, notes')
      .eq('id', d.collectionId)
      .maybeSingle();

    if (!before) return { success: false, error: 'Collection entry not found.' };

    // Delta: (old effective amount) - (new effective amount). Positive = loan balance must go DOWN more;
    //        negative = loan balance must go UP. Pending rows contribute zero.
    const oldAmt = before.is_pending ? 0 : Number(before.amount_paid ?? 0);
    const newAmt = d.isPending        ? 0 : d.amountPaid;
    const delta  = oldAmt - newAmt;   // if new > old → delta < 0 → subtract more from balance

    // Fetch current loan balance to compute new
    const { data: loan } = await supabase
      .from('loans')
      .select('id, current_balance, total_payable')
      .eq('id', before.loan_id)
      .maybeSingle();
    if (!loan) return { success: false, error: 'Parent loan not found.' };

    const proposedBalance = Number(loan.current_balance ?? 0) + delta;
    // Clamp to [0, total_payable] so manual edits can't push the ledger negative
    const clamped = Math.max(0, Math.min(Number(loan.total_payable ?? 0), proposedBalance));

    // Update collection
    const { error: colErr } = await supabase
      .from('collections')
      .update({
        collection_date: d.collectionDate,
        amount_paid:     d.amountPaid,
        payment_method:  d.paymentMethod,
        is_pending:      d.isPending,
        notes:           d.notes,
        balance_after:   clamped,
      })
      .eq('id', d.collectionId);

    if (colErr) return { success: false, error: friendlyDbError(colErr.message, 'Failed to update collection.') };

    // Update loan balance
    const { error: loanErr } = await supabase
      .from('loans')
      .update({ current_balance: clamped, updated_at: new Date().toISOString() })
      .eq('id', before.loan_id);

    if (loanErr) return { success: false, error: friendlyDbError(loanErr.message, 'Failed to recalculate loan balance.') };

    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'EDIT_COLLECTION',
      table_name: 'collections',
      record_id:  d.collectionId,
      old_data:   {
        amount_paid:    before.amount_paid,
        payment_method: before.payment_method,
        is_pending:     before.is_pending,
        collection_date: before.collection_date,
        notes:          before.notes,
      },
      new_data:   {
        amount_paid:    d.amountPaid,
        payment_method: d.paymentMethod,
        is_pending:     d.isPending,
        collection_date: d.collectionDate,
        notes:          d.notes,
        loan_delta:     delta,
        new_loan_balance: clamped,
      },
    });

    if (before.borrower_id) revalidatePath(`/borrowers/${before.borrower_id}`);
    if (before.loan_id)     revalidatePath(`/loans/${before.loan_id}`);
    revalidatePath('/dashboard');
    revalidatePath('/reports');
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to update collection.') };
  }
}

// ============================================================
// ── Manual Collection: Add one outside the import flow ──────
// ============================================================

const AddManualCollectionSchema = z.object({
  loanId:          z.string().uuid(),
  collectionDate:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amountPaid:      z.number().min(0),
  paymentMethod:   z.enum(['CASH', 'GPAY', 'PENDING']),
  isPending:       z.boolean().default(false),
  notes:           z.string().max(500).nullable(),
});

/**
 * Add a manual collection against a loan without going through the
 * WhatsApp import flow. Creates a collection row, attaches it to a
 * daily_report (creating one if needed), and deducts the amount from
 * the loan's current_balance.
 */
export async function addManualCollectionAction(
  rawInput: z.infer<typeof AddManualCollectionSchema>,
): Promise<ActionResult<{ collectionId: string }>> {
  const parse = AddManualCollectionSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Resolve the loan's agent + borrower for the collection + report
    const { data: loan } = await supabase
      .from('loans')
      .select('id, borrower_id, agent_id, current_balance, total_payable, status')
      .eq('id', d.loanId)
      .maybeSingle();

    if (!loan) return { success: false, error: 'Loan not found.' };
    if (loan.status !== 'ACTIVE') {
      return { success: false, error: 'Cannot record collections against a non-active loan.' };
    }

    // Find-or-create the daily_report for this agent + date
    let reportId: string;
    const { data: existingReport } = await supabase
      .from('daily_reports')
      .select('id')
      .eq('agent_id', loan.agent_id)
      .eq('report_date', d.collectionDate)
      .maybeSingle();

    if (existingReport) {
      reportId = existingReport.id;
    } else {
      const { data: newReport, error: reportErr } = await supabase
        .from('daily_reports')
        .insert({
          agent_id:     loan.agent_id,
          report_date:  d.collectionDate,
          committed_by: user.id,
          committed_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (reportErr || !newReport) {
        return { success: false, error: friendlyDbError(reportErr?.message, 'Failed to create daily report.') };
      }
      reportId = newReport.id;
    }

    const effAmount = d.isPending ? 0 : d.amountPaid;
    const balBefore = Number(loan.current_balance ?? 0);
    const balAfter  = Math.max(0, balBefore - effAmount);

    const { data: newCol, error: colErr } = await supabase
      .from('collections')
      .insert({
        report_id:       reportId,
        loan_id:         loan.id,
        borrower_id:     loan.borrower_id,
        agent_id:        loan.agent_id,
        collection_date: d.collectionDate,
        amount_paid:     effAmount,
        payment_method:  d.paymentMethod,
        is_pending:      d.isPending,
        balance_before:  balBefore,
        balance_after:   balAfter,
        notes:           d.notes ?? 'Manual entry',
        recorded_by:     user.id,
      })
      .select('id')
      .single();

    if (colErr || !newCol) {
      return { success: false, error: friendlyDbError(colErr?.message, 'Failed to add collection.') };
    }

    // Deduct from loan balance
    if (effAmount > 0) {
      await supabase
        .from('loans')
        .update({ current_balance: balAfter, updated_at: new Date().toISOString() })
        .eq('id', loan.id);
    }

    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'ADD_MANUAL_COLLECTION',
      table_name: 'collections',
      record_id:  newCol.id,
      new_data:   {
        loan_id:        loan.id,
        amount_paid:    effAmount,
        payment_method: d.paymentMethod,
        is_pending:     d.isPending,
        collection_date: d.collectionDate,
      },
    });

    if (loan.borrower_id) revalidatePath(`/borrowers/${loan.borrower_id}`);
    revalidatePath(`/loans/${loan.id}`);
    revalidatePath('/dashboard');
    revalidatePath('/reports');
    return { success: true, data: { collectionId: newCol.id } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to add collection.') };
  }
}

// ============================================================
// ── Delete a collection (with balance refund) ───────────────
// ============================================================

export async function deleteCollectionAction(
  collectionId: string,
): Promise<ActionResult> {
  const validated = z.string().uuid('Invalid collection ID').safeParse(collectionId);
  if (!validated.success) return { success: false, error: validated.error.issues[0].message };

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: col } = await supabase
      .from('collections')
      .select('id, loan_id, borrower_id, amount_paid, is_pending')
      .eq('id', validated.data)
      .maybeSingle();
    if (!col) return { success: false, error: 'Collection not found.' };

    const { data: loan } = await supabase
      .from('loans')
      .select('id, current_balance, total_payable')
      .eq('id', col.loan_id)
      .maybeSingle();
    if (!loan) return { success: false, error: 'Parent loan not found.' };

    const refund = col.is_pending ? 0 : Number(col.amount_paid ?? 0);
    const newBal = Math.min(Number(loan.total_payable ?? 0), Number(loan.current_balance ?? 0) + refund);

    const { error: delErr, count } = await supabase
      .from('collections')
      .delete({ count: 'exact' })
      .eq('id', validated.data);
    if (delErr) return { success: false, error: friendlyDbError(delErr.message, 'Failed to delete collection.') };
    if (count === 0) {
      return {
        success: false,
        error: 'The database is preventing this deletion. An admin must add a DELETE policy for collections.',
      };
    }

    if (refund > 0) {
      await supabase
        .from('loans')
        .update({ current_balance: newBal, updated_at: new Date().toISOString() })
        .eq('id', col.loan_id);
    }

    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'DELETE_COLLECTION',
      table_name: 'collections',
      record_id:  validated.data,
      old_data:   { amount_paid: col.amount_paid, is_pending: col.is_pending },
      new_data:   { refunded_to_loan: refund, new_loan_balance: newBal },
    });

    if (col.borrower_id) revalidatePath(`/borrowers/${col.borrower_id}`);
    revalidatePath(`/loans/${col.loan_id}`);
    revalidatePath('/dashboard');
    revalidatePath('/reports');
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to delete collection.') };
  }
}


// ============================================================
// ── Borrower Merge: consolidate duplicate borrower records ──
// ============================================================

const MergeBorrowersSchema = z.object({
  sourceBorrowerId: z.string().uuid('Invalid source borrower ID'),
  targetBorrowerId: z.string().uuid('Invalid target borrower ID'),
  topUpAmount:      z.number().min(0, 'Top-up cannot be negative').default(0),
  remarks:          z.string().max(500).default(''),
}).refine(d => d.sourceBorrowerId !== d.targetBorrowerId, {
  message: 'Source and target borrower must be different',
});

export interface MergeBorrowersResult {
  newBalance:             number | null;
  loansReassigned:        number;
  collectionsReassigned:  number;
  aliasesReassigned:      number;
  auditNote:              string;
}

/**
 * Merges a duplicate borrower (source) into another (target) atomically.
 * - Active loans get balance-merged via the same logic as merge_loans
 * - All historical loans are reassigned to the target
 * - All collections are reassigned (keeping agent_id intact)
 * - Aliases reassigned + source name added as alias of target
 * - Source borrower soft-deleted (is_active = false)
 * - Single audit log entry
 *
 * Constraints:
 *   - Source must have at most ONE active loan
 *   - Cross-agent merges allowed; survivor stays at target's agent
 *   - One-way operation (no auto-undo)
 */
export async function mergeBorrowersAction(
  rawInput: z.infer<typeof MergeBorrowersSchema>,
): Promise<ActionResult<MergeBorrowersResult>> {
  const parse = MergeBorrowersSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const { sourceBorrowerId, targetBorrowerId, topUpAmount, remarks } = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data, error } = await supabase.rpc('merge_borrowers', {
      p_source_borrower_id: sourceBorrowerId,
      p_target_borrower_id: targetBorrowerId,
      p_top_up_amount:      topUpAmount,
      p_remarks:            remarks,
      p_user_id:            user?.id ?? null,
    });

    if (error) {
      return { success: false, error: friendlyDbError(error.message, 'Merge failed.') };
    }

    revalidatePath('/borrowers');
    revalidatePath(`/borrowers/${sourceBorrowerId}`);
    revalidatePath(`/borrowers/${targetBorrowerId}`);
    revalidatePath('/loans');
    revalidatePath('/dashboard');
    revalidatePath('/reports/financial');

    return {
      success: true,
      data: {
        newBalance:            data.new_balance ?? null,
        loansReassigned:       data.loans_reassigned ?? 0,
        collectionsReassigned: data.collections_reassigned ?? 0,
        aliasesReassigned:     data.aliases_reassigned ?? 0,
        auditNote:             data.audit_note ?? '',
      },
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Merge failed.') };
  }
}

/**
 * Search candidate borrowers to merge INTO. Used by the merge modal.
 * Returns active borrowers whose name or alias resembles the source name.
 */
export async function searchMergeTargetsAction(
  rawInput: { sourceBorrowerId: string; query: string; limit?: number },
): Promise<ActionResult<Array<{
  id:               string;
  name:             string;
  phone:            string | null;
  agentId:          string | null;
  agentName:        string | null;
  activeLoanCount:  number;
  activeBalance:    number;
  routeNumbers:     number[];
}>>> {
  const validated = z.object({
    sourceBorrowerId: z.string().uuid(),
    query:            z.string().max(100).default(''),
    limit:            z.number().int().min(1).max(50).default(20),
  }).safeParse(rawInput);
  if (!validated.success) return { success: false, error: validated.error.issues[0].message };
  const { sourceBorrowerId, query, limit } = validated.data;

  try {
    const supabase = await createClient();

    let q = supabase
      .from('borrowers')
      .select(`
        id, name, phone, agent_id,
        agent:agents(name),
        loans(id, status, route_number, current_balance)
      `)
      .eq('is_active', true)
      .neq('id', sourceBorrowerId)
      .order('name')
      .limit(limit);

    if (query.trim().length >= 2) {
      // Case-insensitive partial match on name
      q = q.ilike('name', `%${query.trim()}%`);
    }

    const { data, error } = await q;
    if (error) return { success: false, error: friendlyDbError(error.message, 'Search failed.') };

    const rows = (data ?? []).map(b => {
      const agent = (Array.isArray(b.agent) ? b.agent[0] : b.agent) as { name?: string } | null;
      const loans = (b.loans ?? []) as Array<{ id: string; status: string; route_number: number | null; current_balance: number | null }>;
      const active = loans.filter(l => l.status === 'ACTIVE');
      return {
        id:              b.id,
        name:            b.name,
        phone:           b.phone,
        agentId:         b.agent_id,
        agentName:       agent?.name ?? null,
        activeLoanCount: active.length,
        activeBalance:   active.reduce((s, l) => s + Number(l.current_balance ?? 0), 0),
        routeNumbers:    active.map(l => l.route_number).filter((r): r is number => r !== null),
      };
    });

    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Search failed.') };
  }
}
