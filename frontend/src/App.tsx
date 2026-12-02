import { useCallback, useEffect, useState } from 'react';
import { labserveApi } from './api/client';
import { ChiefCommandCenter } from './components/ChiefCommandCenter';
import { LoginPortal } from './components/LoginPortal';
import { OperatorConsole } from './components/OperatorConsole';
import { TopBar } from './components/TopBar';
import type { AuthSession, HealthResponse } from './types/api';

const SESSION_STORAGE_KEY = 'synapse_labserve_session_v1';

function loadStoredSession(): AuthSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => loadStoredSession());
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await labserveApi.checkHealth();
      setHealth(res);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(
        err instanceof Error ? err.message : 'Unable to connect to LabServe API.',
      );
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const interval = window.setInterval(() => {
      void checkHealth();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [checkHealth]);

  const handleLoginSuccess = (newSession: AuthSession) => {
    setSession(newSession);
    setSessionNotice(null);
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
  };

  const handleLogout = () => {
    setSession(null);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  };

  const handleSessionExpired = useCallback((message: string) => {
    setSession(null);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSessionNotice(message || 'Your session expired. Please authenticate again.');
  }, []);

  const backendHealthy = health?.status === 'HEALTHY' && health?.database === 'CONNECTED';

  return (
    <div className="min-h-screen bg-[#070B12] bg-foundry-grid text-slate-100">
      <TopBar
        session={session}
        health={health}
        healthError={healthError}
        checkingHealth={checkingHealth}
        onRefreshHealth={() => void checkHealth()}
        onLogout={handleLogout}
      />

      {sessionNotice && !session && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6">
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            {sessionNotice}
          </div>
        </div>
      )}

      {!session ? (
        <LoginPortal onLoginSuccess={handleLoginSuccess} backendHealthy={backendHealthy} />
      ) : session.account_type === 'operator' ? (
        <OperatorConsole
          token={session.access_token}
          operator={session.operator}
          onSessionExpired={handleSessionExpired}
        />
      ) : (
        <ChiefCommandCenter
          token={session.access_token}
          chief={session.chief}
          onSessionExpired={handleSessionExpired}
        />
      )}
    </div>
  );
}

export default App;
