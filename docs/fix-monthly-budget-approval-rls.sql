-- Corrige a RPC existente; nao cria outra funcao nem altera grants.
-- Execute manualmente no SQL Editor apenas se a pre-leitura do app confirma
-- id/user/status e a chamada da funcao falha com SQLSTATE 42501.
-- A funcao continua limitada a auth.uid(), com search_path vazio e transicao controlada.
create or replace function public.set_monthly_budget_status_v1(p_budget_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_current text;
  v_updated public.monthly_budgets%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Autenticacao obrigatoria.';
  end if;
  if p_budget_id is null
   or p_status is null
   or p_status not in ('approved', 'closed') then
    raise exception using errcode = '22023', message = 'Orcamento ou status invalido.';
  end if;

  -- SECURITY DEFINER permite a operacao apesar da policy de UPDATE, mas a linha
  -- e sempre restringida ao usuario do JWT e bloqueada antes de validar o estado.
  select b.status into v_current
    from public.monthly_budgets b
   where b.id = p_budget_id and b.user_id = v_user_id
   for update;
  if not found then
    raise exception using errcode = '42501', message = 'Orcamento inexistente ou sem permissao.';
  end if;

  if (v_current = 'draft' and p_status <> 'approved')
     or (v_current = 'approved' and p_status <> 'closed')
     or v_current not in ('draft', 'approved') then
    raise exception using errcode = '55000', message = 'Transicao de status nao permitida.';
  end if;

  update public.monthly_budgets b
     set status = p_status
   where b.id = p_budget_id and b.user_id = v_user_id
   returning b.* into v_updated;
  if not found then
    raise exception using errcode = '42501', message = 'O orcamento nao pode ser atualizado para o usuario autenticado.';
  end if;

  return pg_catalog.jsonb_build_object('budget_id', v_updated.id, 'status', v_updated.status);
end;
$function$;
