import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  db,
  getDeviceId,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import { computeGrade } from './googleSheets';
import { normalizePhoneForWhatsApp } from './pdfAndWhatsApp';
import {
  getIsolatedClassTabs,
  makeClassSheetDocId,
  normalizeClassKey,
  sanitizeAadhaarDigits,
  type AcademicSettings,
  type Admission,
  type AttendanceRecord,
  type AuditLog,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type FeeRecord,
  type Holiday,
  type Homework,
  type IntegrationSettings,
  type LeaveRequest,
  type Notice,
  type ParentQuery,
  type SecuritySettings,
  type UserAccount,
} from '../types/school';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

export function generatePin(length: 4 | 6): string {
  const min = length === 4 ? 1000 : 100000;
  const max = length === 4 ? 9999 : 999999;
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(min + (arr[0] % (max - min + 1)));
}

export function computeSiblingGroupId(parentWhatsApp?: string): string {
  const normalized = normalizePhoneForWhatsApp(parentWhatsApp);
  if (!normalized || normalized.length < 8) return '';
  return `SIB_${normalized}`;
}

export function generateRollNumber(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return `26${String(100 + (arr[0] % 900))}`;
}

export function generateAdmissionAppId(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return `SCH-2026-${String(1000 + (arr[0] % 9000))}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// --- Audit Logs (Immutable Append-Only) ---
export async function appendAuditLog(entry: {
  action: string;
  actorId: string;
  actorRole: 'SUPER_ADMIN' | 'PRINCIPAL' | 'TEACHER';
  targetType: string;
  targetId?: string;
  summary: string;
}): Promise<void> {
  const id = makeSafeId('aud');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(
      doc(db, 'auditLogs', id),
      stripUndefined({
        action: entry.action.slice(0, 80),
        actorId: entry.actorId.slice(0, 120),
        actorRole: entry.actorRole,
        targetType: entry.targetType.slice(0, 60),
        targetId: entry.targetId ? entry.targetId.slice(0, 120) : undefined,
        summary: entry.summary.slice(0, 500),
        deviceId: getDeviceId().slice(0, 120),
        createdAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeAuditLogs(onData: (logs: AuditLog[]) => void): Unsubscribe {
  const q = query(collection(db, 'auditLogs'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
  );
}

// --- Settings ---
export function subscribeSecuritySettings(
  onData: (data: SecuritySettings | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'schoolSettings', 'security'),
    (snap) => onData(snap.exists() ? (snap.data() as SecuritySettings) : null),
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, 'schoolSettings/security');
    }
  );
}

export async function updateSecuritySettings(data: SecuritySettings): Promise<void> {
  const path = 'schoolSettings/security';
  try {
    await setDoc(
      doc(db, 'schoolSettings', 'security'),
      stripUndefined({ ...data, updatedAt: new Date().toISOString() }),
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeIntegrationSettings(onData: (data: IntegrationSettings) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'schoolSettings', 'integrations'),
    (snap) => onData(snap.exists() ? (snap.data() as IntegrationSettings) : {}),
    (err) => handleFirestoreError(err, OperationType.GET, 'schoolSettings/integrations')
  );
}

export async function saveIntegrationSettings(data: IntegrationSettings): Promise<void> {
  const path = 'schoolSettings/integrations';
  try {
    await setDoc(
      doc(db, 'schoolSettings', 'integrations'),
      stripUndefined({ ...data, updatedAt: new Date().toISOString() }),
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeAcademicSettings(onData: (data: AcademicSettings) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'schoolSettings', 'academics'),
    (snap) =>
      onData(
        snap.exists()
          ? (snap.data() as AcademicSettings)
          : { publishedTerms: [], lockedTerms: [], activeTerm: 'Half-Yearly (2026-27)' }
      ),
    (err) => handleFirestoreError(err, OperationType.GET, 'schoolSettings/academics')
  );
}

export async function saveAcademicSettings(data: AcademicSettings): Promise<void> {
  const path = 'schoolSettings/academics';
  try {
    await setDoc(
      doc(db, 'schoolSettings', 'academics'),
      stripUndefined({ ...data, updatedAt: new Date().toISOString() }),
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Users (Principal, Teachers, Students) ---
export function subscribeUsers(
  roleFilter: 'PRINCIPAL' | 'TEACHER' | 'STUDENT' | 'ALL',
  onData: (users: UserAccount[]) => void
): Unsubscribe {
  const col = collection(db, 'users');
  const q =
    roleFilter === 'ALL'
      ? query(col, where('role', 'in', ['PRINCIPAL', 'TEACHER', 'STUDENT']), limit(500))
      : query(col, where('role', '==', roleFilter), limit(500));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<UserAccount, 'id'>) }))
        .sort((a, b) => a.loginId.localeCompare(b.loginId));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'users')
  );
}

export async function authenticatePortalUser(
  role: 'PRINCIPAL' | 'TEACHER' | 'STUDENT',
  loginId: string,
  pin: string
): Promise<{ ok: true; user: UserAccount; siblings: UserAccount[] } | { ok: false; error: string }> {
  const cleanId = loginId.trim().toUpperCase();
  const cleanPin = pin.trim();
  try {
    const q = query(
      collection(db, 'users'),
      where('role', '==', role),
      where('loginId', '==', cleanId),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return { ok: false, error: `No ${role.toLowerCase()} account found for ID "${cleanId}".` };
    }
    const matchedDoc = snap.docs[0];
    const user = { id: matchedDoc.id, ...(matchedDoc.data() as Omit<UserAccount, 'id'>) };

    if (!user.active) {
      return {
        ok: false,
        error: 'This account has been deactivated by the Super Admin. Contact Creane School administration.',
      };
    }
    if (user.pinOrPassword !== cleanPin) {
      return { ok: false, error: 'Incorrect PIN / Password. Please check your official WhatsApp login slip.' };
    }

    return { ok: true, user, siblings: [user] };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

function buildUserPayload(
  user: Omit<UserAccount, 'id' | 'uid' | 'createdAt'> & { id?: string; createdAt?: string },
  id: string,
  now: string
): Omit<UserAccount, 'id'> {
  const cleanLoginId = user.loginId.trim().toUpperCase().replace(/[^A-Za-z0-9_\-]/g, '');
  const siblingGroupId = user.role === 'STUDENT' ? (user.siblingGroupId?.trim() || '') : '';
  const fatherName = user.fatherName?.trim().slice(0, 120) || '';
  const motherName = user.motherName?.trim().slice(0, 120) || '';
  const fatherPhone = user.fatherPhone?.trim().slice(0, 24) || '';
  const motherPhone = user.motherPhone?.trim().slice(0, 24) || '';
  const resolvedParentName = (user.parentName?.trim() || fatherName || motherName).slice(0, 120);
  const resolvedParentWhatsApp = (user.parentWhatsApp?.trim() || fatherPhone || motherPhone).slice(0, 24);
  const cleanAadhaar = sanitizeAadhaarDigits(user.aadhaarNo);

  return {
    uid: id,
    role: user.role,
    loginId: cleanLoginId,
    pinOrPassword: user.pinOrPassword.trim().slice(0, 128),
    fullName: user.fullName.trim().slice(0, 120),
    classSection: user.classSection?.trim().slice(0, 20) || '',
    assignedClasses: user.assignedClasses ? user.assignedClasses.slice(0, 25) : [],
    subject: user.subject?.trim().slice(0, 80) || '',
    permissions:
      user.role === 'TEACHER'
        ? {
            canPostNotices: Boolean(user.permissions?.canPostNotices),
            canSendWhatsApp: Boolean(user.permissions?.canSendWhatsApp),
            canEditMarks: Boolean(user.permissions?.canEditMarks),
          }
        : undefined,
    admissionNo: user.admissionNo?.trim().slice(0, 40) || '',
    admissionDate: user.admissionDate?.trim().slice(0, 20) || '',
    dob: user.dob?.trim().slice(0, 20) || '',
    gender: user.gender || '',
    bloodGroup: user.bloodGroup?.trim().slice(0, 10) || '',
    religion: user.religion?.trim().slice(0, 40) || '',
    category: user.category?.trim().slice(0, 30) || '',
    nationality: user.nationality?.trim().slice(0, 40) || (user.role === 'STUDENT' ? 'Indian' : ''),
    aadhaarNo: cleanAadhaar,
    address: user.address?.trim().slice(0, 300) || '',
    city: user.city?.trim().slice(0, 80) || '',
    pincode: (user.pincode || '').replace(/\D/g, '').slice(0, 10),
    fatherName,
    fatherPhone,
    fatherOccupation: user.fatherOccupation?.trim().slice(0, 80) || '',
    motherName,
    motherPhone,
    motherOccupation: user.motherOccupation?.trim().slice(0, 80) || '',
    emergencyContact: user.emergencyContact?.trim().slice(0, 24) || '',
    medicalNotes: user.medicalNotes?.trim().slice(0, 240) || '',
    parentName: resolvedParentName,
    parentWhatsApp: resolvedParentWhatsApp,
    siblingGroupId,
    photoUrl: user.photoUrl?.trim() || '',
    active: user.active,
    createdBy: user.createdBy,
    createdAt: user.createdAt || now,
    updatedAt: now,
  };
}

export async function createOrUpdateUserAccount(
  user: Omit<UserAccount, 'id' | 'uid' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<UserAccount> {
  const cleanLoginId = user.loginId.trim().toUpperCase().replace(/[^A-Za-z0-9_\-]/g, '');
  const id = user.id || `usr_${cleanLoginId}`;
  const now = new Date().toISOString();
  const payload = buildUserPayload(user, id, now);

  try {
    await setDoc(doc(db, 'users', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${id}`);
  }
}

