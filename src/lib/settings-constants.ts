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
// LedgerFlow — Settings Constants
// src/lib/settings-constants.ts
//
// Kept separate from `settings-actions.ts` because Next.js
// enforces that `'use server'` files only export async functions.
// Client-side code (settings UI) imports these values directly.
// ============================================================

/** OpenRouter model ids offered in the AI Parser settings UI. */
export const AVAILABLE_AI_MODELS = [
  { id: 'google/gemini-2.0-flash-exp:free',       label: 'Gemini 2.0 Flash (free)' },
  { id: 'google/gemini-2.5-flash-preview',        label: 'Gemini 2.5 Flash (preview)' },
  { id: 'anthropic/claude-3.5-haiku',             label: 'Claude 3.5 Haiku' },
  { id: 'openai/gpt-4o-mini',                     label: 'GPT-4o mini' },
] as const;

export type AIModelId = (typeof AVAILABLE_AI_MODELS)[number]['id'];

/** Row shape returned by `listUsersAction`. */
export interface UserRow {
  id:         string;
  fullName:   string;
  role:       'admin' | 'finance_manager' | 'accountant';
  isActive:   boolean;
  createdAt:  string;
}
