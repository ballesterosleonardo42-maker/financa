import { supabase } from '@/lib/supabase';
import { friendlyDbError } from '@/lib/dbErrors';
import type { FinancialAccount, FinancialAccountInput } from '@/types';

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sessão expirada. Entre novamente na sua conta.');
  return data.user.id;
}

export async function listAccounts(): Promise<FinancialAccount[]> {
  const userId = await currentUserId();
  const [accountsResult, balancesResult] = await Promise.all([
    supabase
      .from('financial_accounts')
      .select('id,user_id,name,institution,account_type,initial_balance,is_active')
      .eq('user_id', userId)
      .order('name'),
    supabase
      .from('account_balances')
      .select('account_id,current_balance')
      .eq('user_id', userId),
  ]);
  if (accountsResult.error) throw new Error(friendlyDbError(accountsResult.error));
  if (balancesResult.error) throw new Error(friendlyDbError(balancesResult.error));

  const balanceByAccount = new Map(
    (balancesResult.data ?? []).map((row) => [row.account_id as string, Number(row.current_balance ?? 0)])
  );
  return (accountsResult.data ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    institution: row.institution,
    accountType: row.account_type,
    initialBalance: Number(row.initial_balance ?? 0),
    currentBalance: balanceByAccount.has(row.id) ? balanceByAccount.get(row.id)! : null,
    isActive: row.is_active,
  }));
}

export async function createAccount(input: FinancialAccountInput): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('financial_accounts')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      institution: input.institution?.trim() || null,
      account_type: input.accountType,
      initial_balance: input.initialBalance,
      is_active: true,
    })
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('A conta não foi criada. Verifique suas permissões de acesso.');
}

export async function updateAccount(id: string, input: FinancialAccountInput): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('financial_accounts')
    .update({
      name: input.name.trim(),
      institution: input.institution?.trim() || null,
      account_type: input.accountType,
      initial_balance: input.initialBalance,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Conta não encontrada ou sem permissão para editá-la.');
}

export async function deactivateAccount(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data: account, error: accountError } = await supabase
    .from('financial_accounts')
    .select('account_type')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (accountError) throw new Error(friendlyDbError(accountError));
  if (!account) throw new Error('Conta não encontrada ou sem permissão para desativá-la.');
  if (account.account_type === 'savings') {
    throw new Error('Desative contas de caixinha pelo módulo Caixinhas para manter a meta vinculada.');
  }
  const { data, error } = await supabase
    .from('financial_accounts')
    .update({ is_active: false })
    .eq('id', id)
    .eq('user_id', userId)
    .eq('is_active', true)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Conta não encontrada, já inativa ou sem permissão para desativá-la.');
}
