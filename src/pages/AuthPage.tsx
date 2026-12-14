import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { useAuth } from '@/hooks/useAuth';
import { sendPasswordReset, signIn, signUp } from '@/services/authService';
import type { AuthMode } from '@/types';

const MODE_LABELS: Record<AuthMode, { title: string; subtitle: string; action: string }> = {
  login: {
    title: 'Entrar na sua conta',
    subtitle: 'Acesse seu controle financeiro pessoal.',
    action: 'Entrar',
  },
  signup: {
    title: 'Criar sua conta',
    subtitle: 'Comece a organizar suas finanças hoje.',
    action: 'Criar conta',
  },
  reset: {
    title: 'Recuperar senha',
    subtitle: 'Enviaremos um link de recuperação para o seu e-mail.',
    action: 'Enviar link',
  },
};

export function AuthPage() {
  const { session, authError } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const labels = MODE_LABELS[mode];

  const resetFeedback = () => {
    setError(null);
    setSuccess(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    resetFeedback();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else if (mode === 'signup') {
        await signUp(email, password);
        setSuccess(
          'Conta criada! Se a confirmação de e-mail estiver ativa, verifique sua caixa de entrada antes de entrar.'
        );
      } else {
        await sendPasswordReset(email);
        setSuccess('Se este e-mail estiver cadastrado, você receberá um link de recuperação.');
      }
    } catch (err) {
      setError(err instanceof Error ? translateAuthError(err.message) : 'Ocorreu um erro inesperado.');
    } finally {
      setSubmitting(false);
    }
  };

  const translateAuthError = (message: string): string => {
    if (message.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.';
    if (message.includes('User already registered')) return 'Já existe uma conta com este e-mail.';
    if (message.includes('Password should be at least')) return 'A senha deve ter pelo menos 6 caracteres.';
    if (message.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns instantes e tente novamente.';
    return message;
  };

  if (session) {
    return null; // ProtectedRoute handles the authed case
  }

  const inputClass =
    'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition';

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600">
            <Wallet className="h-6 w-6 text-white" />
          </div>
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900">Finance App</h1>
            <p className="text-sm text-neutral-500">Gestão financeira pessoal</p>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-neutral-900">{labels.title}</h2>
          <p className="mt-1 text-sm text-neutral-500">{labels.subtitle}</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-neutral-700">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                className={inputClass}
              />
            </div>

            {mode !== 'reset' ? (
              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-sm font-medium text-neutral-700"
                >
                  Senha
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  className={inputClass}
                />
              </div>
            ) : null}

            <ErrorAlert message={error ?? authError} />

            {success ? (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
              >
                {success}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? <Loader label="" /> : labels.action}
            </button>
          </form>

          <div className="mt-5 space-y-2 text-center text-sm">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    resetFeedback();
                  }}
                  className="block w-full text-neutral-600 hover:text-emerald-700"
                >
                  Não tem conta? <span className="font-medium text-emerald-700">Cadastre-se</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    resetFeedback();
                  }}
                  className="block w-full text-neutral-500 hover:text-emerald-700"
                >
                  Esqueci minha senha
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  resetFeedback();
                }}
                className="text-neutral-600 hover:text-emerald-700"
              >
                Voltar para o login
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center text-center">
          <img
            src="/composicao-logo.png"
            alt="Composição, responsável pelo desenvolvimento e propriedade do Finance App"
            className="h-[4.5rem] w-full max-w-[18rem] object-cover object-center"
          />
          <p className="mt-1 text-xs text-neutral-500">
            Aplicativo desenvolvido e de propriedade da Composição.
          </p>
        </div>
      </div>
    </div>
  );
}
