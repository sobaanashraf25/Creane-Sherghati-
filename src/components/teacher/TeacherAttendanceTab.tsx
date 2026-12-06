import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ClipboardCheck,
  FileSpreadsheet,
  Lock,
  Save,
  X,
} from 'lucide-react';
import {
  appendAuditLog,
  saveAttendanceBatch,
  saveExamMarksBatch,
} from '../../lib/firestoreService';
import { getTodayIST } from '../../lib/pdfAndWhatsApp';
import {
  EXAM_TERMS,
  normalizeClassKey,
  type AcademicSettings,
  type AttendanceRecord,
  type ClassSheetConfig,
  type ExamMark,
  type IntegrationSettings,
  type UserAccount,
} from '../../types/school';
import { ClassSheetsWorkspace } from '../ClassSheetsWorkspace';
import { StatusBadge } from '../SharedUI';

type SubMode = 'ATTENDANCE' | 'MARKS' | 'SHEET';

export function TeacherAttendanceTab({
  teacher,
  activeClass,
  assignedClasses,
  students,
  attendance,
  examMarks,
  classSheets,
  academics,
  integrations,
  hasClassSheetTarget,
  sheetsConnected,
  onConnectSheets,
  onRequestSheetSync,
  onNotify,
}: {
  teacher: UserAccount;
  activeClass: string;
  assignedClasses: string[];
  students: UserAccount[];
  attendance: AttendanceRecord[];
  examMarks: ExamMark[];
  classSheets: ClassSheetConfig[];
  academics: AcademicSettings;
  integrations: IntegrationSettings;
  hasClassSheetTarget: boolean;
  sheetsConnected: boolean;
  onConnectSheets: () => void;
  onRequestSheetSync: (kind: 'ATTENDANCE' | 'MARKS', records: AttendanceRecord[] | ExamMark[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [mode, setMode] = useState<SubMode>('ATTENDANCE');
  const [date, setDate] = useState(getTodayIST());
  const [statusMap, setStatusMap] = useState<Record<string, 'PRESENT' | 'ABSENT'>>({});
  const [savingAtt, setSavingAtt] = useState(false);

  const [term, setTerm] = useState<string>(academics.activeTerm || EXAM_TERMS[1]);
  const [marksDraft, setMarksDraft] = useState<
    Record<
      string,
      { maths: number; science: number; english: number; hindi: number; socialStudies: number; remarks: string }
    >
  >({});
  const [savingMarks, setSavingMarks] = useState(false);

  const classStudents = useMemo(
    () =>
      students.filter(
        (s) => s.active && normalizeClassKey(s.classSection) === normalizeClassKey(activeClass)
      ),
    [students, activeClass]
  );

  useEffect(() => {
    const next: Record<string, 'PRESENT' | 'ABSENT'> = {};
    for (const s of classStudents) {
      const existing = attendance.find((a) => a.date === date && a.rollNo === s.loginId);
      next[s.loginId] = existing?.status || 'PRESENT';
    }
    setStatusMap(next);
  }, [classStudents, attendance, date]);

  useEffect(() => {
    const next: Record<
      string,
      { maths: number; science: number; english: number; hindi: number; socialStudies: number; remarks: string }
    > = {};
    for (const s of classStudents) {
      const existing = examMarks.find((m) => m.term === term && m.rollNo === s.loginId);
      next[s.loginId] = {
        maths: existing?.maths ?? 0,
        science: existing?.science ?? 0,
        english: existing?.english ?? 0,
        hindi: existing?.hindi ?? 0,
        socialStudies: existing?.socialStudies ?? 0,
        remarks: existing?.teacherRemarks || '',
      };
    }
    setMarksDraft(next);
  }, [classStudents, examMarks, term]);

  const termLocked = (academics.lockedTerms || []).includes(term);
  const canEditMarks = Boolean(teacher.permissions?.canEditMarks) && !termLocked;

  const presentCount = classStudents.filter((s) => (statusMap[s.loginId] || 'PRESENT') === 'PRESENT').length;
  const absentCount = classStudents.length - presentCount;

  const handleSaveAttendance = async () => {
    if (classStudents.length === 0) return;
    setSavingAtt(true);
    try {
      const now = new Date().toISOString();
      const saved = await saveAttendanceBatch(
        classStudents.map((s) => ({
          date,
          rollNo: s.loginId,
          studentName: s.fullName,
          classSection: activeClass,
          parentWhatsApp: s.parentWhatsApp || '',
          status: statusMap[s.loginId] || 'PRESENT',
          alertSent: false,
          markedBy: teacher.loginId,
          syncedToSheet: false,
          updatedAt: now,
        }))
      );
      await appendAuditLog({
        action: 'MARK_ATTENDANCE',
        actorId: teacher.loginId,
        actorRole: 'TEACHER',
        targetType: 'attendance',
        targetId: `${activeClass}_${date}`,
        summary: `Saved attendance for Class ${activeClass} (${presentCount} P / ${absentCount} A)`,
      });
      onNotify('success', `Attendance saved (${presentCount} Present, ${absentCount} Absent).`);
      if (hasClassSheetTarget && sheetsConnected) {
        onRequestSheetSync('ATTENDANCE', saved);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save attendance.');
    } finally {
      setSavingAtt(false);
    }
  };

  const handleSaveMarks = async () => {
    if (!canEditMarks || classStudents.length === 0) return;
    setSavingMarks(true);
    try {
      const now = new Date().toISOString();
      const saved = await saveExamMarksBatch(
        classStudents.map((s) => {
          const d = marksDraft[s.loginId] || {
            maths: 0,
            science: 0,
            english: 0,
            hindi: 0,
            socialStudies: 0,
            remarks: '',
          };
          return {
            term,
            rollNo: s.loginId,
            studentName: s.fullName,
            classSection: activeClass,
            maths: Math.min(100, Math.max(0, Number(d.maths) || 0)),
            science: Math.min(100, Math.max(0, Number(d.science) || 0)),
            english: Math.min(100, Math.max(0, Number(d.english) || 0)),
            hindi: Math.min(100, Math.max(0, Number(d.hindi) || 0)),
            socialStudies: Math.min(100, Math.max(0, Number(d.socialStudies) || 0)),
            teacherRemarks: d.remarks.trim().slice(0, 500),
            updatedBy: teacher.loginId,
            syncedToSheet: false,
            updatedAt: now,
          };
        })
      );
      await appendAuditLog({
        action: 'SAVE_EXAM_MARKS',
        actorId: teacher.loginId,
        actorRole: 'TEACHER',
        targetType: 'examMarks',
        targetId: `${activeClass}_${term}`,
        summary: `Updated ${term} marks for ${saved.length} students in Class ${activeClass}`,
      });
      onNotify('success', `Saved ${term} marks for Class ${activeClass}.`);
      if (hasClassSheetTarget && sheetsConnected) {
        onRequestSheetSync('MARKS', saved);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save marks.');
    } finally {
      setSavingMarks(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="p-1.5 rounded-2xl bg-[#F3F2EE] inline-grid grid-cols-3 gap-1">
          {([
            { key: 'ATTENDANCE', label: 'Daily Attendance' },
            { key: 'MARKS', label: 'Exam Marks' },
            { key: 'SHEET', label: 'Class Sheet' },
          ] as const).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setMode(item.key)}
              className={`relative px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${
                mode === item.key ? 'text-[#111827]' : 'text-[#6B7280]'
              }`}
            >
              {mode === item.key && (
                <motion.span
                  layoutId="teacher-att-seg"
                  className="absolute inset-0 rounded-xl bg-white shadow-xs"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          ))}
        </div>

        {hasClassSheetTarget && (
          <button
            type="button"
            onClick={onConnectSheets}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-black/[0.06] text-xs font-bold text-[#312E81]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{sheetsConnected ? 'Sheets Connected ✓' : 'Connect Google Sheets'}</span>
          </button>
        )}
      </div>

      {mode === 'SHEET' ? (
        <ClassSheetsWorkspace
          role="TEACHER"
          actorId={teacher.loginId}
          classSections={assignedClasses}
          teachers={[teacher]}
          students={students}
          attendance={attendance}
          examMarks={examMarks}
          classSheets={classSheets}
          integrations={integrations}
          onNotify={onNotify}
        />
      ) : mode === 'ATTENDANCE' ? (
        <div className="space-y-4">
          <div className="card-soft p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold tabular-nums"
              />
              <StatusBadge tone="emerald" label={`${presentCount} Present`} />
              <StatusBadge tone="rose" label={`${absentCount} Absent`} />
            </div>
            <button
              type="button"
              disabled={savingAtt || classStudents.length === 0}
              onClick={() => void handleSaveAttendance()}
              className="h-11 px-5 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>{savingAtt ? 'Saving…' : 'Save Attendance'}</span>
            </button>
          </div>

          {classStudents.length === 0 ? (
            <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
              No active students found in Class {activeClass}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {classStudents.map((stu) => {
                const st = statusMap[stu.loginId] || 'PRESENT';
                return (
                  <div
                    key={stu.id}
                    className="card-soft p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111827] truncate">{stu.fullName}</p>
                      <p className="text-xs text-[#6B7280] font-mono tabular-nums">Roll {stu.loginId}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setStatusMap((p) => ({ ...p, [stu.loginId]: 'PRESENT' }))}
                        className={`h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors ${
                          st === 'PRESENT'
                            ? 'bg-[#059669] text-white'
                            : 'bg-[#FAF9F6] text-[#6B7280]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>P</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusMap((p) => ({ ...p, [stu.loginId]: 'ABSENT' }))}
                        className={`h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors ${
                          st === 'ABSENT'
                            ? 'bg-[#E11D48] text-white'
                            : 'bg-[#FAF9F6] text-[#6B7280]'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>A</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* EXAM MARKS */
        <div className="space-y-4">
          <div className="card-soft p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold text-[#111827]"
              >
                {EXAM_TERMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {termLocked && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#EA580C]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Locked by Principal</span>
                </span>
              )}
              {!teacher.permissions?.canEditMarks && (
                <StatusBadge tone="neutral" label="Marks edit permission disabled" />
              )}
            </div>
            <button
              type="button"
              disabled={!canEditMarks || savingMarks || classStudents.length === 0}
              onClick={() => void handleSaveMarks()}
              className="h-11 px-5 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{savingMarks ? 'Saving…' : 'Save Marks'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {classStudents.map((stu) => {
              const d = marksDraft[stu.loginId] || {
                maths: 0,
                science: 0,
                english: 0,
                hindi: 0,
                socialStudies: 0,
                remarks: '',
              };
              const total = d.maths + d.science + d.english + d.hindi + d.socialStudies;
              return (
                <div key={stu.id} className="card-soft p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">{stu.fullName}</p>
                      <p className="text-xs text-[#6B7280] font-mono tabular-nums">Roll {stu.loginId}</p>
                    </div>
                    <span className="text-xs font-bold text-[#312E81] tabular-nums">
                      {total} / 500 ({((total / 500) * 100).toFixed(1)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {([
                      ['maths', 'Math'],
                      ['science', 'Sci'],
                      ['english', 'Eng'],
                      ['hindi', 'Hin'],
                      ['socialStudies', 'SST'],
                    ] as const).map(([field, label]) => (
                      <label key={field} className="space-y-1">
                        <span className="block text-[10px] font-bold text-[#6B7280] text-center">
                          {label}
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canEditMarks}
                          value={d[field]}
                          onChange={(e) =>
                            setMarksDraft((prev) => ({
                              ...prev,
                              [stu.loginId]: { ...d, [field]: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-full h-10 text-center rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                  <input
                    type="text"
                    disabled={!canEditMarks}
                    value={d.remarks}
                    onChange={(e) =>
                      setMarksDraft((prev) => ({
                        ...prev,
                        [stu.loginId]: { ...d, remarks: e.target.value },
                      }))
                    }
                    placeholder="Class teacher remarks (optional)"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs text-[#111827]"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
