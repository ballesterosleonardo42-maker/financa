import { supabase } from '@/lib/supabase';
import { detailedDbError, friendlyDbError } from '@/lib/dbErrors';
import { isValidISODate, localDateInputValue } from '@/lib/format';
import type { Category } from '@/types';

export type DataRow = Record<string, unknown>;
export type BudgetAllocationType = 'expense' | 'provision' | 'contribution';
export type ScheduledEntryType = 'income' | 'expense' | 'contribution';
export type RecurrenceType = 'monthly' | 'weekly' | 'yearly';

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('SessÃ£o expirada. Entre novamente na sua conta.');
  return data.user.id;
}

function fail(error: { message: string; code?: string; details?: string; hint?: string }) {
  if (error.message.includes('scheduled_entries_check1')) {
    return new Error('NÃ£o foi possÃ­vel salvar este compromisso. Confira o tipo, a frequÃªncia e as datas informadas.');
  }
  if (error.message.includes('allocation_type')) {
    return new Error('O banco rejeitou a natureza da alocaÃ§Ã£o. Selecione Despesa, ProvisÃ£o ou Aporte e tente novamente.');
  }
  return new Error(friendlyDbError(error));
}

function approvalLog(stage: string, payload: Record<string, unknown>, isError = false) {
  if (!import.meta.env.DEV) return;
  const method = isError ? console.error : console.info;
  method('[budget-approval]', stage, payload);
}

function approvalError(stage: string, error: unknown): string {
  const err = error as { code?: string; message?: string; details?: string | null; hint?: string | null } | null;
  const safe = (value: unknown) => String(value ?? '').replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [redigido]')
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[credencial Supabase redigida]')
    .replace(/eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}/g, '[credencial JWT redigida]');
  const fields = {
    code: safe(err?.code) || null,
    message: safe(err?.message ?? error),
    details: safe(err?.details) || null,
    hint: safe(err?.hint) || null,
  };
  approvalLog(stage, fields, true);
  return detailedDbError(`Falha em ${stage}.`, error);
}

async function cardPurchaseTransactionIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('installment_purchases').select('transaction_id').eq('user_id', userId).not('transaction_id', 'is', null);
  if (error) throw fail(error);
  return new Set((data ?? []).map((row) => String(row.transaction_id)));
}

export async function listBudgetBase(): Promise<DataRow[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('budget_items').select('*').eq('user_id', userId).order('name');
  if (error) throw fail(error);
  return (data ?? []) as DataRow[];
}

export async function saveBudgetBaseItem(input: { id?: string; name: string; categoryId: string | null; allocationType: BudgetAllocationType; destinationAccountId: string | null; startsOn: string | null; endsOn: string | null; amount: number; notes: string | null }): Promise<void> {
  const userId = await currentUserId();
  const amount = Math.round(input.amount * 100) / 100;
  if (!input.name.trim() || !Number.isFinite(amount) || amount < 0) throw new Error('Informe uma descriÃ§Ã£o e um valor de referÃªncia vÃ¡lido.');
  if (!['expense', 'provision', 'contribution'].includes(input.allocationType)) throw new Error('Selecione uma natureza de alocaÃ§Ã£o vÃ¡lida.');
  let existingStartsOn: string | null = null;
  if (input.id && !input.startsOn) {
    const { data: existing, error: existingError } = await supabase.from('budget_items').select('starts_on').eq('id', input.id).eq('user_id', userId).maybeSingle();
    if (existingError) throw fail(existingError);
    if (!existing) throw new Error('Item nÃ£o encontrado ou sem permissÃ£o para editÃ¡-lo.');
    existingStartsOn = existing.starts_on ? String(existing.starts_on).slice(0, 10) : null;
  }
  const startsOn = input.startsOn || existingStartsOn || (input.id ? null : localDateInputValue());
  if (!input.id && !startsOn) throw new Error('Informe uma data de inÃ­cio vÃ¡lida.');
  if (startsOn && !isValidISODate(startsOn)) throw new Error('Informe uma data de inÃ­cio vÃ¡lida.');
  if (input.endsOn && !isValidISODate(input.endsOn)) throw new Error('Informe uma data de tÃ©rmino vÃ¡lida.');
  if (input.endsOn && startsOn && input.endsOn < startsOn) throw new Error('O tÃ©rmino nÃ£o pode ser anterior ao inÃ­cio.');
  if (input.destinationAccountId) {
    const { data: account, error: accountError } = await supabase.from('financial_accounts').select('id,is_active').eq('id', input.destinationAccountId).eq('user_id', userId).maybeSingle();
    if (accountError) throw fail(accountError);
    if (!account || !account.is_active) throw new Error('Selecione uma conta de destino ativa da sua conta.');
  }
  const payload = { name: input.name.trim(), category_id: input.categoryId || null, allocation_type: input.allocationType, reference_amount: amount, destination_account_id: input.destinationAccountId || null, ...(input.startsOn || !input.id ? { starts_on: startsOn } : {}), ends_on: input.endsOn || null, notes: input.notes?.trim() || null };
  const query = input.id
    ? supabase.from('budget_items').update(payload).eq('id', input.id).eq('user_id', userId).select('id').maybeSingle()
    : supabase.from('budget_items').insert({ user_id: userId, ...payload, is_active: true }).select('id').maybeSingle();
  const { data, error } = await query;
  if (error) throw fail(error);
  if (!data) throw new Error('O item nÃ£o foi salvo. Verifique se vocÃª ainda tem acesso a ele.');
}

