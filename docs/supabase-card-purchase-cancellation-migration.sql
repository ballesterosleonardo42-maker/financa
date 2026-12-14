-- Cancelamento atomico de compras no cartao de credito.
-- Revise e execute manualmente no Supabase; este arquivo nao foi executado.
-- Mantem a compra e a transacao no historico, cancela todas as parcelas pendentes
-- e deixa invoice_summaries recalcular os totais a partir das parcelas ativas.
-- Faturas pagas/parcialmente pagas, parcelas pagas ou pagamentos pendentes/concluidos
-- bloqueiam o cancelamento: este fluxo nao reescreve saldos historicos nem simula estorno.
-- A exclusao definitiva e opcional (p_permanently_delete = true) e apaga as
-- parcelas, a compra e a transacao somente quando nao ha pagamentos protegidos.
-- Validacao manual apos aplicar: compra 1x e parcelada em varias faturas devem
-- atualizar os totais/limite; cancelamento preserva compra/transacao; exclusao
-- remove esses registros; parcela paga, fatura parcial/paga ou pagamento pendente/
-- concluido deve falhar sem alterar qualquer registro.

begin;

create or replace function public.cancel_or_delete_credit_card_purchase_v1(
  p_purchase_id uuid,
  p_permanently_delete boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_purchase public.installment_purchases%rowtype;
  v_card_id uuid;
  v_transaction_status text;
  v_invoice_ids uuid[];
  v_total_installments integer;
  v_active_installments integer;
  v_locked_invoices integer;
  v_cancelled_installments integer;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Autenticacao obrigatoria para cancelar uma compra.';
  end if;
  if p_purchase_id is null then
    raise exception using errcode = '22023', message = 'Informe a compra que deseja cancelar.';
  end if;
  if p_permanently_delete is null then
    raise exception using errcode = '22023', message = 'Informe se a compra deve ser cancelada ou excluida definitivamente.';
  end if;

  select p.credit_card_id into v_card_id
    from public.installment_purchases p
   where p.id = p_purchase_id and p.user_id = v_user_id;
  if not found then
    raise exception using errcode = '42501', message = 'Compra inexistente ou sem permissao.';
  end if;

  -- Segue a mesma ordem de bloqueio da criacao de compras para serializar
  -- cancelamentos e novas compras no mesmo cartao.
  perform 1 from public.credit_cards c
   where c.id = v_card_id and c.user_id = v_user_id
   for update;
  if not found then
    raise exception using errcode = '42501', message = 'Cartao da compra inexistente ou sem permissao.';
  end if;

  select p.* into v_purchase
    from public.installment_purchases p
   where p.id = p_purchase_id and p.user_id = v_user_id and p.credit_card_id = v_card_id
   for update;
  if not found or v_purchase.transaction_id is null then
    raise exception using errcode = '55000', message = 'A compra nao possui uma transacao vinculada valida; nenhum registro foi alterado.';
  end if;

  select t.status into v_transaction_status
    from public.transactions t
   where t.id = v_purchase.transaction_id and t.user_id = v_user_id
   for update;
  if not found then
    raise exception using errcode = '55000', message = 'A transacao original da compra nao foi encontrada; nenhum registro foi alterado.';
  end if;

  select coalesce(
           pg_catalog.array_agg(distinct i.invoice_id order by i.invoice_id)
             filter (where i.invoice_id is not null),
           array[]::uuid[]
         ),
         pg_catalog.count(*)::integer,
         pg_catalog.count(*) filter (where i.status is distinct from 'cancelled')::integer
    into v_invoice_ids, v_total_installments, v_active_installments
    from public.credit_card_installments i
   where i.purchase_id = v_purchase.id and i.user_id = v_user_id;

  if v_total_installments = 0 then
    raise exception using errcode = '55000', message = 'A compra nao possui parcelas vinculadas; nenhum registro foi alterado.';
  end if;

  if not p_permanently_delete and v_transaction_status = 'cancelled' and v_active_installments = 0 then
    return pg_catalog.jsonb_build_object(
      'purchase_id', v_purchase.id,
      'transaction_id', v_purchase.transaction_id,
      'cancelled_installments', 0,
      'affected_invoice_ids', pg_catalog.to_jsonb(v_invoice_ids),
      'replayed', true
    );
  end if;
  if v_transaction_status is null or v_transaction_status not in ('pending', 'completed', 'cancelled')
     or (v_transaction_status = 'cancelled' and v_active_installments > 0) then
    raise exception using errcode = '55000', message = 'A transacao da compra possui um status inconsistente; nenhum registro foi alterado.';
  end if;

  -- Os pagamentos de fatura sao agregados, nao atribuidos a uma compra especifica.
  -- Bloquear a fatura inteira quando houver pagamento evita alterar saldos historicos.
  perform 1 from public.credit_card_invoices i
   where i.id = any(v_invoice_ids) and i.user_id = v_user_id
   order by i.id
   for update;
  get diagnostics v_locked_invoices = row_count;
  if v_locked_invoices <> pg_catalog.cardinality(v_invoice_ids) then
    raise exception using errcode = '55000', message = 'Uma fatura vinculada nao foi encontrada; nenhum registro foi alterado.';
  end if;

  if exists (
    select 1
      from public.credit_card_installments i
     where i.purchase_id = v_purchase.id and i.user_id = v_user_id
       and (i.status is null or i.status not in ('pending', 'paid', 'cancelled'))
  ) then
    raise exception using errcode = '55000', message = 'Uma parcela possui status nao reconhecido; nenhum registro foi alterado.';
  end if;
  if exists (
    select 1 from public.credit_card_installments i
     where i.purchase_id = v_purchase.id and i.user_id = v_user_id and i.status = 'paid'
  ) then
    raise exception using errcode = '55000', message = 'Esta compra possui parcela paga. Registre o estorno ou ajuste financeiro apropriado antes de alterar o historico.';
  end if;
  if exists (
    select 1 from public.credit_card_invoices i
     where i.id = any(v_invoice_ids) and i.user_id = v_user_id
       and i.status in ('paid', 'partially_paid')
  ) or exists (
    select 1 from public.credit_card_invoice_payments p
     where p.invoice_id = any(v_invoice_ids) and p.user_id = v_user_id
       and p.status in ('pending', 'completed')
  ) then
    raise exception using errcode = '55000', message = 'Uma fatura vinculada possui pagamento pendente, parcial ou quitado. Nenhuma alteracao foi feita; regularize o estorno/ajuste fora deste cancelamento para preservar os saldos historicos.';
  end if;

  if p_permanently_delete then
    delete from public.credit_card_installments i
     where i.purchase_id = v_purchase.id and i.user_id = v_user_id;
    delete from public.installment_purchases p
     where p.id = v_purchase.id and p.user_id = v_user_id;
    if not found then
      raise exception using errcode = '55000', message = 'A compra mudou durante a exclusao; toda a operacao foi revertida.';
    end if;
    delete from public.transactions t
     where t.id = v_purchase.transaction_id and t.user_id = v_user_id;
    if not found then
      raise exception using errcode = '55000', message = 'A transacao original nao pode ser excluida; toda a operacao foi revertida.';
    end if;
    return pg_catalog.jsonb_build_object(
      'purchase_id', v_purchase.id,
      'transaction_id', v_purchase.transaction_id,
      'deleted', true,
      'affected_invoice_ids', pg_catalog.to_jsonb(v_invoice_ids)
    );
  end if;

  update public.credit_card_installments i
     set status = 'cancelled'
   where i.purchase_id = v_purchase.id and i.user_id = v_user_id and i.status = 'pending';
  get diagnostics v_cancelled_installments = row_count;

  update public.transactions t
     set status = 'cancelled'
   where t.id = v_purchase.transaction_id and t.user_id = v_user_id
     and t.status in ('pending', 'completed');
  if not found then
    raise exception using errcode = '55000', message = 'A transacao original mudou durante o cancelamento; toda a operacao foi revertida.';
  end if;

  return pg_catalog.jsonb_build_object(
    'purchase_id', v_purchase.id,
    'transaction_id', v_purchase.transaction_id,
    'cancelled_installments', v_cancelled_installments,
    'affected_invoice_ids', pg_catalog.to_jsonb(v_invoice_ids),
    'replayed', false
  );
end;
$function$;

comment on function public.cancel_or_delete_credit_card_purchase_v1(uuid, boolean)
  is 'Cancela ou exclui atomicamente compra e parcelas sem apagar faturas; recusa registros com pagamentos.';

revoke all on function public.cancel_or_delete_credit_card_purchase_v1(uuid, boolean) from public;
revoke all on function public.cancel_or_delete_credit_card_purchase_v1(uuid, boolean) from anon;
grant execute on function public.cancel_or_delete_credit_card_purchase_v1(uuid, boolean) to authenticated;

commit;
