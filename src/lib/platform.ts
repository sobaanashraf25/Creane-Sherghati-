import { Capacitor } from '@capacitor/core';

const APK_PREVIEW_SESSION_KEY = 'creane_preview_mode_v1';

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isApkPreviewQuery(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode')?.toLowerCase();
    if (mode === 'apk') {
      window.sessionStorage.setItem(APK_PREVIEW_SESSION_KEY, 'apk');
      return true;
    }
    if (mode === 'web') {
      window.sessionStorage.removeItem(APK_PREVIEW_SESSION_KEY);
      return false;
    }
    return window.sessionStorage.getItem(APK_PREVIEW_SESSION_KEY) === 'apk';
  } catch {
    return false;
  }
}

/**
 * Returns true when running inside the Capacitor Android APK
 * or when previewing APK mode in desktop browser via `?mode=apk`.
 */
export function isAndroidApkMode(): boolean {
  return isNativeCapacitor() || isApkPreviewQuery();
}

export function getPlatformMode(): 'apk' | 'web' {
  return isAndroidApkMode() ? 'apk' : 'web';
}

export function exitApkPreviewMode(): void {
  if (typeof window === 'undefined' || isNativeCapacitor()) return;
  try {
    window.sessionStorage.removeItem(APK_PREVIEW_SESSION_KEY);
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    window.location.assign(url.pathname + (url.search ? url.search : ''));
  } catch {
    window.location.assign('/');
  }
}

/**
 * Safe UPI deep-link launcher. Validates strict `upi://pay?` scheme before launching.
 */
export function launchUpiDeepLink(upiUrl: string): boolean {
  if (!upiUrl.startsWith('upi://pay?')) return false;
  try {
    if (isAndroidApkMode()) {
      window.location.href = upiUrl;
    } else {
      const link = document.createElement('a');
      link.href = upiUrl;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Uses the native Android/mobile share sheet for PDF files when supported in APK/mobile mode,
 * with automatic fallback to standard browser PDF download.
 */
export async function shareOrDownloadPdfBlob(
  blob: Blob,
  filename: string,
  title: string,
  text: string
): Promise<'shared' | 'downloaded'> {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined' &&
    isNativeCapacitor()
  ) {
    try {
      const safeFile = new File([blob], filename, { type: 'application/pdf' });
      const shareData: ShareData = { files: [safeFile], title, text };
      if (!navigator.canShare || navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  return 'downloaded';
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+);base64/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function isSafeAttachmentUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  if (trimmed.startsWith('data:')) {
    // Allow only safe binary image/PDF data URLs; strictly block HTML/SVG/JS data URLs
    return /^data:(image\/(jpeg|jpg|png|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=\s]+$/i.test(
      trimmed
    );
  }
  return false;
}

export function isImageAttachment(url?: string, name?: string, type?: string): boolean {
  if (!url || !isSafeAttachmentUrl(url)) return false;
  if (type && /^image\/(jpeg|jpg|png|webp|gif)$/i.test(type)) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(url)) return true;
  const check = (name || url).toLowerCase().split('?')[0];
  return /\.(png|jpe?g|webp|gif)$/.test(check);
}

export function isPdfAttachment(url?: string, name?: string, type?: string): boolean {
  if (!url || !isSafeAttachmentUrl(url)) return false;
  if (type === 'application/pdf') return true;
  if (url.toLowerCase().startsWith('data:application/pdf;base64,')) return true;
  const check = (name || url).toLowerCase().split('?')[0];
  return check.endsWith('.pdf');
}

export function openSafeAttachmentLink(url: string, filename?: string): boolean {
  if (!isSafeAttachmentUrl(url)) return false;
  if (url.startsWith('data:')) {
    const blob = dataUrlToBlob(url);
    if (!blob) return false;
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120_000);
    return true;
  }
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  if (filename) a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}

export async function downloadAttachmentFile(
  url: string,
  filename?: string
): Promise<void> {
  if (!isSafeAttachmentUrl(url)) {
    throw new Error('Blocked unsafe attachment URL.');
  }
  const safeName = (filename?.trim() || 'Creane_School_Attachment').replace(/[/\\:*?"<>|]/g, '_');

  if (url.startsWith('data:')) {
    const blob = dataUrlToBlob(url);
    if (!blob) return;
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = safeName;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }

  // Remote HTTPS URL (e.g., Firebase Storage): try fetching as blob for clean download, else anchor click
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = safeName;
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      return;
    }
  } catch {
    // Fallback to direct anchor navigation if CORS blocks fetch
  }

  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
