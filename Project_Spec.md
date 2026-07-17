# Textile Manufacturing Accounting System — Project Spec

## 1. Business Context

Replacing an existing desktop accounting/ERP system used by a textile **grey fabric manufacturing** business (looms). The old system runs as two **independent** desktop installs (home PC — billing/ledger only, office PC — full inventory) under one company. This project replaces both with **one web application backed by one shared database**, so both locations always see live, synced data.

Core business flows: raw yarn + sizing/dyeing chemical purchases → weaving on looms → grey fabric sales, with GST compliance, broker/agent commissions on deals, party-wise credit limits and rates, and advances collected against orders before delivery.

## 2. Tech Stack (do not deviate without discussion)

- **Frontend:** React + Vite
- **Backend:** Node.js + Express (REST API)
- **Database:** PostgreSQL (required — ACID transactions are non-negotiable for a ledger)
- **Auth:** JWT-based sessions, role-based access control (see §6)
- **Hosting (later):** Railway or Render for MVP; revisit at scale

## 3. Non-Negotiable Design Principles

1. **Master-first, select-don't-type.** Every transaction field referencing a party, item, agent, transporter, or account must be a search-select from an existing master record — never free text. If the record doesn't exist, the user creates it in the master first, then returns to the transaction. This is the single most important rule carried over from the old system; it's what keeps the ledger clean.
2. **Single ledger engine, single source of truth.** Every module (sales, purchases, inventory, payments) posts double-entry journal lines into one central `journal_entries` table. No module maintains its own separate "balance." Reports are always computed from the ledger, never cached separately.
3. **One company, one database, role-based views.** No per-location installs. Inventory visibility/editing is a *permission*, not a separate build.
4. **Every monetary transaction is auditable.** Store created_by, created_at, and an edit/delete audit trail (mirrors the old system's "Audit Trail Report").

## 4. Database Schema — Phase 1 Core

```sql
-- Chart of Accounts
account_groups (id, name, parent_group_id, main_group)  -- Assets/Liabilities/Income/Expense hierarchy
accounts (id, name, group_id, opening_balance, opening_balance_type, is_party, gst_number, credit_limit, address, phone)

-- Ledger engine (the heart of the system)
journal_entries (id, entry_date, voucher_type, voucher_no, narration, created_by, created_at)
journal_lines (id, journal_entry_id, account_id, debit_amount, credit_amount)

-- Items & Inventory
item_groups (id, name)
items (id, name, group_id, unit, hsn_code, opening_stock, opening_stock_value)
item_consumption_ratios (id, finished_item_id, raw_item_id, qty_per_unit)  -- BOM equivalent
stock_movements (id, item_id, movement_type[purchase/sale/production_in/production_out/adjustment], qty, reference_voucher_id, department_id)
departments (id, name)  -- loom shed / unit-wise stock split

-- Parties & pricing
party_item_rates (id, account_id, item_id, rate)
```

## 5. Database Schema — Phase 2/3 (Transactions, GST, Orders)

```sql
-- Orders & Advances
sale_orders (id, order_no, party_id, order_date, status)
sale_order_lines (id, sale_order_id, item_id, qty, rate)
purchase_orders (id, order_no, party_id, order_date, status)

advances (id, account_id, sale_order_id, amount, date, adjusted_amount, remarks)  -- "Upar Entry" equivalent

-- Invoices
sales_invoices (id, invoice_no, party_id, invoice_date, sale_order_id, agent_id, subtotal, sgst, cgst, igst, total, irn, eway_bill_no)
sales_invoice_lines (id, sales_invoice_id, item_id, qty, rate, discount, sgst_amt, cgst_amt, igst_amt, amount)

purchase_invoices (id, invoice_no, party_id, invoice_date, bill_type, subtotal, sgst, cgst, igst, total)
purchase_invoice_lines (id, purchase_invoice_id, item_id, qty, rate, sgst_amt, cgst_amt, igst_amt, amount)

-- Agents / Brokers
agents (id, name, commission_pct)
-- invoices reference agent_id; commission report = sum(invoice.total * agent.commission_pct) grouped by agent
```

Every invoice save must also write matching rows into `journal_entries` / `journal_lines` (e.g., Sales Invoice → Dr. Party, Cr. Sales + Cr. GST payable). This is where the "single source of truth" rule gets enforced in code.

## 6. Roles & Permissions

- **Admin (Dad / Owner):** full access.
- **Office/Inventory role:** can view & edit stock, production entries, full billing.
- **Billing-only role:** sales/purchase/payment entry, ledger view — no inventory edit. (Replaces the "home PC" install.)
- **Accountant:** reports, GST, reconciliation — no delete permissions.

## 7. Module List (mapped from old software)

| Module | Old software equivalent |
|---|---|
| Account/Group/Item Masters | Masters menu |
| Ledger Engine | (implicit — this is new/improved) |
| Cash/Credit Sales & Purchase | Transactions → Sales/Purchase Bills Entry |
| Sale/Purchase Orders + Advances | Order Book, Upar Entry |
| Inventory + Consumption Ratio | Item Master, Item Consumption Ratio Master/Report |
| GST (invoice, e-way, e-invoice, GSTR reports) | GST Reports menu |
| Outstanding + Interest on overdue | Analysis → Outstanding Reports |
| Broker/Agent Commission | Analysis → Broker (Party Wise) Report |
| Final Reports (Trial Balance, P&L, Balance Sheet, Cash Flow) | Reports → Final Reports |
| Audit Trail | Analysis → Audit Trail Report |

## 8. Build Phases — Give These to Antigravity as Separate Directives

**Phase 1 — Ledger Foundation**
Build §4 schema. Implement journal posting logic + running balance calculation. Write a test that creates a sample transaction and verifies debits = credits and account balances update correctly. No UI required yet beyond a minimal test harness.

**Phase 2 — Core Transactions & Masters UI**
Master CRUD screens (Account, Item, Party) with search-select components reused everywhere. Cash/Credit Sales and Purchase entry screens posting into the ledger. Enforce "select don't type" on every relevant field.

**Phase 3 — Reports**
Ledger view, Trial Balance, P&L, Balance Sheet, Outstanding (with interest calc). Use these to validate Phase 1's posting logic — if Trial Balance doesn't tally, fix the ledger engine before proceeding.

**Phase 4 — Inventory & Production**
Stock movements, department-wise stock, Item Consumption Ratio, stock valuation.

**Phase 5 — GST, Orders, Advances, Brokers**
GST fields on invoices, e-way bill/e-invoice integration hooks, Sale/Purchase Orders, Advances (Upar Entry) with adjustment-against-order logic, Agent commission tracking/report.

**Phase 6 — Data Migration & Parallel Run**
Import tooling from old software's exports (CSV/Excel). Run new system alongside old for one full GST filing cycle before cutover.

## 9. Open Questions to Resolve Before/During Build

- Exact GST registration details (regular/composition scheme) — affects invoice fields.
- Whether e-invoicing (IRN) applies (depends on turnover threshold — verify current rule at build time).
- Confirm "Upar Entry" behavior with Dad once a working version exists (currently assumed: advance against Sale Order, adjustable against final invoice).
