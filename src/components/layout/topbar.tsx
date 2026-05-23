'use client';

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


import { Bell, Plus } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';

export function Topbar() {
  const pathname = usePathname();
  const router   = useRouter();

  const getTitle = () => {
    if (pathname === '/dashboard')                 return 'Dashboard';
    if (pathname === '/borrowers')                 return 'Borrowers';
    if (pathname === '/borrowers/new')             return 'Add Borrower';
    if (pathname.startsWith('/borrowers/'))        return 'Borrower Details';
    if (pathname === '/import')                    return 'Daily Collection Import';
    if (pathname === '/reports')                   return 'Financial Reports';
    if (pathname === '/agents')                    return 'Team Management';
    if (pathname === '/settings')                  return 'System Settings';
    return 'LedgerFlow';
  };

  // Quick action button per page
  const getAction = () => {
    if (pathname === '/borrowers') return (
      <button onClick={() => router.push('/borrowers/new')}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1a2744] hover:bg-blue-900 text-white text-[11px] font-bold uppercase tracking-widest rounded-lg transition-colors">
        <Plus size={12} /> Add Borrower
      </button>
    );
    if (pathname === '/import') return (
      <span className="text-[11px] text-slate-400 font-medium">Paste WhatsApp message to import collections</span>
    );
    return null;
  };

  return (
    <header className="fixed top-0 left-[260px] right-0 h-16 bg-white border-b border-slate-200 shadow-sm z-40 flex items-center justify-between px-6">
      <div className="flex items-center gap-4">
        <h2 className="text-base font-bold text-slate-800">{getTitle()}</h2>
        {getAction()}
      </div>

      <div className="flex items-center gap-3">
        <button className="relative p-2 hover:bg-slate-100 rounded-full transition-colors">
          <Bell size={18} className="text-slate-500" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full border border-white" />
        </button>
      </div>
    </header>
  );
}
