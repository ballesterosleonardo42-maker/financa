-- Compra atomica no cartao de credito.
-- Revise este arquivo antes de executar no Supabase. Ele NAO foi executado.
-- Nao cria tabelas financeiras, nao altera views e nao remove constraints/triggers.
-- Idempotencia: transactions.id recebe o UUID de request; a PK existente impede duplicacao.

begin;

create or replace function public.create_credit_card_purchase(
  p_request_id uuid,
  p_credit_card_id uuid,
  p_description text,
  p_total_amount numeric,
  p_purchase_date date,
  p_category_id uuid,
  p_installments_count integer,
  p_notes text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_card public.credit_cards%rowtype;
  v_existing record;
  v_purchase_id uuid;
  v_transaction_id uuid;
  v_invoice_id uuid;
  v_invoice_due_date date;
  v_invoice_status text;
  v_reference_month date;
  v_first_reference_month date;
  v_month_end date;
  v_closing_date date;
  v_due_month date;
  v_due_month_end date;
  v_due_date date;
  v_total_cents numeric;
  v_base_cents numeric;
  v_remainder_cents numeric;
  v_installment_cents numeric;
  v_billed_commitment numeric := 0;
  v_unbilled_commitment numeric := 0;
  v_receipt jsonb;
  v_installment_number integer;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Sessao autenticada obrigatoria para registrar compra no cartao.';
  end if;
  if p_request_id is null then
    raise exception using errcode = '22023', message = 'A chave de idempotencia da compra e obrigatoria.';
  end if;
  if p_description is null or pg_catalog.length(pg_catalog.btrim(p_description)) = 0
     or pg_catalog.length(pg_catalog.btrim(p_description)) > 160 then
    raise exception using errcode = '22023', message = 'Informe uma descricao com ate 160 caracteres.';
  end if;
  if p_total_amount is null or p_total_amount <= 0
     or p_total_amount <> pg_catalog.round(p_total_amount, 2) then
    raise exception using errcode = '22023', message = 'O valor total precisa ser positivo e possuir no maximo duas casas decimais.';
  end if;
  if p_purchase_date is null then
    raise exception using errcode = '22023', message = 'A data da compra e obrigatoria.';
  end if;
  if p_installments_count is null or p_installments_count < 1 or p_installments_count > 120 then
    raise exception using errcode = '22023', message = 'A quantidade de parcelas deve ficar entre 1 e 120.';
  end if;
  if p_credit_card_id is null or p_category_id is null then
    raise exception using errcode = '22023', message = 'Selecione um cartao e uma categoria de despesa.';
  end if;
  if p_notes is not null and pg_catalog.length(p_notes) > 500 then
    raise exception using errcode = '22023', message = 'As observacoes podem ter no maximo 500 caracteres.';
  end if;

  v_total_cents := p_total_amount * 100;
  if v_total_cents <> pg_catalog.trunc(v_total_cents) then
    raise exception using errcode = '22023', message = 'O valor da compra nao pode conter fracoes de centavo.';
  end if;

  -- Idempotencia: um retry confirmado devolve os IDs da compra original.
  select p.id, p.credit_card_id, p.description, p.purchase_date, p.total_amount,
         p.installments_count, p.notes, t.category_id
    into v_existing
    from public.installment_purchases p
    join public.transactions t on t.id = p.transaction_id and t.user_id = p.user_id
   where p.transaction_id = p_request_id and p.user_id = v_user_id;

  if found then
    if v_existing.credit_card_id <> p_credit_card_id
       or v_existing.description <> pg_catalog.btrim(p_description)
       or v_existing.purchase_date <> p_purchase_date
       or v_existing.total_amount <> p_total_amount
       or v_existing.installments_count <> p_installments_count
       or v_existing.notes is distinct from nullif(pg_catalog.btrim(p_notes), '')
       or v_existing.category_id <> p_category_id then
      raise exception using errcode = '23505', message = 'Esta chave de idempotencia ja foi usada com dados diferentes.';
    end if;
    select pg_catalog.jsonb_build_object(
      'purchase_id', v_existing.id::text,
      'transaction_id', p_request_id::text,
      'installment_ids', coalesce((select pg_catalog.jsonb_agg(i.id::text order by i.installment_number)
        from public.credit_card_installments i where i.purchase_id = v_existing.id and i.user_id = v_user_id), '[]'::jsonb),
      'invoice_ids', coalesce((select pg_catalog.jsonb_agg(distinct i.invoice_id::text order by i.invoice_id::text)
        from public.credit_card_installments i where i.purchase_id = v_existing.id and i.user_id = v_user_id and i.invoice_id is not null), '[]'::jsonb)
    ) into v_receipt;
    return v_receipt;
  end if;

  -- Bloqueio por cartao serializa as validacoes de limite concorrentes.
  select c.* into v_card
    from public.credit_cards c
   where c.id = p_credit_card_id and c.user_id = v_user_id
   for update;
  if not found then
    raise exception using errcode = '42501', message = 'Cartao nao encontrado ou sem permissao de acesso.';
  end if;
  if v_card.is_active is not true then
    raise exception using errcode = '55000', message = 'O cartao esta inativo e nao pode receber novas compras.';
  end if;
  if not exists (
    select 1 from public.categories c
     where c.id = p_category_id and c.user_id = v_user_id and c.category_type = 'expense'
  ) then
    raise exception using errcode = '22023', message = 'A categoria precisa pertencer a sua conta e ser do tipo despesa.';
  end if;

  -- Uma chamada com a mesma chave pode ter concluido enquanto aguardavamos o lock.
  select p.id, p.credit_card_id, p.description, p.purchase_date, p.total_amount,
         p.installments_count, p.notes, t.category_id
    into v_existing
    from public.installment_purchases p
    join public.transactions t on t.id = p.transaction_id and t.user_id = p.user_id
   where p.transaction_id = p_request_id and p.user_id = v_user_id;
  if found then
    if v_existing.credit_card_id <> p_credit_card_id
       or v_existing.description <> pg_catalog.btrim(p_description)
       or v_existing.purchase_date <> p_purchase_date
       or v_existing.total_amount <> p_total_amount
       or v_existing.installments_count <> p_installments_count
       or v_existing.notes is distinct from nullif(pg_catalog.btrim(p_notes), '')
       or v_existing.category_id <> p_category_id then
      raise exception using errcode = '23505', message = 'Esta chave de idempotencia ja foi usada com dados diferentes.';
    end if;
    select pg_catalog.jsonb_build_object(
      'purchase_id', v_existing.id::text,
      'transaction_id', p_request_id::text,
      'installment_ids', coalesce((select pg_catalog.jsonb_agg(i.id::text order by i.installment_number)
        from public.credit_card_installments i where i.purchase_id = v_existing.id and i.user_id = v_user_id), '[]'::jsonb),
      'invoice_ids', coalesce((select pg_catalog.jsonb_agg(distinct i.invoice_id::text order by i.invoice_id::text)
        from public.credit_card_installments i where i.purchase_id = v_existing.id and i.user_id = v_user_id and i.invoice_id is not null), '[]'::jsonb)
    ) into v_receipt;
    return v_receipt;
  end if;

  if exists (select 1 from public.transactions t where t.id = p_request_id and t.user_id = v_user_id) then
    raise exception using errcode = '23505', message = 'Esta chave de idempotencia ja identifica outra transacao.';
  end if;

  -- Calcula faturas abertas/fechadas/parcialmente pagas menos valores pagos.
  -- Parcelas ainda sem fatura sao somadas a parte, sem duplicar parcelas faturadas.
  select coalesce(sum(greatest(total.total_amount - coalesce(s.amount_paid, 0), 0)), 0)
    into v_billed_commitment
    from public.invoice_summaries s
    cross join lateral (
      select coalesce(sum(i.amount), 0) as total_amount
        from public.credit_card_installments i
       where i.user_id = v_user_id and i.invoice_id = s.invoice_id and i.status <> 'cancelled'
    ) total
   where s.user_id = v_user_id
     and s.credit_card_id = p_credit_card_id
     and s.status in ('open', 'closed', 'partially_paid');

  select coalesce(sum(i.amount), 0)
    into v_unbilled_commitment
    from public.credit_card_installments i
   where i.user_id = v_user_id and i.invoice_id is null and i.status = 'pending'
     and exists (
       select 1 from public.installment_purchases p
        where p.id = i.purchase_id and p.user_id = v_user_id and p.credit_card_id = p_credit_card_id
     );
  if v_card.credit_limit is not null
     and v_billed_commitment + v_unbilled_commitment + p_total_amount > v_card.credit_limit then
    raise exception using errcode = '23514', message = 'Limite disponivel insuficiente para o valor total da compra.';
  end if;

  v_total_cents := p_total_amount * 100;
  v_base_cents := pg_catalog.trunc(v_total_cents / p_installments_count);
  v_remainder_cents := pg_catalog.mod(v_total_cents, p_installments_count);
  v_first_reference_month := pg_catalog.date_trunc('month', p_purchase_date::timestamp)::date;
  v_month_end := (v_first_reference_month + interval '1 month' - interval '1 day')::date;
  v_closing_date := pg_catalog.make_date(
    pg_catalog.date_part('year', v_first_reference_month::timestamp)::integer,
    pg_catalog.date_part('month', v_first_reference_month::timestamp)::integer,
    least(v_card.closing_day, pg_catalog.date_part('day', v_month_end::timestamp)::integer)
  );
  -- Compra no proprio dia de fechamento fica no ciclo que fecha nesse dia.
  if p_purchase_date > v_closing_date then
    v_first_reference_month := (v_first_reference_month + interval '1 month')::date;
  end if;

  begin
    -- Uma transacao de consumo, sem conta bancaria; as parcelas nao criam despesas extras.
    insert into public.transactions (
      id, user_id, transaction_type, amount, transaction_date, description, notes,
      category_id, source_account_id, destination_account_id, credit_card_id, invoice_id, status
    ) values (
      p_request_id, v_user_id, 'expense', p_total_amount, p_purchase_date,
      pg_catalog.btrim(p_description), nullif(pg_catalog.btrim(p_notes), ''),
      p_category_id, null, null, p_credit_card_id, null, 'completed'
    );
    v_transaction_id := p_request_id;

    insert into public.installment_purchases (
      user_id, credit_card_id, transaction_id, description, purchase_date,
      total_amount, installments_count, notes
    ) values (
      v_user_id, p_credit_card_id, v_transaction_id, pg_catalog.btrim(p_description),
      p_purchase_date, p_total_amount, p_installments_count, nullif(pg_catalog.btrim(p_notes), '')
    ) returning id into v_purchase_id;

    for v_installment_number in 1..p_installments_count loop
      v_installment_cents := v_base_cents + case when v_installment_number <= v_remainder_cents then 1 else 0 end;
      v_reference_month := (v_first_reference_month + pg_catalog.make_interval(months => v_installment_number - 1))::date;
      v_reference_month := pg_catalog.date_trunc('month', v_reference_month::timestamp)::date;
      v_month_end := (v_reference_month + interval '1 month' - interval '1 day')::date;
      v_closing_date := pg_catalog.make_date(
        pg_catalog.date_part('year', v_reference_month::timestamp)::integer,
        pg_catalog.date_part('month', v_reference_month::timestamp)::integer,
        least(v_card.closing_day, pg_catalog.date_part('day', v_month_end::timestamp)::integer)
      );
      if v_card.due_day <= v_card.closing_day then
        v_due_month := (v_reference_month + interval '1 month')::date;
      else
        v_due_month := v_reference_month;
      end if;
      v_due_month_end := (v_due_month + interval '1 month' - interval '1 day')::date;
      v_due_date := pg_catalog.make_date(
        pg_catalog.date_part('year', v_due_month::timestamp)::integer,
        pg_catalog.date_part('month', v_due_month::timestamp)::integer,
        least(v_card.due_day, pg_catalog.date_part('day', v_due_month_end::timestamp)::integer)
      );

      insert into public.credit_card_invoices (
        user_id, credit_card_id, reference_month, closing_date, due_date, status
      ) values (
        v_user_id, p_credit_card_id, v_reference_month, v_closing_date, v_due_date, 'open'
      ) on conflict (credit_card_id, reference_month) do nothing
      returning id, due_date, status into v_invoice_id, v_invoice_due_date, v_invoice_status;

      if not found then
        select inv.id, inv.due_date, inv.status
          into v_invoice_id, v_invoice_due_date, v_invoice_status
          from public.credit_card_invoices inv
         where inv.credit_card_id = p_credit_card_id
           and inv.reference_month = v_reference_month
           and inv.user_id = v_user_id
         for update;
      end if;
      if v_invoice_id is null then
        raise exception using errcode = '23503', message = 'Nao foi possivel obter a fatura correspondente a parcela.';
      end if;
      if v_invoice_status in ('paid', 'cancelled') then
        raise exception using errcode = '55000', message = 'A fatura correspondente ja esta paga ou cancelada; a compra foi revertida.';
      end if;

      insert into public.credit_card_installments (
        user_id, purchase_id, invoice_id, installment_number, amount, due_date, status
      ) values (
        v_user_id, v_purchase_id, v_invoice_id, v_installment_number,
        v_installment_cents / 100, v_invoice_due_date, 'pending'
      );
    end loop;

    select pg_catalog.jsonb_build_object(
      'purchase_id', v_purchase_id::text,
      'transaction_id', v_transaction_id::text,
      'installment_ids', coalesce((select pg_catalog.jsonb_agg(i.id::text order by i.installment_number)
        from public.credit_card_installments i where i.purchase_id = v_purchase_id and i.user_id = v_user_id), '[]'::jsonb),
      'invoice_ids', coalesce((select pg_catalog.jsonb_agg(distinct i.invoice_id::text order by i.invoice_id::text)
        from public.credit_card_installments i where i.purchase_id = v_purchase_id and i.user_id = v_user_id and i.invoice_id is not null), '[]'::jsonb)
    ) into v_receipt;
    return v_receipt;
  exception when unique_violation then
    -- Se outra chamada concorrente venceu com a mesma chave, retorna o resultado dela.
    select p.id, p.credit_card_id, p.description, p.purchase_date, p.total_amount,
           p.installments_count, p.notes, t.category_id
      into v_existing
      from public.installment_purchases p
      join public.transactions t on t.id = p.transaction_id and t.user_id = p.user_id
     where p.transaction_id = p_request_id and p.user_id = v_user_id;
    if found
       and v_existing.credit_card_id = p_credit_card_id
       and v_existing.description = pg_catalog.btrim(p_description)
       and v_existing.purchase_date = p_purchase_date
       and v_existing.total_amount = p_total_amount
       and v_existing.installments_count = p_installments_count
       and v_existing.notes is not distinct from nullif(pg_catalog.btrim(p_notes), '')
       and v_existing.category_id = p_category_id then
      select pg_catalog.jsonb_build_object(
        'purchase_id', v_existing.id::text,
        'transaction_id', p_request_id::text,
        'installment_ids', coalesce((select pg_catalog.jsonb_agg(i.id::text order by i.installment_number)
          from public.credit_card_installments i where i.purchase_id = v_existing.id and i.user_id = v_user_id), '[]'::jsonb),
        'invoice_ids', coalesce((select pg_catalog.jsonb_agg(distinct i.invoice_id::text order by i.invoice_id::text)
          from public.credit_card_installments i where i.purchase_id = v_existing.id and i.user_id = v_user_id and i.invoice_id is not null), '[]'::jsonb)
      ) into v_receipt;
      return v_receipt;
    end if;
    raise exception using errcode = '23505', message = 'A chave de idempotencia ja foi usada ou ocorreu conflito de unicidade; a compra parcial foi revertida.';
  end;
end;
$function$;

comment on function public.create_credit_card_purchase(uuid, uuid, text, numeric, date, uuid, integer, text)
  is 'Registra compra no cartao, transacao, parcelas e faturas atomicamente. transactions.id e a chave idempotente.';

revoke all on function public.create_credit_card_purchase(uuid, uuid, text, numeric, date, uuid, integer, text) from public;
revoke all on function public.create_credit_card_purchase(uuid, uuid, text, numeric, date, uuid, integer, text) from anon;
grant execute on function public.create_credit_card_purchase(uuid, uuid, text, numeric, date, uuid, integer, text) to authenticated;

commit;
