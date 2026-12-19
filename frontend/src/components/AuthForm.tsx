import React, { useState } from 'react';
import { loginUser, registerUser, setStoredToken } from '../api/client';
import type { User } from '../types/game';

interface AuthFormProps {
  onSuccess: (user: User) => void;
}

export const AuthForm: React.FC<AuthFormProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const data =
        mode === 'login'
          ? await loginUser({ identifier, password })
          : await registerUser({ username, email, password });

      setStoredToken(data.token);
      onSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik yuz berdi');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card auth-card">
      <div className="auth-tabs">
        <button
          type="button"
          className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
          onClick={() => {
            setMode('login');
            setError(null);
          }}
        >
          Kirish
        </button>
        <button
          type="button"
          className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
          onClick={() => {
            setMode('register');
            setError(null);
          }}
        >
          Ro‘yxatdan o‘tish
        </button>
      </div>

      <form onSubmit={handleSubmit} className="auth-form">
        {mode === 'login' ? (
          <label className="field">
            <span>Email yoki foydalanuvchi nomi</span>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="masalan: alisher"
              required
            />
          </label>
        ) : (
          <>
            <label className="field">
              <span>Foydalanuvchi nomi</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="alisher_99"
                minLength={3}
                maxLength={32}
                required
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alisher@example.com"
                required
              />
            </label>
          </>
        )}

        <label className="field">
          <span>Parol</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Kamida 6 ta belgi"
            minLength={6}
            required
          />
        </label>

        {error && <div className="error-banner">{error}</div>}

        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading
            ? 'Kutilmoqda...'
            : mode === 'login'
            ? 'Tizimga kirish'
            : 'Hisob yaratish'}
        </button>
      </form>
    </div>
  );
};
