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
// LedgerFlow — Core Server Actions
// src/lib/actions.ts
// ============================================================

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { generateObject } from 'ai';
import { openrouter } from './ai';
import { createClient } from '@/db/supabase/server';
import { parseWhatsAppMessage } from './whatsapp-parser';
import { getParserConfigAction } from './settings-actions';
import { friendlyDbError, friendlyError } from './error-utils';
import { ensureUserProfile } from './user-profile';
import type {
  ActionResult,
  DbLoan,
  MergeLoanPayload,
  MergeLoanResult,
  ParsedWhatsAppReport,
} from '@/types';

// ----------------------------------------------------------------
// Zod Schemas
// ----------------------------------------------------------------
const ParseWhatsAppSchema = z.object({
  rawText:   z.string().min(10, 'Message too short').max(50000, 'Message too long'),
  agentId:   z.string().uuid('Invalid agent ID').optional(),
});

const SaveImportSchema = z.object({
  agentId:      z.string().uuid(),
  reportDate:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date'),
  rawText:      z.string().min(1),
  fuelExpense:  z.number().min(0).default(0),
  reportedGpay: z.number().min(0).default(0),
  reportedTotal: z.number().min(0).default(0),
  rows:         z.array(z.object({
    lineNumber:         z.number().int(),
    rawLine:            z.string(),
    parsedRouteName:    z.string(),
    parsedAmount:       z.number().min(0),
    isPending:          z.boolean(),
    paymentMethod:      z.enum(['CASH', 'GPAY', 'PENDING']),
    matchedLoanId:      z.string().uuid().nullable(),
    matchedBorrowerId:  z.string().uuid().nullable(),
    confidenceScore:    z.number().min(0).max(100),
    status:             z.enum(['unmatched', 'matched', 'verified', 'error', 'skipped']),
    errorMessage:       z.string().nullable(),
    overrideAmount:     z.number().min(0).nullable(),
    overrideLoanId:     z.string().uuid().nullable(),
  })),
});

const MergeLoanSchema = z.object({
  sourceLoanId: z.string().uuid('Invalid source loan ID'),
  targetLoanId: z.string().uuid('Invalid target loan ID'),
  topUpAmount:  z.number().min(0, 'Top-up cannot be negative').default(0),
  remarks:      z.string().max(500).default(''),
}).refine(d => d.sourceLoanId !== d.targetLoanId, {
  message: 'Source and target loan must be different',
});

const CreateBorrowerSchema = z.object({
  name:        z.string().min(2, 'Name too short').max(100),
  phone:       z.string().max(20).optional(),
  address:     z.string().max(300).optional(),
  agentId:     z.string().uuid(),
  aliases:     z.array(z.string().min(1)).max(10).default([]),
});

const CreateLoanSchema = z.object({
  borrowerId:       z.string().uuid(),
  agentId:          z.string().uuid(),
  routeNumber:      z.number().int().min(1).max(9999),
  frequencyTag:     z.enum(['DAILY', 'SAT', 'WK', 'MONTHLY']).default('DAILY'),
  principalAmount:  z.number().min(0),
  totalPayable:     z.number().min(0),
  dailyInstallment: z.number().min(0),
  openingBalance:   z.number().min(0),
  startDate:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate:          z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  remarks:          z.string().max(500).optional(),
});

const CreateAgentSchema = z.object({
  name:       z.string().min(2).max(100),
  alias:      z.string().min(1).max(50),
  routeArea:  z.string().max(100).optional(),
  phone:      z.string().max(20).optional(),
});

const UpdateAlertSchema = z.object({
  alertId:    z.string().uuid(),
  isResolved: z.boolean(),
});