export async function setBudgetBaseItemActive(id: string, active: boolean): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('budget_items').update({ is_active: active }).eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) throw fail(error);
  if (!data) throw new Error('Item nÃ£o encontrado ou sem permissÃ£o para alterÃ¡-lo.');
}

export async function deleteBudgetBaseItem(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data: linked, error: linkedError } = await supabase.from('monthly_budget_items').select('id').eq('user_id', userId).eq('budget_item_id', id).limit(1);
  if (linkedError) throw fail(linkedError);
  if (linked?.length) throw new Error('Este item-base jÃ¡ foi usado em um orÃ§amento mensal e nÃ£o pode ser excluÃ­do. Arquive-o para preservar o histÃ³rico.');
  const { data, error } = await supabase.from('budget_items').delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) {
    if (error.code === '23503') throw new Error('Este item-base jÃ¡ foi usado em um orÃ§amento mensal e nÃ£o pode ser excluÃ­do. VocÃª pode arquivÃ¡-lo para preservar o histÃ³rico.');
    throw fail(error);
  }
  if (!data) throw new Error('Item-base nÃ£o encontrado ou sem permissÃ£o para excluÃ­-lo.');
}

export async function saveMonthlyBudget(referenceMonth: string, items: Array<{ budgetItemId: string; itemName?: string; plannedAmount: number; decisionStatus: 'pending' | 'confirmed' | 'adjusted' | 'skipped' }>): Promise<void> {
  const userId = await currentUserId();
  if (!/^\d{4}-\d{2}-01$/.test(referenceMonth)) throw new Error('MÃªs do orÃ§amento invÃ¡lido.');
  const malformedId = items.find((item) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.budgetItemId));
  if (malformedId) {
    throw new Error(`O item "${malformedId.itemName || 'sem nome'}" não possui um ID válido do orçamento-base. Nenhuma alteração foi enviada.`);
  }

  // Mirror the RPC's first branch: already-snapshotted rows are updated by
  // budget_item_id and do not need to remain active in the current base.
  const { data: existingBudget, error: budgetReadError } = await supabase.from('monthly_budgets')
    .select('id').eq('user_id', userId).eq('reference_month', referenceMonth).maybeSingle();
  if (budgetReadError) throw new Error(detailedDbError('Falha ao conferir o rascunho mensal antes de salvar.', budgetReadError));
  const existingSnapshotIds = new Set<string>();
  if (existingBudget?.id) {
    const { data: snapshotRows, error: snapshotReadError } = await supabase.from('monthly_budget_items')
      .select('budget_item_id').eq('user_id', userId).eq('monthly_budget_id', existingBudget.id);
    if (snapshotReadError) throw new Error(detailedDbError('Falha ao conferir os itens já registrados neste rascunho.', snapshotReadError));
    for (const row of snapshotRows ?? []) existingSnapshotIds.add(String(row.budget_item_id));
  }

  const itemsNeedingBase = items.filter((item) => !existingSnapshotIds.has(item.budgetItemId));
  let baseById = new Map<string, { id: string; name: string | null; is_active: boolean | null; starts_on: string | null; ends_on: string | null }>();
  if (itemsNeedingBase.length) {
    const ids = [...new Set(itemsNeedingBase.map((item) => item.budgetItemId))];
    const { data: baseRows, error: baseReadError } = await supabase.from('budget_items')
      .select('id,name,is_active,starts_on,ends_on').eq('user_id', userId).in('id', ids);
    if (baseReadError) throw new Error(detailedDbError('Falha ao validar os itens-base do orçamento mensal.', baseReadError));
    baseById = new Map((baseRows ?? []).map((row) => [String(row.id), row]));
    for (const item of itemsNeedingBase) {
      const name = item.itemName?.trim() || 'Item sem nome';
      const base = baseById.get(item.budgetItemId);
      if (!base) throw new Error(`O item "${name}" (${item.budgetItemId}) não foi encontrado no orçamento-base deste usuário. Nenhuma alteração foi enviada.`);
      if (base.is_active !== true) throw new Error(`O item "${String(base.name ?? name)}" (${item.budgetItemId}) está inativo. Ative-o antes de incluí-lo em um novo orçamento mensal.`);
      const startsOn = base.starts_on ? String(base.starts_on).slice(0, 10) : '';
      const endsOn = base.ends_on ? String(base.ends_on).slice(0, 10) : null;
      if (!startsOn || startsOn > referenceMonth) throw new Error(`O item "${String(base.name ?? name)}" (${item.budgetItemId}) começa em ${startsOn || 'data não definida'}, depois do primeiro dia de ${referenceMonth.slice(0, 7)}.`);
      if (endsOn && endsOn < referenceMonth) throw new Error(`O item "${String(base.name ?? name)}" (${item.budgetItemId}) terminou em ${endsOn}, antes do primeiro dia de ${referenceMonth.slice(0, 7)}.`);
    }
  }
  const payload = items.map((item) => {
    const cents = Math.round(item.plannedAmount * 100);
    if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('Os valores planejados devem ser iguais ou maiores que zero.');
    if (!['pending', 'confirmed', 'adjusted', 'skipped'].includes(item.decisionStatus)) throw new Error('Selecione uma decisÃ£o vÃ¡lida para cada item.');
    return { budget_item_id: item.budgetItemId, planned_amount: Number((cents / 100).toFixed(2)), decision_status: item.decisionStatus };
  });
  const itemDiagnostics = items.map((item, index) => {
    const base = baseById.get(item.budgetItemId);
    return {
      index,
      budget_item_id: item.budgetItemId,
      itemName: item.itemName ?? base?.name ?? null,
      updatesExistingSnapshot: existingSnapshotIds.has(item.budgetItemId),
      baseFoundForUser: Boolean(base),
      baseIsActive: base?.is_active ?? null,
      startsOn: base?.starts_on ?? null,
      endsOn: base?.ends_on ?? null,
      validOnReferenceDate: existingSnapshotIds.has(item.budgetItemId) || Boolean(base?.is_active === true && base.starts_on && String(base.starts_on).slice(0, 10) <= referenceMonth && (!base.ends_on || String(base.ends_on).slice(0, 10) >= referenceMonth)),
    };
  });
  if (import.meta.env.DEV) console.info('[monthly-budget-save] itens validados e enviados à RPC', itemDiagnostics, { referenceMonth });
  const { data, error } = await supabase.rpc('save_monthly_budget_v1', { p_reference_month: referenceMonth, p_items: payload });
  if (error) {
    if (error.code === 'PGRST202' || error.message.toLowerCase().includes('could not find the function')) throw new Error('A gravaÃ§Ã£o atÃ´mica do orÃ§amento mensal ainda nÃ£o foi instalada no Supabase. Nenhum item foi salvo.');
    if (error.code === '42501' && error.message.includes('Item-base inexistente, inativo ou fora da vigencia.')) {
      if (import.meta.env.DEV) console.error('[monthly-budget-save] A RPC rejeitou um item após a pré-validação. Compare validOnReferenceDate e updatesExistingSnapshot por ordem de processamento:', itemDiagnostics);
      throw new Error(detailedDbError('A validação de item-base da RPC rejeitou um ID. Consulte o console [monthly-budget-save] para localizar o ID e o nome enviados; a chamada é atômica e nenhum item desta operação foi salvo.', error));
    }
    throw fail(error);
  }
  if (!data || typeof data !== 'object') throw new Error('O Supabase nÃ£o confirmou a gravaÃ§Ã£o do orÃ§amento mensal. Atualize a tela antes de tentar novamente.');
}

