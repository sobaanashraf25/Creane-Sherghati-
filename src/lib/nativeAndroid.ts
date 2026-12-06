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
 * 1. Dispatches a cancellable `creane:android-back` event so active portals can close modals/sub-views.
 * 2. Otherwise requires a double-press within 2 seconds on the root screen before minimizing/exiting.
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

  void CapApp.addListener('backButton', ({ canGoBack }) => {
    // Allow active portal (drawer, sheet, sub-view) to consume the back gesture first
    const evt = new CustomEvent('creane:android-back', { cancelable: true });
    window.dispatchEvent(evt);
    if (evt.defaultPrevented) {
      return;
    }

    if (canGoBack && window.location.pathname !== '/') {
      window.history.back();
      return;
    }

    const now = Date.now();
    if (now - lastBackPress < 2000) {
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
