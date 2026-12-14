import { useEffect, useState } from 'react';
import { KeyRound, LogOut, Moon, Save, Sun } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import {
  fetchAccountInfo,
  fetchAppSettings,
  updateAppSettings,
  updatePassword,
  updateProfileName,
} from '@/services/settingsService';
import { signOut } from '@/services/authService';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import type { AccountInfo, AppSettingsValues } from '@/types';
import { formatDate } from '@/lib/format';

const inputClass =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition disabled:bg-neutral-50 disabled:text-neutral-500';

const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6">
      <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-neutral-500">{description}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [settings, setSettings] = useState<AppSettingsValues | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [salaryDay, setSalaryDay] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );
  const [themeFeedback, setThemeFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [accountInfo, appSettings] = await Promise.all([
          fetchAccountInfo(),
          fetchAppSettings(),
        ]);
        if (cancelled) return;
        setAccount(accountInfo);
        setSettings(appSettings);
        setName(accountInfo.name ?? '');
        setSalaryDay(appSettings.salaryDay !== null ? String(appSettings.salaryDay) : '');
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : 'Erro ao carregar configurações.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileFeedback(null);
    if (!name.trim()) {
      setProfileFeedback({ ok: false, msg: 'Informe seu nome.' });
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfileName(name.trim());
      setProfileFeedback({ ok: true, msg: 'Nome atualizado com sucesso.' });
    } catch (error) {
      setProfileFeedback({
        ok: false,
        msg: error instanceof Error ? error.message : 'Erro ao salvar o nome.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setSettingsFeedback(null);
    const day = salaryDay.trim() === '' ? null : Number(salaryDay);
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) {
      setSettingsFeedback({ ok: false, msg: 'Informe um dia entre 1 e 31.' });
      return;
    }
    if (!settings) return;
    setSavingSettings(true);
    try {
      await updateAppSettings({ ...settings, salaryDay: day });
      setSettingsFeedback({ ok: true, msg: 'Preferências salvas com sucesso.' });
    } catch (error) {
      setSettingsFeedback({
        ok: false,
        msg: error instanceof Error ? error.message : 'Erro ao salvar preferências.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordFeedback(null);
    if (newPassword.length < 6) {
      setPasswordFeedback({ ok: false, msg: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ ok: false, msg: 'As senhas não coincidem.' });
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ ok: true, msg: 'Senha alterada com sucesso.' });
    } catch (error) {
      setPasswordFeedback({
        ok: false,
        msg: error instanceof Error ? error.message : 'Erro ao alterar a senha.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Erro ao sair da conta:', error);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Configurações" description="Gerencie sua conta e preferências." />
        <Loader label="Carregando configurações..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Configurações" description="Gerencie sua conta e preferências." />
        <ErrorAlert message={loadError} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" description="Gerencie sua conta e preferências." />

      <Section title="Perfil" description="Informações da sua conta.">
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className={labelClass}>
                Nome completo
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
                placeholder="Seu nome"
              />
            </div>
            <div>
              <label htmlFor="profile-email" className={labelClass}>
                E-mail da conta
              </label>
              <input
                id="profile-email"
                type="email"
                value={account?.email ?? user?.email ?? ''}
                readOnly
                disabled
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="profile-created" className={labelClass}>
                Conta criada em
              </label>
              <input
                id="profile-created"
                type="text"
                value={formatDate(account?.createdAt ?? null)}
                readOnly
                disabled
                className={inputClass}
              />
            </div>
          </div>
          {profileFeedback ? (
            <p
              className={`text-sm ${profileFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}
              role="status"
            >
              {profileFeedback.msg}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? 'Salvando...' : 'Salvar nome'}
          </button>
        </form>
      </Section>

      <Section title="Preferências e configurações financeiras">
        {settings ? (
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pref-currency" className={labelClass}>
                  Moeda
                </label>
                <select
                  id="pref-currency"
                  value={settings.currency}
                  onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                  className={inputClass}
                >
                  <option value="BRL">BRL (R$)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pref-language" className={labelClass}>
                  Idioma
                </label>
                <select
                  id="pref-language"
                  value={settings.language}
                  onChange={(e) => setSettings({ ...settings, language: e.target.value })}
                  className={inputClass}
                >
                  <option value="pt-BR">Português (Brasil)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pref-timezone" className={labelClass}>
                  Fuso horário
                </label>
                <select
                  id="pref-timezone"
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                  className={inputClass}
                >
                  <option value="America/Sao_Paulo">America/Sao_Paulo</option>
                </select>
              </div>
              <div>
                <label htmlFor="pref-salary-day" className={labelClass}>
                  Dia habitual de recebimento do salário
                </label>
                <input
                  id="pref-salary-day"
                  type="number"
                  min={1}
                  max={31}
                  value={salaryDay}
                  onChange={(e) => setSalaryDay(e.target.value)}
                  placeholder="Ex.: 5"
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-neutral-500">
                  Dia salvo localmente neste navegador e associado à sua conta; não é compartilhado com outros usuários.
                </p>
              </div>
            </div>
            {settingsFeedback ? (
              <p
                className={`text-sm ${settingsFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}
                role="status"
              >
                {settingsFeedback.msg}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingSettings ? 'Salvando...' : 'Salvar preferências'}
            </button>
          </form>
        ) : null}
      </Section>

      <Section title="Segurança" description="Altere sua senha de acesso.">
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="new-password" className={labelClass}>
                Nova senha
              </label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo de 6 caracteres"
                minLength={6}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className={labelClass}>
                Confirmar nova senha
              </label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={6}
                required
                className={inputClass}
              />
            </div>
          </div>
          {passwordFeedback ? (
            <p
              className={`text-sm ${passwordFeedback.ok ? 'text-emerald-700' : 'text-red-700'}`}
              role="status"
            >
              {passwordFeedback.msg}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {savingPassword ? 'Alterando...' : 'Alterar senha'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-4 w-4" />
              Sair da conta
            </button>
          </div>
        </form>
      </Section>

      <Section title="Aparência" description="Escolha o tema visual do aplicativo.">
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => { try { setTheme('light'); setThemeFeedback(null); } catch (error) { setThemeFeedback(error instanceof Error ? error.message : 'Não foi possível salvar o tema.'); } }} className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left ${theme === 'light' ? 'border-emerald-500 bg-emerald-50' : 'border-neutral-200 hover:bg-neutral-50'}`}>
            <span className="flex items-center gap-3"><Sun className="h-5 w-5 text-amber-500" /><span><span className="block text-sm font-medium text-neutral-900">Tema claro</span><span className="block text-xs text-neutral-500">Padrão do aplicativo</span></span></span>
            {theme === 'light' ? <span className="text-xs font-medium text-emerald-700">Ativo</span> : null}
          </button>
          <button type="button" onClick={() => { try { setTheme('dark'); setThemeFeedback(null); } catch (error) { setThemeFeedback(error instanceof Error ? error.message : 'Não foi possível salvar o tema.'); } }} className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left ${theme === 'dark' ? 'border-emerald-500 bg-emerald-50' : 'border-neutral-200 hover:bg-neutral-50'}`}>
            <span className="flex items-center gap-3"><Moon className="h-5 w-5 text-indigo-500" /><span><span className="block text-sm font-medium text-neutral-900">Tema escuro</span><span className="block text-xs text-neutral-500">Reduz a luminosidade da interface</span></span></span>
            {theme === 'dark' ? <span className="text-xs font-medium text-emerald-700">Ativo</span> : null}
          </button>
        </div>
        {themeFeedback ? <p role="status" className="mt-3 text-sm text-rose-700">{themeFeedback}</p> : null}
      </Section>
    </div>
  );
}
