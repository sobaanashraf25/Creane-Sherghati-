import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import type { User } from 'firebase/auth';
import {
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
  ToastViewport,
} from './components/SharedUI';
import { LoginScreen, type LoginRole } from './components/LoginScreen';
import { SplashScreen } from './components/SplashScreen';
import { SuperAdminConsole } from './components/admin/SuperAdminConsole';
import { PrincipalPortal } from './components/principal/PrincipalPortal';
import { TeacherPortal } from './components/teacher/TeacherPortal';
import { StudentPortal } from './components/student/StudentPortal';

type AppRoute = '/' | '/admin' | '/principal' | '/teacher' | '/student';

function readInitialRoute(): AppRoute {
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/admin')) return '/admin';
  if (path.startsWith('/principal')) return '/principal';
  if (path.startsWith('/teacher')) return '/teacher';
  return '/';
}

export default function App() {
  const isApp = isAndroidApkMode();
  const [showSplash, setShowSplash] = useState(true);
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [portalUser, setPortalUser] = useState<UserAccount | null>(null);
  const [studentSiblings, setStudentSiblings] = useState<UserAccount[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const search = window.location.search || '';
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', `${next}${search}`);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/admin')) setRoute('/admin');
      else if (path.startsWith('/principal')) setRoute('/principal');
      else if (path.startsWith('/teacher')) setRoute('/teacher');
      else if (path.startsWith('/student') && portalUser?.role === 'STUDENT') setRoute('/student');
      else setRoute('/');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [portalUser]);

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
      if (user.role === 'PRINCIPAL') navigate('/principal');
      else if (user.role === 'TEACHER') navigate('/teacher');
      else if (user.role === 'STUDENT') navigate('/student');
      pushToast('success', `Welcome, ${user.fullName}.`);
    },
    [navigate, pushToast]
  );

  const handlePortalSignOut = useCallback(() => {
    setPortalUser(null);
    setStudentSiblings([]);
    navigate('/');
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
          <AdminBlockedInApkScreen onBackToLogin={() => navigate('/')} />
        ) : (
          <SuperAdminConsole
            firebaseUser={firebaseUser}
            onBackToLogin={() => navigate('/')}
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
      ) : (
        <LoginScreen initialRole={initialLoginRole} onLoginSuccess={handlePortalLogin} />
      )}

      <ToastViewport
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </AppErrorBoundary>
  );
}
