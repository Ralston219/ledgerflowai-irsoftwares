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
// LedgerFlow — WhatsApp Message Parser
// src/lib/whatsapp-parser.ts
//
// Parses agent WhatsApp collection messages into structured data.
// Handles both message formats:
//   Format A (Pending List):  "48.Sabin Das (rs.30,000)🛑"
//   Format B (Full List):     "15.Arun Dry Clean=1400"
//   Format C (numbered+id):   "1.(1)Vinod ="
//   Format D (no newlines):   "201.Name=1400202.Name2=300..."
// ============================================================

import type { ParsedCollectionLine, ParsedWhatsAppReport, PaymentMethod } from '@/types';

// ----------------------------------------------------------------
// Regex patterns
// ----------------------------------------------------------------

/**
 * Matches the agent header block e.g.:
 *   "*02/05/2026*(Manu)"
 *   "*02/05/2026 Pending List (Jaison)*"
 *   "02/05/26 (Jaison)"
 */
const HEADER_REGEX =
  /\*?(\d{1,2}[\/\.\-]\d{1,2}[\/\.\-]\d{2,4})[^(]*\(([^)]+)\)\*?/i;

/**
 * Matches a collection line. Examples:
 *   "15.Arun Dry Clean=1400"
 *   "1.(1)Vinod ="
 *   "48.Sabin Das (rs.30,000)🛑"
 *   "203. Haseena"
 *   "15.Arun Dry Clean=1400 gpay"
 *
 * NOTE: `(rs.X,XXX)` is an OUTSTANDING BALANCE annotation, NOT the collected
 *       amount. Only the number after the `=` sign is a collection.
 */
const COLLECTION_LINE_REGEX =
  /^(\d+)\.\s*(?:\((\d+)\))?\s*(.+?)(?:\s*=\s*([\d,]+(?:\.\d+)?)?\s*(gpay|cash|upi|phonepe|phone\s*pe)?)?(?:\s*\(rs\.?\s*([\d,]+(?:\.\d+)?)\))?\s*[🛑⚠️✅✓✔️❌⭕🔴🟢🔵]*\s*$/i;

/**
 * Matches pending/stop/warning emojis anywhere in the line.
 */
const PENDING_EMOJI_REGEX  = /[🛑⛔❌🔴]/u;
const COLLECTED_EMOJI_REGEX = /[✅✓✔️🟢]/u;

/**
 * Matches fuel expense in the SUMMARY block only.
 * We use a stricter pattern that requires "Fuel" to be either:
 *   - At the start of a line/string
 *   - Preceded by a non-alphanumeric char (like newline, space, or another summary keyword)
 * This avoids matching borrower names like "Althaf petrol=2450".
 *
 * Examples that SHOULD match:
 *   "Fuel: 350", "Fuel=150", "Petrol - 400", "fuel expense = 500"
 * Examples that should NOT match:
 *   "341.Althaf petrol=2450" (borrower name)
 */
const FUEL_REGEX = /(?:^|[^a-zA-Z])(?:fuel|petrol|diesel)\s*(?:expense)?\s*[-:=]\s*([\d,]+)/im;

/**
 * Matches GPay summary e.g.:
 *   "GPay - 5400", "Gpay total: 3200", "Gpay=6100"
 */
const GPAY_SUMMARY_REGEX = /gpay\s*(?:total|sum|-)?\s*[-:=]?\s*([\d,]+)/i;

/**
 * Matches total cash lines e.g.:
 *   "Cash - 12400", "Total cash = 15000"
 */
const CASH_SUMMARY_REGEX = /(?:total\s*)?cash\s*[-:=]?\s*([\d,]+)/i;

/**
 * Matches the "Total=XXXX" summary (agent-reported total).
 */
const TOTAL_SUMMARY_REGEX = /total\s*[-:=]\s*([\d,]+)/i;

/**
 * Matches "Balance=XXXX" (net cash after deductions).
 */
