import { supabase } from '@/lib/supabase';
import { friendlyDbError } from '@/lib/dbErrors';
import type { Category, CategoryInput, CategoryType } from '@/types';

async function currentUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Sessão expirada. Entre novamente na sua conta.');
  return user.id;
}

function mapCategory(row: Record<string, unknown>): Category {
  if (!isCategoryType(row.category_type)) {
    throw new Error('A categoria contém um valor de tipo não reconhecido.');
  }
  return {
    id: String(row.id),
    name: String(row.name ?? 'Sem nome'),
    type: row.category_type,
    color: String(row.color ?? '#525252'),
    icon: String(row.icon ?? 'other'),
  };
}

export async function listCategories(): Promise<Category[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('user_id', userId)
    .order('name');
  if (error) throw new Error(friendlyDbError(error));
  return (data ?? []).map(mapCategory);
}

export async function createCategory(input: CategoryInput): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('categories')
    .insert({
      user_id: userId,
      name: input.name,
      category_type: input.type,
      color: input.color,
      icon: input.icon,
    })
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('A categoria não foi criada. Verifique suas permissões de acesso.');
}

export async function updateCategory(id: string, input: CategoryInput): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('categories')
    .update({
      name: input.name,
      category_type: input.type,
      color: input.color,
      icon: input.icon,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Categoria não encontrada ou sem permissão para editá-la.');
}

export async function deleteCategory(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('categories')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) {
    if (error.code === '23503') throw new Error('Esta categoria possui lançamentos vinculados e não pode ser excluída. A categoria foi preservada.');
    throw new Error(friendlyDbError(error));
  }
  if (!data) throw new Error('Categoria não encontrada ou sem permissão para excluí-la.');
}

export function isCategoryType(value: unknown): value is CategoryType {
  return value === 'income' || value === 'expense';
}
