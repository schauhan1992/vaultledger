# VaultLedger — Private Multi-Entity Ledger & Splitwise

[![CI](https://github.com/schauhan1992/vaultledger/actions/workflows/ci.yml/badge.svg)](https://github.com/schauhan1992/vaultledger/actions/workflows/ci.yml)
[![Live App](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-059669?style=flat)](https://schauhan1992.github.io/vaultledger/)

A zero-dependency, offline-first Web App & installable PWA built for partners running multiple companies, private encrypted ledgers, and Splitwise-style group trips.

## Quick Start (No Installation Needed)
- **Instant Open:** Double-click `index.html` in Chrome, Edge, Safari, or Firefox — works offline out of the box!
- **Install as Mobile / Desktop App (PWA):** Serve the folder over HTTP/HTTPS (e.g., via Netlify, Vercel, GitHub Pages, or a local server) and tap **"Add to Home Screen" / "Install App"**.

## Default Demo Credentials
- **App Lock PIN:** `1234` (changeable in Settings)
- **Secret Vault PIN:** `9999` (separate PIN to unlock hidden private ledgers — upgradeable to **AES-256-GCM encryption** in Settings)
- Pre-seeded with **3 Partners** (Alex, Daniel, Ryan), **5 Companies**, a **Coastal Trip 2026** (with friends Lucas & Maya), and a **Private Personal Vault** entity.

## Key Features Included
1. **Unlimited Entities:** Companies, Trip/Event Groups, Personal/1-on-1 Ledgers, and Hidden Secret Vaults.
2. **Master Ledger Dashboard:** Combined net partner position across all companies with a toggle to include/exclude trips & personal records.
3. **Full Movement Types:** Expense, Cash Given/Taken (Advance/Loan), Bank/UPI Transfer, Repayment/Settle Up, Income/Receipt, Capital In, Partner Drawing, and **Inter-Entity Linked Transfers** (auto-posts mirror entries in both companies).
4. **Full Splitwise Engine:** Equal, Exact, Percentage %, Shares/Ratios, Adjustment, **Multi-Payer**, and **Itemized Bill Split** — plus **Simplify Debts** (minimum cash-flow algorithm).
5. **Cash-in-Hand Tracking:** Live balance of cash, bank, UPI, and card movement per partner.
6. **Two-Party Handshake Confirmation & Immutable Audit Trail:** Pending/Confirmed/Disputed statuses, soft-deletes, and full edit history diff log.
7. **Smart Natural-Language Quick Add:** Type `"gave 50k cash to Daniel from Apex"` or `"1800 dinner equal Alex Daniel Ryan Coastal"`.
8. **Bitwarden-style Encrypted Card Vault:** Store credit, debit & virtual cards inside the **AES-256-GCM Secret Vault** (brand auto-detect, Luhn checksum validation, masked by default, 20-second auto-re-mask reveal, 30-second clipboard auto-clear, expiry badges, company linking, and zero plaintext on disk).
9. **Encrypted Logins & Bank Accounts Vault:** Store NetBanking/business bank accounts (account #, IFSC/routing, UPI ID, login & transaction PIN) and service passwords with a built-in cryptographic **Password Generator**.
10. **Reports & Sharing:** Formatted group summary copy, CSV/Excel export, Print-ready PDF statements, and AES-256 encrypted JSON Backup & Restore.
11. **Monthly Sign-Off Lock:** Lock past months so settled records can't be accidentally changed.

## Moving to Cloud Multi-Device Sync (Supabase / PostgreSQL)
All data is stored locally with integer precision (`amountPaise`) so your browser works immediately and offline. When you're ready for real-time sync across all 3 partners' phones, run `supabase/schema.sql` in a Supabase project and connect a sync adapter.
