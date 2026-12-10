import React, { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  IndianRupee,
  MessageCircle,
  Save,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  appendAuditLog,
  deleteHomework,
  patchUserAccount,
} from '../../lib/firestoreService';
import { getTodayIST } from '../../lib/pdfAndWhatsApp';
import {
  normalizeClassKey,
  TIMETABLE_DAYS,
  type Admission,
  type AttendanceRecord,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type FeeRecord,
  type Homework,
  type IntegrationSettings,
  type ParentQuery,
  type UserAccount,
} from '../../types/school';
import { ClassSheetsWorkspace } from '../ClassSheetsWorkspace';
import { StatusBadge } from '../SharedUI';
import { PrincipalTimetablePlanner } from './PrincipalTimetablePlanner';

export function PrincipalOverviewTab({
  principal,
  classSections,
  students,
  teachers,
  attendance,
  examMarks,
  fees,
  queries,
  admissions,
  homework,
  routines,
  classSheets,
  integrations,
  onNotify,
}: {
  principal: UserAccount;
  classSections: string[];
  students: UserAccount[];
  teachers: UserAccount[];
  attendance: AttendanceRecord[];
  examMarks: ExamMark[];
  fees: FeeRecord[];
  queries: ParentQuery[];
  admissions: Admission[];
  homework: Homework[];
  routines: ClassRoutine[];
  classSheets: ClassSheetConfig[];
  integrations: IntegrationSettings;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [subView, setSubView] = useState<'OVERVIEW' | 'TIMETABLE' | 'SHEETS'>('OVERVIEW');
  const [selectedTimetableClass, setSelectedTimetableClass] = useState<string>(
    classSections[0] || '1-A'
  );
  const today = getTodayIST();
  const activeStudents = students.filter((s) => s.active);
  const todayAtt = attendance.filter((a) => a.date === today);
  const todayPresent = todayAtt.filter((a) => a.status === 'PRESENT').length;
  const todayPct = todayAtt.length > 0 ? Math.round((todayPresent / todayAtt.length) * 100) : 0;
  const pendingFeesTotal = fees
    .filter((f) => f.status === 'PENDING')
    .reduce((sum, f) => sum + Number(f.amount || 0), 0);
  const openQueries = queries.filter((q) => q.status !== 'RESOLVED').length;
  const pendingAdmissions = admissions.filter((a) => a.status === 'PENDING').length;

  // Teacher class reassignment
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [savingTeacher, setSavingTeacher] = useState(false);

  const scheduledClassesCount = classSections.filter((cls) =>
    routines.some(
      (r) =>
        normalizeClassKey(r.classSection) === normalizeClassKey(cls) &&
        ((r.periods?.length || 0) > 0 ||
          Boolean(
            r.weeklySchedule &&
              TIMETABLE_DAYS.some((d) => (r.weeklySchedule?.[d]?.length || 0) > 0)
          ))
    )
  ).length;

  const openEditTeacher = (t: UserAccount) => {
    setEditingTeacherId(t.id);
    setSelectedClasses(t.assignedClasses || []);
  };

  const toggleClass = (cls: string) => {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  };

  const handleSaveTeacherClasses = async (t: UserAccount) => {
    setSavingTeacher(true);
    try {
      await patchUserAccount(t.id, { assignedClasses: selectedClasses });
      await appendAuditLog({
        action: 'PRINCIPAL_REASSIGN_TEACHER',
        actorId: principal.loginId,
        actorRole: 'PRINCIPAL',
        targetType: 'user',
        targetId: t.id,
        summary: `Assigned ${t.fullName} to classes: ${selectedClasses.join(', ') || 'None'}`,
      });
      setEditingTeacherId(null);
      onNotify('success', `Updated assigned classes for ${t.fullName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update teacher.');
    } finally {
      setSavingTeacher(false);
    }
  };

  const kpis = [
    { label: 'Active Students', value: String(activeStudents.length), icon: Users, accent: 'text-[#312E81]' },
    {
      label: "Today's Attendance",
      value: todayAtt.length > 0 ? `${todayPct}%` : '—',
      icon: ClipboardCheck,
      accent: 'text-[#059669]',
    },
    {
      label: 'Pending Fees',
      value: `₹${pendingFeesTotal.toLocaleString('en-IN')}`,
      icon: IndianRupee,
      accent: 'text-[#EA580C]',
    },
    { label: 'Open Queries', value: String(openQueries), icon: MessageCircle, accent: 'text-[#4F46E5]' },
    { label: 'Admissions', value: String(pendingAdmissions), icon: UserPlus, accent: 'text-[#D97706]' },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-view Switcher: School Overview | Timetable Calendar | All Class Sheets */}
      <div className="inline-flex p-1 rounded-2xl bg-[#F3F2EE] gap-1 max-w-full overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setSubView('OVERVIEW')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
            subView === 'OVERVIEW' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#6B7280]'
          }`}
        >
          School Overview
        </button>
        <button
          type="button"
          onClick={() => setSubView('TIMETABLE')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
            subView === 'TIMETABLE' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#6B7280]'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>Timetable Calendar ({scheduledClassesCount}/{classSections.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView('SHEETS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
            subView === 'SHEETS' ? 'bg-white text-[#111827] shadow-2xs' : 'text-[#6B7280]'
          }`}
        >
          All Class Sheets ({classSections.length})
        </button>
      </div>

      {subView === 'TIMETABLE' ? (
        <PrincipalTimetablePlanner
          principal={principal}
          classSections={classSections}
          teachers={teachers}
          routines={routines}
          initialClass={selectedTimetableClass}
          onNotify={onNotify}
        />
      ) : subView === 'SHEETS' ? (
        <ClassSheetsWorkspace
          role="PRINCIPAL"
          actorId={principal.loginId}
          classSections={classSections}
          teachers={teachers}
          students={students}
          attendance={attendance}
          examMarks={examMarks}
          routines={routines}
          classSheets={classSheets}
          integrations={integrations}
          onNotify={onNotify}
        />
      ) : (
        <>
          {/* Live School-Wide Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {kpis.map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="card-soft p-4 sm:p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#6B7280]">{k.label}</span>
                    <Icon className={`w-4 h-4 ${k.accent}`} />
                  </div>
                  <p className={`text-2xl font-extrabold tabular-nums ${k.accent}`}>{k.value}</p>
                </div>
              );
            })}
          </div>

      {/* Teacher Supervision */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-base font-bold text-[#111827]">
            Teacher Supervision ({teachers.length})
          </h3>
          <span className="text-xs text-[#6B7280]">Assign or reassign classes</span>
        </div>

        {teachers.length === 0 ? (
          <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
            Teachers created by the Super Admin will appear here.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {teachers.map((t) => {
              const isEditing = editingTeacherId === t.id;
              return (
                <div key={t.id} className="card-soft p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">{t.fullName}</p>
                      <p className="text-xs text-[#6B7280] font-mono tabular-nums">
                        {t.loginId} · {t.subject || 'Faculty'}
                      </p>
                    </div>
                    <StatusBadge tone={t.active ? 'emerald' : 'rose'} label={t.active ? 'Active' : 'Inactive'} />
                  </div>

                  {!isEditing ? (
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                      <p className="text-xs text-[#4B5563]">
                        Classes:{' '}
                        <span className="font-semibold text-[#111827]">
                          {(t.assignedClasses || []).join(', ') || 'Unassigned'}
                        </span>
                      </p>
                      <button
                        type="button"
                        onClick={() => openEditTeacher(t)}
                        className="text-xs font-bold text-[#4F46E5] hover:text-[#312E81]"
                      >
                        Assign Classes
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        {classSections.map((cls) => {
                          const active = selectedClasses.includes(cls);
                          return (
                            <button
                              key={cls}
                              type="button"
                              onClick={() => toggleClass(cls)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                active ? 'bg-[#312E81] text-white' : 'bg-[#FAF9F6] text-[#4B5563]'
                              }`}
                            >
                              {cls}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingTeacher}
                          onClick={() => void handleSaveTeacherClasses(t)}
                          className="px-4 py-2 rounded-xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTeacherId(null)}
                          className="px-3 py-2 rounded-xl bg-[#FAF9F6] text-[#4B5563] text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Weekly Timetable Calendar Summary + Recent Teacher Homework Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="card-soft p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#4F46E5]" />
                <h3 className="text-base font-bold text-[#111827]">
                  Class Timetable Calendar
                </h3>
              </div>
              <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                {scheduledClassesCount} of {classSections.length} classes have weekly Mon–Sat schedules published
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubView('TIMETABLE')}
              className="px-3.5 py-2 rounded-xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold shrink-0 transition-colors"
            >
              Open Calendar →
            </button>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
            {classSections.map((cls) => {
              const hasSchedule = routines.some(
                (r) =>
                  normalizeClassKey(r.classSection) === normalizeClassKey(cls) &&
                  ((r.periods?.length || 0) > 0 ||
                    Boolean(
                      r.weeklySchedule &&
                        TIMETABLE_DAYS.some((d) => (r.weeklySchedule?.[d]?.length || 0) > 0)
                    ))
              );
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => {
                    setSelectedTimetableClass(cls);
                    setSubView('TIMETABLE');
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-bold text-center border transition-colors ${
                    hasSchedule
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                      : 'bg-[#FAF9F6] border-black/[0.06] text-[#6B7280] hover:border-[#312E81]/30'
                  }`}
                >
                  {cls}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-[#6B7280]">
            Use the visual Mon–Sat calendar planner to tap-assign periods, auto-generate conflict-free schedules for every class, or copy schedules between sections.
          </p>
        </section>

        {/* Teacher Homework Log with Moderation */}
        <section className="card-soft p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#4F46E5]" />
            <h3 className="text-base font-bold text-[#111827]">
              Teacher Homework Activity ({homework.length})
            </h3>
          </div>
          {homework.length === 0 ? (
            <p className="text-xs text-[#6B7280]">No homework posted by teachers yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {homework.slice(0, 15).map((hw) => (
                <div
                  key={hw.id}
                  className="p-3.5 rounded-2xl bg-[#FAF9F6] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#111827] truncate">
                      Class {hw.classSection} · {hw.subject} — {hw.title}
                    </p>
                    <p className="text-[11px] text-[#6B7280] mt-0.5">
                      By {hw.teacherName} · Due {hw.dueDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteHomework(hw.id);
                        onNotify('info', 'Homework post removed.');
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Unable to remove homework post.');
                      }
                    }}
                    aria-label="Delete teacher homework"
                    className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#E11D48] hover:bg-white shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
        </>
      )}
    </div>
  );
}
