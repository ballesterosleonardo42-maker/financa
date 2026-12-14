import { supabase } from '@/lib/supabase';
import { friendlyDbError } from '@/lib/dbErrors';
import { isValidISODate, localDateInputValue } from '@/lib/format';
import { listAccounts } from '@/services/accountsService';
import type { PiggyBank, PiggyBankInput } from '@/types';

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sessão expirada. Entre novamente na sua conta.');
  return data.user.id;
}

function validateGoalInput(input: PiggyBankInput, startDate = localDateInputValue()): void {
  if (!input.name.trim()) throw new Error('Informe um nome para a meta.');
  const amountInCents = Math.round(input.targetAmount * 100);
  if (!Number.isFinite(input.targetAmount) || amountInCents <= 0) throw new Error('O valor-alvo deve ser maior que zero.');
  if (input.targetDate && !isValidISODate(input.targetDate)) throw new Error('Informe uma data prevista válida.');
  if (input.targetDate && input.targetDate < startDate) throw new Error('A data prevista não pode ser anterior ao início da meta.');
}

export async function listPiggyBanks(): Promise<PiggyBank[]> {
  const userId = await currentUserId();
  const [goalsResult, accounts, progressResult] = await Promise.all([
    supabase
      .from('financial_goals')
      .select('id,user_id,name,description,target_amount,target_date,color,status,linked_account_id,start_date')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    listAccounts(),
    supabase.from('goal_progress').select('goal_id').eq('user_id', userId),
  ]);
  if (goalsResult.error) throw new Error(friendlyDbError(goalsResult.error));

  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const progressCountByGoal = new Map<string, number>();
  for (const progress of progressResult.error ? [] : progressResult.data ?? []) {
    progressCountByGoal.set(progress.goal_id, (progressCountByGoal.get(progress.goal_id) ?? 0) + 1);
  }
  return (goalsResult.data ?? []).map((goal) => {
    const account = accountById.get(goal.linked_account_id);
    return {
      goalId: goal.id,
      accountId: goal.linked_account_id,
      name: goal.name,
      description: goal.description,
      targetAmount: Number(goal.target_amount ?? 0),
      targetDate: goal.target_date,
      color: goal.color ?? '#059669',
      status: goal.status,
      currentBalance: account?.currentBalance ?? null,
      progressEntries: progressResult.error ? null : progressCountByGoal.get(goal.id) ?? 0,
    };
  });
}

export async function createPiggyBank(input: PiggyBankInput): Promise<void> {
  validateGoalInput(input);
  const userId = await currentUserId();
  const { data: account, error: accountError } = await supabase
    .from('financial_accounts')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      institution: null,
      account_type: 'savings',
      initial_balance: 0,
      is_active: true,
    })
    .select('id')
    .single();
  if (accountError) throw new Error(friendlyDbError(accountError));

  const { error: goalError } = await supabase.from('financial_goals').insert({
    user_id: userId,
    linked_account_id: account.id,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    target_amount: input.targetAmount,
    target_date: input.targetDate || null,
    color: input.color,
    status: 'active',
  });
  if (goalError) {
    const { error: deactivateError } = await supabase
      .from('financial_accounts')
      .update({ is_active: false })
      .eq('id', account.id)
      .eq('user_id', userId);
    const detail = deactivateError
      ? ' A conta recém-criada também não pôde ser desativada; revise-a em Contas.'
      : ' A conta sem meta foi desativada e permanece no histórico.';
    throw new Error(`${friendlyDbError(goalError)}${detail}`);
  }
}

export async function createGoalForSavingsAccount(input: PiggyBankInput, accountId: string): Promise<void> {
  validateGoalInput(input);
  const userId = await currentUserId();
  const { data: account, error: accountError } = await supabase.from('financial_accounts')
    .select('id,account_type,is_active').eq('id', accountId).eq('user_id', userId).maybeSingle();
  if (accountError) throw new Error(friendlyDbError(accountError));
  if (!account || account.account_type !== 'savings' || !account.is_active) throw new Error('Selecione uma caixinha ativa da sua conta.');
  const { data: linkedGoal, error: linkedGoalError } = await supabase.from('financial_goals')
    .select('id').eq('user_id', userId).eq('linked_account_id', accountId).maybeSingle();
  if (linkedGoalError) throw new Error(friendlyDbError(linkedGoalError));
  if (linkedGoal) throw new Error('Esta caixinha já está vinculada a uma meta.');
  const { data, error } = await supabase.from('financial_goals').insert({
    user_id: userId, linked_account_id: accountId, name: input.name.trim(),
    description: input.description?.trim() || null, target_amount: input.targetAmount,
    target_date: input.targetDate || null, color: input.color, status: 'active',
  }).select('id').maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('A meta não foi criada. Verifique suas permissões.');
}

