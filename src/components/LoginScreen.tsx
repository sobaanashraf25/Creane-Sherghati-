import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { authenticatePortalUser } from '../lib/firestoreService';
import { SCHOOL_LOGO_SRC } from '../lib/schoolBrand';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type UserAccount,
} from '../types/school';
import { SchoolFooter } from './SharedUI';

export type LoginRole = 'STUDENT' | 'TEACHER' | 'PRINCIPAL';

const ROLE_TABS: Array<{ key: LoginRole; label: string }> = [
  { key: 'STUDENT', label: 'Student' },
  { key: 'TEACHER', label: 'Teacher' },
  { key: 'PRINCIPAL', label: 'Principal' },
];

export function LoginScreen({
  initialRole = 'STUDENT',
  onLoginSuccess,
}: {
  initialRole?: LoginRole;
  onLoginSuccess: (user: UserAccount, siblings: UserAccount[]) => void;
}) {
  const [role, setRole] = useState<LoginRole>(initialRole);
  useEffect(() => {
    setRole(initialRole);
  }, [initialRole]);
  const [loginId, setLoginId] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // School code CREANE01 is verified silently in the background
    if (SCHOOL_CODE !== 'CREANE01') {
      setError('Invalid school configuration.');
      return;
    }
    if (!loginId.trim() || !pin.trim()) {
      setError('Please enter your ID / Roll Number and PIN.');
      return;
    }

    setBusy(true);
    try {
      const result = await authenticatePortalUser(role, loginId, pin);
      if (!result.ok) {
        setError(result.error);
      } else {
        onLoginSuccess(result.user, result.siblings);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setBusy(false);
    }
  };

  const idPlaceholder =
    role === 'STUDENT'
      ? 'e.g. 26101'
      : role === 'TEACHER'
      ? 'e.g. TCH001'
      : 'e.g. PRN001';

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top safe-bottom">
      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="card-soft w-full max-w-[420px] p-7 sm:p-9 space-y-7"
        >
          {/* Minimalist Header with Official School Crest */}
          <div className="text-center space-y-2 flex flex-col items-center">
            <div className="w-16 h-16 rounded-2xl bg-white border border-[#52A656]/15 shadow-xs p-1.5 flex items-center justify-center overflow-hidden">
              <img
                src={SCHOOL_LOGO_SRC}
                alt={SCHOOL_NAME}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#111827]">
                {SCHOOL_NAME}
              </h1>
              <p className="text-sm font-medium text-[#6B7280] tabular-nums">
                Session {SCHOOL_SESSION}
              </p>
            </div>
          </div>

          {/* 3 Clean Role Tabs with Smooth Sliding Pill */}
          <div
            role="tablist"
            aria-label="Select portal role"
            className="grid grid-cols-3 gap-1 p-1.5 rounded-2xl bg-[#F3F2EE]"
          >
            {ROLE_TABS.map((tab) => {
              const active = role === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setRole(tab.key);
                    setError('');
                  }}
                  className={`relative min-h-[42px] rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                    active ? 'text-[#111827]' : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="login-role-pill"
                      transition={{ type: 'spring', damping: 28, stiffness: 340 }}
                      className="absolute inset-0 rounded-xl bg-white shadow-[0_2px_10px_rgba(15,23,42,0.08)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* 2 Large Thumb-Friendly Inputs + 1 Full-Width Primary Button */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="creane-login-id"
                className="block text-xs font-semibold text-[#4B5563] pl-1"
              >
                ID / Roll Number
              </label>
              <input
                id="creane-login-id"
                type="text"
                autoComplete="username"
                autoCapitalize="characters"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder={idPlaceholder}
                className="w-full h-13 px-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.08] text-base font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#4F46E5] focus:ring-4 focus:ring-[#4F46E5]/10 transition-all tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="creane-login-pin"
                className="block text-xs font-semibold text-[#4B5563] pl-1"
              >
                PIN
              </label>
              <div className="relative">
                <input
                  id="creane-login-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter your PIN"
                  className="w-full h-13 pl-4 pr-12 rounded-2xl bg-[#FAF9F6] border border-black/[0.08] text-base font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#4F46E5] focus:ring-4 focus:ring-[#4F46E5]/10 transition-all tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#111827] transition-colors"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="px-4 py-3 rounded-2xl bg-[#FFF1F2] text-[#BE123C] text-xs font-medium leading-relaxed"
              >
                {error}
              </div>
            )}

            <motion.button
              type="submit"
              disabled={busy}
              whileTap={{ scale: 0.98 }}
              className="w-full h-13 mt-2 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-base font-semibold shadow-[0_8px_20px_rgba(49,46,129,0.22)] transition-colors disabled:opacity-60"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in…</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </motion.button>
          </form>
        </motion.div>
      </main>

      <SchoolFooter />
    </div>
  );
}