export async function patchUserAccount(
  userId: string,
  updates: Partial<Omit<UserAccount, 'id' | 'uid' | 'createdAt'>>
): Promise<void> {
  try {
    const cleanUpdates: Record<string, unknown> = {
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    if (typeof updates.aadhaarNo === 'string') {
      cleanUpdates.aadhaarNo = sanitizeAadhaarDigits(updates.aadhaarNo);
    }
    if (typeof updates.pincode === 'string') {
      cleanUpdates.pincode = updates.pincode.replace(/\D/g, '').slice(0, 10);
    }
    await updateDoc(doc(db, 'users', userId), stripUndefined(cleanUpdates));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function deleteUserAccount(userId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}`);
  }
}

export async function bulkCreateUsers(
  users: (Omit<UserAccount, 'id' | 'uid' | 'createdAt'>)[]
): Promise<UserAccount[]> {
  const created: UserAccount[] = [];
  const now = new Date().toISOString();
  const chunkSize = 400;
  for (let i = 0; i < users.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = users.slice(i, i + chunkSize);
    for (const u of slice) {
      const cleanLoginId = u.loginId.trim().toUpperCase().replace(/[^A-Za-z0-9_\-]/g, '');
      const id = `usr_${cleanLoginId}`;
      const payload = buildUserPayload(u, id, now);
      batch.set(doc(db, 'users', id), stripUndefined(payload as unknown as Record<string, unknown>));
      created.push({ id, ...payload });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'users (batch)');
    }
  }
  return created;
}

// --- Notices ---
export function subscribeNotices(onData: (notices: Notice[]) => void): Unsubscribe {
  const q = query(collection(db, 'notices'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Notice, 'id'>) }))
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.createdAt.localeCompare(a.createdAt);
        });
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'notices')
  );
}

export async function createNotice(notice: Omit<Notice, 'id' | 'createdAt'>): Promise<Notice> {
  const id = makeSafeId('ntc');
  const now = new Date().toISOString();
  const payload = { ...notice, createdAt: now, updatedAt: now };
  try {
    await setDoc(doc(db, 'notices', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notices/${id}`);
  }
}