export async function updatePiggyBank(id: string, accountId: string, input: PiggyBankInput): Promise<void> {
  const userId = await currentUserId();
  const { data: goalStart, error: goalReadError } = await supabase.from('financial_goals').select('start_date').eq('id', id).eq('user_id', userId).maybeSingle();
  if (goalReadError) throw new Error(friendlyDbError(goalReadError));
  if (!goalStart) throw new Error('Meta não encontrada ou sem permissão para editá-la.');
  validateGoalInput(input, String(goalStart.start_date ?? localDateInputValue()).slice(0, 10));
  const { data: linkedAccount, error: readError } = await supabase
    .from('financial_accounts')
    .select('name')
    .eq('id', accountId)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!linkedAccount) throw new Error('A conta vinculada à caixinha não foi encontrada.');

  const { error: accountError } = await supabase
    .from('financial_accounts')
    .update({ name: input.name.trim() })
    .eq('id', accountId)
    .eq('user_id', userId);
  if (accountError) throw new Error(friendlyDbError(accountError));

  const { data, error } = await supabase
    .from('financial_goals')
    .update({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      target_amount: input.targetAmount,
      target_date: input.targetDate || null,
      color: input.color,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error || !data) {
    const { error: rollbackError } = await supabase
      .from('financial_accounts')
      .update({ name: linkedAccount.name })
      .eq('id', accountId)
      .eq('user_id', userId);
    const reason = error ? friendlyDbError(error) : 'Meta não encontrada ou sem permissão para editá-la.';
    if (rollbackError) throw new Error(`${reason} O nome da conta vinculada também não pôde ser restaurado.`);
    throw new Error(reason);
  }
}

