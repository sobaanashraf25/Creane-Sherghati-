import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Send,
  ShieldAlert,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { buildWhatsAppHref, buildWhatsAppLoginSlip } from '../lib/pdfAndWhatsApp';
import { isAndroidApkMode } from '../lib/platform';
import {
  FOOTER_CREDIT,
  SCHOOL_CODE,
  type ToastMessage,
  type UserAccount,
} from '../types/school';

// --- React ErrorBoundary ---
export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorText: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorText: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorText: error?.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error) {
    console.error('Application Boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.errorText;
      if (friendly.includes('Quota exceeded')) {
        friendly = 'Daily database limit was reached. Please try again later.';
      } else if (friendly.includes('Missing or insufficient permissions')) {
        friendly = 'Permission denied. Verify you are signed in with an authorized account.';
      }
      return (
        <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
          <div className="card-soft max-w-md w-full p-7 space-y-4">
            <div className="flex items-center gap-3 text-[#E11D48]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-semibold text-[#111827]">Something interrupted this view</h2>
            </div>
            <p className="text-sm text-[#6B7280] leading-relaxed break-words">{friendly}</p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#312E81] hover:bg-[#3730A3] rounded-xl transition-colors"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorText: '' })}
                className="px-4 py-2.5 text-sm font-semibold text-[#111827] bg-white hairline-border hover:bg-[#F9FAFB] rounded-xl transition-colors"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Status Badge ---
export function StatusBadge({
  tone,
  label,
}: {
  tone: 'emerald' | 'rose' | 'amber' | 'neutral' | 'indigo';
  label: string;
}) {
  const styles =
    tone === 'emerald'
      ? 'bg-[#ECFDF5] text-[#059669]'
      : tone === 'rose'
      ? 'bg-[#FFF1F2] text-[#E11D48]'
      : tone === 'amber'
      ? 'bg-[#FFF7ED] text-[#EA580C]'
      : tone === 'indigo'
      ? 'bg-[#EEF2FF] text-[#4F46E5]'
      : 'bg-[#F3F4F6] text-[#4B5563]';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap shrink-0 ${styles}`}
    >
      {label}
    </span>
  );
}

// --- Official Google Sign-In Button ---
export function GoogleSignInButton({
  onClick,
  disabled,
  label = 'Sign in with Google',
  className = '',
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`gsi-material-button ${className}`}
    >
      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4 shrink-0">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

// --- Clean Offline / Back-Online Network Status Pill ---
export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    const handleOffline = () => {
      if (timer) window.clearTimeout(timer);
      setShowBackOnline(false);
      setIsOnline(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      setShowBackOnline(true);
      timer = window.setTimeout(() => setShowBackOnline(false), 2600);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const visible = !isOnline || showBackOnline;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -24 }}
          transition={{ duration: 0.2 }}
          className="fixed top-3 inset-x-0 z-50 flex justify-center px-4 pointer-events-none safe-top no-print"
        >
          <div
            className={`px-4 py-2 rounded-full shadow-lg text-xs font-bold inline-flex items-center gap-2 ${
              !isOnline
                ? 'bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/40'
                : 'bg-[#ECFDF5] text-[#065F46] border border-[#10B981]/40'
            }`}
          >
            {!isOnline ? (
              <>
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>Offline — viewing cached school data</span>
              </>
            ) : (
              <>
                <Wifi className="w-3.5 h-3.5 shrink-0" />
                <span>Back online</span>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// --- Toast Notifications ---
export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="fixed bottom-24 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', damping: 26, stiffness: 340 }}
            className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3.5 rounded-2xl border text-sm shadow-lg ${
              t.type === 'success'
                ? 'bg-white border-[#A7F3D0] text-[#065F46]'
                : t.type === 'error'
                ? 'bg-white border-[#FECDD3] text-[#9F1239]'
                : 'bg-white border-[#E5E7EB] text-[#111827]'
            }`}
          >
            <span className="leading-snug font-medium">{t.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-[#6B7280] hover:text-[#111827] shrink-0 p-0.5"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// --- Confirmation Modal ---
export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
        className="card-soft max-w-md w-full p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-[#111827]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            className="text-[#6B7280] hover:text-[#111827] p-1 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#4B5563] leading-relaxed">{description}</p>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2.5 text-sm font-semibold text-[#4B5563] bg-white hairline-border hover:bg-[#F9FAFB] rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2.5 text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-60 ${
              danger ? 'bg-[#E11D48] hover:bg-[#BE123C]' : 'bg-[#312E81] hover:bg-[#3730A3]'
            }`}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// --- WhatsApp Login Slip Modal ---
export function WhatsAppSlipModal({
  user,
  onClose,
  onCopied,
}: {
  user: UserAccount | null;
  onClose: () => void;
  onCopied: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!user) return null;
  const slipText = buildWhatsAppLoginSlip(user);
  const waHref = buildWhatsAppHref(user.parentWhatsApp, slipText);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(slipText);
      setCopied(true);
      onCopied();
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopied();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
        className="card-soft max-w-lg w-full p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#111827]">Official WhatsApp Login Slip</h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {user.fullName} · <span className="font-mono tabular-nums">{user.loginId}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#6B7280] hover:text-[#111827] p-1"
            aria-label="Close slip modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <pre className="p-4 rounded-2xl bg-[#FAF9F6] hairline-border text-xs font-mono text-[#111827] whitespace-pre-wrap leading-relaxed select-all">
          {slipText}
        </pre>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#111827] bg-white hairline-border hover:bg-[#F9FAFB] rounded-xl transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy Slip'}</span>
          </button>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#312E81] hover:bg-[#3730A3] rounded-xl transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>Send via WhatsApp</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-75" />
          </a>
        </div>
      </motion.div>
    </div>
  );
}

// --- Navigation Item Definition ---
export interface NavTabItem<T extends string> {
  key: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
}

// --- Desktop Centered Top Pill Navigation Bar ---
export function DesktopTopPillNav<T extends string>({
  items,
  activeKey,
  onSelect,
  layoutId = 'desktop-nav-pill',
}: {
  items: NavTabItem<T>[];
  activeKey: T;
  onSelect: (key: T) => void;
  layoutId?: string;
}) {
  const isApp = isAndroidApkMode();
  if (isApp) return null;

  return (
    <nav
      aria-label="Primary Desktop Navigation"
      className="hidden lg:flex items-center gap-1 p-1.5 rounded-full bg-white/90 border border-black/[0.06] shadow-[0_4px_20px_rgba(15,23,42,0.04)]"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeKey === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect(item.key)}
            className={`relative flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              active ? 'text-white' : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', damping: 28, stiffness: 340 }}
                className="absolute inset-0 rounded-full bg-[#312E81] shadow-sm"
              />
            )}
            <Icon className="w-4 h-4 relative z-10 shrink-0" />
            <span className="relative z-10">{item.label}</span>
            {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
              <span
                className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                  active ? 'bg-white text-[#312E81]' : 'bg-[#FFF1F2] text-[#E11D48]'
                }`}
              >
                {item.badgeCount > 9 ? '9+' : item.badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

// --- Floating Frosted-Glass Mobile 4-Tab Bottom Navigation Dock ---
export function MobileBottomDock<T extends string>({
  items,
  activeKey,
  onSelect,
  layoutId = 'mobile-dock-pill',
}: {
  items: NavTabItem<T>[];
  activeKey: T;
  onSelect: (key: T) => void;
  layoutId?: string;
}) {
  const isApp = isAndroidApkMode();
  return (
    <nav
      aria-label="Primary Mobile Navigation"
      className={`${
        isApp ? 'fixed' : 'lg:hidden fixed'
      } bottom-0 inset-x-0 z-30 frosted-dock`}
    >
      <div className="max-w-lg mx-auto px-3 py-2 grid grid-cols-4 gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelect(item.key)}
              className={`relative min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-2xl transition-colors ${
                active ? 'text-[#312E81]' : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', damping: 28, stiffness: 340 }}
                  className="absolute inset-x-2 inset-y-0.5 rounded-2xl bg-[#EEF2FF]"
                />
              )}
              <Icon className="w-[20px] h-[20px] relative z-10 shrink-0" />
              <span className="relative z-10 text-[10px] font-semibold truncate max-w-full leading-tight">
                {item.label}
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="absolute top-1 right-1/2 translate-x-4 z-20 min-w-[16px] h-4 px-1 rounded-full bg-[#E11D48] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {item.badgeCount > 9 ? '9+' : item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// --- Security Restriction Screen when /admin is accessed inside Android APK ---
export function AdminBlockedInApkScreen({
  onBackToLogin,
}: {
  onBackToLogin: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top safe-bottom">
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="card-soft max-w-md w-full p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#E11D48]">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <div>
              <p className="text-xs font-mono text-[#6B7280]">{SCHOOL_CODE} · Security Policy</p>
              <h1 className="text-lg font-bold text-[#111827]">Restricted Access</h1>
            </div>
          </div>
          <p className="text-sm text-[#4B5563] leading-relaxed">
            Super Admin access is restricted to authorized desktop web browsers only.
          </p>
          <button
            type="button"
            onClick={onBackToLogin}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-semibold text-white bg-[#312E81] hover:bg-[#3730A3] rounded-2xl transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </button>
        </div>
      </div>
      <SchoolFooter />
    </div>
  );
}

// --- Strictly Plain-Text Minimal Footer (Zero Icons, Zero Links) ---
export function SchoolFooter({
  hasBottomDock = false,
}: {
  hasBottomDock?: boolean;
}) {
  const isApp = isAndroidApkMode();

  return (
    <footer
      className={`w-full py-6 px-5 mt-auto text-center ${
        hasBottomDock ? (isApp ? 'pb-28' : 'pb-28 lg:pb-6') : 'safe-bottom'
      }`}
    >
      <p className="text-xs text-[#9CA3AF] font-medium tracking-wide">{FOOTER_CREDIT}</p>
    </footer>
  );
}
