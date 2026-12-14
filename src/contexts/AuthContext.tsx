import { createContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { UserProfile } from '@/types';

interface AuthContextValue {
  session: Session | null;
  user: UserProfile | null;
  loading: boolean;
  authError: string | null;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function toProfile(user: User | null): UserProfile | null {
  if (!user) return null;
  const name = user.user_metadata?.full_name ?? user.email?.split('@')[0] ?? 'Usuário';
  return { id: user.id, email: user.email ?? '', name };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived = true;
      if (!active) return;
      setSession(nextSession);
      setAuthError(null);
      setLoading(false);
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || authEventReceived) return;
        if (error) throw error;
        setSession(data.session);
        setAuthError(null);
      })
      .catch(() => {
        if (!active || authEventReceived) return;
        setSession(null);
        setAuthError('Não foi possível verificar sua sessão. Confira sua conexão e tente entrar novamente.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const user = toProfile(session?.user ?? null);

  return (
    <AuthContext.Provider value={{ session, user, loading, authError }}>
      {children}
    </AuthContext.Provider>
  );
}
