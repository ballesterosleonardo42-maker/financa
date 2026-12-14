-- INSPECAO SOMENTE LEITURA DO SCHEMA PUBLIC DO PROJETO FINANCAS
-- Cada secao abaixo e UMA consulta independente. No SQL Editor do Supabase,
-- selecione e execute um bloco de cada vez. Executar o arquivo inteiro pode
-- mostrar somente o resultado da ultima consulta na interface do SQL Editor.
-- Todas as consultas retornam a coluna "section" para identificar a secao.
-- Este arquivo nao contem INSERT, UPDATE, DELETE, DDL ou chamada de RPC.

-- ============================================================================
-- SECTION: TABLE_COLUMNS
-- Colunas, tipos reais, nullability, defaults, identidade e geracao das tabelas.
-- ============================================================================
select
  'TABLE_COLUMNS' as section,
  c.table_schema,
  c.table_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_schema,
  c.udt_name,
  c.is_nullable,
  c.column_default,
  c.character_maximum_length,
  c.numeric_precision,
  c.numeric_scale,
  c.is_identity,
  c.identity_generation,
  c.is_generated,
  c.generation_expression
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in (
    'transactions',
    'credit_cards',
    'credit_card_invoices',
    'installment_purchases',
    'credit_card_installments',
    'credit_card_invoice_payments',
    'financial_accounts',
    'categories'
  )
order by c.table_name, c.ordinal_position;

-- ============================================================================
-- SECTION: CONSTRAINTS_AND_FOREIGN_KEYS
-- Inclui PK, FK, UNIQUE, CHECK e as regras de exclusao/atualizacao das FKs.
-- pg_get_constraintdef exibe a definicao completa de cada constraint.
-- ============================================================================
select
  'CONSTRAINTS_AND_FOREIGN_KEYS' as section,
  ns.nspname as table_schema,
  tbl.relname as table_name,
  con.conname as constraint_name,
  case con.contype
    when 'p' then 'PRIMARY KEY'
    when 'f' then 'FOREIGN KEY'
    when 'u' then 'UNIQUE'
    when 'c' then 'CHECK'
    when 'x' then 'EXCLUSION'
    else con.contype::text
  end as constraint_type,
  pg_get_constraintdef(con.oid, true) as definition,
  con.condeferrable as is_deferrable,
  con.condeferred as initially_deferred,
  con.convalidated as is_validated
from pg_constraint con
join pg_class tbl on tbl.oid = con.conrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
where ns.nspname = 'public'
  and tbl.relname in (
    'transactions',
    'credit_cards',
    'credit_card_invoices',
    'installment_purchases',
    'credit_card_installments',
    'credit_card_invoice_payments',
    'financial_accounts',
    'categories'
  )
order by tbl.relname, con.contype, con.conname;

-- ============================================================================
-- SECTION: RLS_POLICIES
-- Estado RLS/force-RLS e definicao completa das policies (roles, comando,
-- permissive, USING e WITH CHECK) das tabelas financeiras envolvidas.
-- ============================================================================
select
  'RLS_POLICIES' as section,
  cls.relname as table_name,
  cls.relrowsecurity as rls_enabled,
  cls.relforcerowsecurity as rls_forced,
  pol.policyname,
  pol.permissive,
  pol.roles,
  pol.cmd as command,
  pol.qual as using_expression,
  pol.with_check as with_check_expression
from pg_class cls
join pg_namespace ns on ns.oid = cls.relnamespace
left join pg_policies pol
  on pol.schemaname = ns.nspname
 and pol.tablename = cls.relname
where ns.nspname = 'public'
  and cls.relkind in ('r', 'p')
  and cls.relname in (
    'transactions',
    'credit_cards',
    'credit_card_invoices',
    'installment_purchases',
    'credit_card_installments',
    'credit_card_invoice_payments',
    'financial_accounts',
    'categories'
  )
order by cls.relname, pol.policyname;

-- ============================================================================
-- SECTION: FUNCTION_DEFINITIONS
-- Funcoes/procedures publicas com nomes relacionados a cartoes, faturas,
-- transacoes, contas, compras, parcelas ou orcamento, e funcoes anexadas como
-- trigger nas tabelas acima. Inclui argumentos, retorno, seguranca e corpo.
-- ============================================================================
select
  'FUNCTION_DEFINITIONS' as section,
  fn_ns.nspname as function_schema,
  fn.proname as function_name,
  pg_get_function_identity_arguments(fn.oid) as arguments,
  pg_get_function_result(fn.oid) as return_type,
  fn.prokind as routine_kind,
  fn.prosecdef as security_definer,
  fn.provolatile as volatility,
  fn.proconfig as function_settings,
  (
    select string_agg(distinct format('%I.%I', tbl_ns.nspname, tbl.relname), ', ' order by format('%I.%I', tbl_ns.nspname, tbl.relname))
    from pg_trigger tr
    join pg_class tbl on tbl.oid = tr.tgrelid
    join pg_namespace tbl_ns on tbl_ns.oid = tbl.relnamespace
    where tr.tgfoid = fn.oid
      and not tr.tgisinternal
      and tbl_ns.nspname = 'public'
      and tbl.relname in (
        'transactions', 'credit_cards', 'credit_card_invoices',
        'installment_purchases', 'credit_card_installments',
        'credit_card_invoice_payments', 'financial_accounts', 'categories'
      )
  ) as attached_to_tables,
  pg_get_functiondef(fn.oid) as function_definition