export async function deactivatePiggyBank(id: string, accountId: string): Promise<void> {
  const userId = await currentUserId();
  const { data: linked, error: readError } = await supabase.from('financial_goals').select('id,status,linked_account_id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!linked || linked.linked_account_id !== accountId) throw new Error('A meta e a caixinha vinculada não correspondem. Nenhuma alteração foi feita.');
  const { data: account, error: accountReadError } = await supabase.from('financial_accounts').select('id,is_active').eq('id', accountId).eq('user_id', userId).maybeSingle();
  if (accountReadError) throw new Error(friendlyDbError(accountReadError));
  if (!account) throw new Error('A conta vinculada não foi encontrada.');
  if (linked.status === 'paused' && account.is_active === false) return;
  if (linked.status !== 'active' || account.is_active !== true) throw new Error('O estado atual da meta e da caixinha está inconsistente. Revise os registros antes de desativar.');

  const { data: goal, error: goalError } = await supabase
    .from('financial_goals')
    .update({ status: 'paused' })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (goalError || !goal) throw new Error(goalError ? friendlyDbError(goalError) : 'A meta vinculada não foi encontrada.');
  const { data: deactivated, error: deactivateError } = await supabase.from('financial_accounts').update({ is_active: false }).eq('id', accountId).eq('user_id', userId).eq('is_active', true).select('id').maybeSingle();
  if (deactivateError || !deactivated) {
    const { error: restoreError } = await supabase.from('financial_goals').update({ status: linked.status }).eq('id', id).eq('user_id', userId);
    const reason = deactivateError ? friendlyDbError(deactivateError) : 'A conta não foi desativada.';
    if (restoreError) throw new Error(`${reason} O status da meta também não pôde ser restaurado; meta pausada e conta possivelmente ativa. Verifique os dois registros.`);
    throw new Error(`${reason} O status da meta foi restaurado; nenhuma conta foi reativada automaticamente.`);
  }
}

export async function activatePiggyBank(id: string, accountId: string): Promise<void> {
  const userId = await currentUserId();
  const { data: linked, error: readError } = await supabase.from('financial_goals').select('status,linked_account_id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!linked || linked.linked_account_id !== accountId || linked.status !== 'paused') throw new Error('A meta não está pausada ou não corresponde a esta caixinha. Atualize a lista e tente novamente.');
  const { data: account, error: accountReadError } = await supabase.from('financial_accounts').select('id,is_active').eq('id', accountId).eq('user_id', userId).maybeSingle();
  if (accountReadError) throw new Error(friendlyDbError(accountReadError));
  if (!account || account.is_active) throw new Error('O estado atual da conta vinculada está inconsistente. Revise os registros antes de reativar.');
  const { data: activated, error: activateError } = await supabase.from('financial_accounts').update({ is_active: true }).eq('id', accountId).eq('user_id', userId).eq('is_active', false).select('id').maybeSingle();
  if (activateError || !activated) throw new Error(activateError ? friendlyDbError(activateError) : 'A conta não foi reativada.');
  const { data: goal, error: goalError } = await supabase.from('financial_goals').update({ status: 'active' }).eq('id', id).eq('user_id', userId).eq('status', 'paused').select('id').maybeSingle();
  if (goalError || !goal) {
    const { error: rollbackError } = await supabase.from('financial_accounts').update({ is_active: false }).eq('id', accountId).eq('user_id', userId).eq('is_active', true);
    const reason = goalError ? friendlyDbError(goalError) : 'A meta não foi reativada.';
    if (rollbackError) throw new Error(`${reason} A conta também não pôde ser pausada novamente; verifique os estados da meta e da caixinha.`);
    throw new Error(`${reason} A conta foi pausada novamente para manter a consistência.`);
  }
}

export async function permanentlyDeletePiggyBank(id: string, accountId: string): Promise<void> {
  const userId = await currentUserId();
  const { data: goal, error: goalReadError } = await supabase.from('financial_goals').select('id,status,linked_account_id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (goalReadError) throw new Error(friendlyDbError(goalReadError));
  if (!goal || goal.linked_account_id !== accountId) throw new Error('A meta e a caixinha vinculada não correspondem.');
  if (goal.status === 'active') throw new Error('Pause a caixinha antes de excluí-la definitivamente.');
  const { data: progress, error: progressError } = await supabase.from('goal_progress').select('goal_id').eq('user_id', userId).eq('goal_id', id).limit(1);
  if (progressError) throw new Error(friendlyDbError(progressError));
  if (progress?.length) throw new Error('Esta meta possui registros de progresso. Ela foi preservada para manter o histórico; pause-a em vez de excluir.');
  const { data, error } = await supabase.from('financial_goals').delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) {
    if (error.code === '23503') throw new Error('Há registros vinculados à meta que impedem a exclusão. Os dados foram preservados.');
    throw new Error(friendlyDbError(error));
  }
  if (!data) throw new Error('A meta não foi excluída. Atualize a lista e tente novamente.');
  // The inactive savings account and all of its financial movements remain as history.
}

export async function setGoalStatus(id: string, status: 'completed' | 'cancelled'): Promise<void> {
  const userId = await currentUserId();
  const { data: goal, error: readError } = await supabase.from('financial_goals').select('status,linked_account_id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!goal || goal.status !== 'active') throw new Error('A meta não está ativa ou não foi encontrada. Atualize a lista e tente novamente.');
  const { data: account, error: accountReadError } = await supabase.from('financial_accounts').select('id,is_active').eq('id', goal.linked_account_id).eq('user_id', userId).maybeSingle();
  if (accountReadError) throw new Error(friendlyDbError(accountReadError));
  if (!account || !account.is_active) throw new Error('A conta vinculada não está ativa. Revise os estados antes de atualizar a meta.');
  const { data: updatedGoal, error } = await supabase.from('financial_goals').update({ status }).eq('id', id).eq('user_id', userId).eq('status', 'active').select('id').maybeSingle();
  if (error || !updatedGoal) throw new Error(error ? friendlyDbError(error) : 'A meta não foi atualizada. Atualize a lista e tente novamente.');
  const { data: updatedAccount, error: deactivateError } = await supabase.from('financial_accounts').update({ is_active: false }).eq('id', account.id).eq('user_id', userId).eq('is_active', true).select('id').maybeSingle();
  if (deactivateError || !updatedAccount) {
    const { error: restoreError } = await supabase.from('financial_goals').update({ status: goal.status }).eq('id', id).eq('user_id', userId);
    const reason = deactivateError ? friendlyDbError(deactivateError) : 'A conta não foi desativada.';
    if (restoreError) throw new Error(`${reason} O status da meta também não pôde ser restaurado. Verifique a meta e a conta vinculada.`);
    throw new Error(`${reason} O status da meta foi restaurado e a conta não foi reativada automaticamente.`);
  }
}