export async function updateNotice(noticeId: string, updates: Partial<Notice>): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'notices', noticeId),
      stripUndefined({ ...updates, updatedAt: new Date().toISOString() } as Record<string, unknown>)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notices/${noticeId}`);
  }
}

export async function deleteNotice(noticeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notices', noticeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notices/${noticeId}`);
  }
}

// --- Attachments (Notices & Homework) with Firebase Storage + Inline Fallback ---
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(file: File, maxDim = 1280, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas not supported.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to process image file.'));
    };
    img.src = objectUrl;
  });
}

export async function uploadPortalAttachment(
  file: File,
  folder: string
): Promise<{ url: string; name: string; type: string }> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_');
  const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');

  // 1. Try Firebase Storage first with a 5-second timeout
  try {
    const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
    const uploadPromise = uploadBytes(storageRef, file).then(() => getDownloadURL(storageRef));
    const timeoutPromise = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('storage_timeout')), 5000)
    );
    const url = await Promise.race([uploadPromise, timeoutPromise]);
    return { url, name: file.name, type: mimeType };
  } catch {
    // 2. Reliable fallback: store compressed image or base64 data URL directly in Firestore doc (< 700KB safe)
    if (mimeType.startsWith('image/')) {
      const dataUrl = await compressImageToDataUrl(file);
      if (dataUrl.length > 720_000) {
        const smaller = await compressImageToDataUrl(file, 900, 0.62);
        return { url: smaller, name: file.name, type: 'image/jpeg' };
      }
      return { url: dataUrl, name: file.name, type: 'image/jpeg' };
    }

    if (file.size > 520 * 1024) {
      throw new Error(
        'PDF / document must be under 500 KB when cloud storage is unavailable. Please attach a smaller PDF or an image.'
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    return { url: dataUrl, name: file.name, type: mimeType };
  }
}

export async function uploadHomeworkFile(
  file: File,
  classSection: string
): Promise<{ url: string; name: string; type: string }> {
  return uploadPortalAttachment(file, `homework/${classSection}`);
}

export async function uploadNoticeFile(
  file: File
): Promise<{ url: string; name: string; type: string }> {
  return uploadPortalAttachment(file, 'notices');
}

function cropSquarePortraitDataUrl(file: File, size = 400, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const minSide = Math.min(img.width, img.height);
      const sx = Math.max(0, Math.round((img.width - minSide) / 2));
      const sy = Math.max(0, Math.round((img.height - minSide) / 2));
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas not supported.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Please select a valid image file.'));
    };
    img.src = objectUrl;
  });
}