from pg_proc fn
join pg_namespace fn_ns on fn_ns.oid = fn.pronamespace
where fn_ns.nspname = 'public'
  and fn.prokind in ('f', 'p')
  and (
    fn.proname ilike any (array[
      '%card%', '%invoice%', '%transaction%', '%account%', '%purchase%', '%installment%', '%budget%'
    ])
    or exists (
      select 1
      from pg_trigger tr
      join pg_class tbl on tbl.oid = tr.tgrelid
      join pg_namespace tbl_ns on tbl_ns.oid = tbl.relnamespace
      where tr.tgfoid = fn.oid
        and not tr.tgisinternal
        and tbl_ns.nspname = 'public'
        and tbl.relname in (
          'transactions', 'credit_cards', 'credit_card_invoices',
          'installment_purchases', 'credit_card_installments',
          'credit_card_invoice_payments', 'financial_accounts', 'categories'
        )
    )
  )
order by fn.proname, arguments;

-- ============================================================================
-- SECTION: TRIGGER_DEFINITIONS
-- Definicao, tabela, eventos, estado e funcao executada por cada trigger
-- existente nas tabelas relacionadas ao fluxo financeiro.
-- ============================================================================
select
  'TRIGGER_DEFINITIONS' as section,
  tbl_ns.nspname as table_schema,
  tbl.relname as table_name,
  tr.tgname as trigger_name,
  case tr.tgenabled
    when 'O' then 'enabled: origin/local'
    when 'D' then 'disabled'
    when 'R' then 'enabled: replica'
    when 'A' then 'enabled: always'
    else tr.tgenabled::text
  end as trigger_state,
  tr.tgisinternal as is_internal,
  fn_ns.nspname as function_schema,
  fn.proname as function_name,
  pg_get_triggerdef(tr.oid, true) as trigger_definition,
  pg_get_functiondef(fn.oid) as trigger_function_definition
from pg_trigger tr
join pg_class tbl on tbl.oid = tr.tgrelid
join pg_namespace tbl_ns on tbl_ns.oid = tbl.relnamespace
join pg_proc fn on fn.oid = tr.tgfoid
join pg_namespace fn_ns on fn_ns.oid = fn.pronamespace
where tbl_ns.nspname = 'public'
  and not tr.tgisinternal
  and tbl.relname in (
    'transactions',
    'credit_cards',
    'credit_card_invoices',
    'installment_purchases',
    'credit_card_installments',
    'credit_card_invoice_payments',
    'financial_accounts',
    'categories'
  )
order by tbl.relname, tr.tgname;

-- ============================================================================
-- SECTION: VIEW_COLUMNS
-- Colunas e tipos expostos pelas views relacionadas a saldos, cartoes,
-- compras, parcelas, faturas e visao financeira mensal.
-- ============================================================================
select
  'VIEW_COLUMNS' as section,
  c.table_schema as view_schema,
  c.table_name as view_name,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.udt_schema,
  c.udt_name,
  c.is_nullable,
  c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in (
    'account_balances',
    'invoice_summaries',
    'credit_card_overview',
    'monthly_installment_summary',
    'monthly_financial_overview'
  )
order by c.table_name, c.ordinal_position;

-- ============================================================================
-- SECTION: VIEW_DEFINITIONS
-- SQL completo das views (inclui materialized views, caso existam com esses
-- nomes) para verificar joins, filtros, status e regras de contabilizacao.
-- ============================================================================
select
  'VIEW_DEFINITIONS' as section,
  ns.nspname as view_schema,
  cls.relname as view_name,
  case cls.relkind when 'm' then 'materialized view' else 'view' end as view_kind,
  pg_get_viewdef(cls.oid, true) as view_definition
from pg_class cls
join pg_namespace ns on ns.oid = cls.relnamespace
where ns.nspname = 'public'
  and cls.relkind in ('v', 'm')
  and cls.relname in (
    'account_balances',
    'invoice_summaries',
    'credit_card_overview',
    'monthly_installment_summary',
    'monthly_financial_overview'
  )
order by cls.relname;
