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
// LedgerFlow — Borrower / Loan Matcher
// src/lib/matcher.ts
//
// Takes parsed WhatsApp lines and matches them against active loans
// from the database. Primary key: route_number. Confidence is then
// refined by a multi-signal name score:
//   • exact / substring equality (after transliteration normalization)
//   • token-set ratio (handles "Arun Dry Clean" ↔ "Arun")
//   • Soundex phonetic match for Indian names
//   • Levenshtein fallback for near-miss typos
//   • Alias matches get a small boost (aliases are pre-approved)
// ============================================================

import type {
  ParsedCollectionLine,
  DbLoan,
  DbBorrower,
  VerificationRow,
  RowStatus,
} from '@/types';

// ----------------------------------------------------------------
// Name normalization (transliteration-aware)
// ----------------------------------------------------------------

/**
 * Normalize a name for comparison. Handles common South-Indian
 * transliteration drift:
 *   "Sabin Das" ↔ "Sabindas"   → space collapse
 *   "Mohammed" ↔ "Mohammad"    → consonant-heavy sound-alikes
 *   "Vinod"    ↔ "Vinoth"      → th→d
 *   "Kumar"    ↔ "Kumaar"      → aa→a
 */
function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')     // strip punctuation/emoji
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Common business/location suffixes that agents append to names
 * for their own reference but aren't part of the borrower's actual name.
 * Stripping these improves matching significantly.
 */
const BUSINESS_SUFFIXES = /\b(hotel|mob|mobile|shop|store|cafe|restaurant|bakery|medical|medicals|medi|auto|taxi|car\s*wash|juice|fruits|grapes|fish|tyre|tyres|saloon|salon|beauty|parlour|parlor|petrol|diesel|pump|lottery|snacks|curry|dry\s*clean|ac|park|print|flex|disc|decoration|cabinet|bobbys|bobby|stitching|botique|boutique|anganavadi|lawrance|lawrence)\b/gi;

/**
 * Strip business suffixes from a name for better matching.
 * "Niyas cabinet" → "Niyas", "Shibin mob" → "Shibin"
 */
function stripSuffixes(name: string): string {
  return name.replace(BUSINESS_SUFFIXES, '').replace(/\s+/g, ' ').trim();
}

/** Collapsed form for substring / transliteration comparisons. */
function collapsedName(normalized: string): string {
  return normalized
    .replace(/\s+/g, '')
    // common transliteration swaps (apply in order)
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/sh/g, 's')
    .replace(/ck/g, 'k')
    .replace(/ee/g, 'i')              // "haseena" → "hasina"
    .replace(/oo/g, 'u')              // "soumya" → "sumya"
    .replace(/aa/g, 'a')              // "kumaar" → "kumar"
    .replace(/([a-z])\1+/g, '$1')     // collapse doubled letters
    .replace(/[aeiou]$/g, '');        // drop trailing vowel: "vinoda"→"vinod"
}

// ----------------------------------------------------------------
// Soundex (classic, 4-char code)
// Works reasonably for Indian English-transliterated names.
// ----------------------------------------------------------------
function soundex(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (!s) return '';

  const firstLetter = s[0];
  const codes: Record<string, string> = {
    B: '1', F: '1', P: '1', V: '1',
    C: '2', G: '2', J: '2', K: '2', Q: '2', S: '2', X: '2', Z: '2',
    D: '3', T: '3',
    L: '4',
    M: '5', N: '5',
    R: '6',
  };

  let out = firstLetter;
  let prevCode = codes[firstLetter] ?? '';

  for (let i = 1; i < s.length && out.length < 4; i++) {
    const code = codes[s[i]] ?? '';
    if (code && code !== prevCode) out += code;
    // H and W don't break sequence; vowels reset the prev-code
    if (s[i] !== 'H' && s[i] !== 'W') prevCode = code;
  }

  return (out + '000').slice(0, 4);
}

// ----------------------------------------------------------------
// Levenshtein distance
// ----------------------------------------------------------------
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
  }
  return dp[m][n];
}

