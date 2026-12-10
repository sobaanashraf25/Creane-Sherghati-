import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Table2,
  Users,
} from 'lucide-react';
import {
  getSheetsAccessToken,
  signInWithGoogleForApp,
  subscribeSheetsToken,
} from '../lib/firebase';
import {
  appendAuditLog,
  recordClassSheetSync,
  saveAttendanceBatch,
  saveClassSheetConfig,
  saveExamMarksBatch,
} from '../lib/firestoreService';
import {
  ATTENDANCE_HEADERS,
  createDedicatedClassSpreadsheet,
  downloadClassSheetCsv,
  EXAM_MARKS_HEADERS,
  extractSpreadsheetId,
  readAttendanceFromSheet,
  readExamMarksFromSheet,
  resolveClassSheetTarget,
  STUDENT_ROSTER_HEADERS,
  syncAttendanceRowsToSheet,
  syncClassRosterToSheet,
  syncExamMarksRowsToSheet,
} from '../lib/googleSheets';
import {
  formatAadhaar,
  maskAadhaar,
  normalizeClassKey,
  SUPER_ADMIN_EMAIL,
  type AttendanceRecord,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type IntegrationSettings,
  type UserAccount,
} from '../types/school';
import { ConfirmActionModal } from './SharedUI';

type SheetTableKind = 'STUDENTS' | 'ATTENDANCE' | 'MARKS';

