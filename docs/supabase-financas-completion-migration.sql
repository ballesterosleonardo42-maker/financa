-- Funcoes atomicas para pagamentos de fatura e orcamentos mensais.
-- NAO executar sem revisar no ambiente de desenvolvimento do Supabase.
-- Este arquivo NAO foi executado remotamente.
begin;

create function public.register_credit_card_invoice_payment_v1(
  p_request_id uuid,
  p_invoice_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_notes text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_status text;
  v_remaining numeric;
  v_payment public.credit_card_invoice_payments%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticacao obrigatoria.'; end if;
  if p_request_id is null or p_invoice_id is null or p_account_id is null or p_payment_date is null
     or p_amount is null or p_amount <= 0 or p_amount <> pg_catalog.round(p_amount, 2) then
    raise exception using errcode = '22023', message = 'Informe fatura, conta, data e valor positivo com ate duas casas decimais.';
  end if;
  if p_notes is not null and pg_catalog.length(p_notes) > 500 then
    raise exception using errcode = '22023', message = 'As observacoes podem ter no maximo 500 caracteres.';
  end if;

  select p.* into v_payment from public.credit_card_invoice_payments p
   where p.id = p_request_id and p.user_id = v_user_id;
  if found then
    if v_payment.invoice_id <> p_invoice_id or v_payment.account_id <> p_account_id
       or v_payment.amount <> p_amount or v_payment.payment_date <> p_payment_date
       or v_payment.notes is distinct from nullif(pg_catalog.btrim(p_notes), '') then
      raise exception using errcode = '23505', message = 'Esta solicitacao ja foi usada com outros dados.';
    end if;
    select i.status into v_status from public.credit_card_invoices i
     where i.id = p_invoice_id and i.user_id = v_user_id;
    select s.amount_remaining into v_remaining from public.invoice_summaries s
     where s.invoice_id = p_invoice_id and s.user_id = v_user_id;
    return pg_catalog.jsonb_build_object('payment', pg_catalog.to_jsonb(v_payment), 'invoice',
      pg_catalog.jsonb_build_object('invoice_id', p_invoice_id, 'status', v_status, 'amount_remaining', coalesce(v_remaining, 0)), 'replayed', true);
  end if;

  select i.status into v_status from public.credit_card_invoices i
   where i.id = p_invoice_id and i.user_id = v_user_id for update;
  if not found then raise exception using errcode = '42501', message = 'Fatura inexistente ou sem permissao.'; end if;
  if not exists (
    select 1 from public.invoice_summaries s
    join public.credit_cards c on c.id = s.credit_card_id and c.user_id = v_user_id
    where s.invoice_id = p_invoice_id and s.user_id = v_user_id
  ) then raise exception using errcode = '42501', message = 'Cartao da fatura inexistente ou sem permissao.'; end if;
  -- Revalida a chave idempotente depois do lock para cobrir duas chamadas concorrentes.
  select p.* into v_payment from public.credit_card_invoice_payments p
   where p.id = p_request_id and p.user_id = v_user_id;
  if found then
    if v_payment.invoice_id <> p_invoice_id or v_payment.account_id <> p_account_id
       or v_payment.amount <> p_amount or v_payment.payment_date <> p_payment_date
       or v_payment.notes is distinct from nullif(pg_catalog.btrim(p_notes), '') then
      raise exception using errcode = '23505', message = 'Esta solicitacao ja foi usada com outros dados.';
    end if;
    select s.amount_remaining into v_remaining from public.invoice_summaries s
     where s.invoice_id = p_invoice_id and s.user_id = v_user_id;
    return pg_catalog.jsonb_build_object('payment', pg_catalog.to_jsonb(v_payment), 'invoice',
      pg_catalog.jsonb_build_object('invoice_id', p_invoice_id, 'status', v_status, 'amount_remaining', coalesce(v_remaining, 0)), 'replayed', true);
  end if;
  if v_status in ('paid', 'cancelled') then
    raise exception using errcode = '55000', message = 'Esta fatura nao aceita pagamentos.';
  end if;
  perform 1 from public.financial_accounts a
   where a.id = p_account_id and a.user_id = v_user_id and a.is_active is true for update;
  if not found then raise exception using errcode = '42501', message = 'Conta inexistente, inativa ou sem permissao.'; end if;

  select s.amount_remaining into v_remaining from public.invoice_summaries s
   where s.invoice_id = p_invoice_id and s.user_id = v_user_id;
  if v_remaining is null or v_remaining <= 0 then
    raise exception using errcode = '55000', message = 'A fatura nao possui saldo em aberto.';
  end if;
  if p_amount > v_remaining then
    raise exception using errcode = '22023', message = 'O pagamento excede o saldo restante da fatura.';
  end if;

  insert into public.credit_card_invoice_payments
    (id, user_id, invoice_id, account_id, amount, payment_date, status, notes)
  values
    (p_request_id, v_user_id, p_invoice_id, p_account_id, p_amount, p_payment_date,
     'completed', nullif(pg_catalog.btrim(p_notes), ''))
  returning * into v_payment;

  if p_amount = v_remaining then v_status := 'paid'; else v_status := 'partially_paid'; end if;
  update public.credit_card_invoices i set status = v_status
   where i.id = p_invoice_id and i.user_id = v_user_id;

  return pg_catalog.jsonb_build_object('payment', pg_catalog.to_jsonb(v_payment), 'invoice',
    pg_catalog.jsonb_build_object('invoice_id', p_invoice_id, 'status', v_status, 'amount_remaining', greatest(v_remaining - p_amount, 0)), 'replayed', false);
end;
$function$;

create function public.save_monthly_budget_v1(
  p_reference_month date,
  p_items jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_budget public.monthly_budgets%rowtype;
  v_item jsonb;
  v_base public.budget_items%rowtype;
  v_budget_item_id uuid;
  v_planned numeric;
  v_decision text;
  v_rows integer := 0;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticacao obrigatoria.'; end if;
  if p_reference_month is null or pg_catalog.date_trunc('month', p_reference_month::timestamp)::date <> p_reference_month then
    raise exception using errcode = '22023', message = 'Informe o primeiro dia do mes de referencia.';
  end if;
  if p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array' then
    raise exception using errcode = '22023', message = 'A revisao mensal precisa ser uma lista de itens.';
  end if;

  select b.* into v_budget from public.monthly_budgets b
   where b.user_id = v_user_id and b.reference_month = p_reference_month for update;
  if not found then
    insert into public.monthly_budgets(user_id, reference_month, status)
    values (v_user_id, p_reference_month, 'draft')
    on conflict (user_id, reference_month) do nothing;
    select b.* into v_budget from public.monthly_budgets b
     where b.user_id = v_user_id and b.reference_month = p_reference_month for update;
  elsif v_budget.status <> 'draft' then
    raise exception using errcode = '55000', message = 'Somente um orcamento em rascunho pode ser revisado.';
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_budget_item_id := (v_item->>'budget_item_id')::uuid;
    v_planned := (v_item->>'planned_amount')::numeric;
    v_decision := v_item->>'decision_status';
    if v_planned is null or v_planned < 0 or v_planned <> pg_catalog.round(v_planned, 2)
       or (v_decision = 'skipped' and v_planned <> 0)
       or v_decision is null or v_decision not in ('pending','confirmed','adjusted','skipped') then
      raise exception using errcode = '22023', message = 'Valor ou decisao de item mensal invalido.';
    end if;
    update public.monthly_budget_items m set planned_amount = v_planned,
      decision_status = v_decision
     where m.user_id = v_user_id and m.monthly_budget_id = v_budget.id
       and m.budget_item_id = v_budget_item_id;
    if found then
      v_rows := v_rows + 1;
      continue;
    end if;

    select b.* into v_base from public.budget_items b
     where b.id = v_budget_item_id and b.user_id = v_user_id and b.is_active is true
       and b.starts_on <= p_reference_month
       and (b.ends_on is null or b.ends_on >= p_reference_month);
    if not found then raise exception using errcode = '42501', message = 'Item-base inexistente, inativo ou fora da vigencia.'; end if;

    insert into public.monthly_budget_items
      (user_id, monthly_budget_id, budget_item_id, name, category_id, allocation_type,
       destination_account_id, reference_amount, planned_amount, decision_status)
    values
      (v_user_id, v_budget.id, v_base.id, v_base.name, v_base.category_id, v_base.allocation_type,
       v_base.destination_account_id, v_base.reference_amount, v_planned, v_decision);
    v_rows := v_rows + 1;
  end loop;

  return pg_catalog.jsonb_build_object('budget_id', v_budget.id, 'reference_month', v_budget.reference_month,
                                       'status', v_budget.status, 'saved_items', v_rows);
end;
$function$;

create function public.set_monthly_budget_status_v1(p_budget_id uuid, p_status text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_current text;
  v_updated public.monthly_budgets%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticacao obrigatoria.'; end if;
  if p_status not in ('approved','closed') then raise exception using errcode = '22023', message = 'Status solicitado invalido.'; end if;
  select b.status into v_current from public.monthly_budgets b
   where b.id = p_budget_id and b.user_id = v_user_id for update;
  if not found then raise exception using errcode = '42501', message = 'Orcamento inexistente ou sem permissao.'; end if;
  if (v_current = 'draft' and p_status <> 'approved') or (v_current = 'approved' and p_status <> 'closed') then
    raise exception using errcode = '55000', message = 'Transicao de status nao permitida.';
  end if;
  update public.monthly_budgets b set status = p_status
   where b.id = p_budget_id and b.user_id = v_user_id returning * into v_updated;
  return pg_catalog.jsonb_build_object('budget_id', v_updated.id, 'status', v_updated.status);
end;
$function$;

revoke all on function public.register_credit_card_invoice_payment_v1(uuid,uuid,uuid,numeric,date,text) from public, anon;
grant execute on function public.register_credit_card_invoice_payment_v1(uuid,uuid,uuid,numeric,date,text) to authenticated;
revoke all on function public.save_monthly_budget_v1(date,jsonb) from public, anon;
grant execute on function public.save_monthly_budget_v1(date,jsonb) to authenticated;
revoke all on function public.set_monthly_budget_status_v1(uuid,text) from public, anon;
grant execute on function public.set_monthly_budget_status_v1(uuid,text) to authenticated;
commit;