// ----------------------------------------------------------------
// Name similarity score (0–100)
// Combines multiple signals so that agreement across several cheap
// heuristics converges on a high score, while a single-signal match
// stays moderate.
// ----------------------------------------------------------------
export function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;

  const normA = normalizeName(a);
  const normB = normalizeName(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 100;

  const collA = collapsedName(normA);
  const collB = collapsedName(normB);
  if (collA && collA === collB) return 95;

  // ---- Pre-process: try with suffixes stripped ----
  const strippedA = normalizeName(stripSuffixes(a));
  const strippedB = normalizeName(stripSuffixes(b));
  const collStrippedA = collapsedName(strippedA);
  const collStrippedB = collapsedName(strippedB);

  // If stripped forms match exactly, high confidence
  if (strippedA && strippedB && strippedA === strippedB) return 95;
  if (collStrippedA && collStrippedB && collStrippedA === collStrippedB) return 92;

  // ---- Signal 1: substring containment ----
  let containScore = 0;
  if (normA.includes(normB) || normB.includes(normA)) {
    const shorter = Math.min(normA.length, normB.length);
    const longer  = Math.max(normA.length, normB.length);
    containScore  = Math.round((shorter / longer) * 95);
  } else if (collA && collB && (collA.includes(collB) || collB.includes(collA))) {
    const shorter = Math.min(collA.length, collB.length);
    const longer  = Math.max(collA.length, collB.length);
    containScore  = Math.round((shorter / longer) * 88);
  }
  // Also check stripped forms for containment
  if (strippedA && strippedB) {
    if (strippedA.includes(strippedB) || strippedB.includes(strippedA)) {
      const shorter = Math.min(strippedA.length, strippedB.length);
      const longer  = Math.max(strippedA.length, strippedB.length);
      containScore  = Math.max(containScore, Math.round((shorter / longer) * 93));
    }
  }

  // ---- Signal 2: token-set ratio (handles "Arun Dry Clean" ↔ "Arun") ----
  const tokensA = new Set(normA.split(/\s+/).filter(Boolean));
  const tokensB = new Set(normB.split(/\s+/).filter(Boolean));
  let tokenScore = 0;
  if (tokensA.size > 0 && tokensB.size > 0) {
    let shared = 0;
    for (const t of tokensA) {
      if (tokensB.has(t)) { shared++; continue; }
      // Also count a prefix-match token as shared (e.g. "arun" ↔ "aruns")
      for (const tb of tokensB) {
        if (t.length >= 3 && tb.length >= 3 && (t.startsWith(tb) || tb.startsWith(t))) {
          shared += 0.8;
          break;
        }
      }
    }
    const denominator = Math.max(tokensA.size, tokensB.size);
    tokenScore = Math.round((shared / denominator) * 90);
  }

  // ---- Signal 3: Soundex phonetic match on first tokens ----
  const firstTokA = normA.split(/\s+/)[0] || '';
  const firstTokB = normB.split(/\s+/)[0] || '';
  const phoneticScore =
    firstTokA && firstTokB && soundex(firstTokA) === soundex(firstTokB) ? 72 : 0;

  // ---- Signal 4: Levenshtein on collapsed forms ----
  const maxLen = Math.max(collA.length, collB.length) || 1;
  const dist = levenshtein(collA, collB);
  const levScore = Math.round(((maxLen - dist) / maxLen) * 70);

  // ---- Signal 5: First-name match (strong indicator for Indian names) ----
  // If the first word of both names matches (or is phonetically similar),
  // that's a very strong signal even if the rest differs.
  let firstNameScore = 0;
  if (firstTokA.length >= 3 && firstTokB.length >= 3) {
    const collFirst1 = collapsedName(firstTokA);
    const collFirst2 = collapsedName(firstTokB);
    if (collFirst1 === collFirst2) {
      firstNameScore = 85;
    } else if (collFirst1.startsWith(collFirst2) || collFirst2.startsWith(collFirst1)) {
      const shorter = Math.min(collFirst1.length, collFirst2.length);
      const longer  = Math.max(collFirst1.length, collFirst2.length);
      if (shorter >= 3 && shorter / longer >= 0.7) {
        firstNameScore = 78;
      }
    } else if (soundex(firstTokA) === soundex(firstTokB)) {
      // Phonetic first-name match: "Saheer" ↔ "Shaheer"
      const firstDist = levenshtein(collFirst1, collFirst2);
      if (firstDist <= 2) firstNameScore = 75;
      else firstNameScore = 65;
    }
  }

  // ---- Signal 6: Stripped-name Levenshtein (handles suffix noise) ----
  let strippedLevScore = 0;
  if (collStrippedA && collStrippedB) {
    const sMaxLen = Math.max(collStrippedA.length, collStrippedB.length) || 1;
    const sDist = levenshtein(collStrippedA, collStrippedB);
    strippedLevScore = Math.round(((sMaxLen - sDist) / sMaxLen) * 78);
  }

  // Blend: the final score is the max of the individual signals, with a
  // small bonus when multiple signals agree on "likely match" (≥55).
  const signals = [containScore, tokenScore, phoneticScore, levScore, firstNameScore, strippedLevScore];
  const best    = Math.max(...signals);
  const agree   = signals.filter(s => s >= 55).length;
  const bonus   = agree >= 3 ? 8 : agree >= 2 ? 5 : 0;

  return Math.min(100, Math.max(0, best + bonus));
}

