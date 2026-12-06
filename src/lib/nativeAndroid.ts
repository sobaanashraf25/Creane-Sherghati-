import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

/**
 * Syncs the native Android status bar color and icon contrast with the active screen.
 * Safe no-op on desktop/mobile web browsers.
 */
export async function syncNativeStatusBar(theme: 'login' | 'student' | 'staff'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    if (theme === 'student') {
      await StatusBar.setBackgroundColor({ color: '#52A656' });
      await StatusBar.setStyle({ style: Style.Dark });
    } else if (theme === 'staff') {
      await StatusBar.setBackgroundColor({ color: '#312E81' });
      await StatusBar.setStyle({ style: Style.Dark });
    } else {
      await StatusBar.setBackgroundColor({ color: '#FAF9F6' });
      await StatusBar.setStyle({ style: Style.Light });
    }
  } catch {
    // Ignore on platforms where StatusBar plugin is unavailable
  }
}

/**
 * Installs a native Android hardware back-button handler:
 * 1. Dispatches a cancellable `creane:android-back` event so active portals close open sheets/drawers or return to Home.
 * 2. Never uses `window.history.back()` to pop a logged-in portal back to the Login screen.
 * 3. On the root Home/Login screen, requires a double-press within 2 seconds to minimize the app cleanly.
 */
export function registerNativeBackHandler(
  onPromptExit: () => void
): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let lastBackPress = 0;
  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  void CapApp.addListener('backButton', () => {
    // Allow active portal (drawer, sheet, sub-view, or secondary tab) to consume Back first
    const evt = new CustomEvent('creane:android-back', { cancelable: true });
    window.dispatchEvent(evt);
    if (evt.defaultPrevented) {
      return;
    }

    // Already on root screen: double-tap Back within 2s minimizes cleanly without killing session
    const now = Date.now();
    if (now - lastBackPress < 2000) {
      lastBackPress = 0;
      void CapApp.minimizeApp();
    } else {
      lastBackPress = now;
      onPromptExit();
    }
  }).then((handle) => {
    if (removed) {
      void handle.remove();
    } else {
      listenerHandle = handle;
    }
  });

  return () => {
    removed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
    }
  };
}
