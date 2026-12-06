export const SCHOOL_NAME = 'Creane School, Sherghati';
export const SCHOOL_CODE = 'CREANE01';
export const SCHOOL_SESSION = '2026–27';
export const SUPER_ADMIN_EMAIL = 'ashrafsobaan@gmail.com';
export const SUPER_ADMIN_USERNAME = 'ashrafsobaan';
export const DEFAULT_APK_DOWNLOAD_URL = '/downloads/creane-school.apk';
export const FOOTER_CREDIT = 'Made by Sobaan Ashraf';

export const CLASS_SECTIONS = [
  '1-A', '1-B',
  '2-A', '2-B',
  '3-A', '3-B',
  '4-A', '4-B',
  '5-A', '5-B',
  '6-A', '6-B',
  '7-A', '7-B',
  '8-A', '8-B',
  '9-A', '9-B',
  '10-A', '10-B',
] as const;

export const SUBJECT_LIST = [
  'Maths',
  'Science',
  'English',
  'Hindi',
  'Social Studies',
  'Computer Science',
  'General Knowledge',
  'Sanskrit / Urdu',
] as const;

export const EXAM_TERMS = [
  'Unit Test 1 (2026-27)',
  'Half-Yearly (2026-27)',
  'Unit Test 2 (2026-27)',
  'Annual Exam (2026-27)',
] as const;

export type UserRole = 'SUPER_ADMIN' | 'PRINCIPAL' | 'TEACHER' | 'STUDENT';

export interface TeacherPermissions {
  canPostNotices: boolean;
  canSendWhatsApp: boolean;
  canEditMarks: boolean;
}