export function ClassSheetsWorkspace({
  role,
  actorId,
  classSections,
  teachers,
  students,
  attendance,
  examMarks,
  routines,
  classSheets,
  integrations,
  onNotify,
}: {
  role: 'SUPER_ADMIN' | 'PRINCIPAL' | 'TEACHER';
  actorId: string;
  classSections: string[];
  teachers: UserAccount[];
  students: UserAccount[];
  attendance: AttendanceRecord[];
  examMarks: ExamMark[];
  routines?: ClassRoutine[];
  classSheets: ClassSheetConfig[];
  integrations: IntegrationSettings;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [selectedClass, setSelectedClass] = useState<string>(classSections[0] || '');
  const [tableKind, setTableKind] = useState<SheetTableKind>('STUDENTS');
  const [sheetsToken, setSheetsToken] = useState(() => getSheetsAccessToken() || '');
  const [busy, setBusy] = useState(false);
  const [sheetUrlDraft, setSheetUrlDraft] = useState('');
  const [revealedAadhaarIds, setRevealedAadhaarIds] = useState<Record<string, boolean>>({});
  const [confirmAction, setConfirmAction] = useState<
    null | { title: string; desc: string; confirmLabel: string; run: () => Promise<void> }
  >(null);

  useEffect(() => {
    return subscribeSheetsToken((tok) => setSheetsToken(tok || ''));
  }, []);

  const activeClass = useMemo(() => {
    if (selectedClass && classSections.includes(selectedClass)) return selectedClass;
    return classSections[0] || '';
  }, [selectedClass, classSections]);

  const sheetMap = useMemo(() => {
    const map = new Map<string, ClassSheetConfig>();
    for (const cs of classSheets) {
      map.set(normalizeClassKey(cs.classSection), cs);
    }
    return map;
  }, [classSheets]);

  const classTeacherLookup = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    for (const r of routines || []) {
      if (r.classTeacherName) {
        map.set(normalizeClassKey(r.classSection), {
          id: r.classTeacherId || '',
          name: r.classTeacherName,
        });
      }
    }
    for (const t of teachers) {
      if (!t.active) continue;
      for (const cls of t.assignedClasses || []) {
        const key = normalizeClassKey(cls);
        if (!map.has(key)) {
          map.set(key, { id: t.loginId, name: t.fullName });
        }
      }
    }
    return map;
  }, [routines, teachers]);

  const activeNorm = normalizeClassKey(activeClass);
  const activeConfig = sheetMap.get(activeNorm);
  const activeTarget = useMemo(
    () => resolveClassSheetTarget(activeClass, activeConfig, integrations.googleSheetId),
    [activeClass, activeConfig, integrations.googleSheetId]
  );
  const activeTeacherInfo = classTeacherLookup.get(activeNorm);

  // Strictly isolated records for ONLY the selected class
  const classStudents = useMemo(
    () =>
      students
        .filter((s) => normalizeClassKey(s.classSection) === activeNorm)
        .sort((a, b) => a.loginId.localeCompare(b.loginId, undefined, { numeric: true })),
    [students, activeNorm]
  );

  const classAttendance = useMemo(
    () =>
      attendance
        .filter((a) => normalizeClassKey(a.classSection) === activeNorm)
        .sort((a, b) => b.date.localeCompare(a.date) || a.rollNo.localeCompare(b.rollNo)),
    [attendance, activeNorm]
  );

  const classMarks = useMemo(
    () =>
      examMarks
        .filter((m) => normalizeClassKey(m.classSection) === activeNorm)
        .sort((a, b) => a.term.localeCompare(b.term) || a.rollNo.localeCompare(b.rollNo)),
    [examMarks, activeNorm]
  );

  const ensureToken = async (): Promise<string> => {
    if (sheetsToken) return sheetsToken;
    const cached = getSheetsAccessToken();
    if (cached) {
      setSheetsToken(cached);
      return cached;
    }
    const { accessToken } = await signInWithGoogleForApp();
    setSheetsToken(accessToken);
    return accessToken;
  };

  const handleSaveDedicatedSheetId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'SUPER_ADMIN' || !activeClass) return;
    setBusy(true);
    try {
      const cleanId = extractSpreadsheetId(sheetUrlDraft);
      await saveClassSheetConfig({
        classSection: activeClass,
        classTeacherId: activeTeacherInfo?.id || activeConfig?.classTeacherId || '',
        classTeacherName: activeTeacherInfo?.name || activeConfig?.classTeacherName || '',
        googleSheetId: cleanId,
      });
      await appendAuditLog({
        action: 'UPDATE_CLASS_SHEET',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'classSheet',
        targetId: activeClass,
        summary: cleanId
          ? `Connected dedicated Google Sheet to Class ${activeClass}`
          : `Switched Class ${activeClass} to isolated master tabs`,
      });
      setSheetUrlDraft('');
      onNotify(
        'success',
        cleanId
          ? `Dedicated Google Sheet connected for Class ${activeClass}.`
          : `Class ${activeClass} set to isolated master tabs.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save class sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDedicatedSheet = () => {
    if (role !== 'SUPER_ADMIN' || !activeClass) return;
    setConfirmAction({
      title: `Create Dedicated Google Sheet for Class ${activeClass}?`,
      desc: `This creates a brand-new Google Spreadsheet in your Google Drive strictly for Class ${activeClass} and writes ${classStudents.length} student(s), ${classAttendance.length} attendance row(s), and ${classMarks.length} exam mark row(s).`,
      confirmLabel: 'Create & Sync Sheet',
      run: async () => {
        const tok = await ensureToken();
        const created = await createDedicatedClassSpreadsheet(activeClass, tok);
        await saveClassSheetConfig({
          classSection: activeClass,
          classTeacherId: activeTeacherInfo?.id || '',
          classTeacherName: activeTeacherInfo?.name || '',
          googleSheetId: created.spreadsheetId,
          attendanceTab: created.attendanceTab,
          examMarksTab: created.examMarksTab,
          studentRosterTab: created.studentRosterTab,
          lastSyncedAt: new Date().toISOString(),
          lastSyncedBy: actorId,
        });
        await Promise.all([
          syncClassRosterToSheet(created.spreadsheetId, activeClass, created.studentRosterTab, classStudents, tok),
          syncAttendanceRowsToSheet(created.spreadsheetId, created.attendanceTab, classAttendance, tok, activeClass),
          syncExamMarksRowsToSheet(created.spreadsheetId, created.examMarksTab, classMarks, tok, activeClass),
        ]);
        await appendAuditLog({
          action: 'CREATE_CLASS_SHEET',
          actorId: SUPER_ADMIN_EMAIL,
          actorRole: 'SUPER_ADMIN',
          targetType: 'classSheet',
          targetId: activeClass,
          summary: `Auto-created dedicated Google Sheet for Class ${activeClass} with isolated tabs`,
        });
        onNotify('success', `Created & synced dedicated sheet for Class ${activeClass}.`);
      },
    });
  };

  const handlePushClassToGoogleSheet = () => {
    if (!activeClass) return;
    if (!activeTarget.spreadsheetId) {
      onNotify(
        'info',
        role === 'SUPER_ADMIN'
          ? `Connect or auto-create a Google Sheet for Class ${activeClass} first.`
          : `No Google Sheet linked to Class ${activeClass} yet. Ask Super Admin to connect it, or export CSV now.`
      );
      return;
    }
    setConfirmAction({
      title: `Sync Class ${activeClass} to Google Sheets?`,
      desc: `Write ${classStudents.length} student(s), ${classAttendance.length} attendance row(s), and ${classMarks.length} exam mark row(s) strictly to tabs "${activeTarget.studentRosterTab}", "${activeTarget.attendanceTab}", and "${activeTarget.examMarksTab}" (zero overlap with other classes).`,
      confirmLabel: `Sync Class ${activeClass}`,
      run: async () => {
        const tok = await ensureToken();
        const [rosterCount, attCount, marksCount] = await Promise.all([
          syncClassRosterToSheet(
            activeTarget.spreadsheetId,
            activeClass,
            activeTarget.studentRosterTab,
            classStudents,
            tok
          ),
          syncAttendanceRowsToSheet(
            activeTarget.spreadsheetId,
            activeTarget.attendanceTab,
            classAttendance,
            tok,
            activeClass
          ),
          syncExamMarksRowsToSheet(
            activeTarget.spreadsheetId,
            activeTarget.examMarksTab,
            classMarks,
            tok,
            activeClass
          ),
        ]);
        await recordClassSheetSync(activeClass, actorId);
        await appendAuditLog({
          action: 'SYNC_CLASS_SHEET',
          actorId,
          actorRole: role,
          targetType: 'classSheet',
          targetId: activeClass,
          summary: `Synced Class ${activeClass} isolated sheet (${rosterCount} students, ${attCount} attendance, ${marksCount} marks)`,
        });
        onNotify(
          'success',
          `Class ${activeClass} synced (${rosterCount} students, ${attCount} attendance, ${marksCount} marks) — zero overlap with other classes.`
        );
      },
    });
  };

  const handlePullClassFromGoogleSheet = async () => {
    if (!activeClass || !activeTarget.spreadsheetId) return;
    setBusy(true);
    try {
      const tok = await ensureToken();
      const [attRows, markRows] = await Promise.all([
        readAttendanceFromSheet(activeTarget.spreadsheetId, activeTarget.attendanceTab, tok, activeClass).catch(() => []),
        readExamMarksFromSheet(activeTarget.spreadsheetId, activeTarget.examMarksTab, tok, activeClass).catch(() => []),
      ]);
      const now = new Date().toISOString();
      if (attRows.length > 0) {
        await saveAttendanceBatch(attRows.map((r) => ({ ...r, markedBy: actorId, updatedAt: now })));
      }
      if (markRows.length > 0) {
        await saveExamMarksBatch(markRows.map((m) => ({ ...m, updatedBy: actorId, updatedAt: now })));
      }
      await recordClassSheetSync(activeClass, actorId);
      onNotify(
        'success',
        `Pulled Class ${activeClass} sheet (${attRows.length} attendance, ${markRows.length} marks).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to pull class sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    if (!activeClass) return;
    const slug = activeClass.replace(/[^a-zA-Z0-9_-]/g, '_');
    try {
      if (tableKind === 'STUDENTS') {
        await downloadClassSheetCsv(
          `Creane_Class_${slug}_Students.csv`,
          STUDENT_ROSTER_HEADERS,
          classStudents.map((s) => [
            s.loginId,
            s.admissionNo || '',
            s.fullName,
            s.classSection || activeClass,
            s.dob || '',
            s.gender || '',
            s.bloodGroup || '',
            s.fatherName || s.parentName || '',
            s.fatherPhone || s.parentWhatsApp || '',
            s.motherName || '',
            s.motherPhone || '',
            maskAadhaar(s.aadhaarNo),
            s.address || '',
            s.city || '',
            s.pincode || '',
            s.active ? 'ACTIVE' : 'INACTIVE',
          ])
        );
        onNotify('success', `Saved Class ${activeClass} Student Roster CSV.`);
      } else if (tableKind === 'ATTENDANCE') {
        await downloadClassSheetCsv(
          `Creane_Class_${slug}_Attendance.csv`,
          ATTENDANCE_HEADERS,
          classAttendance.map((a) => [
            a.date,
            a.rollNo,
            a.studentName,
            a.classSection,
            a.parentWhatsApp || '',
            a.status,
            a.alertSent ? 'TRUE' : 'FALSE',
          ])
        );
        onNotify('success', `Saved Class ${activeClass} Attendance CSV.`);
      } else {
        await downloadClassSheetCsv(
          `Creane_Class_${slug}_ExamMarks.csv`,
          EXAM_MARKS_HEADERS,
          classMarks.map((m) => [
            m.rollNo,
            m.studentName,
            m.classSection,
            m.term,
            m.maths,
            m.science,
            m.english,
            m.hindi,
            m.socialStudies,
            m.total ?? m.maths + m.science + m.english + m.hindi + m.socialStudies,
            m.percentage ?? Number((((m.maths + m.science + m.english + m.hindi + m.socialStudies) / 500) * 100).toFixed(1)),
            m.grade || '',
            m.teacherRemarks || '',
          ])
        );
        onNotify('success', `Saved Class ${activeClass} Exam Marks CSV.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to export CSV file.');
    }
  };

  if (classSections.length === 0) {
    return (
      <div className="card-soft p-8 text-center space-y-2">
        <Lock className="w-7 h-7 text-[#6B7280] mx-auto" />
        <p className="text-sm font-bold text-[#111827]">No Class Sheet Assigned</p>
        <p className="text-xs text-[#6B7280]">
          Ask the Principal or Super Admin to assign your class section to unlock your dedicated class sheet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Explanation Banner: Crystal Clear Zero-Overlap Sheet Architecture */}
      <div className="card-soft p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#059669] shrink-0" />
            <h3 className="text-base font-bold text-[#111827]">
              {role === 'TEACHER'
                ? `Class ${activeClass} Dedicated Sheet`
                : `All Class Sheets Directory (${classSections.length} Classes)`}
            </h3>
          </div>
          <p className="text-xs text-[#6B7280]">
            {role === 'TEACHER'
              ? `Strictly isolated to Class ${activeClass} (${activeTarget.attendanceTab} · ${activeTarget.examMarksTab} · ${activeTarget.studentRosterTab}). Other classes cannot overlap or overwrite your records.`
              : 'Each class section has its own isolated sheet & tabs connected directly to its Class Teacher. Inspect, export, or sync any class individually with zero cross-class overwrite.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#059669] font-semibold">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Zero Cross-Class Overlap</span>
        </div>
      </div>

      {/* Master Class Selector Grid (Admin & Principal see ALL classes; Teacher sees only assigned classes) */}
      {(role !== 'TEACHER' || classSections.length > 1) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {classSections.map((cls) => {
            const norm = normalizeClassKey(cls);
            const cfg = sheetMap.get(norm);
            const target = resolveClassSheetTarget(cls, cfg, integrations.googleSheetId);
            const stuCount = students.filter((s) => normalizeClassKey(s.classSection) === norm).length;
            const teacherInfo = classTeacherLookup.get(norm);
            const selected = cls === activeClass;
            return (
              <motion.button
                key={cls}
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setSelectedClass(cls);
                  setSheetUrlDraft(cfg?.googleSheetId || '');
                }}
                className={`p-3.5 rounded-2xl text-left transition-all border ${
                  selected
                    ? 'bg-[#312E81] text-white border-[#312E81] shadow-sm'
                    : 'bg-white text-[#111827] border-black/[0.06] hover:border-[#312E81]/30'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-sm font-extrabold">Class {cls}</span>
                  <span
                    className={`text-[11px] font-bold tabular-nums ${
                      selected ? 'text-white/85' : 'text-[#6B7280]'
                    }`}
                  >
                    {stuCount} stu
                  </span>
                </div>
                <p
                  className={`text-[11px] truncate mt-1 ${
                    selected ? 'text-white/80' : 'text-[#6B7280]'
                  }`}
                >
                  {teacherInfo?.name || 'No teacher assigned'}
                </p>
                <p
                  className={`text-[10px] font-semibold mt-1.5 truncate ${
                    selected
                      ? 'text-emerald-200'
                      : target.isDedicatedSheet
                      ? 'text-[#059669]'
                      : target.spreadsheetId
                      ? 'text-[#4F46E5]'
                      : 'text-[#9CA3AF]'
                  }`}
                >
                  {target.isDedicatedSheet
                    ? 'Dedicated Google Sheet'
                    : target.spreadsheetId
                    ? 'Isolated Master Tabs'
                    : 'Live App Sheet'}
                </p>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Selected Class Sheet Details & Controls */}
      <div className="card-soft p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-black/[0.06]">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-lg font-extrabold text-[#111827]">Class {activeClass} Sheet</h4>
              <span className="text-xs text-[#6B7280]">·</span>
              <span className="text-xs font-semibold text-[#4B5563]">
                Teacher: {activeTeacherInfo?.name || 'Unassigned'}
              </span>
              {activeConfig?.lastSyncedAt && (
                <>
                  <span className="text-xs text-[#6B7280]">·</span>
                  <span className="text-xs text-[#059669] font-semibold tabular-nums">
                    Synced {new Date(activeConfig.lastSyncedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-[#6B7280] font-mono break-all">
              Tabs: {activeTarget.studentRosterTab} · {activeTarget.attendanceTab} · {activeTarget.examMarksTab}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-10 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] hover:border-[#312E81]/30 text-xs font-bold text-[#111827] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            {activeTarget.spreadsheetId && (
              <a
                href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(activeTarget.spreadsheetId)}/edit`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-4 rounded-xl bg-[#ECFDF5] text-[#059669] hover:bg-[#D1FAE5] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Sheet</span>
              </a>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePushClassToGoogleSheet()}
              className="h-10 px-4 rounded-xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Sync Class {activeClass}</span>
            </button>

            {role !== 'TEACHER' && activeTarget.spreadsheetId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePullClassFromGoogleSheet()}
                className="h-10 px-4 rounded-xl bg-white border border-black/[0.08] text-xs font-bold text-[#374151] whitespace-nowrap disabled:opacity-50"
              >
                Pull Class
              </button>
            )}
          </div>
        </div>

        {/* Super Admin Per-Class Dedicated Google Sheet Linker */}
        {role === 'SUPER_ADMIN' && (
          <form
            onSubmit={handleSaveDedicatedSheetId}
            className="p-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.06] flex flex-wrap items-center gap-2.5"
          >
            <input
              type="text"
              value={sheetUrlDraft}
              onChange={(e) => setSheetUrlDraft(e.target.value)}
              placeholder={
                activeConfig?.googleSheetId
                  ? `Dedicated Sheet ID: ${activeConfig.googleSheetId} (paste new URL to change, or blank for master tabs)`
                  : `Paste dedicated Google Sheet URL/ID for Class ${activeClass} (optional)`
              }
              className="flex-1 min-w-[220px] h-10 px-3.5 rounded-xl bg-white border border-black/[0.08] text-xs font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-4 rounded-xl bg-[#111827] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Link</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreateDedicatedSheet()}
              className="h-10 px-4 rounded-xl bg-[#ECFDF5] text-[#059669] hover:bg-[#D1FAE5] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Auto-Create Class {activeClass} Sheet</span>
            </button>
          </form>
        )}

        {/* Sheet Sub-Tabs (Students Roster | Attendance Register | Exam Marks) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-[#F3F2EE] gap-1">
            {([
              { key: 'STUDENTS', label: `Students (${classStudents.length})` },
              { key: 'ATTENDANCE', label: `Attendance (${classAttendance.length})` },
              { key: 'MARKS', label: `Exam Marks (${classMarks.length})` },
            ] as const).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTableKind(t.key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  tableKind === t.key
                    ? 'bg-white text-[#111827] shadow-2xs'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-[#6B7280] flex items-center gap-1.5">
            <Table2 className="w-3.5 h-3.5" />
            <span>Live Cloud Firestore Sheet · Auto-scoped to Class {activeClass}</span>
          </div>
        </div>

        {/* Live Data Grid */}
        <div className="overflow-x-auto rounded-2xl border border-black/[0.06] bg-white">
          {tableKind === 'STUDENTS' &&
            (classStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                <Users className="w-6 h-6 text-[#9CA3AF] mx-auto mb-2" />
                No students enrolled in Class {activeClass} yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-black/[0.06] text-[11px] font-bold text-[#4B5563]">
                    <th className="py-3 px-3.5 whitespace-nowrap">Roll No</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Student Name</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">DOB / Gender</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Father &amp; Mother</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">WhatsApp</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Aadhaar No</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {classStudents.map((s) => {
                    const showFullAadhaar = role !== 'TEACHER' && Boolean(revealedAadhaarIds[s.id]);
                    return (
                      <tr key={s.id} className="hover:bg-[#FAF9F6]/70">
                        <td className="py-3 px-3.5 font-mono font-bold text-[#312E81] tabular-nums whitespace-nowrap">
                          {s.loginId}
                        </td>
                        <td className="py-3 px-3.5 font-bold text-[#111827] whitespace-nowrap">
                          {s.fullName}
                          {s.bloodGroup && (
                            <span className="ml-1.5 text-[10px] text-[#E11D48] font-bold">
                              ({s.bloodGroup})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-[#4B5563] tabular-nums whitespace-nowrap">
                          {s.dob || '—'}
                          {s.gender ? ` · ${s.gender}` : ''}
                        </td>
                        <td className="py-3 px-3.5 text-[#374151] whitespace-nowrap">
                          <div>F: {s.fatherName || s.parentName || '—'}</div>
                          {s.motherName && (
                            <div className="text-[11px] text-[#6B7280]">M: {s.motherName}</div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 font-mono text-[#374151] tabular-nums whitespace-nowrap">
                          {s.fatherPhone || s.parentWhatsApp || '—'}
                        </td>
                        <td className="py-3 px-3.5 font-mono text-[#374151] tabular-nums whitespace-nowrap">
                          {s.aadhaarNo ? (
                            <span className="inline-flex items-center gap-1.5">
                              <span>
                                {showFullAadhaar
                                  ? formatAadhaar(s.aadhaarNo)
                                  : maskAadhaar(s.aadhaarNo)}
                              </span>
                              {role !== 'TEACHER' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedAadhaarIds((prev) => ({
                                      ...prev,
                                      [s.id]: !prev[s.id],
                                    }))
                                  }
                                  aria-label="Toggle Aadhaar visibility"
                                  className="text-[#6B7280] hover:text-[#111827]"
                                >
                                  {showFullAadhaar ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-[#4B5563] max-w-[220px] truncate">
                          {[s.address, s.city, s.pincode].filter(Boolean).join(', ') || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ))}

          {tableKind === 'ATTENDANCE' &&
            (classAttendance.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                No attendance records saved for Class {activeClass} yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-black/[0.06] text-[11px] font-bold text-[#4B5563]">
                    <th className="py-3 px-3.5">Date</th>
                    <th className="py-3 px-3.5">Roll No</th>
                    <th className="py-3 px-3.5">Student Name</th>
                    <th className="py-3 px-3.5">Status</th>
                    <th className="py-3 px-3.5">Marked By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {classAttendance.slice(0, 120).map((a) => (
                    <tr key={a.id} className="hover:bg-[#FAF9F6]/70">
                      <td className="py-2.5 px-3.5 font-mono tabular-nums text-[#374151] whitespace-nowrap">
                        {a.date}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono font-bold text-[#312E81] tabular-nums">
                        {a.rollNo}
                      </td>
                      <td className="py-2.5 px-3.5 font-semibold text-[#111827]">{a.studentName}</td>
                      <td className="py-2.5 px-3.5">
                        <span
                          className={`font-bold ${
                            a.status === 'PRESENT' ? 'text-[#059669]' : 'text-[#E11D48]'
                          }`}
                        >
                          {a.status === 'PRESENT' ? 'Present' : 'Absent'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-[#6B7280] font-mono">{a.markedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}

          {tableKind === 'MARKS' &&
            (classMarks.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                No exam marks saved for Class {activeClass} yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF9F6] border-b border-black/[0.06] text-[11px] font-bold text-[#4B5563]">
                    <th className="py-3 px-3">Term</th>
                    <th className="py-3 px-3">Roll</th>
                    <th className="py-3 px-3">Student</th>
                    <th className="py-3 px-2.5 text-right">Math</th>
                    <th className="py-3 px-2.5 text-right">Sci</th>
                    <th className="py-3 px-2.5 text-right">Eng</th>
                    <th className="py-3 px-2.5 text-right">Hin</th>
                    <th className="py-3 px-2.5 text-right">SST</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3 text-right">% / Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {classMarks.map((m) => {
                    const tot = m.total ?? m.maths + m.science + m.english + m.hindi + m.socialStudies;
                    const pct = m.percentage ?? Number(((tot / 500) * 100).toFixed(1));
                    return (
                      <tr key={m.id} className="hover:bg-[#FAF9F6]/70 tabular-nums">
                        <td className="py-2.5 px-3 text-[#4B5563] whitespace-nowrap">{m.term}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#312E81]">{m.rollNo}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#111827] whitespace-nowrap">
                          {m.studentName}
                        </td>
                        <td className="py-2.5 px-2.5 text-right">{m.maths}</td>
                        <td className="py-2.5 px-2.5 text-right">{m.science}</td>
                        <td className="py-2.5 px-2.5 text-right">{m.english}</td>
                        <td className="py-2.5 px-2.5 text-right">{m.hindi}</td>
                        <td className="py-2.5 px-2.5 text-right">{m.socialStudies}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#111827]">{tot}/500</td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#059669]">
                          {pct}% ({m.grade || '—'})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ))}
        </div>

        {activeTarget.spreadsheetId && (
          <div className="flex items-center gap-2 text-[11px] text-[#059669] font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {activeTarget.isDedicatedSheet
                ? `Connected to Class ${activeClass}'s own dedicated Google Spreadsheet.`
                : `Connected to isolated tabs (${activeTarget.attendanceTab}, ${activeTarget.examMarksTab}, ${activeTarget.studentRosterTab}) on the school master spreadsheet.`}
            </span>
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        description={confirmAction?.desc || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Proceed'}
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          setBusy(true);
          try {
            await confirmAction.run();
            setConfirmAction(null);
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'Google Sheets operation failed.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