export async function uploadProfilePhoto(
  file: File,
  role: 'STUDENT' | 'TEACHER' | 'PRINCIPAL',
  loginId: string
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  const portraitDataUrl = await cropSquarePortraitDataUrl(file, 400, 0.82);
  try {
    const safeId = loginId.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
    const storageRef = ref(storage, `profiles/${role.toLowerCase()}/${safeId}_${Date.now()}.jpg`);
    const blobRes = await fetch(portraitDataUrl);
    const blob = await blobRes.blob();
    const uploadPromise = uploadBytes(storageRef, blob).then(() => getDownloadURL(storageRef));
    const timeoutPromise = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('storage_timeout')), 4000)
    );
    return await Promise.race([uploadPromise, timeoutPromise]);
  } catch {
    return portraitDataUrl;
  }
}

export function subscribeHomework(onData: (items: Homework[]) => void): Unsubscribe {
  const q = query(collection(db, 'homework'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Homework, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'homework')
  );
}

export async function createHomework(hw: Omit<Homework, 'id' | 'createdAt'>): Promise<Homework> {
  const id = makeSafeId('hw');
  const now = new Date().toISOString();
  const payload = { ...hw, createdAt: now, updatedAt: now };
  try {
    await setDoc(doc(db, 'homework', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `homework/${id}`);
  }
}

export async function updateHomework(hwId: string, updates: Partial<Homework>): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'homework', hwId),
      stripUndefined({ ...updates, updatedAt: new Date().toISOString() } as Record<string, unknown>)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `homework/${hwId}`);
  }
}

