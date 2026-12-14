# Project memory

## Product intent & audience

- **Finanças**: personal finance management web app (pt-BR), single-user personal use. Sidebar modules: Painel, Orçamento, Lançamentos, Contas, Caixinhas, Cartões, Metas, Planejamento, Fechamento, **Configurações** (gear icon, bottom of sidebar above user identification) and **Categorias**.
- Initial scaffold approved by user: keep current visual identity, sidebar organization, and component style. **Never rebuild from scratch.**
- Existing Supabase backend (project `yjwcutnmxopaypetnkeu`); DB is source of truth. **Never** create/modify tables, views, functions, triggers, RLS policies, or run migrations. Never touch service_role keys.
- User profile and settings records auto-created by existing DB trigger on signup — frontend must not insert them.
- This stage: full Configurações page (Perfil, Preferências, Financeiro, Segurança, Aparência), Categories CRUD, and bespoke visual structures for all module pages (no placeholder screens).

## Brand personality & voice

- Clean, functional, trustworthy; usability over visual effects. Portuguese (pt-BR) UI copy and auth error messages.
- Avoid dark backgrounds, exaggerated gradients, excessive colors, unnecessary animations, decorative clutter.

## Visual design & UX direction

- Predominantly white background, soft green accents, cards with discreet borders, slightly rounded corners, clear typography, simple icons, consistent spacing, strong hierarchy.
- Responsive: desktop sidebar with selected-state indicator + user identification at bottom + logout; mobile adapted lateral panel navigation.
- Module pages get module-specific layouts (Orçamento: planned vs realized rows; Lançamentos: receitas/despesas/transferências/aportes; Metas: progress; Fechamento: monthly comparison) — **no invented/fictional data**; use clearly-labeled empty states.
- Configurações: Perfil (editable name, read-only e-mail), Preferências (BRL, pt-BR, America/Sao_Paulo), Financeiro (editable salary day), Segurança (password change via Supabase Auth, logout), Aparência (light theme default, future options reserved).

## Decisions, constraints & rationale

- Stack: React + TypeScript + Vite + Tailwind CSS + supabase-js + lucide-react (per `.bolt/prompt`; no extra UI/icon packages). Alias `@/` → `src/`.
- Structure: `src/{components,pages,layouts,hooks,services,contexts,types,lib}`; centralized Supabase client, auth context, protection in `App`; reuse components/services.
- Tables used: `profiles`, `app_settings`, `categories` — always scoped to authenticated user; RLS respected. Categories: list/create/edit, receita/despesa flag, color + icon, delete only when no lançamentos linked.
- Integration rule: inspect real table columns before implementing; frontend writes must match existing columns exactly.
- `.env` uses `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` (client reads publishable key, with fallback to legacy var); never commit/echo real credentials.
- Auth done: email/password login, signup, recovery, session persistence, logout, pt-BR error translation.
- Supabase connection corrected: URL now `https://yjwcutnmxopaypetnkeu.supabase.co` (external project), explicitly **not** the Bolt Database. Read test against the three tables returned **`401 Invalid API key`** — URL is correct and reachable; the key in the env belongs to a different (Bolt environment) project. Awaiting the external project's anon key from user before retrying. No DB modifications were made.

## Open questions & assumptions

- **Blocked on missing anon key** for project `yjwcutnmxopaypetnkeu` — user to provide via Project Settings → API keys; then retest reads of `profiles`, `app_settings`, `categories`.
- Exact columns of `profiles`, `app_settings`, `categories` still unknown — required before finalizing integration (inspect real schema once access works).
- Interim plan: visual work (Configurações UI, Categorias UI, module page structures) proceeds with data access isolated in services ready to plug in once schema/config is confirmed.
- Next after this stage: Lançamentos/Contas data flows, then dashboard calculations; Caixinhas/Cartões/Metas/Planejamento/Fechamento features later.