// ----------------------------------------------------------------
// Build a lookup map from loans for fast matching
// ----------------------------------------------------------------
export interface LoanLookup {
  byRoute:   Map<number, DbLoan>;
  allLoans:  DbLoan[];
}

export function buildLoanLookup(loans: DbLoan[]): LoanLookup {
  const byRoute = new Map<number, DbLoan>();
  for (const loan of loans) {
    if (loan.route_number !== null && loan.route_number !== undefined) {
      // If multiple loans share a route, prefer the ACTIVE one
      const existing = byRoute.get(loan.route_number);
      if (!existing || (loan.status === 'ACTIVE' && existing.status !== 'ACTIVE')) {
        byRoute.set(loan.route_number, loan);
      }
    }
  }
  return { byRoute, allLoans: loans };
}

// ----------------------------------------------------------------
// Score a borrower's name + aliases against a parsed name.
// Returns the best score and whether the hit was an alias.
// ----------------------------------------------------------------
function scoreBorrower(
  parsedName: string,
  borrower: DbBorrower | undefined,
): { score: number; viaAlias: boolean } {
  if (!borrower) return { score: 0, viaAlias: false };

  const nameScore = nameSimilarity(parsedName, borrower.name || '');
  let bestAlias = 0;
  for (const alias of borrower.aliases ?? []) {
    const s = nameSimilarity(parsedName, alias.alias_name);
    if (s > bestAlias) bestAlias = s;
  }

  // Aliases are curated by managers → treat a strong alias match as
  // slightly more trustworthy than a similar-strength name match.
  const aliasBoosted = bestAlias >= 80 ? Math.min(100, bestAlias + 3) : bestAlias;
  return aliasBoosted >= nameScore
    ? { score: aliasBoosted, viaAlias: true }
    : { score: nameScore,    viaAlias: false };
}

// ----------------------------------------------------------------
// Match a single parsed line against the loan lookup
// ----------------------------------------------------------------
export interface MatchResult {
  loan:         DbLoan | null;
  borrower:     DbBorrower | null;
  confidence:   number;        // 0–100
  status:       RowStatus;
  errorMessage: string | null;
}

