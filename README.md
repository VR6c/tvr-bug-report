# TVR - Bug Report — Bug & Issue Tracking System

Role-based bug and issue tracking application designed for Cambodia / Laos engineering and QA teams. All timestamps are stored in UTC and displayed/exported in **ICT (UTC+7)** (`Asia/Phnom_Penh`).

## Features

- **Role-Based Access Control (RBAC)**: Four roles (`REPORTER`, `PRODUCT_QA`, `DEVELOPER`, `ADMIN`) with server- and client-enforced permissions across reporting, triage, assignment, workflow transitions, export/import, and admin management.
- **Views & Workflows**:
  - **Bug Grid**: Paginated, filterable, sortable bug list with dashboard summary stats and Excel export.
  - **By Feature**: Per-feature KPI breakdown and ticket drill-down.
  - **New Report**: Bug submission form with ICT occurrence timestamp and attachment uploads.
  - **My Queue**: Personal queue for reported and assigned tickets.
  - **Admin Panel**: User directory, feature catalog management, and bulk Excel import.
- **Triage & Workflow State Machine**:
  - Classifications: `PENDING` (*Pending Triage*), `BUG` (*Bug*), `BY_DESIGN` (*By design*), `NEED_INFO` (*Need info*).
  - Status transitions: `NEW` → `TRIAGED` / `IN_PROGRESS` → `READY_FOR_QA` → `CLOSED` (with QA able to send `READY_FOR_QA` back to `IN_PROGRESS`).
- **Audit Trail & Notifications**: Immutable `AuditLog` entries on ticket edits and in-app `Notification` alerts for `NEED_INFO`, `READY_FOR_QA`, and `ASSIGNED` events.
- **Excel Import / Export**: Styled `.xlsx` export (`/api/export`) and idempotent `.xlsx` import (`/api/import`) powered by `ExcelJS`.
- **Object Storage Attachments**: Multipart uploads up to 5 MB stored in Neon Object Storage (`uploads` bucket) via `files-sdk` and served behind authenticated `/api/files/[name]` routes.

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **UI**: Tailwind CSS v4, shadcn/ui (Radix UI), Lucide React, Framer Motion
- **State & Forms**: TanStack Query, Zustand, React Hook Form, Zod
- **Database**: PostgreSQL on Neon with Prisma ORM (`@prisma/client`)
- **Object Storage**: Neon Object Storage (`uploads` bucket via `files-sdk` / `files-sdk/neon`) and `neon.ts` IaC config
- **Auth & Spreadsheets**: HTTP-only JWT cookie auth (`jose`, `bcryptjs`), `exceljs`

## Getting Started

### 1. Prerequisites

- Node.js `>= 22`
- A Neon project with Postgres and Object Storage enabled (configured via `neon.ts`)

### 2. Install Dependencies

```bash
npm install --legacy-peer-deps
```

> `--legacy-peer-deps` avoids an optional `effect` peer dependency range conflict between `@prisma/config` (`effect@^3`) and `files-sdk` (`peerOptional effect@^4`).

### 3. Configure Environment & Neon Services

Link your Neon project and provision the `uploads` bucket (this populates `.env` with your Postgres and Object Storage variables):

```bash
neon link --project-id <your-project-id> --branch production
neon deploy
```

Required environment variables in `.env`:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Neon PostgreSQL pooled connection string |
| `DATABASE_URL_UNPOOLED` | Direct Neon PostgreSQL connection string (optional, pulled by Neon CLI) |
| `AWS_ACCESS_KEY_ID` | Neon Object Storage access key ID |
| `AWS_SECRET_ACCESS_KEY` | Neon Object Storage secret access key |
| `AWS_ENDPOINT_URL_S3` | Branch-scoped Neon S3 endpoint URL |
| `AWS_REGION` | Storage region (e.g. `us-east-2`) |
| `BITS_JWT_SECRET` | Optional HMAC secret for `bits_session` JWT cookies (recommended for production) |

### 4. Sync Database & Seed Sample Data

```bash
npm run db:generate
npm run db:push
node --env-file=.env --experimental-strip-types prisma/seed.ts
```

### 5. Run the Development Server

```bash
npm run dev
```

Open http://localhost:3000 in your browser.

## Demo Accounts

Seeded by `prisma/seed.ts` (all use password `bits1234`):

| Role | Name | Email |
| --- | --- | --- |
| `ADMIN` | System Admin | `admin@bits.app` |
| `PRODUCT_QA` | Pisey Chan (QA Lead) | `pm@bits.app` |
| `DEVELOPER` | Dara Sok (Developer) | `dev@bits.app` |
| `REPORTER` | Sopheak Ny (Support) | `reporter@bits.app` |

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server on port `3000` |
| `npm run build` | Build production bundle (`next build`) |
| `npm run start` | Start production server (`next start`) |
| `npm run lint` | Run ESLint (`eslint .`) |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:push` | Push Prisma schema to PostgreSQL |
| `npm run db:migrate` | Run `prisma migrate dev` |
| `npm run db:reset` | Reset database with `prisma migrate reset` |

## API Endpoints

- **Auth**: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Bugs**: `GET/POST /api/bugs`, `GET/PATCH/DELETE /api/bugs/[id]`, `GET /api/bugs/by-feature`
- **Features**: `GET/POST /api/features`, `PATCH /api/features/[id]`
- **Users**: `GET/POST /api/users`, `PATCH /api/users/[id]`
- **Audit & Stats**: `GET /api/audit-logs`, `GET /api/stats`
- **Notifications**: `GET /api/notifications`, `POST /api/notifications/read`
- **Files**: `POST /api/upload`, `GET /api/files/[name]`
- **Excel**: `GET /api/export`, `POST /api/import`

## Project Structure

```text
├── neon.ts                  # Neon IaC configuration (buckets & branch policy)
├── next.config.ts           # Next.js configuration
├── prisma/
│   ├── schema.prisma        # PostgreSQL schema (User, Feature, BugReport, AuditLog, Notification)
│   └── seed.ts              # Demo users, features, and sample bug reports
└── src/
    ├── app/
    │   ├── api/             # Next.js Route Handlers
    │   ├── globals.css
    │   ├── layout.tsx
    │   └── page.tsx
    ├── components/
    │   ├── bits/            # Domain UI views and forms
    │   └── ui/              # shadcn/ui primitives
    ├── hooks/               # Reusable React hooks
    ├── lib/                 # Auth, Prisma client, Neon storage, ICT dates, XLSX helpers, API client
    └── store/               # Zustand UI state
```