export async function setMonthlyBudgetStatus(id: string, status: 'approved' | 'closed'): Promise<{ budgetId: string; status: 'approved' | 'closed' }> {
  approvalLog('início do clique', { budgetId: id, requestedStatus: status });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(approvalError('supabase.auth.getUser', userError));
  if (!userData.user) {
    approvalLog('bloqueio: getUser não retornou usuário autenticado', {}, true);
    throw new Error('Sessão expirada. Entre novamente na sua conta.');
  }
  const userId = userData.user.id;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error(approvalError('supabase.auth.getSession', sessionError));
  if (!sessionData.session || sessionData.session.user.id !== userId) {
    approvalLog('bloqueio: sessão ausente ou divergente', { hasSession: Boolean(sessionData.session), sameUser: sessionData.session?.user.id === userId }, true);
    throw new Error('A sessÃ£o ativa nÃ£o corresponde ao usuÃ¡rio que fez a leitura do orÃ§amento. Atualize a sessÃ£o e tente novamente.');
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    approvalLog('bloqueio antes da RPC: ID inválido', { budgetId: id }, true);
    throw new Error('O identificador do orÃ§amento mensal estÃ¡ invÃ¡lido. Atualize o mÃªs e tente novamente.');
  }
  approvalLog('pré-leitura iniciada', { budgetId: id, authenticatedUserMatchesSession: true });
  const { data: budget, error: readError } = await supabase.from('monthly_budgets')
    .select('id,user_id,status').eq('id', id).maybeSingle();
  if (readError) throw new Error(approvalError('pré-leitura monthly_budgets', readError));
  if (!budget) {
    approvalLog('bloqueio antes da RPC: pré-leitura não encontrou registro', { budgetId: id }, true);
    throw new Error('A prÃ©-leitura nÃ£o encontrou este orÃ§amento visÃ­vel para a sessÃ£o atual. Verifique o ID enviado e a policy de SELECT de monthly_budgets.');
  }
  approvalLog('pré-leitura concluída', { returnedBudgetId: budget.id, returnedStatus: budget.status, userMatches: budget.user_id === userId });
  if (budget.id !== id) {
    approvalLog('bloqueio antes da RPC: ID retornado diferente', { requestedBudgetId: id, returnedBudgetId: budget.id }, true);
    throw new Error('O ID retornado por monthly_budgets nÃ£o corresponde ao ID selecionado na tela.');
  }
  if (budget.user_id !== userId) {
    approvalLog('bloqueio antes da RPC: proprietário divergente', { budgetId: id, userMatches: false }, true);
    throw new Error('O usuÃ¡rio autenticado nÃ£o corresponde ao user_id deste orÃ§amento.');
  }
  const expectedCurrentStatus = status === 'approved' ? 'draft' : 'approved';
  if (budget.status !== expectedCurrentStatus) {
    approvalLog('bloqueio antes da RPC: status atual não permite transição', { budgetId: id, currentStatus: budget.status, requestedStatus: status }, true);
    throw new Error(`O orÃ§amento estÃ¡ como "${String(budget.status)}" e nÃ£o pode ser alterado para "${status}". Atualize a tela para carregar o estado atual.`);
  }
  const rpcArgs = { p_budget_id: budget.id, p_status: status };
  approvalLog('RPC chamada: set_monthly_budget_status_v1', rpcArgs);
  const { data, error } = await supabase.rpc('set_monthly_budget_status_v1', rpcArgs);
  if (error) {
    throw new Error(approvalError('RPC set_monthly_budget_status_v1', error));
  }
  if (!data || typeof data !== 'object') {
    approvalLog('RPC sem erro, mas retorno vazio ou inesperado', { returnedType: typeof data, hasData: Boolean(data) }, true);
    throw new Error('O Supabase nÃ£o confirmou a alteraÃ§Ã£o do status do orÃ§amento.');
  }
  const result = data as Record<string, unknown>;
  if (result.budget_id !== id || result.status !== status) {
    approvalLog('RPC retornou dados incompatíveis com a solicitação', { requestedBudgetId: id, requestedStatus: status, returnedBudgetId: result.budget_id, returnedStatus: result.status }, true);
    throw new Error('A resposta da RPC nÃ£o corresponde ao orÃ§amento e status solicitados. Atualize a tela antes de tentar novamente.');
  }
  approvalLog('RPC retornou sucesso', { budgetId: result.budget_id, status: result.status });

  const { data: verifiedBudget, error: verifyError } = await supabase.from('monthly_budgets')
    .select('id,user_id,status').eq('id', id).maybeSingle();
  if (verifyError) throw new Error(approvalError('verificação do status após a RPC', verifyError));
  if (!verifiedBudget) {
    approvalLog('RPC teve sucesso, mas a leitura posterior não encontrou o orçamento', { budgetId: id }, true);
    throw new Error('A RPC retornou sucesso, mas a leitura posterior não encontrou o orçamento. Consulte o console [budget-approval].');
  }
  approvalLog('status confirmado no banco após a RPC', {
    budgetId: verifiedBudget.id,
    status: verifiedBudget.status,
    userMatches: verifiedBudget.user_id === userId,
    matchesRequestedStatus: verifiedBudget.status === status,
  });
  if (verifiedBudget.user_id !== userId || verifiedBudget.status !== status) {
    throw new Error(`A RPC respondeu sucesso, mas o banco retornou status "${String(verifiedBudget.status)}" para o orçamento. Consulte o console [budget-approval].`);
  }
  return { budgetId: id, status };
}