export async function deleteHomework(hwId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'homework', hwId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `homework/${hwId}`);
  }
}

// --- Attendance Records ---
export function subscribeAttendance(onData: (records: AttendanceRecord[]) => void): Unsubscribe {
  const q = query(collection(db, 'attendanceRecords'), limit(1000));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'attendanceRecords')
  );
}

export async function saveAttendanceBatch(records: Omit<AttendanceRecord, 'id'>[]): Promise<AttendanceRecord[]> {
  const batch = writeBatch(db);
  const saved: AttendanceRecord[] = [];
  for (const r of records) {
    const id = `att_${r.date.replace(/[^0-9]/g, '')}_${r.rollNo.replace(/[^a-zA-Z0-9]/g, '')}`;
    batch.set(doc(db, 'attendanceRecords', id), stripUndefined(r as unknown as Record<string, unknown>));
    saved.push({ id, ...r });
  }
  try {
    await batch.commit();
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'attendanceRecords');
  }
}

// --- Exam Marks ---
export function subscribeExamMarks(onData: (marks: ExamMark[]) => void): Unsubscribe {
  const q = query(collection(db, 'examMarks'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamMark, 'id'>) }));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'examMarks')
  );
}

export async function lookupPublishedExamResultsByRollNo(
  rollNo: string
): Promise<{ publishedTerms: string[]; results: ExamMark[] }> {
  const cleanRoll = rollNo.trim().toUpperCase();
  if (!cleanRoll) return { publishedTerms: [], results: [] };
  try {
    const [acadSnap, marksSnap] = await Promise.all([
      getDoc(doc(db, 'schoolSettings', 'academics')),
      getDocs(query(collection(db, 'examMarks'), where('rollNo', '==', cleanRoll), limit(20))),
    ]);
    const acad = acadSnap.exists() ? (acadSnap.data() as AcademicSettings) : { publishedTerms: [] };
    const publishedTerms = acad.publishedTerms || [];
    const results = marksSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamMark, 'id'>) }))
      .filter((m) => publishedTerms.includes(m.term))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { publishedTerms, results };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'examMarks');
  }
}

export async function saveExamMarksBatch(
  entries: Omit<ExamMark, 'id' | 'total' | 'percentage' | 'grade'>[]
): Promise<ExamMark[]> {
  const batch = writeBatch(db);
  const saved: ExamMark[] = [];
  for (const e of entries) {
    const cleanRoll = e.rollNo.trim().toUpperCase();
    const cleanTerm = e.term.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
    const id = `mrk_${cleanTerm}_${cleanRoll.replace(/[^a-zA-Z0-9]/g, '')}`;
    const maths = Number(e.maths) || 0;
    const science = Number(e.science) || 0;
    const english = Number(e.english) || 0;
    const hindi = Number(e.hindi) || 0;
    const socialStudies = Number(e.socialStudies) || 0;
    const total = maths + science + english + hindi + socialStudies;
    const percentage = Number(((total / 500) * 100).toFixed(1));
    const grade = computeGrade(percentage);
    const full: Omit<ExamMark, 'id'> = {
      ...e,
      rollNo: cleanRoll,
      maths,
      science,
      english,
      hindi,
      socialStudies,
      total,
      percentage,
      grade,
    };
    batch.set(doc(db, 'examMarks', id), stripUndefined(full as unknown as Record<string, unknown>));
    saved.push({ id, ...full });
  }
  try {
    await batch.commit();
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'examMarks');
  }
}

// --- Fees ---
export function subscribeFees(onData: (fees: FeeRecord[]) => void): Unsubscribe {
  const q = query(collection(db, 'fees'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FeeRecord, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'fees')
  );
}

export async function createFeeRecord(fee: Omit<FeeRecord, 'id' | 'createdAt'>): Promise<FeeRecord> {
  const id = makeSafeId('fee');
  const payload = { ...fee, createdAt: new Date().toISOString() };
  try {
    await setDoc(doc(db, 'fees', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `fees/${id}`);
  }
}

export async function markFeePaid(feeId: string, upiTxnId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'fees', feeId), {
      status: 'PAID',
      upiTxnId: upiTxnId.trim().slice(0, 80),
      paidAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `fees/${feeId}`);
  }
}

