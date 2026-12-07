import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  isGuest: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    student_id?: string;
    department?: string;
    phone_private?: string;
  }) => Promise<void>;
  continueAsGuest: () => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    return localStorage.getItem('campustrack_guest') === 'true';
  });
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem('campustrack_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await apiRequest<UserProfile>('/api/auth/me');
      setUser(profile);
      setIsGuest(false);
      localStorage.removeItem('campustrack_guest');
    } catch {
      localStorage.removeItem('campustrack_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ access_token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('campustrack_token', res.access_token);
    localStorage.removeItem('campustrack_guest');
    setIsGuest(false);
    setUser(res.user);
  };

  const register = async (payload: {
    full_name: string;
    email: string;
    password: string;
    student_id?: string;
    department?: string;
    phone_private?: string;
  }) => {
    const res = await apiRequest<{ access_token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    localStorage.setItem('campustrack_token', res.access_token);
    localStorage.removeItem('campustrack_guest');
    setIsGuest(false);
    setUser(res.user);
  };

  const continueAsGuest = () => {
    localStorage.removeItem('campustrack_token');
    localStorage.setItem('campustrack_guest', 'true');
    setUser(null);
    setIsGuest(true);
  };

  const logout = () => {
    localStorage.removeItem('campustrack_token');
    localStorage.removeItem('campustrack_guest');
    setUser(null);
    setIsGuest(false);
  };

  return (
    <AuthContext.Provider
      value={{ user, isGuest, loading, login, register, continueAsGuest, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
