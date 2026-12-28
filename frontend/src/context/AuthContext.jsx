import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  clearAuth,
  getStoredEmail,
  getToken,
  saveAuth,
  setUnauthorizedHandler,
} from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getToken());
  const [email, setEmail] = useState(() => getStoredEmail());

  const logout = useCallback(() => {
    clearAuth();
    setToken(null);
    setEmail('');
  }, []);

  const setSession = useCallback((newToken, newEmail) => {
    saveAuth(newToken, newEmail);
    setToken(newToken);
    setEmail(newEmail || '');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setEmail('');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === 'expense_tracker_token') {
        setToken(event.newValue);
      }
      if (event.key === 'expense_tracker_email') {
        setEmail(event.newValue || '');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const value = {
    token,
    email,
    isAuthenticated: Boolean(token),
    setSession,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return context;
}