export async function deleteFeeRecord(feeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fees', feeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fees/${feeId}`);
  }
}

// --- Admissions ---
export function subscribeAdmissions(onData: (items: Admission[]) => void): Unsubscribe {
  const q = query(collection(db, 'admissions'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Admission, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'admissions')
  );
}

export async function submitPublicAdmission(input: {
  studentName: string;
  appliedClass: string;
  parentName: string;
  parentWhatsApp: string;
  previousSchool?: string;
}): Promise<Admission> {
  const appId = generateAdmissionAppId();
  const id = appId.replace(/[^a-zA-Z0-9_\-]/g, '_');
  const now = new Date().toISOString();
  const payload: Omit<Admission, 'id'> = {
    appId,
    studentName: input.studentName.trim().slice(0, 120),
    appliedClass: input.appliedClass.trim().slice(0, 20),
    parentName: input.parentName.trim().slice(0, 120),
    parentWhatsApp: input.parentWhatsApp.trim().slice(0, 24),
    previousSchool: input.previousSchool?.trim().slice(0, 160) || '',
    status: 'PENDING',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'admissions', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admissions/${id}`);
  }
}

export async function lookupAdmissionByAppId(appId: string): Promise<Admission | null> {
  const clean = appId.trim().toUpperCase();
  if (!clean) return null;
  try {
    if (/^[A-Z0-9_\-]+$/.test(clean)) {
      const directSnap = await getDoc(doc(db, 'admissions', clean));
      if (directSnap.exists()) {
        return { id: directSnap.id, ...(directSnap.data() as Omit<Admission, 'id'>) };
      }
    }
    const q = query(collection(db, 'admissions'), where('appId', '==', clean), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<Admission, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admissions/${clean}`);
  }
}

export async function updateAdmissionDecision(
  admissionId: string,
  status: 'APPROVED' | 'REJECTED',
  createdStudentLoginId?: string
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'admissions', admissionId),
      stripUndefined({
        status,
        createdStudentLoginId,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `admissions/${admissionId}`);
  }
}

// --- Leaves ---
export function subscribeLeaves(onData: (items: LeaveRequest[]) => void): Unsubscribe {
  const q = query(collection(db, 'leaves'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LeaveRequest, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'leaves')
  );
}

export async function createLeaveRequest(leave: Omit<LeaveRequest, 'id' | 'status' | 'createdAt'>): Promise<LeaveRequest> {
  const id = makeSafeId('lv');
  const now = new Date().toISOString();
  const payload: Omit<LeaveRequest, 'id'> = {
    ...leave,
    status: 'PENDING',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'leaves', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leaves/${id}`);
  }
}

export async function reviewLeaveRequest(
  leaveId: string,
  status: 'APPROVED' | 'REJECTED',
  reviewedBy: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'leaves', leaveId), {
      status,
      reviewedBy: reviewedBy.slice(0, 80),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leaves/${leaveId}`);
  }
}

// --- Parent Queries ---
export function subscribeQueries(onData: (items: ParentQuery[]) => void): Unsubscribe {
  const q = query(collection(db, 'queries'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ParentQuery, 'id'>) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'queries')
  );
}

export async function createParentQuery(
  input: Omit<ParentQuery, 'id' | 'createdAt' | 'updatedAt'>
): Promise<ParentQuery> {
  const id = makeSafeId('qry');
  const now = new Date().toISOString();
  const payload: Omit<ParentQuery, 'id'> = { ...input, createdAt: now, updatedAt: now };
  try {
    await setDoc(doc(db, 'queries', id), stripUndefined(payload as unknown as Record<string, unknown>));
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `queries/${id}`);
  }
}

export async function updateParentQuery(queryId: string, updates: Partial<ParentQuery>): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'queries', queryId),
      stripUndefined({ ...updates, updatedAt: new Date().toISOString() } as Record<string, unknown>)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `queries/${queryId}`);
  }
}