export async function listMonthBudget(referenceMonth: string): Promise<{ budgets: DataRow[]; summary: DataRow[]; items: DataRow[] }> {
  const userId = await currentUserId();
  const { data: budgets, error: budgetError } = await supabase.from('monthly_budgets').select('*').eq('user_id', userId).eq('reference_month', referenceMonth).order('created_at', { ascending: false });
  if (budgetError) throw new Error(detailedDbError('Falha ao ler monthly_budgets apÃ³s a operaÃ§Ã£o.', budgetError));
  const budgetIds = ((budgets ?? []) as DataRow[]).map((row) => String(row.id ?? '')).filter(Boolean);
  const [summaryResult, itemsResult] = await Promise.all([
    supabase.from('monthly_budget_summary').select('*').eq('user_id', userId).eq('reference_month', referenceMonth),
    budgetIds.length ? supabase.from('monthly_budget_items').select('*').eq('user_id', userId).in('monthly_budget_id', budgetIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (summaryResult.error) throw new Error(detailedDbError('Falha ao ler monthly_budget_summary apÃ³s a operaÃ§Ã£o.', summaryResult.error));
  if (itemsResult.error) throw new Error(detailedDbError('Falha ao ler monthly_budget_items apÃ³s a operaÃ§Ã£o.', itemsResult.error));
  return { budgets: (budgets ?? []) as DataRow[], summary: (summaryResult.data ?? []) as DataRow[], items: (itemsResult.data ?? []) as DataRow[] };
}

export async function listMonthlyRealized(startDate: string, endDate: string): Promise<{ expenses: number; income: number }> {
  const userId = await currentUserId();
  const [transactionResult, cardIds] = await Promise.all([
    supabase.from('transactions').select('id,transaction_type,amount,status,invoice_id').eq('user_id', userId).gte('transaction_date', startDate).lte('transaction_date', endDate).or('status.is.null,status.eq.completed'),
    cardPurchaseTransactionIds(userId),
  ]);
  const { data, error } = transactionResult;
  if (error) throw fail(error);
  return ((data ?? []) as DataRow[]).reduce<{ expenses: number; income: number }>((totals, row) => {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || row.status === 'cancelled') return totals;
    // Invoice-linked rows are excluded to avoid counting invoice payments as a second expense.
    if (row.invoice_id || cardIds.has(String(row.id))) return totals;
    if (row.transaction_type === 'expense') totals.expenses += amount;
    if (row.transaction_type === 'income') totals.income += amount;
    return totals;
  }, { expenses: 0, income: 0 });
}

export async function listRealizedExpensesByCategory(startDate: string, endDate: string): Promise<Map<string, number>> {
  const userId = await currentUserId();
  const [transactionResult, cardIds] = await Promise.all([
    supabase.from('transactions').select('id,category_id,amount,status,invoice_id,transaction_type').eq('user_id', userId).eq('transaction_type', 'expense').gte('transaction_date', startDate).lte('transaction_date', endDate).or('status.is.null,status.eq.completed'),
    cardPurchaseTransactionIds(userId),
  ]);
  const { data, error } = transactionResult;
  if (error) throw fail(error);
  const totals = new Map<string, number>();
  for (const row of (data ?? []) as DataRow[]) {
    if (row.status === 'cancelled' || row.invoice_id || cardIds.has(String(row.id))) continue;
    const key = String(row.category_id ?? 'uncategorized');
    totals.set(key, (totals.get(key) ?? 0) + Number(row.amount ?? 0));
  }
  return totals;
}

export async function listScheduledEntries(): Promise<DataRow[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('scheduled_entries').select('*').eq('user_id', userId).order('start_date', { ascending: true });
  if (error) throw fail(error);
  return (data ?? []) as DataRow[];
}

export async function saveScheduledEntry(input: { id?: string; description: string; amount: number; categoryId: string | null; entryType: ScheduledEntryType; sourceAccountId: string | null; destinationAccountId: string | null; recurrenceType: RecurrenceType; recurrenceInterval: number; startDate: string; endDate: string | null; dayOfMonth: number | null; notes: string | null }): Promise<void> {
  const userId = await currentUserId();
  const amount = Math.round(input.amount * 100) / 100;
  if (!input.description.trim() || !Number.isFinite(amount) || amount < 0) throw new Error('Informe descriÃ§Ã£o e valor igual ou maior que zero.');
  if (!['income', 'expense', 'contribution'].includes(input.entryType)) throw new Error('Selecione um tipo de compromisso vÃ¡lido.');
  if (!['monthly', 'weekly', 'yearly'].includes(input.recurrenceType) || !Number.isInteger(input.recurrenceInterval) || input.recurrenceInterval <= 0) throw new Error('Informe uma recorrÃªncia vÃ¡lida e um intervalo maior que zero.');
  if (!input.startDate || (input.endDate && input.endDate < input.startDate)) throw new Error('Confira as datas de inÃ­cio e tÃ©rmino.');
  if (input.dayOfMonth !== null && (!Number.isInteger(input.dayOfMonth) || input.dayOfMonth < 1 || input.dayOfMonth > 31)) throw new Error('O dia do mÃªs deve ficar entre 1 e 31.');
  const isIncome = input.entryType === 'income';
  if (isIncome && (!input.destinationAccountId || input.sourceAccountId)) throw new Error('Para um recebimento, selecione a conta de destino e deixe a origem vazia.');
  if (!isIncome && (!input.sourceAccountId || input.destinationAccountId)) throw new Error('Para uma despesa ou aporte, selecione a conta de origem e deixe o destino vazio.');
  const accountId = isIncome ? input.destinationAccountId : input.sourceAccountId;
  const { data: account, error: accountError } = await supabase.from('financial_accounts').select('id,is_active').eq('id', accountId!).eq('user_id', userId).maybeSingle();
  if (accountError) throw fail(accountError);
  if (!account || !account.is_active) throw new Error('Selecione uma conta ativa pertencente a vocÃª.');
  if (input.categoryId) {
    const { data: category, error: categoryError } = await supabase.from('categories').select('id,category_type').eq('id', input.categoryId).eq('user_id', userId).maybeSingle();
    if (categoryError) throw fail(categoryError);
    if (!category || category.category_type !== (isIncome ? 'income' : 'expense') || input.entryType === 'contribution') throw new Error('A categoria selecionada nÃ£o corresponde ao tipo do compromisso.');
  }
  const payload = { description: input.description.trim(), amount, category_id: input.categoryId || null, entry_type: input.entryType, source_account_id: isIncome ? null : input.sourceAccountId, destination_account_id: isIncome ? input.destinationAccountId : null, recurrence_type: input.recurrenceType, recurrence_interval: input.recurrenceInterval, start_date: input.startDate, end_date: input.endDate || null, day_of_month: input.dayOfMonth, notes: input.notes?.trim() || null };
  const query = input.id
    ? supabase.from('scheduled_entries').update(payload).eq('id', input.id).eq('user_id', userId).select('id').maybeSingle()
    : supabase.from('scheduled_entries').insert({ user_id: userId, ...payload, is_active: true }).select('id').maybeSingle();
  const { data, error } = await query;
  if (error) throw fail(error);
  if (!data) throw new Error('O compromisso nÃ£o foi salvo. Verifique se vocÃª ainda tem acesso a ele.');
}

export async function setScheduledEntryActive(id: string, active: boolean): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('scheduled_entries').update({ is_active: active }).eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) throw fail(error);
  if (!data) throw new Error('Compromisso nÃ£o encontrado ou sem permissÃ£o para alterÃ¡-lo.');
}

