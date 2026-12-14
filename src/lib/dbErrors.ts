interface KnownError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

function redactCredentials(value: string): string {
  return value
    .replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [redigido]')
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[credencial Supabase redigida]')
    .replace(/eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}/g, '[credencial JWT redigida]');
}

export function detailedDbError(context: string, error: unknown): string {
  const err = error as KnownError | null;
  if (!err) return `${context}\nErro sem detalhes retornados pelo Supabase.`;
  return [
    context,
    `SQLSTATE/código: ${redactCredentials(String(err.code ?? 'não informado'))}`,
    `Mensagem: ${redactCredentials(String(err.message ?? 'não informada'))}`,
    `Detalhes: ${redactCredentials(String(err.details ?? 'não informados'))}`,
    `Dica: ${redactCredentials(String(err.hint ?? 'não informada'))}`,
  ].join('\n');
}

export function friendlyDbError(error: unknown): string {
  const err = error as KnownError | null;
  if (err?.code === '23503') {
    return 'Existem lançamentos vinculados a este item, por isso ele não pode ser excluído.';
  }
  if (err?.code === '42501') {
    if (import.meta.env.DEV) {
      const redact = (value: unknown) => String(value ?? '').replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [redigido]')
        .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, '[credencial Supabase redigida]')
        .replace(/eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}/g, '[credencial JWT redigida]');
      console.error('[db-error-map:42501] origem da mensagem genérica', {
        code: redact(err.code),
        message: redact(err.message),
        details: redact(err.details),
        hint: redact(err.hint),
        stack: new Error('42501 traduzido por friendlyDbError').stack,
      });
    }
    return 'Você não tem permissão para esta operação.';
  }
  if (err?.message) return err.message;
  return 'Ocorreu um erro inesperado.';
}