// --- Class Routines & Holidays ---
export function subscribeClassRoutines(onData: (items: ClassRoutine[]) => void): Unsubscribe {
  const q = query(collection(db, 'classRoutines'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClassRoutine, 'id'>) }));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'classRoutines')
  );
}

export async function saveClassRoutine(routine: Omit<ClassRoutine, 'id' | 'updatedAt'>): Promise<void> {
  const id = `rtn_${routine.classSection.replace(/[^a-zA-Z0-9]/g, '_')}`;
  try {
    await setDoc(
      doc(db, 'classRoutines', id),
      stripUndefined({ ...routine, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classRoutines/${id}`);
  }
}

export function subscribeHolidays(onData: (items: Holiday[]) => void): Unsubscribe {
  const q = query(collection(db, 'holidays'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Holiday, 'id'>) }))
        .sort((a, b) => a.date.localeCompare(b.date));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'holidays')
  );
}

export async function saveHoliday(holiday: Omit<Holiday, 'id'>): Promise<void> {
  const id = makeSafeId('hol');
  try {
    await setDoc(doc(db, 'holidays', id), holiday);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `holidays/${id}`);
  }
}

export async function deleteHoliday(holidayId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'holidays', holidayId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `holidays/${holidayId}`);
  }
}

// --- Isolated Per-Class Sheets Configuration ---
export function subscribeClassSheets(onData: (items: ClassSheetConfig[]) => void): Unsubscribe {
  const q = query(collection(db, 'classSheets'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ClassSheetConfig, 'id'>) }))
        .sort((a, b) => a.classSection.localeCompare(b.classSection, undefined, { numeric: true }));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'classSheets')
  );
}

export async function saveClassSheetConfig(input: {
  classSection: string;
  classTeacherId?: string;
  classTeacherName?: string;
  googleSheetId?: string;
  attendanceTab?: string;
  examMarksTab?: string;
  studentRosterTab?: string;
  lastSyncedAt?: string;
  lastSyncedBy?: string;
}): Promise<ClassSheetConfig> {
  const cleanClass = normalizeClassKey(input.classSection);
  const id = makeClassSheetDocId(cleanClass);
  const defaults = getIsolatedClassTabs(cleanClass);
  const now = new Date().toISOString();
  const payload: Omit<ClassSheetConfig, 'id'> = {
    classSection: cleanClass,
    classTeacherId: (input.classTeacherId || '').trim().slice(0, 64),
    classTeacherName: (input.classTeacherName || '').trim().slice(0, 120),
    googleSheetId: (input.googleSheetId || '').trim().slice(0, 160),
    attendanceTab: (input.attendanceTab || defaults.attendanceTab).trim().slice(0, 60),
    examMarksTab: (input.examMarksTab || defaults.examMarksTab).trim().slice(0, 60),
    studentRosterTab: (input.studentRosterTab || defaults.studentRosterTab).trim().slice(0, 60),
    lastSyncedAt: input.lastSyncedAt || '',
    lastSyncedBy: (input.lastSyncedBy || '').trim().slice(0, 120),
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'classSheets', id), stripUndefined(payload as unknown as Record<string, unknown>), {
      merge: true,
    });
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classSheets/${id}`);
  }
}

export async function recordClassSheetSync(
  classSection: string,
  actorId: string
): Promise<void> {
  const cleanClass = normalizeClassKey(classSection);
  const id = makeClassSheetDocId(cleanClass);
  const now = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'classSheets', id), {
      lastSyncedAt: now,
      lastSyncedBy: actorId.trim().slice(0, 120),
      updatedAt: now,
    });
  } catch {
    // Ignore if classSheet config doc hasn't been initialized by Admin yet
  }
}

export async function deleteClassSheetConfig(classSection: string): Promise<void> {
  const id = makeClassSheetDocId(classSection);
  try {
    await deleteDoc(doc(db, 'classSheets', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `classSheets/${id}`);
  }
}