export interface UserAccount {
  id: string;
  uid: string;
  role: UserRole;
  loginId: string;
  pinOrPassword: string;
  fullName: string;
  classSection?: string;
  assignedClasses?: string[];
  subject?: string;
  permissions?: TeacherPermissions;
  // Student Personal, Family, Address & Identity Details
  admissionNo?: string;
  admissionDate?: string; // YYYY-MM-DD
  dob?: string; // YYYY-MM-DD
  gender?: 'Male' | 'Female' | 'Other' | '';
  bloodGroup?: string;
  religion?: string;
  category?: string;
  nationality?: string;
  aadhaarNo?: string; // 12-digit digits-only stored cleanly
  address?: string;
  city?: string;
  pincode?: string;
  fatherName?: string;
  fatherPhone?: string;
  fatherOccupation?: string;
  motherName?: string;
  motherPhone?: string;
  motherOccupation?: string;
  emergencyContact?: string;
  medicalNotes?: string;
  // Legacy / Primary Guardian Fields (auto-synced from father/mother details)
  parentName?: string;
  parentWhatsApp?: string;
  siblingGroupId?: string;
  photoUrl?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ClassSheetConfig {
  id: string;
  classSection: string;
  classTeacherId?: string;
  classTeacherName?: string;
  googleSheetId?: string;
  attendanceTab: string;
  examMarksTab: string;
  studentRosterTab: string;
  lastSyncedAt?: string;
  lastSyncedBy?: string;
  updatedAt: string;
}

export function normalizeClassKey(classSection?: string): string {
  return (classSection || '').trim().toUpperCase();
}

export function makeClassSheetDocId(classSection: string): string {
  const safe = normalizeClassKey(classSection).replace(/[^A-Z0-9]+/g, '_') || 'GENERAL';
  return `sheet_${safe}`;
}

export function getIsolatedClassTabs(classSection: string): {
  attendanceTab: string;
  examMarksTab: string;
  studentRosterTab: string;
} {
  const clean = normalizeClassKey(classSection).replace(/[^A-Z0-9_-]/g, '_') || 'CLASS';
  return {
    attendanceTab: `Class_${clean}_Attendance`,
    examMarksTab: `Class_${clean}_Marks`,
    studentRosterTab: `Class_${clean}_Students`,
  };
}

export function sanitizeAadhaarDigits(raw?: string): string {
  return (raw || '').replace(/\D/g, '').slice(0, 12);
}

export function formatAadhaar(raw?: string): string {
  const digits = sanitizeAadhaarDigits(raw);
  if (!digits) return '';
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function maskAadhaar(raw?: string): string {
  const digits = sanitizeAadhaarDigits(raw);
  if (digits.length < 4) return digits ? 'XXXX XXXX XXXX' : '';
  return `XXXX XXXX ${digits.slice(-4)}`;
}

export type NoticeExpiryPreset = '24h' | '3d' | '7d' | 'permanent';

export interface Notice {
  id: string;
  title: string;
  body: string;
  targetClass: string; // 'ALL' or a specific classSection like '10-A'
  expiryPreset?: NoticeExpiryPreset;
  expiryDate?: string; // ISO string or '' for permanent
  pinned: boolean;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  authorId: string;
  authorName: string;
  authorRole: 'SUPER_ADMIN' | 'PRINCIPAL' | 'TEACHER';
  whatsappSent: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Homework {
  id: string;
  classSection: string;
  subject: string;
  title: string;
  description: string;
  dueDate: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  teacherId: string;
  teacherName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  rollNo: string;
  studentName: string;
  classSection: string;
  parentWhatsApp?: string;
  status: 'PRESENT' | 'ABSENT';
  alertSent: boolean;
  markedBy: string;
  syncedToSheet?: boolean;
  updatedAt: string;
}

export interface ExamMark {
  id: string;
  term: string;
  rollNo: string;
  studentName: string;
  classSection: string;
  maths: number;
  science: number;
  english: number;
  hindi: number;
  socialStudies: number;
  total?: number;
  percentage?: number;
  grade?: string;
  teacherRemarks?: string;
  updatedBy: string;
  syncedToSheet?: boolean;
  updatedAt: string;
}

export interface FeeRecord {
  id: string;
  rollNo: string;
  studentName: string;
  classSection: string;
  term: string;
  amount: number;
  status: 'PAID' | 'PENDING';
  upiTxnId?: string;
  receiptPdfUrl?: string;
  paidAt?: string;
  createdAt: string;
}

export interface Admission {
  id: string;
  appId: string; // SCH-2026-XXXX
  studentName: string;
  appliedClass: string;
  parentName: string;
  parentWhatsApp: string;
  previousSchool?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdStudentLoginId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LeaveRequest {
  id: string;
  rollNo: string;
  studentName: string;
  classSection: string;
  fromDate: string;
  toDate: string;
  reason: string;
  parentWhatsApp?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface QueryMessage {
  senderRole: 'PARENT' | 'TEACHER' | 'PRINCIPAL';
  senderName: string;
  text: string;
  sentAt: string;
}

export interface ParentQuery {
  id: string;
  rollNo: string;
  studentName: string;
  classSection: string;
  teacherId?: string;
  teacherName?: string;
  parentWhatsApp?: string;
  subject: string;
  messages: QueryMessage[];
  escalatedToPrincipal: boolean;
  status: 'OPEN' | 'ESCALATED' | 'RESOLVED';
  createdAt: string;
  updatedAt: string;
}

export const TIMETABLE_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export type TimetableDay = (typeof TIMETABLE_DAYS)[number];

export const DEFAULT_PERIOD_SLOTS = [
  { periodNo: 1, label: 'P1', time: '08:00 - 08:45' },
  { periodNo: 2, label: 'P2', time: '08:45 - 09:30' },
  { periodNo: 3, label: 'P3', time: '09:30 - 10:15' },
  { periodNo: 4, label: 'P4', time: '10:35 - 11:20' },
  { periodNo: 5, label: 'P5', time: '11:20 - 12:05' },
  { periodNo: 6, label: 'P6', time: '12:05 - 12:50' },
  { periodNo: 7, label: 'P7', time: '12:50 - 01:35' },
] as const;

export const TIMETABLE_SUBJECT_OPTIONS = [
  ...SUBJECT_LIST,
  'Games / PT',
  'Library / Reading',
  'Art & Craft',
] as const;

export interface RoutinePeriod {
  periodNo: number;
  time: string;
  subject: string;
  teacherName: string;
  teacherId?: string;
}

export interface ClassRoutine {
  id: string;
  classSection: string;
  classTeacherId?: string;
  classTeacherName?: string;
  periods: RoutinePeriod[];
  weeklySchedule?: Partial<Record<TimetableDay, RoutinePeriod[]>>;
  updatedBy?: string;
  updatedAt: string;
}

export interface Holiday {
  id: string;
  date: string;
  title: string;
  category: string;
}

export interface AuditLog {
  id: string;
  action: string;
  actorId: string;
  actorRole: 'SUPER_ADMIN' | 'PRINCIPAL' | 'TEACHER';
  targetType: string;
  targetId?: string;
  summary: string;
  deviceId?: string;
  createdAt: string;
}

export interface PendingDeviceRequest {
  deviceId: string;
  deviceLabel: string;
  requestedAt: string;
}

export interface SecuritySettings {
  sessionDeviceId?: string;
  deviceLabel?: string;
  lockedAt?: string;
  lockedByEmail?: string;
  pendingDeviceRequests?: PendingDeviceRequest[];
  updatedAt?: string;
}

export interface IntegrationSettings {
  googleSheetId?: string;
  attendanceTab?: string;
  examMarksTab?: string;
  upiVpa?: string;
  apkDownloadUrl?: string;
  absenteeWebhookUrl?: string;
  absenteeCronTimeIST?: string;
  lastCronTriggerAt?: string;
  updatedAt?: string;
}

export interface AcademicSettings {
  publishedTerms?: string[];
  lockedTerms?: string[];
  activeTerm?: string;
  classSections?: string[];
  updatedAt?: string;
}

export function getActiveClassSections(academics?: AcademicSettings | null): string[] {
  const list = academics?.classSections;
  if (Array.isArray(list) && list.length > 0) {
    return list.filter((s) => typeof s === 'string' && s.trim().length > 0);
  }
  return [...CLASS_SECTIONS];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
