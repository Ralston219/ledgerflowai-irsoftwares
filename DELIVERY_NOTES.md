# LedgerFlow — Delivery Notes

**Project:** LedgerFlow — Finance Collection Operations Platform
**Project Reference:** IRS-2026-LF-002
**Client:** Sam Yesudas (Kerala, India)
**Developer:** IR Softwares (irsoftwares.in)
**Live URL:** https://ledgerflowai.vercel.app
**Repository:** github.com/Ralston219/ledgerflowai (owned by IR Softwares)
**Delivery Date:** 21 May 2026

---

## ✅ Delivered Features

### Core Operations
- **Dashboard** — KPIs, agent activity, recent imports, alerts overview
- **Borrowers** — list with search by name/route/phone/agent, agent + balance filters, "Showing X of Y" counter, route number on Add Borrower form
- **Borrower Detail** — editable ledger, merge support, route snapshot, lineage chain
- **Loans** — list, detail, close-loan flow, merge models
- **Agents** — CRUD, route area, alias, activation toggle
- **Settings** — daily email subscription, last-sent status banner, send-test button
- **Audit Log** — every mutation logged with user_id, action, old/new data

### WhatsApp Smart Import (AI Parser)
- OpenRouter-powered AI parser for messy WhatsApp text
- Pre-split logic for no-newline messages
- Summary block extraction (Total / Gpay / Fuel / Balance)
- Smart matcher 90%+ accuracy (suffix stripping, Soundex, transliteration, alias-aware)
- Inline resolver for unmatched rows: **Match Existing / Create New Borrower / Skip Row**
- **Bulk Create** with preview modal, duplicate detection, editable name/route/principal
- Import drafts (resume / discard)
- Import history page with **delete any import** (drafts + committed with full balance reversal)

### Reports & Exports
- **Daily Report** — date page with editable collections (inline edit + delete with balance recalc)
- **Financial Report** — KPIs, filterable table, inline editing, **6 export types**:
  - Daily (Excel + PDF)
  - Agent-wise Daily (Excel + PDF)
  - Weekly (Excel + PDF)
  - Monthly (Excel + PDF)
  - Overall (Excel + PDF)
  - Pending Borrowers (Excel + PDF)
- All exports use **ExcelJS** for proper styling (colors, borders, formats, freeze panes, autofilter) and **jsPDF + autoTable** for branded PDFs
- Grouped by agent with subtotals where applicable

### Alerts
- Auto-generation via `generate_alerts` RPC (overdue, near-default, route mismatches)
- Search, date, type filters
- Excel export with full alert details

### Scheduled Operations
- **Vercel Cron** at 7 AM IST (1:30 AM UTC) → Resend email with .xlsx attachment
- Last-sent status visible in Settings UI
- `?date=YYYY-MM-DD` query param for manual trigger / testing

### Branding
- IR Softwares branded sidebar footer (Designed & Developed by IR Softwares)
- Brand palette: dark blue (#1F4E79), emerald (#10B981), amber (#F59E0B)
- MSME footer: UDYAM-TN-37-0055088

---

## 🗄 Database Migrations (11 total)

All migrations applied to production Supabase project:

| # | Migration | Purpose |
|---|-----------|---------|
| 001 | `add-import-delete-policies.sql` | DELETE RLS for imports + import_rows |
| 002 | `commit-with-resolutions.sql` | Atomic commit RPC with inline resolutions |
| 003 | `merge-borrowers.sql` | Borrower merge support |
| 004 | `fix-total-borrowers-count.sql` | Fix total_borrowers count in daily_reports |
| 005 | `merge-route-snapshot.sql` | Snapshot route_number at merge time |
| 006 | `imports-fuel-expense.sql` | Persist fuel expense |
| 007 | `fix-gpay-from-summary.sql` | GPay reconciliation from agent summary |
| 008 | `auto-generate-alerts.sql` | Initial generate_alerts RPC |
| 008b | `fix-generate-alerts.sql` | Defensive ENUM casts + null guards |
| 009 | `annotate-mismatched-route-overrides.sql` | Audit annotations for route mismatches |
| 010 | `add-delete-policies-collections-daily-reports.sql` | DELETE RLS for committed imports |

---

## 🔑 Environment Variables (set on Vercel)

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side privileged key |
| `OPENROUTER_API_KEY` | AI parser |
| `RESEND_API_KEY` | Daily email export |
| `RESEND_FROM_EMAIL` | Sender address |
| `CRON_SECRET` | Authorizes /api/cron/* endpoints |

---

## 🧪 Production Smoke Test Checklist

Before final handover, verify on https://ledgerflowai.vercel.app:

- [ ] Login works
- [ ] Dashboard loads with current KPIs
- [ ] Add Borrower with route number → loan appears with that route
- [ ] WhatsApp Import → Parse → Verify → Save Draft → Commit
- [ ] Bulk Create modal shows duplicate detection on familiar names
- [ ] Inline resolver (Create / Match / Skip) saves correctly
- [ ] Import History → Delete a test draft (confirm modal appears)
- [ ] Reports/[date] → Edit a collection (balance recalculates)
- [ ] Reports/[date] → Delete a collection (balance restores)
- [ ] Financial Report → Each of the 6 exports downloads in both Excel and PDF
- [ ] Settings → Send Test Email arrives at subscribed address
- [ ] Alerts → Generate Alerts button populates the list
- [ ] Sidebar footer shows "Designed & Developed by IR Softwares.in"

---

## 📦 Documentation Suite

All client-facing documents in the project root:

- `LedgerFlow_Client_Guide.txt`
- `LedgerFlow_Client_Presentation.pptx` (24 slides, animated)
- `LedgerFlow_Final_Project_Report.docx`
- `LedgerFlow_How_To_Use_Guide.docx`
- `LedgerFlow_Payment_Receipt.docx`
- `LedgerFlow_Final_Closing_Agreement.docx` ⚖️ (legal)

---

## 🤝 Post-Launch Support

- **3-month complimentary support** from go-live date
- Covers: bug fixes, minor adjustments, usage guidance
- Post-window pricing: Rs. 999/month or Rs. 2,499/quarter
- Bug fixes (one-off): Rs. 750 per reported issue
- AI Parser annual subscription renewal: Rs. 7,899/year (first due May 2027)

---

## ⚖️ Licensing

Per the Final Closing Agreement (Clauses 4–6):

- **License:** Personal use only — Sam Yesudas's own daily microfinance collection operations
- **Prohibited:** Reselling, sublicensing, SaaS deployment, white-labelling
- **Commercial licensing:** Available at 15× base cost (Rs. 3,08,970) + custom features at cost + 25% PM fee — contact IR Softwares
- **Repository:** github.com/Ralston219/ledgerflowai owned perpetually by IR Softwares
- **Breach:** Liquidated damages Rs. 3,08,970 + legal action under IT Act 2000, Copyright Act 1957, Indian Contract Act 1872

---

## 🛡 Trust & Brand

**IR Softwares** — *Trusted. Transparent. Technical.*
MSME-registered: **UDYAM-TN-37-0055088**
Founder: Ralston Selva N K | Chennai, Tamil Nadu, India
Web: irsoftwares.in
