import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import type { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  db,
  initFirebaseAuthWatcher,
  testFirestoreConnection,
} from './lib/firebase';
import {
  registerNativeBackHandler,
  syncNativeStatusBar,
} from './lib/nativeAndroid';
import { isAndroidApkMode } from './lib/platform';
import type { ToastMessage, UserAccount } from './types/school';
import {
  AdminBlockedInApkScreen,
  AppErrorBoundary,
  NetworkStatusBanner,
  ToastViewport,
} from './components/SharedUI';
import { LoginScreen, type LoginRole } from './components/LoginScreen';
import { SplashScreen } from './components/SplashScreen';
import { SuperAdminConsole } from './components/admin/SuperAdminConsole';
import { PrincipalPortal } from './components/principal/PrincipalPortal';
import { TeacherPortal } from './components/teacher/TeacherPortal';
import { StudentPortal } from './components/student/StudentPortal';

type AppRoute = '/' | '/admin' | '/principal' | '/teacher' | '/student';

const PORTAL_SESSION_KEY = 'creane_portal_session_v1';

interface SavedPortalSession {
  id: string;
  role: 'STUDENT' | 'TEACHER' | 'PRINCIPAL';
}

function readSavedSession(): SavedPortalSession | null {
  try {
    const raw = window.localStorage.getItem(PORTAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPortalSession>;
    if (
      typeof parsed?.id === 'string' &&
      parsed.id.trim() &&
      (parsed.role === 'STUDENT' || parsed.role === 'TEACHER' || parsed.role === 'PRINCIPAL')
    ) {
      return { id: parsed.id.trim(), role: parsed.role };
    }
    return null;
  } catch {
    return null;
  }
}

function savePortalSession(user: UserAccount): void {
  if (user.role !== 'STUDENT' && user.role !== 'TEACHER' && user.role !== 'PRINCIPAL') return;
  try {
    // Store ONLY non-sensitive doc ID + role (never PIN, password, or Aadhaar)
    window.localStorage.setItem(
      PORTAL_SESSION_KEY,
      JSON.stringify({ id: user.id, role: user.role })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearPortalSession(): void {
  try {
    window.localStorage.removeItem(PORTAL_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readInitialRoute(): AppRoute {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/admin')) return '/admin';
  if (path.startsWith('/principal')) return '/principal';
  if (path.startsWith('/teacher')) return '/teacher';
  return '/';
}

function roleToRoute(role: UserAccount['role']): AppRoute {
  if (role === 'PRINCIPAL') return '/principal';
  if (role === 'TEACHER') return '/teacher';
  if (role === 'STUDENT') return '/student';
  return '/';
}

export default function App() {
  const isApp = isAndroidApkMode();
  const [showSplash, setShowSplash] = useState(true);
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [portalUser, setPortalUser] = useState<UserAccount | null>(null);
  const [studentSiblings, setStudentSiblings] = useState<UserAccount[]>([]);
  const [restoringSession, setRestoringSession] = useState<boolean>(() => {
    const initial = readInitialRoute();
    return initial !== '/admin' && Boolean(readSavedSession());
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const navigate = useCallback((next: AppRoute, replace = false) => {
    setRoute(next);
    const search = window.location.search || '';
    if (window.location.pathname !== next) {
      if (replace) {
        window.history.replaceState({}, '', `${next}${search}`);
      } else {
        window.history.pushState({}, '', `${next}${search}`);
      }
    }
  }, []);

  // Silently restore active Student/Teacher/Principal session from Firestore on reopen
  useEffect(() => {
    if (route === '/admin') {
      setRestoringSession(false);
      return;
    }
    const saved = readSavedSession();
    if (!saved) {
      setRestoringSession(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'users', saved.id));
        if (cancelled) return;
        if (!snap.exists()) {
          clearPortalSession();
          return;
        }
        const account = { id: snap.id, ...(snap.data() as Omit<UserAccount, 'id'>) };
        if (!account.active || account.role !== saved.role) {
          clearPortalSession();
          return;
        }
        setPortalUser(account);
        setStudentSiblings([account]);
        navigate(roleToRoute(account.role), true);
      } catch {
        // Keep saved session on temporary offline launch; user can sign in or retry
      } finally {
        if (!cancelled) {
          setRestoringSession(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/admin')) setRoute('/admin');
      else if (path.startsWith('/principal')) setRoute('/principal');
      else if (path.startsWith('/teacher')) setRoute('/teacher');
      else if (path.startsWith('/student') && portalUser?.role === 'STUDENT') setRoute('/student');
      else if (portalUser) {
        // Keep signed-in user on their active portal instead of dropping to Login on accidental browser back
        navigate(roleToRoute(portalUser.role), true);
      } else {
        setRoute('/');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [portalUser, navigate]);

  useEffect(() => {
    const unsubAuth = initFirebaseAuthWatcher(setFirebaseUser);
    void testFirestoreConnection().then((res) => {
      if (!res.ok && res.message) {
        pushToast('error', res.message);
      }
    });
    return unsubAuth;
  }, [pushToast]);

  useEffect(() => {
    const theme =
      route === '/student' && portalUser?.role === 'STUDENT'
        ? 'student'
        : (route === '/teacher' && portalUser?.role === 'TEACHER') ||
          (route === '/principal' && portalUser?.role === 'PRINCIPAL')
        ? 'staff'
        : 'login';
    void syncNativeStatusBar(theme);
  }, [route, portalUser]);

  useEffect(() => {
    return registerNativeBackHandler(() => {
      pushToast('info', 'Press back again to exit Creane School.');
    });
  }, [pushToast]);

  const handlePortalLogin = useCallback(
    (user: UserAccount, siblings: UserAccount[]) => {
      setPortalUser(user);
      setStudentSiblings(siblings);
      savePortalSession(user);
      // Replace history entry so hardware Back never returns to the Login screen
      navigate(roleToRoute(user.role), true);
      pushToast('success', `Welcome, ${user.fullName}.`);
    },
    [navigate, pushToast]
  );

  const handlePortalSignOut = useCallback(() => {
    clearPortalSession();
    setPortalUser(null);
    setStudentSiblings([]);
    navigate('/', true);
    pushToast('info', 'Signed out.');
  }, [navigate, pushToast]);

  const initialLoginRole: LoginRole =
    route === '/principal' ? 'PRINCIPAL' : route === '/teacher' ? 'TEACHER' : 'STUDENT';

  return (
    <AppErrorBoundary>
      <AnimatePresence>
        {showSplash && (
          <SplashScreen durationMs={2000} onFinish={() => setShowSplash(false)} />
        )}
      </AnimatePresence>

      {route === '/admin' ? (
        isApp ? (
          <AdminBlockedInApkScreen onBackToLogin={() => navigate('/', true)} />
        ) : (
          <SuperAdminConsole
            firebaseUser={firebaseUser}
            onBackToLogin={() => navigate('/', true)}
            onNotify={pushToast}
          />
        )
      ) : route === '/principal' && portalUser?.role === 'PRINCIPAL' ? (
        <PrincipalPortal
          principal={portalUser}
          onSignOut={handlePortalSignOut}
          onNotify={pushToast}
        />
      ) : route === '/teacher' && portalUser?.role === 'TEACHER' ? (
        <TeacherPortal
          teacher={portalUser}
          onSignOut={handlePortalSignOut}
          onNotify={pushToast}
        />
      ) : route === '/student' && portalUser?.role === 'STUDENT' ? (
        <StudentPortal
          initialStudent={portalUser}
          initialSiblings={studentSiblings}
          onSignOut={handlePortalSignOut}
          onNotify={pushToast}
        />
      ) : restoringSession ? (
        <div className="min-h-screen bg-[#FAF9F6]" />
      ) : (
        <LoginScreen initialRole={initialLoginRole} onLoginSuccess={handlePortalLogin} />
      )}

      <NetworkStatusBanner />

      <ToastViewport
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </AppErrorBoundary>
  );
}
