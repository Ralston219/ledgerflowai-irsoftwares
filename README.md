# LedgerFlow — Finance Collection Operations Platform

> **Branded source release for Sam Yesudas**
> Project Reference: `IRS-2026-LF-002`
> Snapshot Date: `2026-05-23`

---

## ⚠️  License Notice

This source code is licensed to **Sam Yesudas** for **personal use only**.

- ❌ **NOT permitted:** resale, SaaS deployment, sublicensing, white-labeling, or any commercial use
- ✅ **Permitted:** running for the Licensee's own microfinance collection operations
- 💼 **Commercial licensing:** 15× base cost (Rs. 3,08,970) + custom features at cost — contact [irsoftwares.in](https://irsoftwares.in)

See [`LICENSE`](./LICENSE) and the binding `LedgerFlow_Final_Closing_Agreement.docx` for full terms.

---

## 🏢 Designed & Developed by IR Softwares

- **Web:** [irsoftwares.in](https://irsoftwares.in)
- **MSME:** UDYAM-TN-37-0055088
- **Founder:** Ralston Selva N K
- **Location:** Chennai, Tamil Nadu, India
- **Tagline:** *Trusted. Transparent. Technical.*

---

## 🚀 Live Application

- **Production URL:** https://ledgerflowai.vercel.app
- **Database:** Supabase (managed)
- **Email automation:** Resend (daily 7 AM IST cron)

---

## 📚 Documentation

The following documents accompany this release:

| File | Purpose |
|------|---------|
| `LedgerFlow_Final_Project_Report.docx` | Formal handover report |
| `LedgerFlow_How_To_Use_Guide.docx` | End-user manual |
| `LedgerFlow_Client_Presentation.pptx` | 24-slide branded walkthrough |
| `LedgerFlow_Client_Guide.txt` | Plain-text quick-start guide |
| `LedgerFlow_Final_Closing_Agreement.docx` | **Binding legal terms** |
| `LedgerFlow_Payment_Receipt.docx` | Final payment receipt |

---

## 🛠 Technical Stack

- **Framework:** Next.js 16 (Turbopack, Server Actions)
- **Language:** TypeScript
- **Database:** PostgreSQL via Supabase
- **AI:** OpenRouter (Claude / GPT for the WhatsApp parser)
- **Email:** Resend
- **Deployment:** Vercel
- **UI:** TailwindCSS, lucide-react icons

---

## 📦 Source Layout

```
ledgerflow/
├── src/
│   ├── app/                 → Next.js App Router (dashboard, login, api/cron)
│   ├── components/          → Shared UI (sidebar, topbar, calculator, etc.)
│   ├── db/                  → Supabase client wrappers
│   ├── lib/                 → Server actions, helpers, parsers
│   └── types/               → TypeScript types
├── migrations/              → SQL migrations (numbered 001-010)
├── public/                  → Static assets
└── schema.sql               → Reference DB schema
```

---

## ⚠️  Header Notice on Source Files

Every source file (`.ts`, `.tsx`, `.sql`, `.css`, `.py`) carries an embedded
license header identifying IR Softwares as the IP owner and Sam Yesudas as
the licensee. **Removing or altering these headers is prohibited.**

---

© 2026 IR Softwares. All rights reserved.
