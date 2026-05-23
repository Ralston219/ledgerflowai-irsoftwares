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


import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Users, Upload, BarChart3, UserCog, Settings, LogOut,
  Banknote, Bell, History, FileSearch, GitMerge,
} from 'lucide-react';
import { logout } from '@/app/login/actions';

interface SidebarProps {
  userName?:    string;
  userEmail?:   string;
  alertsCount?: number;
}

export function Sidebar({ userName, userEmail, alertsCount = 0 }: SidebarProps) {
  const pathname = usePathname();

  const links = [
    { href: '/dashboard',      label: 'Dashboard',      icon: LayoutDashboard },
    { href: '/borrowers',      label: 'Borrowers',      icon: Users },
    { href: '/borrowers/merges', label: 'Merges',         icon: GitMerge },
    { href: '/loans',          label: 'Loans',          icon: Banknote },
    { href: '/import',         label: 'Import Data',    icon: Upload },
    { href: '/import/history', label: 'Import History', icon: History },
    { href: '/reports',        label: 'Reports',        icon: BarChart3 },
    { href: '/reports/financial', label: 'Financial Report', icon: Banknote },
    { href: '/alerts',         label: 'Alerts',         icon: Bell, badge: alertsCount },
    { href: '/agents',         label: 'Agents',         icon: UserCog },
    { href: '/settings',       label: 'Settings',       icon: Settings },
    { href: '/settings/audit', label: 'Audit Log',      icon: FileSearch },
  ];

  const initials = (userName ?? userEmail ?? 'U')
    .split(' ')
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const displayName  = userName || userEmail?.split('@')[0] || 'User';
  const displayEmail = userEmail ?? '';

  // Highlight parent route but NOT when a more specific link is active.
  // e.g. "/import" should not be active when "/import/history" is active.
  function isActiveLink(href: string): boolean {
    if (pathname === href) return true;
    if (!pathname.startsWith(href + '/')) return false;
    // Is there a sibling link that's a more specific match?
    const moreSpecific = links.some(l => l.href !== href && pathname.startsWith(l.href) && l.href.length > href.length);
    return !moreSpecific;
  }

  return (
    <aside className="fixed left-0 top-0 h-full w-[260px] bg-[#1a2744] flex flex-col py-8 shadow-xl z-50">
      {/* Logo */}
      <div className="px-6 mb-10">
        <h1 className="text-xl font-black text-white tracking-wider">LedgerFlow</h1>
        <p className="text-[11px] text-slate-400 uppercase tracking-widest font-semibold mt-1">Microfinance Management</p>
      </div>

      {/* Nav */}
      <nav className="flex-1 flex flex-col text-[13px] tracking-tight overflow-y-auto">
        {links.map((link) => {
          const isActive = isActiveLink(link.href);
          const Icon = link.icon;
          const showBadge = typeof link.badge === 'number' && link.badge > 0;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`py-3 px-5 flex items-center gap-3 transition-all duration-200 border-l-4 ${
                isActive
                  ? 'border-amber-400 bg-white/10 text-amber-400 font-semibold'
                  : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon size={18} />
              <span className="flex-1">{link.label}</span>
              {showBadge && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-bold bg-red-500 text-white rounded-full">
                  {link.badge! > 99 ? '99+' : link.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* User info + Logout */}
      <div className="px-4 mt-auto space-y-2 pt-4 border-t border-white/5">
        <div className="bg-white/5 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-amber-400 flex items-center justify-center text-[#1a2744] font-black text-xs shrink-0">
            {initials}
          </div>
          <div className="overflow-hidden flex-1">
            <p className="text-white text-xs font-semibold truncate">{displayName}</p>
            <p className="text-slate-400 text-[10px] truncate">{displayEmail}</p>
          </div>
        </div>

        <form action={logout}>
          <button
            type="submit"
            className="w-full flex items-center gap-3 px-4 py-2.5 text-slate-300 hover:bg-red-500/10 hover:text-red-400 transition-all duration-200 rounded-xl text-[13px] font-semibold border border-transparent hover:border-red-500/20"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </form>

        {/* Branding — Designed & Developed by IR Softwares */}
        <a
          href="https://irsoftwares.in"
          target="_blank"
          rel="noopener noreferrer"
          className="block mt-2 px-3 py-2.5 rounded-xl bg-gradient-to-br from-[#1F4E79]/40 to-[#10B981]/20 border border-white/5 hover:border-amber-400/40 transition-all duration-200 group"
          title="Visit IR Softwares"
        >
          <p className="text-[9px] text-slate-400 uppercase tracking-widest font-semibold leading-none">
            Designed &amp; Developed by
          </p>
          <p className="text-[12px] font-black mt-1 leading-none">
            <span className="text-white">IR</span>
            <span className="text-amber-400">Softwares</span>
            <span className="text-emerald-400">.in</span>
          </p>
          <p className="text-[8px] text-slate-500 mt-1 leading-none italic group-hover:text-slate-300 transition-colors">
            Trusted. Transparent. Technical.
          </p>
        </a>
      </div>
    </aside>
  );
}
