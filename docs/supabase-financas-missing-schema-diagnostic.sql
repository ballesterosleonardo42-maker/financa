-- Diagnostico somente leitura das estruturas ainda nao documentadas localmente.
-- Execute cada consulta separadamente no SQL Editor do Supabase.
-- Nenhum comando deste arquivo altera dados ou estrutura.

-- SECTION: MISSING_TABLE_COLUMNS
select 'MISSING_TABLE_COLUMNS' as section, c.table_name, c.ordinal_position,
       c.column_name, c.data_type, c.udt_schema, c.udt_name, c.is_nullable,
       c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in ('monthly_budgets','monthly_budget_items','budget_items',
                       'credit_card_invoice_payments','credit_card_invoices',
                       'financial_accounts')
order by c.table_name, c.ordinal_position;

-- SECTION: MISSING_CONSTRAINTS
select 'MISSING_CONSTRAINTS' as section, t.relname as table_name,
       con.conname as constraint_name,
       case con.contype when 'p' then 'PRIMARY KEY' when 'f' then 'FOREIGN KEY'
         when 'u' then 'UNIQUE' when 'c' then 'CHECK' else con.contype::text end as constraint_type,
       pg_get_constraintdef(con.oid, true) as definition,
       con.convalidated as is_validated
from pg_constraint con
join pg_class t on t.oid = con.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in ('monthly_budgets','monthly_budget_items','budget_items',
                    'credit_card_invoice_payments','credit_card_invoices',
                    'financial_accounts')
order by t.relname, con.contype, con.conname;

-- SECTION: REQUIRED_VIEW_DEFINITIONS
select 'REQUIRED_VIEW_DEFINITIONS' as section, v.relname as view_name,
       pg_get_viewdef(v.oid, true) as view_definition
from pg_class v
join pg_namespace n on n.oid = v.relnamespace
where n.nspname = 'public' and v.relkind in ('v','m')
  and v.relname in ('account_balances','invoice_summaries','monthly_budget_summary',
                    'monthly_financial_overview','monthly_installment_summary',
                    'monthly_transaction_summary')
order by v.relname;

-- SECTION: REQUIRED_ROUTINES
select 'REQUIRED_ROUTINES' as section, n.nspname as routine_schema,
       p.proname as routine_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_function_result(p.oid) as return_type,
       p.prosecdef as security_definer, p.proconfig as routine_settings,
       pg_get_functiondef(p.oid) as routine_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind in ('f','p')
  and (p.proname ilike any (array['%budget%','%invoice%','%payment%','%account%'])
       or exists (
         select 1 from pg_trigger tr
         join pg_class t on t.oid = tr.tgrelid
         join pg_namespace tn on tn.oid = t.relnamespace
         where tr.tgfoid = p.oid and not tr.tgisinternal and tn.nspname = 'public'
           and t.relname in ('monthly_budgets','monthly_budget_items',
                             'credit_card_invoice_payments','credit_card_invoices',
                             'financial_accounts')
       ))
order by p.proname, arguments;

-- SECTION: REQUIRED_TRIGGERS_AND_POLICIES
select 'REQUIRED_TRIGGERS_AND_POLICIES' as section,
       t.relname as table_name, tr.tgname as trigger_name,
       pg_get_triggerdef(tr.oid, true) as trigger_definition,
       p.proname as routine_name, pg_get_functiondef(p.oid) as routine_definition
from pg_trigger tr
join pg_class t on t.oid = tr.tgrelid
join pg_namespace n on n.oid = t.relnamespace
join pg_proc p on p.oid = tr.tgfoid
where n.nspname = 'public' and not tr.tgisinternal
  and t.relname in ('monthly_budgets','monthly_budget_items','budget_items',
                    'credit_card_invoice_payments','credit_card_invoices',
                    'financial_accounts')
order by t.relname, tr.tgname;

select 'REQUIRED_RLS_POLICIES' as section, pol.schemaname, pol.tablename,
       pol.policyname, pol.permissive, pol.roles, pol.cmd,
       pol.qual as using_expression, pol.with_check as with_check_expression
from pg_policies pol
where pol.schemaname = 'public'
  and pol.tablename in ('monthly_budgets','monthly_budget_items','budget_items',
                        'credit_card_invoice_payments','credit_card_invoices',
                        'financial_accounts')
order by pol.tablename, pol.policyname;
