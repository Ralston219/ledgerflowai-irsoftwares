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

// Next.js 16 renamed `middleware.ts` to `proxy.ts` and the exported
// function from `middleware` to `proxy`. The runtime semantics are
// the same. See https://nextjs.org/docs/messages/middleware-to-proxy

import { type NextRequest } from 'next/server';
import { updateSession } from '@/db/supabase/middleware';

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    // Exclude static files, image extensions, and API routes (especially cron)
    '/((?!api|_next/static|_next/image|favicon.ico|watermark.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
