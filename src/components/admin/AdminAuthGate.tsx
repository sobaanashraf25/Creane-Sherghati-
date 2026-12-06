import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  ShieldCheck,
} from 'lucide-react';
import {
  getDeviceId,
  getDeviceLabel,
  registerSuperAdminWithEmailPassword,
  signInSuperAdminWithEmailPassword,
  signInWithGoogleForApp,
  signOutFirebaseUser,
} from '../../lib/firebase';
import { updateSecuritySettings } from '../../lib/firestoreService';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_USERNAME,
  type SecuritySettings,
} from '../../types/school';
import { GoogleSignInButton, SchoolFooter } from '../SharedUI';

export function AdminAuthGate({
  onBackToLogin,
  onNotify,
}: {
  onBackToLogin: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [username, setUsername] = useState(SUPER_ADMIN_USERNAME);
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Enter your Super Admin username/email and password.');
      return;
    }
    const normalizedInput = username.trim().toLowerCase();
    const resolvedEmail = normalizedInput.includes('@')
      ? normalizedInput
      : `${normalizedInput}@gmail.com`;
    if (resolvedEmail !== SUPER_ADMIN_EMAIL.toLowerCase()) {
      setError('This account is not authorized for Super Admin access.');
      return;
    }
    setBusy(true);
    try {
      await signInSuperAdminWithEmailPassword(resolvedEmail, password);
      onNotify('success', 'Signed in to Super Admin Console.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        try {
          await registerSuperAdminWithEmailPassword(resolvedEmail, password);
          onNotify('success', 'Super Admin account initialized and signed in.');
          return;
        } catch (regErr) {
          setError(regErr instanceof Error ? regErr.message : 'Unable to register Super Admin.');
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithGoogleForApp();
      onNotify('success', 'Signed in with Google as Super Admin.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top">
      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="card-soft w-full max-w-[430px] p-7 sm:p-9 space-y-6"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7280] hover:text-[#111827]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Portal Login</span>
            </button>
            <span className="text-[11px] font-mono font-semibold text-[#6B7280]">
              {SCHOOL_CODE} · {SCHOOL_SESSION}
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-[#111827] tracking-tight">Super Admin</h1>
            <p className="text-xs text-[#6B7280]">{SCHOOL_NAME}</p>
          </div>

          <form onSubmit={handlePasswordSignIn} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#4B5563]">Username or Email</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="w-full h-12 px-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-medium text-[#111827]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#4B5563]">Password</label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  className="w-full h-12 pl-4 pr-11 rounded-2xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-medium text-[#111827]"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-[#6B7280]"
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="px-4 py-3 rounded-2xl bg-[#FFF1F2] text-[#BE123C] text-xs font-medium">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-12 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>Sign In</span>
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-1 hairline-t" />
            <span className="px-3 text-[11px] font-semibold text-[#9CA3AF]">or</span>
            <div className="flex-1 hairline-t" />
          </div>

          <GoogleSignInButton
            onClick={() => void handleGoogleSignIn()}
            disabled={busy}
            label="Continue with Google"
            className="w-full"
          />
        </motion.div>
      </main>
      <SchoolFooter />
    </div>
  );
}

export function AdminDeviceLockGate({
  security,
  onNotify,
}: {
  security: SecuritySettings;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const handleTakeOver = async () => {
    setBusy(true);
    try {
      await updateSecuritySettings({
        sessionDeviceId: getDeviceId(),
        deviceLabel: getDeviceLabel(),
        lockedAt: new Date().toISOString(),
        lockedByEmail: SUPER_ADMIN_EMAIL,
      });
      onNotify('success', 'This browser is now the active Super Admin session.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to switch device lock.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top">
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="card-soft max-w-md w-full p-7 space-y-5">
          <div className="flex items-center gap-3 text-[#312E81]">
            <Monitor className="w-6 h-6 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-[#111827]">Active Session on Another Device</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Locked to: {security.deviceLabel || 'Another Browser'}
              </p>
            </div>
          </div>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            Super Admin is restricted to one active browser session at a time. Transfer the lock to
            this device or sign out.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTakeOver()}
              className="flex-1 h-11 rounded-2xl bg-[#312E81] text-white text-xs font-bold"
            >
              {busy ? 'Transferring…' : 'Use This Device'}
            </button>
            <button
              type="button"
              onClick={() => void signOutFirebaseUser()}
              className="h-11 px-4 rounded-2xl bg-white hairline-border text-xs font-bold text-[#4B5563]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
      <SchoolFooter />
    </div>
  );
}
