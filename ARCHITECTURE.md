# ChitManager — System Architecture & Financial Invariants

## 1. Product Definition & Operating Model

ChitManager is a single-organizer administrative platform for operating Chit Funds (both **Friendship Chits** and **Auction Chits**).

- **Access Model**: Single organizer/admin login only (JWT-authenticated). Members do not have accounts or login access.
- **Multi-Group Operations**: Multiple chit groups can run concurrently. A member can participate in one or more chit groups (and hold multiple slots if permitted by a group's rules), with group-specific balances and histories.
- **Frontend-First Architecture**: Phases 2–7 implement the complete React UI backed by stateful mock repositories and pure domain calculation engines. Phases 8–9 swap the data layer to Express + MongoDB + Redis/BullMQ without rewriting UI components.

---

## 2. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS v3, React Router v6, Axios, Recharts, Lucide React |
| Backend | Node.js, Express, MongoDB Atlas, Mongoose, JWT (Phase 8) |
| Async & Messaging | Redis, BullMQ, MSG91 (SMS), WhatsApp Business Platform (Phase 9) |

---

## 3. Repository Directory Structure

```text
chitmanager/
├── package.json                  # Root workspace scripts
├── .gitignore
├── ARCHITECTURE.md               # System architecture and financial invariants
├── frontend/
│   ├── .env.example
│   ├── index.html                # Inter + JetBrains Mono fonts, app mount
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js        # Approved Enterprise Fintech design tokens
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── constants/            # Route paths, navigation metadata, enums
│       ├── styles/               # Global Tailwind entry & tabular-nums helpers
│       ├── layouts/              # Admin shell (fixed sidebar, top bar, content frame)
│       ├── components/           # Reusable UI primitives (design system)
│       ├── pages/                # 12 primary views + admin login
│       ├── domain/               # Pure financial calculation & validation functions
│       ├── data/                 # Stateful mock store (Phases 2–7)
│       ├── services/             # API client & service abstractions (swapped in Phase 8)
│       ├── hooks/                # Custom React hooks
│       └── utils/                # Formatting (currency, dates), export helpers
└── backend/
    ├── .env.example
    ├── package.json
    └── src/
        ├── app.js                # Express app configuration & middleware
        ├── server.js             # HTTP server entrypoint
        ├── config/               # Environment & DB/Redis connections
        ├── models/               # Mongoose schemas
        ├── routes/               # Express v1 route definitions
        ├── controllers/          # HTTP request handlers
        ├── services/             # Transactional business logic & ledger services
        ├── middleware/           # Auth (JWT), rate limiting, error handling
        ├── validators/           # Request schema validation
        ├── jobs/                 # BullMQ queues & workers (reminders, retries)
        └── utils/                # Pure calculation parity & audit helpers
```

---

## 4. Application Navigation & Planned Routes

| # | Section | Route |
|---|---|---|
| 1 | Dashboard | `/` |
| 2 | Members | `/members` |
| 3 | Chit Groups | `/chit-groups` |
| 4 | Monthly Collections | `/collections` |
| 5 | Initial Payments | `/initial-payments` |
| 6 | Auctions & Recipients | `/auctions` |
| 7 | Payouts | `/payouts` |
| 8 | Notifications | `/notifications` |
| 9 | Reports | `/reports` |
| 10 | Transactions | `/transactions` |
| 11 | Audit Logs | `/audit-logs` |
| 12 | Settings | `/settings` |
| — | Admin Login | `/login` |

---

## 5. Core Financial Entities & Invariants

Financial correctness relies on separating **obligations**, **cash receipts**, and **allocations**.

### 5.1 Three-Entity Ledger Model

1. **`InstallmentSchedule` (Amount Owed)**
   - Represents a specific scheduled obligation for an enrollment (member + group + cycle/month or initial payment obligation).
   - Tracks: `expectedAmount`, `allocatedAmount`, `outstandingAmount` (`expectedAmount - allocatedAmount`), `dueDate`, `status` (`upcoming`, `due`, `partial`, `paid`, `overdue`, `waived`).
   - `allocatedAmount` is always derived from active `PaymentAllocation` records; it is never updated arbitrarily without a matching allocation.

2. **`PaymentTransaction` (Actual Money Received)**
   - Represents an immutable cash/bank/UPI receipt (or compensating reversal) recorded by the admin.
   - Tracks: `transactionType` (`receipt`, `reversal`), `amount` (positive for receipt, negative or explicitly signed reversal linked via `reversedTransactionId`), `paymentMethod`, `referenceNumber`, `receivedAt`, `memberId`, `groupId`, `recordedBy`, `notes`.
   - **Append-Only Rule**: Financial transactions are never silently edited or deleted.

3. **`PaymentAllocation` (Linking Cash to Obligations)**
   - Maps a portion or full amount of a `PaymentTransaction` onto one or more `InstallmentSchedule` (or `InitialPayment` obligation) records.
   - Tracks: `transactionId`, `obligationType` (`installment` | `initial_payment`), `obligationId`, `allocatedAmount`, `createdAt`, `isReversed`, `reversalAllocationId`.
   - **Invariant**: For every receipt transaction, `sum(allocations.allocatedAmount) <= transaction.amount`. Any unallocated remainder is explicitly tracked as member/group unallocated credit (or disallowed by configuration), never lost.

### 5.2 Compensating Reversals & Audit Trail

- Mistakes in recorded payments or allocations MUST be corrected using a **compensating reversal transaction** (`transactionType: 'reversal'`, `reversedTransactionId: <originalId>`, `reason: <mandatory>`), accompanied by reversing `PaymentAllocation` entries that restore `InstallmentSchedule.outstandingAmount`.
- Every financial mutation, group rule change, member edit, auction finalization, and payout status transition writes an immutable `AuditLog` entry capturing `actor`, `action`, `entityType`, `entityId`, `beforeState`, `afterState`, `reason`, and `timestamp`.

### 5.3 Initial Payment Accounting Treatments

Each chit group explicitly configures its initial payment policy:
- **Mode**: `none` | `optional` | `mandatory`
- **Amount & Due Date**: Configurable per group, supporting partial and full payments.
- **Accounting Treatment** (must prevent double counting):
  1. `refundable_deposit`: Held as a security deposit; not credited toward monthly installment schedules; tracked separately for end-of-group refund/adjustment.
  2. `adjustable_last_installment` (or specific target installment): Recorded as an initial obligation/credit that settles the designated installment schedule without counting the same cash twice in total group collections.
  3. `separate_charge`: Recorded as a one-time administrative/joining fee separate from chit pool installments.
  4. `first_installment`: Directly settles Cycle 1 `InstallmentSchedule` rather than creating a duplicate Cycle 1 obligation.

### 5.4 Configurable Group Rules (No Hardcoded Universal Formulas)

- **Auction Chits**: Commission (percentage or flat), dividend pool calculation, dividend distribution basis (equal across all members vs non-prized members vs configurable rule), rounding policy (nearest rupee, floor, ceil, remainder handling), winner dividend eligibility, minimum/maximum bid bounds, and payout deductions are configured per group.
- **Friendship Chits**: Fixed monthly contribution, recipient order/assignment rules (scheduled rotation or admin-assigned per cycle), recipient contribution obligation after receiving pot, and late-fee rules (if any) are configured per group.
- **Pure Domain Functions**: All calculations live in pure, unit-tested functions under `src/domain/` (and mirrored in backend services). UI components only invoke domain helpers and display formatted results.
- **Precision**: Monetary calculations operate in integer minor units (paise) or strictly rounded decimal helpers to eliminate floating-point drift.

### 5.5 Separation of Winner Selection and Payout

- Selecting an auction winner or assigning a Friendship Chit recipient records an `AuctionCycle` / recipient entitlement.
- Actual money movement is tracked independently in `PayoutRecord` with explicit states: `pending` -> `approved` -> `disbursed` | `failed` (plus retry/re-approval metadata, `disbursementDate`, `paymentMethod`, `referenceDetails`, `confirmation`).
- Winner selection never marks a payout as `disbursed`.

---

## 6. Approved UI/UX Direction & Unslop Governance

- **Design Direction**: Premium Enterprise Fintech Dashboard (light workspace `#F5F7FA`, white card surfaces `#FFFFFF`, dark navy fixed sidebar `#17243A`, primary action `#356AE6`, primary text `#202B3C`, secondary text `#778397`, success `#16865C`, warning `#D99A28`, danger `#D94F4F`, border `#E5E9F0`).
- **Typography**: `Inter` for interface and headings, `tabular-nums` for all financial figures and table columns, `JetBrains Mono` optional for IDs/references.
- **Unslop Workflow**: Verified in global skills (`~/.gemini/config/skills/unslop`). During Phase 2 and Phase 7, real rendered screens are audited against `signs.md` and `tokens.md` while strictly preserving the approved Enterprise Fintech palette and architecture.

---

## 7. Phase Status

- **Phase 0 & Phase 1**: Completed — workspace verified, Unslop verified, Git initialized, root/frontend/backend scaffolding and architectural documentation created, frontend production build verified.
- **Next**: Phase 2 — Design system primitives and Admin Dashboard (pending user approval).