// ----------------------------------------------------------------
// ACTION: Parse WhatsApp message (regex)
// ----------------------------------------------------------------
export async function parseWhatsAppAction(
  rawInput: { rawText: string; agentId?: string }
): Promise<ActionResult<{ reports: ParsedWhatsAppReport[]; agentLoans: DbLoan[] }>> {
  const parse = ParseWhatsAppSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { rawText, agentId } = parse.data;

  try {
    const reports = parseWhatsAppMessage(rawText);
    if (reports.length === 0) {
      return { success: false, error: 'No collection data found in this message. Check the format.' };
    }

    const supabase = await createClient();
    let query = supabase
      .from('loans')
      .select(`
        *,
        borrower:borrowers(*, aliases:borrower_aliases(*)),
        agent:agents(*)
      `)
      .in('status', ['ACTIVE', 'CLOSED']);

    if (agentId) {
      query = query.eq('agent_id', agentId);
    }

    const { data: loans, error } = await query;
    if (error) {
      return { success: false, error: `Database error: ${error.message}` };
    }

    return {
      success: true,
      data: {
        reports,
        agentLoans: (loans || []) as DbLoan[],
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown parser error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Parse WhatsApp message with OpenRouter AI
//
// Respects `system_settings.parser_mode`:
//   • 'regex' → skip AI, use regex only
//   • 'ai'    → use AI, return error if AI fails (no regex fallback)
//   • 'auto'  → try AI first, fall back to regex on failure (default)
// And `system_settings.ai_model` to pick the OpenRouter model id.
// ----------------------------------------------------------------
export async function parseWhatsAppActionAI(
  rawInput: { rawText: string; agentId?: string }
): Promise<ActionResult<{ reports: ParsedWhatsAppReport[]; agentLoans: DbLoan[] }>> {
  const parse = ParseWhatsAppSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { rawText, agentId } = parse.data;

  // Resolve parser config from settings (falls back to sane defaults)
  const cfg        = await getParserConfigAction();
  const parserMode = cfg.success && cfg.data ? cfg.data.parserMode : 'auto';
  const aiModel    = cfg.success && cfg.data ? cfg.data.aiModel    : 'google/gemini-2.0-flash-exp:free';

  // Mode: regex-only. Short-circuit to the deterministic parser.
  if (parserMode === 'regex') {
    return parseWhatsAppAction({ rawText, agentId });
  }

  // BUG-12 FIX: warn when input is large enough to risk silent model truncation
  if (rawText.length > 20000) {
    console.warn(`[AI Parser] Large input (${rawText.length} chars) — may exceed model context window`);
  }

  try {
    const { object } = await generateObject({
      model: openrouter(aiModel),
      system: `You are a financial data parser for an Indian microfinance company.
Extract structured collection data from the agent's WhatsApp daily collection message.

═══ LINE STRUCTURE ═══
Each numbered line is one borrower entry. Examples:
  "15.Arun Dry Clean=1400"            → collected ₹1400 cash
  "16.(51)Vipin=1000 gpay"             → collected ₹1000 via GPay, route #51
  "1.(1)Vinod ="                       → pending (= with no amount)
  "48.Sabin Das (rs.30,000)🛑"         → PENDING, outstanding balance ₹30,000
  "203. Haseena"                       → pending (name only, no =)
  "15.Arun=1400"                       ← (next line) "gpay"  → merge into prev line

═══ FIELD RULES ═══
• lineNumber: sequential starting from 1 (your own counter, not the prefix)
• routeNumber: the number INSIDE parentheses "(51)" → 51. If only a leading "15." and no parens, routeNumber = 15.
• name: borrower name ONLY. Strip numbers, "=", amounts, emojis, and payment words (gpay/cash/upi).
• amount: the number AFTER "=". If missing or "=" has nothing after it → 0.
• isPending: TRUE when ANY of:
    - line has 🛑 ⛔ ❌ emoji
    - line has "(rs.X,XXX)" outstanding-balance note and NO explicit "=amount"
    - line ends with "=" or "-" (no amount)
    - line has NO "=" sign at all (name-only pending listing)
    - words "vip / pending / due / bal" appear after the name
• paymentMethod:
    - "GPAY" if "gpay / g-pay / upi / phonepe / phone pe / online" appears (case-insensitive)
    - "PENDING" if isPending is true
    - otherwise "CASH"

═══ CRITICAL: (rs.X,XXX) IS NOT A COLLECTION ═══
"(rs.30,000)" is an OUTSTANDING BALANCE annotation, NOT the amount collected.
  "48.Sabin Das (rs.30,000)🛑"  → { amount: 0, isPending: true }   ✅ CORRECT
  "48.Sabin Das (rs.30,000)🛑"  → { amount: 30000, isPending: false } ❌ WRONG

═══ HEADER / SUMMARY EXTRACTION ═══
• reportDate: parse from header like "*02/05/2026*" → "2026-05-02". If absent, use today.
• agentAlias: text inside parentheses after the date, e.g. "*02/05/2026*(Manu)" → "Manu"
• fuelExpense: number on any "Fuel/Petrol/Diesel" line. 0 if absent.
• totalCash: number on "Cash=XXXX" or "Total cash: XXXX" summary line. 0 if absent.
• totalGpay: number on "Gpay=XXXX" or "Gpay total: XXXX" summary line. 0 if absent.

═══ EXCLUDE FROM "lines" ARRAY ═══
Header, fuel/petrol lines, cash-total/gpay-total summary lines, dividers ("---", "==="),
"Pending List" subheaders, "Total: XXXX" lines.
Only INCLUDE actual borrower collection rows.

═══ EXAMPLES (Kerala/Tamil names) ═══
Input:  "1.(1)Vinod =500"              → { routeNumber: 1,  name: "Vinod",    amount: 500,  isPending: false, paymentMethod: "CASH" }
Input:  "2.Arun Dry Clean=1400 gpay"   → { routeNumber: 2,  name: "Arun Dry Clean", amount: 1400, isPending: false, paymentMethod: "GPAY" }
Input:  "48.Sabin Das (rs.30,000)🛑"   → { routeNumber: 48, name: "Sabin Das", amount: 0,    isPending: true,  paymentMethod: "PENDING" }
Input:  "203. Haseena"                 → { routeNumber: 203,name: "Haseena",   amount: 0,    isPending: true,  paymentMethod: "PENDING" }
Input:  "16.(51)Vipin="                → { routeNumber: 51, name: "Vipin",     amount: 0,    isPending: true,  paymentMethod: "PENDING" }`,
      prompt: `Parse this WhatsApp daily collection message and return structured JSON:\n\n${rawText}`,
      schema: z.object({
        reports: z.array(z.object({
          agentAlias:  z.string().describe("Agent's name/alias from message header"),
          reportDate:  z.string().describe("Date in YYYY-MM-DD format"),
          fuelExpense: z.number().default(0).describe("Petrol/fuel expense (0 if none)"),
          totalCash:   z.number().default(0).describe("Total cash collected from summary line (0 if not present)"),
          totalGpay:   z.number().default(0).describe("Total GPay collected from summary line (0 if not present)"),
          rawDateStr:  z.string().nullable().describe("Original date string from message"),
          lines: z.array(z.object({
            lineNumber:    z.number().int().describe("Sequential counter starting at 1 (your own, not the line's prefix)"),
            rawLine:       z.string().describe("The exact original line of text unchanged"),
            routeNumber:   z.number().int().nullable().describe("Number inside (parens) → 51; else the leading list number → 15; null only if no number at all"),
            name:          z.string().describe("Borrower name only, cleaned of numbers/symbols/emojis/payment words"),
            amount:        z.number().default(0).describe("Amount after '='. 0 if pending or missing. NEVER use (rs.XXX) bracketed balance here."),
            isPending:     z.boolean().describe("True if pending emoji (🛑⛔❌), (rs.XXX) with no =, bare '=', or no '=' at all"),
            paymentMethod: z.enum(['CASH', 'GPAY', 'PENDING']).describe("GPAY if online payment word present; PENDING if isPending; else CASH"),
          })),
        })),
      }),
    });

    // Validate AI produced at least one report with lines
    if (!object.reports?.length || !object.reports[0]?.lines?.length) {
      throw new Error('AI returned empty result — falling back to regex parser');
    }

    // ── Safety pass: enforce deterministic rules the model may drop ─
    // Models occasionally misread `(rs.30,000)🛑` as a collection.
    // We re-check each raw line with local regex and correct the AI output.
    const PENDING_EMOJI    = /[🛑⛔❌🔴]/u;
    const COLLECTED_EMOJI  = /[✅✓✔️🟢]/u;
    const RS_BALANCE_RE    = /\(\s*rs\.?\s*[\d,]+(?:\.\d+)?\s*\)/i;
    const GPAY_TOKEN_RE    = /\b(gpay|g-pay|upi|phonepe|phone\s*pe|online)\b/i;

    for (const rep of object.reports) {
      for (const ln of rep.lines) {
        const raw = ln.rawLine ?? '';
        const hasPendingFlag   = PENDING_EMOJI.test(raw);
        const hasCollectedFlag = COLLECTED_EMOJI.test(raw);
        const hasRsBalance     = RS_BALANCE_RE.test(raw);
        const hasEqualsAmount  = /=\s*\d/.test(raw);

        if (hasPendingFlag && !hasCollectedFlag) {
          ln.isPending     = true;
          ln.amount        = 0;
          ln.paymentMethod = 'PENDING';
        } else if (hasRsBalance && !hasEqualsAmount) {
          // "(rs.30,000)" note without any "=amount" → pending
          ln.isPending     = true;
          ln.amount        = 0;
          ln.paymentMethod = 'PENDING';
        } else if (!ln.isPending && GPAY_TOKEN_RE.test(raw)) {
          ln.paymentMethod = 'GPAY';
        }
      }
    }

    const reports: ParsedWhatsAppReport[] = object.reports.map(r => ({
      ...r,
      reportedTotal:   0,
      reportedBalance: 0,
      rawText,
    }));

    const supabase = await createClient();
    let query = supabase
      .from('loans')
      .select(`
        *,
        borrower:borrowers(*, aliases:borrower_aliases(*)),
        agent:agents(*)
      `)
      .in('status', ['ACTIVE', 'CLOSED']);

    if (agentId) {
      query = query.eq('agent_id', agentId);
    }

    const { data: loans, error } = await query;
    if (error) {
      return { success: false, error: `Database error: ${error.message}` };
    }

    return {
      success: true,
      data: {
        reports,
        agentLoans: (loans || []) as DbLoan[],
      },
    };
  } catch (aiErr) {
    // Mode: ai-only → propagate the error, no regex fallback.
    if (parserMode === 'ai') {
      const msg = aiErr instanceof Error ? aiErr.message : 'AI parser failed';
      return { success: false, error: `AI parser failed: ${msg}` };
    }

    // ── Graceful fallback: if AI fails, use the regex parser ─────────
    console.warn('[AI Parser] Falling back to regex parser:', aiErr instanceof Error ? aiErr.message : aiErr);
    try {
      const fallbackReports = parseWhatsAppMessage(rawText);
      if (fallbackReports.length === 0) {
        return { success: false, error: 'Could not parse the message. Please check the format.' };
      }

      const supabase = await createClient();
      let query = supabase
        .from('loans')
        .select(`
          *,
          borrower:borrowers(*, aliases:borrower_aliases(*)),
          agent:agents(*)
        `)
        .in('status', ['ACTIVE', 'CLOSED']);

      if (agentId) {
        query = query.eq('agent_id', agentId);
      }

      const { data: loans, error } = await query;
      if (error) return { success: false, error: `Database error: ${error.message}` };

      return {
        success: true,
        data: {
          reports: fallbackReports,
          agentLoans: (loans || []) as DbLoan[],
        },
      };
    } catch (regexErr) {
      const msg = regexErr instanceof Error ? regexErr.message : 'Parsing failed';
      return { success: false, error: msg };
    }
  }
}

// ----------------------------------------------------------------
// ACTION: Save parsed import rows to database
// ----------------------------------------------------------------
export async function saveImportAction(
  rawInput: z.infer<typeof SaveImportSchema>
): Promise<ActionResult<{ importId: string }>> {
  const parse = SaveImportSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { agentId, reportDate, rawText, rows, fuelExpense, reportedGpay, reportedTotal } = parse.data;

  try {
    const supabase = await createClient();
    await ensureUserProfile(supabase);

    // Pre-flight: verify the agent exists AND is active.
    // Without this, a stale/deleted agent id leads to an opaque FK error
    // from Postgres (imports_agent_id_fkey) that's hard to map to a
    // specific user-friendly message.
    const { data: agentCheck, error: agentErr } = await supabase
      .from('agents')
      .select('id, is_active')
      .eq('id', agentId)
      .maybeSingle();

    if (agentErr) {
      return { success: false, error: friendlyDbError(agentErr.message, 'Failed to verify agent.') };
    }
    if (!agentCheck) {
      return {
        success: false,
        error: 'The selected agent was not found. Please refresh the page and pick the agent again.',
      };
    }
    if (!agentCheck.is_active) {
      return {
        success: false,
        error: 'The selected agent is deactivated. Reactivate them under Settings → Agents before importing.',
      };
    }

    const { data: existing } = await supabase
      .from('imports')
      .select('id, status')
      .eq('agent_id', agentId)
      .eq('report_date', reportDate)
      .in('status', ['reviewing', 'committed'])
      .maybeSingle();

    if (existing?.status === 'committed') {
      return { success: false, error: `A committed report for this agent on ${reportDate} already exists.` };
    }

    let importId: string;

    if (existing) {
      importId = existing.id;
      await supabase.from('import_rows').delete().eq('import_id', importId);
    } else {
      const { data: imp, error: impErr } = await supabase
        .from('imports')
        .insert({
          agent_id:       agentId,
          report_date:    reportDate,
          raw_text:       rawText,
          status:         'reviewing',
          total_rows:     rows.length,
          fuel_expense:   fuelExpense,
          reported_gpay:  reportedGpay,
          reported_total: reportedTotal,
        })
        .select('id')
        .single();

      if (impErr || !imp) {
        return { success: false, error: friendlyDbError(impErr?.message, 'Failed to create import record.') };
      }
      importId = imp.id;
    }

    const rowInserts = rows.map((row) => ({
      import_id:             importId,
      line_number:           row.lineNumber,
      raw_line:              row.rawLine,
      parsed_route_number:   parseInt(row.parsedRouteName.match(/^#(\d+)/)?.[1] || '0', 10) || null,
      parsed_name:           row.parsedRouteName.replace(/^#\d+\s*/, ''),
      parsed_amount:         row.parsedAmount,
      parsed_payment_method: row.paymentMethod,
      is_pending:            row.isPending,
      matched_loan_id:       row.matchedLoanId,
      matched_borrower_id:   row.matchedBorrowerId,
      confidence_score:      row.confidenceScore,
      status:                row.status,
      error_message:         row.errorMessage,
      override_amount:       row.overrideAmount,
      override_loan_id:      row.overrideLoanId,
    }));

    const { error: rowErr } = await supabase.from('import_rows').insert(rowInserts);
    if (rowErr) {
      return { success: false, error: friendlyDbError(rowErr.message, 'Failed to save rows.') };
    }

    const totalAmount = rows
      .filter(r => !r.isPending)
      .reduce((sum, r) => sum + (r.overrideAmount ?? r.parsedAmount), 0);

    await supabase
      .from('imports')
      .update({
        total_rows:   rows.length,
        matched_rows: rows.filter(r => r.status === 'matched' || r.status === 'verified').length,
        total_amount: totalAmount,
        status:       'reviewing',
      })
      .eq('id', importId);

    revalidatePath('/import');
    return { success: true, data: { importId } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to save draft.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Commit a reviewed import
// ----------------------------------------------------------------
export async function commitImportAction(
  importId: string
): Promise<ActionResult<{ reportId: string; totalCollected: number; pendingCount: number }>> {
  const validated = z.string().uuid('Invalid import ID').safeParse(importId);
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0].message };
  }

  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);
    if (!userId) return { success: false, error: 'Not authenticated.' };

    const { data, error } = await supabase.rpc('commit_import', {
      p_import_id: validated.data,
      p_user_id:   userId,
    });

    if (error) {
      return { success: false, error: friendlyDbError(error.message, 'Failed to commit import.') };
    }

    revalidatePath('/dashboard');
    revalidatePath('/import');
    revalidatePath('/reports');
    revalidatePath('/loans');

    return {
      success: true,
      data: {
        reportId:       data.report_id,
        totalCollected: data.total_collected,
        pendingCount:   data.pending_count,
      },
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Commit failed.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Merge two loans
// ----------------------------------------------------------------
export async function mergeLoanAction(
  payload: MergeLoanPayload
): Promise<ActionResult<MergeLoanResult>> {
  const parse = MergeLoanSchema.safeParse(payload);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { sourceLoanId, targetLoanId, topUpAmount, remarks } = parse.data;

  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);

    const { data, error } = await supabase.rpc('merge_loans', {
      p_source_loan_id: sourceLoanId,
      p_target_loan_id: targetLoanId,
      p_top_up_amount:  topUpAmount,
      p_remarks:        remarks,
      p_user_id:        userId,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/borrowers');
    revalidatePath('/dashboard');

    return {
      success: true,
      data: {
        success:      data.success,
        newBalance:   data.new_balance,
        sourceLoanId: data.source_loan_id,
        targetLoanId: data.target_loan_id,
        auditNote:    data.audit_note,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Merge failed';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Create a new borrower
// ----------------------------------------------------------------
export async function createBorrowerAction(
  rawInput: z.infer<typeof CreateBorrowerSchema>
): Promise<ActionResult<{ borrowerId: string }>> {
  const parse = CreateBorrowerSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { name, phone, address, agentId, aliases } = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: borrower, error: bErr } = await supabase
      .from('borrowers')
      .insert({
        name,
        phone:      phone || null,
        address:    address || null,
        agent_id:   agentId,
        created_by: user?.id ?? null,
      })
      .select('id')
      .single();

    if (bErr || !borrower) {
      return { success: false, error: bErr?.message || 'Failed to create borrower' };
    }

    if (aliases.length > 0) {
      const aliasInserts = aliases
        .filter(a => a.trim().length > 0)
        .map(a => ({ borrower_id: borrower.id, alias_name: a.trim() }));

      if (aliasInserts.length > 0) {
        await supabase
          .from('borrower_aliases')
          .insert(aliasInserts);
        // Alias insertion failure is non-critical — borrower was already created.
        // The user can add aliases later from the borrower detail page.
      }
    }

    revalidatePath('/borrowers');
    revalidatePath('/dashboard');
    return { success: true, data: { borrowerId: borrower.id } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to create borrower.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Create a new loan
// ----------------------------------------------------------------
export async function createLoanAction(
  rawInput: z.infer<typeof CreateLoanSchema>
): Promise<ActionResult<{ loanId: string }>> {
  const parse = CreateLoanSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: existing } = await supabase
      .from('loans')
      .select('id')
      .eq('agent_id', d.agentId)
      .eq('route_number', d.routeNumber)
      .eq('status', 'ACTIVE')
      .maybeSingle();

    if (existing) {
      return { success: false, error: `Route #${d.routeNumber} is already assigned to an active loan for this agent.` };
    }

    const { data: loan, error } = await supabase
      .from('loans')
      .insert({
        borrower_id:       d.borrowerId,
        agent_id:          d.agentId,
        route_number:      d.routeNumber,
        frequency_tag:     d.frequencyTag,
        principal_amount:  d.principalAmount,
        total_payable:     d.totalPayable,
        daily_installment: d.dailyInstallment,
        opening_balance:   d.openingBalance,
        current_balance:   d.openingBalance,
        start_date:        d.startDate,
        end_date:          d.endDate || null,
        remarks:           d.remarks || null,
        created_by:        user?.id ?? null,
      })
      .select('id')
      .single();

    if (error || !loan) {
      return { success: false, error: error?.message || 'Failed to create loan' };
    }

    revalidatePath('/borrowers');
    revalidatePath('/dashboard');
    revalidatePath('/loans');
    return { success: true, data: { loanId: loan.id } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to create loan.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Create a new agent
// ----------------------------------------------------------------
export async function createAgentAction(
  rawInput: z.infer<typeof CreateAgentSchema>
): Promise<ActionResult<{ agentId: string }>> {
  const parse = CreateAgentSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { name, alias, routeArea, phone } = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { data: agent, error } = await supabase
      .from('agents')
      .insert({
        name,
        alias,
        route_area:  routeArea || null,
        phone:       phone || null,
        created_by:  user?.id ?? null,
      })
      .select('id')
      .single();

    if (error || !agent) {
      return { success: false, error: error?.message || 'Failed to create agent' };
    }

    revalidatePath('/agents');
    return { success: true, data: { agentId: agent.id } };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Resolve / reopen an alert
// ----------------------------------------------------------------
export async function updateAlertAction(
  rawInput: z.infer<typeof UpdateAlertSchema>
): Promise<ActionResult> {
  const parse = UpdateAlertSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { alertId, isResolved } = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase
      .from('pending_alerts')
      .update({
        is_resolved: isResolved,
        resolved_by: isResolved ? (user?.id ?? null) : null,
        resolved_at: isResolved ? new Date().toISOString() : null,
      })
      .eq('id', alertId);

    if (error) {
      return { success: false, error: friendlyDbError(error.message, 'Failed to update alert.') };
    }

    revalidatePath('/dashboard');
    revalidatePath('/alerts');
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Close a loan manually
// ----------------------------------------------------------------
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

    const { error } = await supabase
      .from('loans')
      .update({
        status:          'CLOSED',
        current_balance: 0,
        route_number:    null,
        closed_date:     new Date().toISOString().split('T')[0],
        remarks:         validated.data.remarks || 'Manually closed',
      })
      .eq('id', validated.data.loanId)
      .eq('status', 'ACTIVE');

    if (error) return { success: false, error: friendlyDbError(error.message, 'Failed to close loan.') };

    await supabase.from('audit_logs').insert({
      user_id:    user?.id ?? null,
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
    return { success: false, error: friendlyError(err, 'Failed to close loan.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Fetch dashboard stats
// ----------------------------------------------------------------
export async function getDashboardStatsAction() {
  try {
    const supabase = await createClient();
    const today = new Date().toISOString().split('T')[0];

    const [borrowersRes, loansRes, alertsRes, todayReportsRes] = await Promise.all([
      supabase.from('borrowers').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('loans').select('id, current_balance', { count: 'exact' }).eq('status', 'ACTIVE'),
      supabase.from('pending_alerts').select('id, severity', { count: 'exact' }).eq('is_resolved', false),
      supabase.from('daily_reports').select('total_collected, collected_count, total_borrowers').eq('report_date', today),
    ]);

    const totalBorrowers  = borrowersRes.count || 0;
    const activeLoans     = loansRes.count || 0;
    const totalPortfolio  = (loansRes.data || []).reduce((s, l) => s + (l.current_balance || 0), 0);
    const pendingAlerts   = alertsRes.count || 0;
    const urgentAlerts    = (alertsRes.data || []).filter(a => a.severity === 'critical' || a.severity === 'high').length;

    const todayReports    = todayReportsRes.data || [];
    const todayCollections = todayReports.reduce((s, r) => s + (r.total_collected || 0), 0);
    const todayMet         = todayReports.reduce((s, r) => s + (r.collected_count || 0), 0);
    const todayTargets     = todayReports.reduce((s, r) => s + (r.total_borrowers || 0), 0);

    return {
      success: true,
      data: {
        totalBorrowers,
        activeLoans,
        todayCollections,
        todayTargets,
        todayMet,
        totalPortfolio,
        pendingAlerts,
        urgentAlerts,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Fetch all active agents (for Import dropdown)
// ----------------------------------------------------------------
export async function getAgentsAction(): Promise<
  ActionResult<Array<{ id: string; name: string; alias: string | null }>>
> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('agents')
      .select('id, name, alias')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) {
      return { success: false, error: `Failed to load agents: ${error.message}` };
    }

    return { success: true, data: data ?? [] };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Fetch pending draft imports (status=reviewing)
// ----------------------------------------------------------------
export interface DraftImportSummary {
  importId:    string;
  agentId:     string;
  agentName:   string;
  agentAlias:  string | null;
  reportDate:  string;
  totalRows:   number;
  matchedRows: number;
  totalAmount: number;
  updatedAt:   string;
}

export async function getDraftImportsAction(
  reportDate?: string,
): Promise<ActionResult<DraftImportSummary[]>> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from('imports')
      .select(`
        id,
        agent_id,
        report_date,
        total_rows,
        matched_rows,
        total_amount,
        updated_at,
        agent:agents(id, name, alias)
      `)
      .eq('status', 'reviewing')
      .order('updated_at', { ascending: false })
      .limit(20);

    if (reportDate) {
      query = query.eq('report_date', reportDate);
    }

    const { data, error } = await query;
    if (error) {
      return { success: false, error: `Failed to load drafts: ${error.message}` };
    }

    const drafts: DraftImportSummary[] = (data ?? []).map((r) => {
      const agent = Array.isArray(r.agent) ? r.agent[0] : r.agent;
      return {
        importId:    r.id,
        agentId:     r.agent_id ?? '',
        agentName:   agent?.name ?? 'Unknown',
        agentAlias:  agent?.alias ?? null,
        reportDate:  r.report_date,
        totalRows:   r.total_rows ?? 0,
        matchedRows: r.matched_rows ?? 0,
        totalAmount: r.total_amount ?? 0,
        updatedAt:   r.updated_at,
      };
    });

    return { success: true, data: drafts };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Load a draft import with its rows + agent's active loans
// ----------------------------------------------------------------
export interface LoadedDraftImport {
  importId:    string;
  agentId:     string;
  agentName:   string;
  agentAlias:  string | null;
  reportDate:  string;
  rawText:     string;
  rows:        Array<{
    id:                  string;
    lineNumber:          number;
    rawLine:             string;
    parsedRouteNumber:   number | null;
    parsedName:          string;
    parsedAmount:        number;
    paymentMethod:       'CASH' | 'GPAY' | 'PENDING';
    isPending:           boolean;
    matchedLoanId:       string | null;
    matchedBorrowerId:   string | null;
    confidenceScore:     number;
    status:              'unmatched' | 'matched' | 'verified' | 'error' | 'skipped';
    errorMessage:        string | null;
    overrideAmount:      number | null;
    overrideLoanId:      string | null;
  }>;
  agentLoans: DbLoan[];
}

export async function loadDraftImportAction(
  importId: string,
): Promise<ActionResult<LoadedDraftImport>> {
  if (!importId || typeof importId !== 'string') {
    return { success: false, error: 'Invalid import ID' };
  }

  try {
    const supabase = await createClient();

    const { data: imp, error: impErr } = await supabase
      .from('imports')
      .select(`
        id,
        agent_id,
        report_date,
        raw_text,
        status,
        agent:agents(id, name, alias)
      `)
      .eq('id', importId)
      .single();

    if (impErr || !imp) {
      return { success: false, error: impErr?.message || 'Draft not found' };
    }

    if (imp.status !== 'reviewing') {
      return { success: false, error: `This import is already ${imp.status} and cannot be resumed.` };
    }

    if (!imp.agent_id) {
      return { success: false, error: 'Draft has no agent assigned' };
    }

    const { data: rowsData, error: rowsErr } = await supabase
      .from('import_rows')
      .select('*')
      .eq('import_id', importId)
      .order('line_number', { ascending: true });

    if (rowsErr) {
      return { success: false, error: `Failed to load rows: ${rowsErr.message}` };
    }

    const { data: loans, error: loansErr } = await supabase
      .from('loans')
      .select(`
        *,
        borrower:borrowers(*, aliases:borrower_aliases(*)),
        agent:agents(*)
      `)
      .eq('agent_id', imp.agent_id)
      .in('status', ['ACTIVE', 'CLOSED']);

    if (loansErr) {
      return { success: false, error: `Failed to load loans: ${loansErr.message}` };
    }

    const agent = Array.isArray(imp.agent) ? imp.agent[0] : imp.agent;

    const rows: LoadedDraftImport['rows'] = (rowsData ?? []).map((r) => ({
      id:                r.id,
      lineNumber:        r.line_number,
      rawLine:           r.raw_line,
      parsedRouteNumber: r.parsed_route_number,
      parsedName:        r.parsed_name ?? '',
      parsedAmount:      r.parsed_amount ?? 0,
      paymentMethod:     (r.parsed_payment_method ?? 'CASH') as 'CASH' | 'GPAY' | 'PENDING',
      isPending:         !!r.is_pending,
      matchedLoanId:     r.matched_loan_id,
      matchedBorrowerId: r.matched_borrower_id,
      confidenceScore:   r.confidence_score ?? 0,
      status:            (r.status ?? 'unmatched') as LoadedDraftImport['rows'][number]['status'],
      errorMessage:      r.error_message,
      overrideAmount:    r.override_amount,
      overrideLoanId:    r.override_loan_id,
    }));

    return {
      success: true,
      data: {
        importId:   imp.id,
        agentId:    imp.agent_id,
        agentName:  agent?.name ?? 'Unknown',
        agentAlias: agent?.alias ?? null,
        reportDate: imp.report_date,
        rawText:    imp.raw_text ?? '',
        rows,
        agentLoans: (loans ?? []) as DbLoan[],
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Fetch import_rows IDs (keyed by line_number) for a draft.
// Used by the import page after Save Draft to reconcile in-memory rows
// (which use lineNumber) with their DB UUIDs needed by
// commitImportWithResolutionsAction.
// ----------------------------------------------------------------
export async function getImportRowIdsAction(
  importId: string,
): Promise<ActionResult<Array<{ id: string; lineNumber: number }>>> {
  const validated = z.string().uuid('Invalid import ID').safeParse(importId);
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0].message };
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('import_rows')
      .select('id, line_number')
      .eq('import_id', validated.data)
      .order('line_number', { ascending: true });

    if (error) {
      return { success: false, error: friendlyDbError(error.message, 'Failed to load row IDs.') };
    }

    return {
      success: true,
      data: (data ?? []).map(r => ({ id: r.id as string, lineNumber: r.line_number as number })),
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to load row IDs.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Discard a draft import (status=reviewing only)
// ----------------------------------------------------------------
export async function discardDraftImportAction(
  importId: string,
): Promise<ActionResult> {
  const validated = z.string().uuid('Invalid import ID').safeParse(importId);
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0].message };
  }

  try {
    const supabase = await createClient();

    const { data: imp } = await supabase
      .from('imports')
      .select('id, status')
      .eq('id', validated.data)
      .maybeSingle();

    if (!imp) {
      return { success: false, error: 'Draft not found. It may have already been deleted.' };
    }
    if (imp.status !== 'reviewing') {
      return { success: false, error: `Cannot discard a ${imp.status} import.` };
    }

    // Delete rows first, then the import. We use `count: 'exact'` so we can
    // detect the silent-zero-rows case that RLS misconfiguration causes —
    // Supabase returns no error when a DELETE is filtered out by RLS.
    const { error: rowsErr } = await supabase
      .from('import_rows')
      .delete()
      .eq('import_id', validated.data);
    if (rowsErr) {
      return { success: false, error: friendlyDbError(rowsErr.message, 'Failed to remove draft rows.') };
    }

    const { error: impDelErr, count } = await supabase
      .from('imports')
      .delete({ count: 'exact' })
      .eq('id', validated.data);

    if (impDelErr) {
      return { success: false, error: friendlyDbError(impDelErr.message, 'Failed to discard draft.') };
    }

    // RLS-silent-failure guard: if the row existed a moment ago but the
    // DELETE affected 0 rows, the database policy is blocking us.
    if (count === 0) {
      return {
        success: false,
        error: 'The database is preventing this deletion. An admin must run the DELETE RLS policy migration (migrations/001-add-import-delete-policies.sql).',
      };
    }

    revalidatePath('/import');
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to discard draft.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Delete a committed import (reverses collections + balances)
//
// This is a destructive operation:
//   1. Finds all collections linked to this import's daily_report
//   2. Reverses each collection's effect on the loan's current_balance
//   3. Deletes collections → daily_reports → import_rows → imports
// ----------------------------------------------------------------
export async function deleteImportAction(
  importId: string,
): Promise<ActionResult<{ deletedCollections: number }>> {
  const validated = z.string().uuid('Invalid import ID').safeParse(importId);
  if (!validated.success) {
    return { success: false, error: validated.error.issues[0].message };
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // 1. Verify the import exists
    const { data: imp } = await supabase
      .from('imports')
      .select('id, status, agent_id, report_date')
      .eq('id', validated.data)
      .maybeSingle();

    if (!imp) {
      return { success: false, error: 'Import not found. It may have already been deleted.' };
    }

    // For drafts, delegate to the simpler discard action
    if (imp.status === 'reviewing' || imp.status === 'pending') {
      const discardRes = await discardDraftImportAction(validated.data);
      return discardRes.success
        ? { success: true, data: { deletedCollections: 0 } }
        : { success: false, error: discardRes.error };
    }

    // 2. Find the daily_report linked to this import
    const { data: dailyReport } = await supabase
      .from('daily_reports')
      .select('id')
      .eq('import_id', validated.data)
      .maybeSingle();

    let deletedCollections = 0;

    if (dailyReport) {
      // 3. Get all collections for this daily_report
      const { data: collections } = await supabase
        .from('collections')
        .select('id, loan_id, amount_paid, is_pending, balance_before')
        .eq('report_id', dailyReport.id);

      if (collections && collections.length > 0) {
        // 4. Reverse balance changes: restore each loan's current_balance
        // Group by loan_id to handle multiple collections per loan
        const loanAdjustments = new Map<string, number>();
        for (const col of collections) {
          if (!col.is_pending) {
            const amount = Number(col.amount_paid ?? 0);
            loanAdjustments.set(
              col.loan_id,
              (loanAdjustments.get(col.loan_id) ?? 0) + amount,
            );
          }
        }

        // Restore balances (add back the collected amounts)
        for (const [loanId, totalReversed] of loanAdjustments) {
          const { data: loan } = await supabase
            .from('loans')
            .select('current_balance')
            .eq('id', loanId)
            .maybeSingle();

          if (loan) {
            await supabase
              .from('loans')
              .update({ current_balance: Number(loan.current_balance) + totalReversed })
              .eq('id', loanId);
          }
        }

        // 5. Delete all collections
        const { error: colDelErr } = await supabase
          .from('collections')
          .delete()
          .eq('report_id', dailyReport.id);
        if (colDelErr) {
          return { success: false, error: friendlyDbError(colDelErr.message, 'Failed to delete collections.') };
        }
        deletedCollections = collections.length;
      }

      // 6. Delete the daily_report
      const { error: drDelErr } = await supabase
        .from('daily_reports')
        .delete()
        .eq('id', dailyReport.id);
      if (drDelErr) {
        return { success: false, error: friendlyDbError(drDelErr.message, 'Failed to delete daily report.') };
      }
    }

    // 7. Delete import_rows (CASCADE should handle this, but be explicit)
    await supabase
      .from('import_rows')
      .delete()
      .eq('import_id', validated.data);

    // 8. Delete the import itself
    const { error: impDelErr } = await supabase
      .from('imports')
      .delete()
      .eq('id', validated.data);

    if (impDelErr) {
      return { success: false, error: friendlyDbError(impDelErr.message, 'Failed to delete import.') };
    }

    // 9. Audit log
    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'DELETE_IMPORT',
      table_name: 'imports',
      record_id:  validated.data,
      new_data:   {
        import_id:           validated.data,
        agent_id:            imp.agent_id,
        report_date:         imp.report_date,
        status:              imp.status,
        collections_deleted: deletedCollections,
      },
    });

    revalidatePath('/import');
    revalidatePath('/import/history');
    revalidatePath('/borrowers');
    revalidatePath('/loans');
    revalidatePath('/dashboard');
    revalidatePath('/reports');

    return { success: true, data: { deletedCollections } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to delete import.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Record a match correction
//
// When the finance manager overrides the auto-matched loan on an
// import row, we persist the parsed name as a borrower alias on the
// corrected loan's borrower. Next time the same "wrong name" appears,
// the alias-aware matcher will hit it directly.
//
// Guarded so the same alias isn't inserted twice for the same borrower.
// ----------------------------------------------------------------
const RecordMatchCorrectionSchema = z.object({
  parsedName:  z.string().min(1, 'Parsed name required').max(200),
  correctedLoanId: z.string().uuid('Invalid loan ID'),
});

export async function recordMatchCorrectionAction(
  rawInput: z.infer<typeof RecordMatchCorrectionSchema>,
): Promise<ActionResult<{ borrowerId: string; aliasAdded: boolean }>> {
  const parse = RecordMatchCorrectionSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { parsedName, correctedLoanId } = parse.data;

  // Normalize alias: trim, collapse whitespace
  const alias = parsedName.replace(/\s+/g, ' ').trim();
  if (alias.length < 2) {
    return { success: false, error: 'Alias too short to learn.' };
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Find the borrower for the corrected loan
    const { data: loan, error: loanErr } = await supabase
      .from('loans')
      .select('id, borrower_id, borrower:borrowers(id, name)')
      .eq('id', correctedLoanId)
      .maybeSingle();

    if (loanErr) return { success: false, error: loanErr.message };
    if (!loan?.borrower_id) {
      return { success: false, error: 'Loan has no linked borrower.' };
    }

    const borrowerId = loan.borrower_id;
    const borrower   = Array.isArray(loan.borrower) ? loan.borrower[0] : loan.borrower;

    // Don't add the alias if it's identical to the borrower's actual name
    if (borrower && borrower.name?.trim().toLowerCase() === alias.toLowerCase()) {
      return { success: true, data: { borrowerId, aliasAdded: false } };
    }

    // Check for existing alias (case-insensitive) on this borrower
    const { data: existing } = await supabase
      .from('borrower_aliases')
      .select('id, alias_name')
      .eq('borrower_id', borrowerId);

    const duplicate = (existing ?? []).some(
      a => a.alias_name.trim().toLowerCase() === alias.toLowerCase(),
    );
    if (duplicate) {
      return { success: true, data: { borrowerId, aliasAdded: false } };
    }

    const { error: insertErr } = await supabase
      .from('borrower_aliases')
      .insert({ borrower_id: borrowerId, alias_name: alias });

    if (insertErr) {
      return { success: false, error: `Failed to save alias: ${insertErr.message}` };
    }

    // Best-effort audit log (table may be used across the app)
    await supabase.from('audit_logs').insert({
      user_id:    user?.id ?? null,
      action:     'LEARN_ALIAS',
      table_name: 'borrower_aliases',
      record_id:  borrowerId,
      new_data:   { alias, corrected_loan_id: correctedLoanId },
    });

    revalidatePath('/borrowers');
    revalidatePath('/import');
    return { success: true, data: { borrowerId, aliasAdded: true } };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return { success: false, error: msg };
  }
}

// ----------------------------------------------------------------
// ACTION: Unread/unresolved alert count (for sidebar badge)
// ----------------------------------------------------------------
export async function getAlertsBadgeAction(): Promise<
  ActionResult<{ total: number; critical: number }>
> {
  try {
    const supabase = await createClient();
    const { data, error, count } = await supabase
      .from('pending_alerts')
      .select('id, severity', { count: 'exact' })
      .eq('is_resolved', false);

    if (error) return { success: false, error: error.message };

    const critical = (data ?? []).filter(
      a => a.severity === 'critical' || a.severity === 'high',
    ).length;

    return { success: true, data: { total: count ?? 0, critical } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ----------------------------------------------------------------
// ACTION: Create a manual alert
// ----------------------------------------------------------------
const CreateAlertSchema = z.object({
  type:       z.string().min(2).max(50),
  severity:   z.enum(['low', 'medium', 'high', 'critical']),
  message:    z.string().min(3).max(500),
  loanId:     z.string().uuid().nullable().optional(),
  borrowerId: z.string().uuid().nullable().optional(),
  agentId:    z.string().uuid().nullable().optional(),
});

export async function createAlertAction(
  rawInput: z.infer<typeof CreateAlertSchema>,
): Promise<ActionResult<{ alertId: string }>> {
  const parse = CreateAlertSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const d = parse.data;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('pending_alerts')
      .insert({
        type:        d.type,
        severity:    d.severity,
        message:     d.message,
        loan_id:     d.loanId     ?? null,
        borrower_id: d.borrowerId ?? null,
        agent_id:    d.agentId    ?? null,
      })
      .select('id')
      .single();

    if (error || !data) {
      return { success: false, error: error?.message ?? 'Failed to create alert' };
    }

    revalidatePath('/alerts');
    revalidatePath('/dashboard');
    return { success: true, data: { alertId: data.id } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ----------------------------------------------------------------
// ACTION: Auto-generate alerts from missed payments + large balances
// ----------------------------------------------------------------
export async function generateAlertsAction(): Promise<ActionResult<{
  missedPaymentAlerts: number;
  largeBalanceAlerts:  number;
  totalCreated:        number;
}>> {
  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);

    const { data, error } = await supabase.rpc('generate_alerts', {
      p_user_id: userId,
    });

    if (error) {
      console.error('[generate_alerts RPC] error:', error);
      return {
        success: false,
        error: friendlyDbError(error.message, `Failed to generate alerts: ${error.message}`),
      };
    }

    revalidatePath('/alerts');
    revalidatePath('/dashboard');

    const d = (data ?? {}) as Record<string, unknown>;
    return {
      success: true,
      data: {
        missedPaymentAlerts: Number(d.missed_payment_alerts ?? 0),
        largeBalanceAlerts:  Number(d.large_balance_alerts ?? 0),
        totalCreated:        Number(d.total_created ?? 0),
      },
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to generate alerts.') };
  }
}

// ----------------------------------------------------------------
// ACTION: Batch resolve alerts
// ----------------------------------------------------------------
export async function batchResolveAlertsAction(
  alertIds: string[],
): Promise<ActionResult<{ resolved: number }>> {
  if (!Array.isArray(alertIds) || alertIds.length === 0) {
    return { success: false, error: 'No alerts selected' };
  }
  // BUG-02 FIX: cap batch size to prevent query DoS
  if (alertIds.length > 500) {
    return { success: false, error: 'Cannot resolve more than 500 alerts at once.' };
  }
  // BUG-02 FIX: validate each ID is a proper UUID before passing to DB
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const invalidIds = alertIds.filter(id => !UUID_RE.test(id));
  if (invalidIds.length > 0) {
    return { success: false, error: 'One or more alert IDs are invalid.' };
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { error, count } = await supabase
      .from('pending_alerts')
      .update({
        is_resolved: true,
        resolved_by: user?.id ?? null,
        resolved_at: new Date().toISOString(),
      }, { count: 'exact' })
      .in('id', alertIds)
      .eq('is_resolved', false);

    if (error) return { success: false, error: error.message };

    revalidatePath('/alerts');
    revalidatePath('/dashboard');
    return { success: true, data: { resolved: count ?? 0 } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}


// ----------------------------------------------------------------
// ACTION: Bulk create borrowers + placeholder loans from unmatched
// parsed rows (first-time import scenario)
//
// When an agent sends their first WhatsApp report, no borrowers or
// loans exist in the DB yet. Every row is unmatched, and Save Draft
// fails with FK errors. This action creates a borrower + placeholder
// loan per unmatched row so the manager can then fill in real loan
// amounts via the Editable Ledger.
//
// Principal/tenure/interest default to 0 — the manager MUST edit
// each loan afterward to set the real opening balance.
// ----------------------------------------------------------------
const BulkCreateFromParsedSchema = z.object({
  agentId: z.string().uuid('Invalid agent ID'),
  rows: z.array(z.object({
    lineNumber:  z.number().int(),
    routeNumber: z.number().int().nullable(),
    name:        z.string().min(1).max(200),
    amount:      z.number().min(0).default(0),
  })).min(1, 'No rows to process'),
  defaultPrincipal: z.number().min(0).default(0),
});

export interface BulkCreateResult {
  created:      number;
  skipped:      number;
  errors:       string[];
  matches:      Array<{
    lineNumber:  number;
    loanId:      string;
    borrowerId:  string;
    borrowerName: string;
    routeNumber: number | null;
  }>;
}

export async function bulkCreateFromParsedRowsAction(
  rawInput: z.infer<typeof BulkCreateFromParsedSchema>,
): Promise<ActionResult<BulkCreateResult>> {
  const parse = BulkCreateFromParsedSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const { agentId, rows, defaultPrincipal } = parse.data;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Verify agent exists and is active
    const { data: agent } = await supabase
      .from('agents')
      .select('id, name, is_active')
      .eq('id', agentId)
      .maybeSingle();

    if (!agent) return { success: false, error: 'The selected agent was not found.' };
    if (!agent.is_active) return { success: false, error: 'The selected agent is deactivated.' };

    // Get existing borrowers + active loan route numbers for this agent
    // (to skip duplicates)
    const { data: existingBorrowers } = await supabase
      .from('borrowers')
      .select('id, name')
      .eq('agent_id', agentId);
    const { data: existingLoans } = await supabase
      .from('loans')
      .select('route_number, borrower_id')
      .eq('agent_id', agentId)
      .eq('status', 'ACTIVE');

    const existingNames  = new Set((existingBorrowers ?? []).map(b => b.name.toLowerCase().trim()));
    const existingRoutes = new Set((existingLoans ?? []).map(l => l.route_number).filter((r): r is number => r !== null));

    const result: BulkCreateResult = {
      created: 0,
      skipped: 0,
      errors:  [],
      matches: [],
    };

    const today = new Date().toISOString().split('T')[0];

    // Process sequentially — we need to check for duplicates as we insert
    for (const row of rows) {
      const nameKey = row.name.toLowerCase().trim();

      // Skip if a borrower with this name already exists under this agent
      if (existingNames.has(nameKey)) {
        result.skipped++;
        continue;
      }

      // Skip if route number already taken (for active loans)
      if (row.routeNumber !== null && existingRoutes.has(row.routeNumber)) {
        result.skipped++;
        continue;
      }

      try {
        // Create borrower
        const { data: borrower, error: bErr } = await supabase
          .from('borrowers')
          .insert({
            name:       row.name,
            agent_id:   agentId,
            created_by: user.id,
          })
          .select('id')
          .single();

        if (bErr || !borrower) {
          result.errors.push(`Line ${row.lineNumber}: borrower insert failed (${bErr?.message ?? 'unknown'})`);
          continue;
        }

        // Create placeholder loan
        const { data: loan, error: lErr } = await supabase
          .from('loans')
          .insert({
            borrower_id:       borrower.id,
            agent_id:          agentId,
            route_number:      row.routeNumber,
            frequency_tag:     'DAILY',
            principal_amount:  defaultPrincipal,
            total_payable:     defaultPrincipal,
            daily_installment: 0,
            opening_balance:   defaultPrincipal,
            current_balance:   defaultPrincipal,
            status:            'ACTIVE',
            start_date:        today,
            remarks:           'Auto-created from WhatsApp import. Edit to set real loan amounts.',
            created_by:        user.id,
          })
          .select('id')
          .single();

        if (lErr || !loan) {
          result.errors.push(`Line ${row.lineNumber}: loan insert failed (${lErr?.message ?? 'unknown'})`);
          continue;
        }

        existingNames.add(nameKey);
        if (row.routeNumber !== null) existingRoutes.add(row.routeNumber);

        result.created++;
        result.matches.push({
          lineNumber:   row.lineNumber,
          loanId:       loan.id,
          borrowerId:   borrower.id,
          borrowerName: row.name,
          routeNumber:  row.routeNumber,
        });
      } catch (err) {
        result.errors.push(`Line ${row.lineNumber}: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    }

    // Audit log the bulk operation
    await supabase.from('audit_logs').insert({
      user_id:    user.id,
      action:     'BULK_CREATE_BORROWERS',
      table_name: 'borrowers',
      record_id:  agentId,
      new_data:   {
        agent_id:         agentId,
        agent_name:       agent.name,
        created_count:    result.created,
        skipped_count:    result.skipped,
        error_count:      result.errors.length,
        default_principal: defaultPrincipal,
      },
    });

    revalidatePath('/borrowers');
    revalidatePath('/loans');
    revalidatePath('/dashboard');

    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Bulk create failed.') };
  }
}


// ----------------------------------------------------------------
// ACTION: Check for duplicate/similar borrower names across agents
// Used by the bulk-create preview to warn before creating duplicates.
// ----------------------------------------------------------------
export async function checkDuplicateBorrowersAction(
  names: string[],
): Promise<ActionResult<Record<string, { id: string; name: string; agentName: string }[]>>> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Fetch all borrowers with their agent names
    const { data: allBorrowers } = await supabase
      .from('borrowers')
      .select('id, name, agents!inner(name)')
      .limit(5000);

    if (!allBorrowers || allBorrowers.length === 0) {
      return { success: true, data: {} };
    }

    const result: Record<string, { id: string; name: string; agentName: string }[]> = {};

    for (const inputName of names) {
      const needle = inputName.toLowerCase().trim();
      if (!needle) continue;

      const matches = allBorrowers.filter(b => {
        const existing = b.name.toLowerCase().trim();
        // Exact match
        if (existing === needle) return true;
        // Starts-with match (either direction)
        if (existing.startsWith(needle) || needle.startsWith(existing)) return true;
        // Levenshtein-like: if names are close (within 2 chars difference for short names)
        if (Math.abs(existing.length - needle.length) <= 2) {
          let diff = 0;
          const shorter = existing.length <= needle.length ? existing : needle;
          const longer  = existing.length > needle.length ? existing : needle;
          for (let i = 0; i < shorter.length; i++) {
            if (shorter[i] !== longer[i]) diff++;
          }
          diff += longer.length - shorter.length;
          if (diff <= 2) return true;
        }
        return false;
      });

      if (matches.length > 0) {
        result[inputName] = matches.map(m => ({
          id:        m.id,
          name:      m.name,
          agentName: (m.agents as unknown as { name: string })?.name ?? 'Unknown',
        }));
      }
    }

    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Duplicate check failed.') };
  }
}


// ----------------------------------------------------------------
// ACTION: Commit import WITH inline resolutions for unmatched rows
//
// Atomic alternative to commitImportAction:
//   - "skip"   → row marked skipped
//   - "match"  → row.override_loan_id set to chosen existing loan
//   - "create" → new borrower + placeholder loan inserted, then row matched
// All processing happens inside a single Postgres transaction (RPC).
// If anything fails, no borrowers are created and no collections persisted.
// ----------------------------------------------------------------
const ResolutionSchema = z.object({
  rowId: z.string().uuid(),
  type:  z.enum(['match', 'create', 'skip']),

  // For 'match'
  targetLoanId: z.string().uuid().optional(),

  // For 'create'
  newBorrowerName:  z.string().min(2).max(200).optional(),
  newBorrowerPhone: z.string().max(50).optional().nullable(),
  newRouteNumber:   z.number().int().min(1).max(9999).nullable().optional(),
  newPrincipal:     z.number().min(0).max(10_000_000).optional(),
}).superRefine((d, ctx) => {
  if (d.type === 'match' && !d.targetLoanId) {
    ctx.addIssue({ code: 'custom', message: 'targetLoanId required for match resolution' });
  }
  if (d.type === 'create' && (!d.newBorrowerName || d.newBorrowerName.trim().length < 2)) {
    ctx.addIssue({ code: 'custom', message: 'newBorrowerName required for create resolution' });
  }
});

const CommitWithResolutionsSchema = z.object({
  importId:    z.string().uuid('Invalid import ID'),
  resolutions: z.array(ResolutionSchema).min(0).max(2000),
});

export interface CommitWithResolutionsResult {
  reportId:         string;
  totalCollected:   number;
  collectedCount:   number;
  pendingCount:     number;
  borrowersCreated: number;
  rowsSkipped:      number;
}

export async function commitImportWithResolutionsAction(
  rawInput: z.infer<typeof CommitWithResolutionsSchema>,
): Promise<ActionResult<CommitWithResolutionsResult>> {
  const parse = CommitWithResolutionsSchema.safeParse(rawInput);
  if (!parse.success) {
    return { success: false, error: parse.error.issues[0].message };
  }
  const { importId, resolutions } = parse.data;

  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);
    if (!userId) return { success: false, error: 'Not authenticated.' };

    const { data, error } = await supabase.rpc('commit_import_with_resolutions', {
      p_import_id:   importId,
      p_user_id:     userId,
      p_resolutions: resolutions,
    });

    if (error) {
      return { success: false, error: friendlyDbError(error.message, 'Commit failed.') };
    }

    revalidatePath('/dashboard');
    revalidatePath('/import');
    revalidatePath('/borrowers');
    revalidatePath('/loans');
    revalidatePath('/reports');
    revalidatePath('/reports/financial');

    return {
      success: true,
      data: {
        reportId:         data.report_id,
        totalCollected:   data.total_collected,
        collectedCount:   data.collected_count,
        pendingCount:     data.pending_count,
        borrowersCreated: data.borrowers_created,
        rowsSkipped:      data.rows_skipped,
      },
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Commit failed.') };
  }
}