export function matchLine(
  line: ParsedCollectionLine,
  lookup: LoanLookup,
): MatchResult {
  const { routeNumber, name } = line;
  let bestLoan:       DbLoan | null = null;
  let bestConfidence  = 0;
  let bestNote:       string | null = null;

  // ─── Primary: exact route number match ─────────────────────────
  if (routeNumber !== null) {
    const routeLoan = lookup.byRoute.get(routeNumber);
    if (routeLoan) {
      const { score: nameScore } = scoreBorrower(name, routeLoan.borrower);
      // Also try with suffix stripped for better matching
      const strippedName = stripSuffixes(name);
      const strippedScore = strippedName !== name
        ? scoreBorrower(strippedName, routeLoan.borrower).score
        : 0;
      const effectiveNameScore = Math.max(nameScore, strippedScore);

      // Confidence model driven by agreement between route and name:
      //   nameScore ≥ 80  → 92–98 (strong agreement)
      //   nameScore ≥ 40  → 82–88 (route match, fuzzy name — acceptable)
      //   nameScore ≥ 1   → 65    (route match, weak name — flag)
      //   nameScore = 0   → 55    (route match but no name signal at all)
      let confidence: number;
      let note: string | null = null;
      if (effectiveNameScore >= 80) {
        confidence = Math.min(98, 88 + Math.round((effectiveNameScore - 80) / 2));
      } else if (effectiveNameScore >= 40) {
        confidence = 80 + Math.round((effectiveNameScore - 40) / 6);
      } else if (effectiveNameScore > 0) {
        confidence = 65;
        note = `Route #${routeNumber} matched but name differs (${effectiveNameScore}%) — verify.`;
      } else {
        confidence = 55;
        note = `Route #${routeNumber} matched but name "${name}" doesn't resemble "${routeLoan.borrower?.name ?? '?'}".`;
      }

      bestLoan       = routeLoan;
      bestConfidence = confidence;
      bestNote       = note;
    }
  }

  // ─── Secondary: name-only fuzzy search across ALL loans ────────
  // Runs when: route didn't produce a strong match, OR no route was
  // given at all. We scan every loan (including closed) and keep the
  // top match if it beats the current best.
  if (bestConfidence < 85) {
    let nameOnlyBest:  DbLoan | null = null;
    let nameOnlyScore = 0;

    // Try both the raw name and the suffix-stripped version
    const strippedName = stripSuffixes(name);
    const namesToTry = strippedName !== name ? [name, strippedName] : [name];

    for (const loan of lookup.allLoans) {
      // Include CLOSED loans too but with a small penalty
      const statusPenalty = loan.status === 'ACTIVE' ? 0 : 5;

      for (const tryName of namesToTry) {
        const { score } = scoreBorrower(tryName, loan.borrower);
        const adjusted = score - statusPenalty;
        if (adjusted > nameOnlyScore) {
          nameOnlyScore = adjusted;
          nameOnlyBest  = loan;
        }
      }
    }

    // Only replace the route-based match if the name-only score is
    // meaningfully higher (otherwise trust the route).
    if (nameOnlyBest && nameOnlyScore > bestConfidence + 5) {
      bestLoan       = nameOnlyBest;
      bestConfidence = Math.min(92, nameOnlyScore);  // cap name-only at 92
      bestNote       = routeNumber !== null
        ? `No route #${routeNumber} found for this agent. Matched by name instead.`
        : null;
    }
  }

  // ─── Status ────────────────────────────────────────────────────
  let status: RowStatus;
  let errorMessage: string | null = bestNote;

  if (bestLoan && bestConfidence >= 80) {
    status = 'matched';
  } else if (bestLoan && bestConfidence >= 50) {
    status       = 'matched';        // match kept but UI will amber-flag via confidence color
    errorMessage = errorMessage ?? `Low confidence (${bestConfidence}%) — verify.`;
  } else if (bestLoan) {
    status       = 'unmatched';
    errorMessage = `Weak match (${bestConfidence}%) — manual review required.`;
  } else {
    status         = 'unmatched';
    errorMessage   = `No loan found for route #${routeNumber ?? '?'} / name "${name}".`;
    bestLoan       = null;
    bestConfidence = 0;
  }

  return {
    loan:         bestLoan,
    borrower:     bestLoan?.borrower ?? null,
    confidence:   bestConfidence,
    status,
    errorMessage,
  };
}

// ----------------------------------------------------------------
// Match all parsed lines and return VerificationRows
// ----------------------------------------------------------------
export function matchAllLines(
  lines: ParsedCollectionLine[],
  lookup: LoanLookup,
): VerificationRow[] {
  return lines.map(line => {
    const result = matchLine(line, lookup);
    return {
      lineNumber:       line.lineNumber,
      rawLine:          line.rawLine,
      parsedRouteName:  `#${line.routeNumber ?? '?'} ${line.name}`,
      parsedAmount:     line.amount,
      isPending:        line.isPending,
      paymentMethod:    line.paymentMethod,
      matchedLoan:      result.loan,
      matchedBorrower:  result.borrower,
      confidenceScore:  result.confidence,
      status:           result.status,
      errorMessage:     result.errorMessage,
      overrideAmount:   null,
      overrideLoanId:   null,
    };
  });
}
