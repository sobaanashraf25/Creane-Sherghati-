import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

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

function sanitizeDownloadFilename(rawName: string, mime?: string): string {
  const cleaned = (rawName || 'Creane_School_File')
    .trim()
    .replace(/[/\\:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_');
  const base = cleaned || 'Creane_School_File';
  if (/\.[a-zA-Z0-9]{2,5}$/.test(base)) {
    return base;
  }
  const lowerMime = (mime || '').toLowerCase();
  if (lowerMime.includes('pdf')) return `${base}.pdf`;
  if (lowerMime.includes('png')) return `${base}.png`;
  if (lowerMime.includes('webp')) return `${base}.webp`;
  if (lowerMime.includes('gif')) return `${base}.gif`;
  if (lowerMime.includes('jpeg') || lowerMime.includes('jpg')) return `${base}.jpg`;
  if (lowerMime.includes('csv')) return `${base}.csv`;
  return base;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read file data for saving.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid base64 file encoding.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.readAsDataURL(blob);
  });
}

function triggerWebBlobDownload(blob: Blob, filename: string): void {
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
}

/**
 * Universal file saver/sharer that works reliably on both Web browsers AND
 * installed Android Capacitor APKs (where WebView ignores `<a download href="blob:">`).
 */
export async function saveOrShareFileBlob(
  blob: Blob,
  filename: string,
  title?: string,
  text?: string
): Promise<'shared' | 'saved' | 'downloaded'> {
  const safeName = sanitizeDownloadFilename(filename, blob.type);

  if (isNativeCapacitor()) {
    const base64Data = await blobToBase64(blob);

    // 1. Write to app Cache directory (zero runtime permission needed on Android 10-15, exposed via FileProvider)
    const cacheWrite = await Filesystem.writeFile({
      path: safeName,
      data: base64Data,
      directory: Directory.Cache,
    });

    // 2. Best-effort permanent copy into Documents/CreaneSchool/ for offline access
    try {
      await Filesystem.writeFile({
        path: `CreaneSchool/${safeName}`,
        data: base64Data,
        directory: Directory.Documents,
        recursive: true,
      });
    } catch {
      // Scoped storage or permission variance — cache file + native share sheet still works
    }

    // 3. Open native Android Open With / Save / Share sheet immediately
    try {
      await Share.share({
        title: title || safeName,
        text: text || safeName,
        files: [cacheWrite.uri],
        dialogTitle: 'Open or Save File',
      });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('abort')) {
        return 'saved';
      }
      // File was still written cleanly to cache/Documents
      return 'saved';
    }
  }

  triggerWebBlobDownload(blob, safeName);
  return 'downloaded';
}

/**
 * Uses the native Android file saver + share sheet for PDF files in APK mode,
 * with automatic fallback to standard browser PDF download on Web.
 */
export async function shareOrDownloadPdfBlob(
  blob: Blob,
  filename: string,
  title: string,
  text: string
): Promise<'shared' | 'saved' | 'downloaded'> {
  return saveOrShareFileBlob(blob, filename, title, text);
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
  if (isNativeCapacitor()) {
    void downloadAttachmentFile(url, filename);
    return true;
  }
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
): Promise<'shared' | 'saved' | 'downloaded'> {
  if (!isSafeAttachmentUrl(url)) {
    throw new Error('Blocked unsafe attachment URL.');
  }
  const safeName = sanitizeDownloadFilename(filename || 'Creane_School_Attachment');

  if (url.startsWith('data:')) {
    const blob = dataUrlToBlob(url);
    if (!blob) {
      throw new Error('Unable to decode attachment data.');
    }
    return saveOrShareFileBlob(blob, safeName, safeName, 'Creane School Attachment');
  }

  // Remote HTTPS URL: fetch as blob for reliable native APK save/share or web download
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      return await saveOrShareFileBlob(blob, safeName, safeName, 'Creane School Attachment');
    }
  } catch {
    // Fallback below if CORS restricts direct blob fetch
  }

  if (isNativeCapacitor()) {
    await Share.share({
      title: safeName,
      url,
      dialogTitle: 'Open or Save File',
    });
    return 'shared';
  }

  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return 'downloaded';
}
