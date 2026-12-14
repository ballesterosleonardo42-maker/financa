import { supabase } from '@/lib/supabase';
import { friendlyDbError } from '@/lib/dbErrors';
import { getLocalSalaryDay, setLocalSalaryDay } from '@/services/localUserPreferencesService';
import type { AccountInfo, AppSettingsValues } from '@/types';

async function currentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sessão expirada. Entre novamente na sua conta.');
  return data.user;
}

export async function fetchAccountInfo(): Promise<AccountInfo> {
  const user = await currentUser();
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, full_name, created_at')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!profile) throw new Error('Perfil não encontrado. Verifique o cadastro da sua conta.');

  return {
    name: profile.full_name ?? user.user_metadata?.full_name ?? null,
    email: user.email ?? '',
    createdAt: user.created_at ?? profile.created_at ?? null,
  };
}

export async function updateProfileName(name: string): Promise<void> {
  const user = await currentUser();
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: name })
    .eq('id', user.id)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Perfil não encontrado ou sem permissão para editá-lo.');

  const { error: metaError } = await supabase.auth.updateUser({
    data: { ...user.user_metadata, full_name: name },
  });
  if (metaError) throw new Error(friendlyDbError(metaError));
}

export async function fetchAppSettings(): Promise<AppSettingsValues> {
  const user = await currentUser();
  const { data, error } = await supabase
    .from('app_settings')
    .select('user_id, currency, locale, timezone')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Preferências não encontradas para esta conta.');

  return {
    currency: data.currency ?? 'BRL',
    language: data.locale ?? 'pt-BR',
    timezone: data.timezone ?? 'America/Sao_Paulo',
    salaryDay: getLocalSalaryDay(user.id),
  };
}

export async function updateAppSettings(values: AppSettingsValues): Promise<void> {
  const user = await currentUser();
  const { data, error } = await supabase
    .from('app_settings')
    .update({
      currency: values.currency,
      locale: values.language,
      timezone: values.timezone,
    })
    .eq('user_id', user.id)
    .select('user_id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Preferências não encontradas ou sem permissão para editá-las.');
  try {
    setLocalSalaryDay(user.id, values.salaryDay);
  } catch {
    throw new Error('Moeda, idioma e fuso horário foram salvos. Não foi possível persistir localmente o dia de recebimento neste navegador.');
  }
}

export async function updatePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(friendlyDbError(error));
}