const BALANCE_SUMMARY_REGEX = /balance\s*[-:=]\s*([\d,]+)/i;

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------
function parseIndianNumber(raw: string | null | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function parseDate(raw: string): string | null {
  const parts = raw.split(/[\/\.\-]/);
  if (parts.length === 3) {
    const day   = parts[0].padStart(2, '0');
    const month = parts[1].padStart(2, '0');
    const year  = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
    const iso = `${year}-${month}-${day}`;
    if (!isNaN(Date.parse(iso))) return iso;
  }
  return null;
}

function detectPaymentMethod(raw: string): PaymentMethod {
  const lower = raw.toLowerCase();
  if (lower.includes('gpay') || lower.includes('upi') || lower.includes('phone pe') || lower.includes('phonepay')) {
    return 'GPAY';
  }
  return 'CASH';
}

/**
 * Cleans a borrower name extracted from WhatsApp text.
 */
function cleanName(raw: string): string {
  return raw
    .replace(/\(\d+\)/g, '')          // remove (123) route refs
    .replace(/\(rs\.?[\d,]+\)/gi, '') // remove (rs.30,000)
    .replace(/[🛑⚠️✅✓✔️❌⭕🔴🟢🔵]/g, '')  // emojis
    .replace(/\s{2,}/g, ' ')          // collapse whitespace
    .replace(/=\s*$/, '')             // trailing =
    .trim();
}

// ----------------------------------------------------------------
// Core parser
// ----------------------------------------------------------------

/**
 * Splits a multi-agent message into individual agent sections.
 */
function splitAgentSections(text: string): Array<{ header: string; body: string }> {
  const headerPattern = /\*?\d{1,2}[\/\.\-]\d{1,2}[\/\.\-]\d{2,4}[^(]*\([^)]+\)\*?/gi;
  const sections: Array<{ header: string; body: string }> = [];
  
  let match: RegExpExecArray | null;
  const positions: Array<{ index: number; header: string }> = [];
  
  while ((match = headerPattern.exec(text)) !== null) {
    positions.push({ index: match.index, header: match[0] });
  }

  for (let i = 0; i < positions.length; i++) {
    const start = positions[i].index + positions[i].header.length;
    const end   = i + 1 < positions.length ? positions[i + 1].index : text.length;
    sections.push({
      header: positions[i].header,
      body:   text.slice(start, end).trim(),
    });
  }

  if (sections.length === 0) {
    sections.push({ header: '', body: text.trim() });
  }

  return sections;
}

/**
 * Pre-splits a body that has all entries glued on one line (no newlines).
 *
 * WhatsApp sometimes strips newlines when copying, producing:
 *   "201.Shyamala hotel=1400202.(4) Bilal Mob=300203.Haseena sulfi="
 *
 * Strategy:
 *   1. Extract and separate the trailing summary block
 *      (Total=71150Gpay=6100Fuel=150Balance=64900)
 *   2. Detect sequential entry numbers and split at their boundaries.
 *      The key insight: entries are numbered sequentially (201, 202, 203...).
 *      We find all occurrences of `NNN.` where NNN is a plausible sequence
 *      number, and split the text at those positions.
 */
function presplitGluedEntries(body: string): string {
  // If the body already has reasonable newlines, skip expensive splitting.
  const existingLines = body.split('\n').filter(l => l.trim().length > 0);
  if (existingLines.length > 10) return body;

  // ── Step 1: Separate the trailing summary block ──
  // Matches "Total=71150Gpay=6100Fuel=150Balance=64900" at the end.
  // We pull it out and put each keyword on its own line.
  let text = body;
  const summaryMatch = text.match(
    /(?:Total\s*=\s*[\d,]+)\s*(?:Gpay\s*=\s*[\d,]+)?\s*(?:Fuel\s*=\s*[\d,]+)?\s*(?:Balance\s*=\s*[\d,]+)?\s*$/i,
  );
  let summaryBlock = '';
  if (summaryMatch) {
    const summaryStr = summaryMatch[0];
    text = text.slice(0, text.length - summaryStr.length).trim();
    // Split the summary into individual lines
    summaryBlock = summaryStr
      .replace(/(Total\s*=)/i, '\n$1')
      .replace(/(Gpay\s*=)/i, '\n$1')
      .replace(/(Fuel\s*=)/i, '\n$1')
      .replace(/(Balance\s*=)/i, '\n$1')
      .trim();
  }

  // ── Step 2: Find the sequential entry numbers ──
  // The entries are numbered sequentially (e.g. 201, 202, 203, ..., 365).
  // We detect the first entry number, then search for each subsequent one.
  // This avoids false positives from amounts like "1400" being misread.
  //
  // First, find the first entry: look for `NNN.` followed by a name character
  // at the very start of the text (or very close to it).
  const firstEntryMatch = text.match(/^(\d{1,4})\.\s*(?:\(\d+\))?\s*[A-Za-z]/);
  if (!firstEntryMatch) {
    return text + (summaryBlock ? '\n' + summaryBlock : '');
  }

  const firstSeqNum = parseInt(firstEntryMatch[1], 10);

  // Now search for each subsequent entry number in sequence.
  // For each expected number N, find the position of "N." in the text
  // where it's followed by a name pattern.
  const validEntries: number[] = [0]; // First entry starts at position 0
  let lastFoundPos = 0;

  for (let expected = firstSeqNum + 1; expected <= firstSeqNum + 500; expected++) {
    // Search for this entry number after the last found position
    // We need to find `NNN.` where NNN is the expected number,
    // followed by optional (route) and then a letter.
    const numStr = String(expected);
    // Search starting from a reasonable position after the last entry
    let searchFrom = lastFoundPos + 3; // at least 3 chars after last entry start

    let found = false;
    while (searchFrom < text.length) {
      const idx = text.indexOf(numStr + '.', searchFrom);
      if (idx === -1) break;

      // Verify: after "NNN." there should be a name pattern
      const afterDot = text.slice(idx + numStr.length + 1, idx + numStr.length + 20);
      if (/^\s*(?:\(\d+\))?\s*[A-Za-z]/.test(afterDot)) {
        validEntries.push(idx);
        lastFoundPos = idx;
        found = true;
        break;
      }
      searchFrom = idx + 1;
    }

    if (!found) {
      // Allow up to 3 consecutive missing entries before giving up
      const nextExpected = expected + 1;
      const nextNumStr = String(nextExpected);
      const nextIdx = text.indexOf(nextNumStr + '.', lastFoundPos + 3);
      if (nextIdx === -1) {
        // Also check +2
        const next2Str = String(expected + 2);
        const next2Idx = text.indexOf(next2Str + '.', lastFoundPos + 3);
        if (next2Idx === -1) break; // End of sequence
      }
    }
  }

  if (validEntries.length < 5) {
    return text + (summaryBlock ? '\n' + summaryBlock : '');
  }

  // ── Step 4: Split text at the valid entry positions ──
  const lines: string[] = [];
  for (let i = 0; i < validEntries.length; i++) {
    const start = validEntries[i];
    const end   = i + 1 < validEntries.length ? validEntries[i + 1] : text.length;
    const line  = text.slice(start, end).trim();
    if (line) lines.push(line);
  }

  // Add any text before the first entry (could be header remnants)
  if (validEntries[0] > 0) {
    const prefix = text.slice(0, validEntries[0]).trim();
    if (prefix) lines.unshift(prefix);
  }

  return lines.join('\n') + (summaryBlock ? '\n' + summaryBlock : '');
}

/**
 * Parses a single agent section body into collection lines.
 *
 * Multi-line merge: some agents split `=amount` and `gpay` across two lines:
 *   "15.Arun Dry Clean=1400"
 *   "gpay"
 * We detect a trailing `gpay/upi/cash` line and fold it into the previous
 * collection row before running the regex.
 */
function parseSectionLines(body: string): ParsedCollectionLine[] {
  // ── Pre-split: handle single-line messages where entries are glued ──
  const preSplit = presplitGluedEntries(body);
  const rawLines = preSplit.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  // ---- Pass 1: merge orphan payment-method lines into the previous line ----
  const merged: string[] = [];
  const methodOnly = /^(gpay|g-pay|upi|phonepe|phone\s*pe|cash)\s*[✓✅]?\s*$/i;
  for (const line of rawLines) {
    if (methodOnly.test(line) && merged.length > 0) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${line}`;
    } else {
      merged.push(line);
    }
  }

  const result: ParsedCollectionLine[] = [];
  let lineNumber = 0;

  for (const line of merged) {
    // Skip section headers like "Pending List", dividers, totals summaries
    // NOTE: We only skip lines that START with these keywords (^fuel, ^gpay, etc.)
    // to avoid false-positives from borrower names containing these words
    // (e.g. "341.Althaf petrol=2450" should NOT be skipped).
    if (
      /^pending\s+list/i.test(line) ||
      /^[-=*]+$/.test(line) ||
      /^fuel\s*[-:=]/i.test(line) ||
      /^petrol\s*[-:=]/i.test(line) ||
      /^diesel\s*[-:=]/i.test(line) ||
      /^gpay\s*[-:=]/i.test(line) ||
      /^(?:total\s*)?cash\s*[-:=]/i.test(line) ||
      /^total\s*[-:=]/i.test(line) ||
      /^\d+\s+collected/i.test(line) ||
      /^balance\s*[-:=]/i.test(line)
    ) {
      continue;
    }

    // BUG-05 FIX: skip lines > 500 chars to prevent ReDoS
    if (line.length > 500) continue;

    const match = COLLECTION_LINE_REGEX.exec(line);
    if (!match) continue;

    lineNumber++;

    const sequenceNumber  = parseInt(match[1], 10);
    const routeNumber     = match[2] ? parseInt(match[2], 10) : null;
    const rawName         = match[3] || '';
    const amountStr       = match[4];
    const methodStr       = match[5] || '';
    const bracketAmt      = match[6];

    const hasPendingFlag    = PENDING_EMOJI_REGEX.test(line);
    const hasCollectedFlag  = COLLECTED_EMOJI_REGEX.test(line);
    const hasEqualsSign     = line.includes('=');
    const hasExplicitAmount = amountStr !== undefined && amountStr !== null && amountStr.trim() !== '';

    let amount: number;
    let isPending: boolean;

    if (hasPendingFlag && !hasCollectedFlag) {
      amount    = 0;
      isPending = true;
    } else if (bracketAmt && !hasExplicitAmount) {
      amount    = 0;
      isPending = true;
    } else if (hasExplicitAmount) {
      amount    = parseIndianNumber(amountStr);
      isPending = false;
    } else if (hasEqualsSign) {
      amount    = 0;
      isPending = true;
    } else {
      amount    = 0;
      isPending = true;
    }

    // Special case: "=0" means the borrower paid zero (explicitly marked)
    // This is NOT pending — it's a confirmed zero collection.
    if (hasExplicitAmount && amount === 0 && !hasPendingFlag) {
      isPending = false;
    }

    const name          = cleanName(rawName);
    const paymentMethod = isPending
      ? 'PENDING'
      : detectPaymentMethod(methodStr + ' ' + line);

    const effectiveRouteNumber = routeNumber !== null ? routeNumber : sequenceNumber;

    if (!name) continue;

    result.push({
      lineNumber,
      rawLine:      line,
      routeNumber:  effectiveRouteNumber,
      name,
      amount,
      isPending,
      paymentMethod,
    });
  }

  return result;
}

/**
 * Main entry point. Parses a full WhatsApp paste (may contain multiple agents).
 * Returns an array of parsed reports — one per agent detected.
 */
export function parseWhatsAppMessage(rawText: string): ParsedWhatsAppReport[] {
  const text = rawText.trim();
  const sections = splitAgentSections(text);
  const reports: ParsedWhatsAppReport[] = [];

  for (const section of sections) {
    const headerMatch = HEADER_REGEX.exec(section.header);
    let agentAlias = 'Unknown';
    let rawDateStr: string | null = null;
    let reportDate = new Date().toISOString().split('T')[0];

    if (headerMatch) {
      rawDateStr  = headerMatch[1];
      agentAlias  = headerMatch[2].trim();
      const parsed = parseDate(rawDateStr);
      if (parsed) {
        reportDate = parsed;
      } else {
        console.warn(`[Parser] Could not parse date "${rawDateStr}" — using today's date as fallback`);
      }
    }

    // Extract summary lines from body.
    // The summary may be glued together like "Total=71150Gpay=6100Fuel=150Balance=64900"
    // or on separate lines. We search the SUMMARY PORTION specifically to avoid
    // false-matching borrower names that contain keywords like "petrol".
    const bodyText   = section.body;

    // First try to find the summary block at the end of the body
    const summaryBlockMatch = bodyText.match(
      /(Total\s*=\s*[\d,]+)\s*(Gpay\s*=\s*[\d,]+)?\s*(Fuel\s*=\s*[\d,]+)?\s*(Balance\s*=\s*[\d,]+)?\s*$/i,
    );

    let fuelExpense     = 0;
    let totalGpay       = 0;
    let totalCash       = 0;
    let reportedTotal   = 0;
    let reportedBalance = 0;

    if (summaryBlockMatch) {
      // Parse from the glued summary block
      const summaryStr = summaryBlockMatch[0];
      const totalMatch = TOTAL_SUMMARY_REGEX.exec(summaryStr);
      const gpayMatch  = GPAY_SUMMARY_REGEX.exec(summaryStr);
      const fuelMatch  = FUEL_REGEX.exec(summaryStr);
      const balMatch   = BALANCE_SUMMARY_REGEX.exec(summaryStr);
      const cashMatch  = CASH_SUMMARY_REGEX.exec(summaryStr);

      reportedTotal   = totalMatch ? parseIndianNumber(totalMatch[1]) : 0;
      totalGpay       = gpayMatch  ? parseIndianNumber(gpayMatch[1])  : 0;
      fuelExpense     = fuelMatch  ? parseIndianNumber(fuelMatch[1])  : 0;
      reportedBalance = balMatch   ? parseIndianNumber(balMatch[1])   : 0;
      totalCash       = cashMatch  ? parseIndianNumber(cashMatch[1])  : 0;
    } else {
      // Fallback: search line-by-line for summary lines (multi-line format)
      const lines = bodyText.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        // Only match summary keywords at the START of a line
        if (/^total\s*[-:=]/i.test(trimmed)) {
          const m = TOTAL_SUMMARY_REGEX.exec(trimmed);
          if (m) reportedTotal = parseIndianNumber(m[1]);
        } else if (/^gpay\s*[-:=]/i.test(trimmed)) {
          const m = GPAY_SUMMARY_REGEX.exec(trimmed);
          if (m) totalGpay = parseIndianNumber(m[1]);
        } else if (/^(?:fuel|petrol|diesel)\s*[-:=]/i.test(trimmed)) {
          const m = FUEL_REGEX.exec(trimmed);
          if (m) fuelExpense = parseIndianNumber(m[1]);
        } else if (/^balance\s*[-:=]/i.test(trimmed)) {
          const m = BALANCE_SUMMARY_REGEX.exec(trimmed);
          if (m) reportedBalance = parseIndianNumber(m[1]);
        } else if (/^(?:total\s*)?cash\s*[-:=]/i.test(trimmed)) {
          const m = CASH_SUMMARY_REGEX.exec(trimmed);
          if (m) totalCash = parseIndianNumber(m[1]);
        }
      }
    }

    // Parse collection lines
    const lines = parseSectionLines(bodyText);

    if (lines.length === 0) continue;

    reports.push({
      agentAlias,
      reportDate,
      rawDateStr,
      lines,
      fuelExpense,
      totalGpay,
      totalCash,
      reportedTotal,
      reportedBalance,
      rawText: section.header + '\n' + section.body,
    });
  }

  return reports;
}

/**
 * Utility: compute totals from parsed lines.
 */
export function computeParsedTotals(lines: ParsedCollectionLine[]) {
  let totalCollected = 0;
  let cashTotal      = 0;
  let gpayTotal      = 0;
  let pendingCount   = 0;
  let collectedCount = 0;

  for (const line of lines) {
    if (line.isPending) {
      pendingCount++;
    } else {
      collectedCount++;
      totalCollected += line.amount;
      if (line.paymentMethod === 'GPAY') {
        gpayTotal += line.amount;
      } else {
        cashTotal += line.amount;
      }
    }
  }

  return {
    totalCollected,
    cashTotal,
    gpayTotal,
    pendingCount,
    collectedCount,
    totalLines: lines.length,
  };
}
