# Agent Instructions & Design Guidelines

This document defines the mandatory visual design, UI standards, and engineering practices for all web pages and applications in this repository (`kavon-frontend` and `kavon-api`). Every new page, feature, or redesign **must** follow these rules unless the user explicitly overrides them.

---

## 1. Visual Design System — Flask + Bootstrap 5 Aesthetic

All web applications in this portfolio must look like a clean, practical, real-world **Flask + Bootstrap 5** web application (light theme, crisp borders, standard controls, clear hierarchy).

### Exceptions
- `kavon-frontend/app/resume/page.tsx` is intentionally styled as a print/ATS-friendly executive resume and should remain unchanged unless explicitly requested.

### Required Color Palette (Bootstrap 5 Tokens)
- **Page background**: `#f8f9fa` (`bg-[#f8f9fa]`)
- **Card / Surface background**: `#ffffff` (`bg-white`)
- **Card header / muted strip**: `#f8f9fa` (`bg-[#f8f9fa]`) with `border-b border-[#dee2e6]`
- **Top Navigation Bar**: Classic Bootstrap dark navbar `#212529` (`bg-[#212529] text-white border-b border-[#343a40]`) with subtle `text-white/80 hover:text-white` links
- **Primary body text**: `#212529` (`text-[#212529]`)
- **Secondary / muted text**: `#495057` / `#6c757d`
- **Borders**: `#dee2e6` (cards, tables, dividers), `#ced4da` (form inputs, secondary buttons)
- **Semantic Accents**:
  - Primary: `#0d6efd` (hover `#0b5ed7`), subtle alert/tint `#cfe2ff` / text `#084298` / border `#b6effb`
  - Secondary: `#6c757d` (hover `#5c636a`)
  - Success: `#198754` (hover `#157347`), subtle `#d1e7dd` / text `#0f5132` / border `#badbcc`
  - Danger: `#dc3545` (hover `#bb2d3b`), subtle `#f8d7da` / text `#842029` / border `#f5c2c7`
  - Warning: `#ffc107` (hover `#ffca2c`), subtle `#fff3cd` / text `#664d03` / border `#ffecb5`
  - Info: `#0dcaf0`, subtle `#cff4fc` / text `#055160` / border `#b6effb`

### Strictly Forbidden ("AI-Generated") Styling Anti-Patterns
Do **NOT** use any of the following in new or updated pages:
- Dark full-page backgrounds (`bg-slate-950`, `bg-gray-950`, OLED black themes)
- Glowing light blobs or blurred radial accents (`blur-2xl`, `radial-gradient(...)`, floating colored orbs)
- Glassmorphism (`backdrop-blur-md`, `backdrop-blur-lg`, translucent dark cards like `bg-slate-900/80`)
- Neon colored shadows (`shadow-blue-600/30`, `shadow-emerald-500/20`, `shadow-indigo-500/20`)
- Gradient text (`bg-clip-text text-transparent bg-gradient-to-r ...`) or gradient buttons (`bg-gradient-to-r from-indigo-600 to-purple-600`)
- Pulsing status dots or decorative sparkle icons (`animate-pulse` status pills, `Sparkles` toast icons)
- Oversized rounded cards (`rounded-3xl`, `rounded-2xl`) or gimmick hover lifts (`hover:-translate-y-1.5`, `hover:scale-105`)

### Standard Bootstrap 5 Component Conventions
- **Typography**: System sans-serif stack (`system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`). Use normal sentence/title case and `font-semibold`/`font-medium` rather than all-caps `font-black tracking-widest`.
- **Cards**: `bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden` with a `.card-header` (`px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]`).
- **Buttons**: Crisp `rounded` corners (`4px–6px`), solid Bootstrap semantic fills (`#0d6efd`, `#198754`, `#dc3545`, `#6c757d`) or clean outline/white buttons (`bg-white border border-[#ced4da] hover:bg-[#e9ecef]`).
- **Forms**: White inputs (`bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25`).
- **Nav Tabs**: Bordered Bootstrap tabs (`border-b border-[#dee2e6]`, active tab `bg-white border-[#dee2e6] border-b-white -mb-px text-[#212529] font-semibold`).
- **Tables**: Striped & hoverable (`odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60`) with `bg-[#f8f9fa] border-b border-[#dee2e6]` headers.
- **Modals**: Flat `bg-black/50` backdrop (no blur), white `rounded-md border border-[#dee2e6] shadow-lg` dialog with distinct header, body, and footer sections.
- **Alerts & Feedback**: Bootstrap alert banners (`rounded border px-4 py-3 text-sm`). Never use native browser `alert()`, `confirm()`, or `prompt()` dialogs — always use inline banners or Bootstrap modals.
- **Charts**: Light theme (`CartesianGrid stroke="#dee2e6"`, axis `#6c757d`, white tooltip `#ffffff` with `#dee2e6` border).

---

## 2. Architecture & Engineering Standards

- **Frontend (`kavon-frontend`)**: Next.js App Router + React + TypeScript + Tailwind CSS v4.
  - Keep `app/globals.css` and `app/layout.tsx` light-themed by default; never add `dangerouslySetInnerHTML` theme scripts.
  - Every interactive feature presented in the UI must be wired end-to-end to real state/API behavior (no dead controls, fake placeholders, or silent no-ops).
  - Run `./node_modules/.bin/tsc --noEmit` in `kavon-frontend` after frontend edits to guarantee zero TypeScript errors.
- **Backend (`kavon-api`)**: FastAPI + Python 3.11.
  - Always use parameterized SQL queries for data values and strict identifier quoting/validation for table/column names.
  - Always sanitize file paths with `os.path.basename()` and enforce directory boundaries (`resolved.startswith(allowed_dir + os.sep)`) on uploads, downloads, and deletes.
  - Return clear, actionable HTTP error messages (`detail`) and surface them cleanly in frontend alert banners.
- **Universal Database Migration System (`kavon-api/migration_engine/`)**:
  - Support real-life cross-database transfers across SQLite, PostgreSQL, MySQL, SQL Server, MongoDB, Snowflake, and CSV.
  - Preserve primary keys, coerce data types cleanly across engines (including `Decimal`, `datetime`/`date`, `UUID`, `bool`, `bytes`, `dict`/`list`, and CSV empty strings -> `NULL`), isolate per-table errors cleanly, and never fabricate placeholder schemas for missing source files.