export async function permanentlyDeleteScheduledEntry(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data: occurrences, error: occurrenceError } = await supabase.from('scheduled_occurrences').select('*').eq('user_id', userId);
  if (occurrenceError) throw fail(occurrenceError);
  const linkedOccurrences = (occurrences ?? []).filter((row) => Object.values(row as Record<string, unknown>).some((value) => value === id));
  if (linkedOccurrences.length) {
    const hasTransactions = linkedOccurrences.some((row) => Boolean((row as DataRow).transaction_id));
    throw new Error(hasTransactions
      ? 'Este modelo possui ocorrÃªncias vinculadas a lanÃ§amentos. O modelo e o histÃ³rico foram preservados.'
      : 'Este modelo possui ocorrÃªncias no histÃ³rico. Pause-o para preservar os registros.');
  }
  const { data, error } = await supabase.from('scheduled_entries').delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) {
    if (error.code === '23503') throw new Error('HÃ¡ ocorrÃªncias ou outros registros vinculados a este modelo. Ele foi preservado.');
    throw fail(error);
  }
  if (!data) throw new Error('Modelo nÃ£o encontrado ou sem permissÃ£o para excluÃ­-lo.');
}

export async function listScheduledOccurrences(startDate: string, endDate: string): Promise<DataRow[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('scheduled_occurrences').select('*').eq('user_id', userId).gte('scheduled_date', startDate).lte('scheduled_date', endDate).order('scheduled_date');
  if (error) throw fail(error);
  return (data ?? []) as DataRow[];
}

export async function listCardInstallments(startDate: string, endDate: string): Promise<DataRow[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('credit_card_installments').select('*,purchase:installment_purchases(description,credit_card_id),invoice:credit_card_invoices(reference_month,due_date,status)').eq('user_id', userId).gte('due_date', startDate).lte('due_date', endDate).order('due_date');
  if (error) throw fail(error);
  return (data ?? []) as DataRow[];
}

export async function listMonthlyViewRows(view: 'monthly_financial_overview' | 'monthly_installment_summary' | 'monthly_transaction_summary', referenceMonth: string): Promise<DataRow[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from(view).select('*').eq('user_id', userId).eq('reference_month', referenceMonth);
  if (error) throw fail(error);
  return (data ?? []) as DataRow[];
}

export function categoryLabel(categories: Category[], categoryId: unknown): string {
  return categories.find((category) => category.id === String(categoryId ?? ''))?.name ?? 'Sem categoria';
}
