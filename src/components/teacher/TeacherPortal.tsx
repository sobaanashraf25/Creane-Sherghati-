import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  BookOpen,
  ClipboardCheck,
  Lock,
  PenSquare,
  UserCircle2,
} from 'lucide-react';
import {
  db,
  getSheetsAccessToken,
  signInWithGoogleForApp,
  subscribeSheetsToken,
} from '../../lib/firebase';
import {
  recordClassSheetSync,
  subscribeAcademicSettings,
  subscribeAttendance,
  subscribeClassRoutines,
  subscribeClassSheets,
  subscribeExamMarks,
  subscribeHomework,
  subscribeIntegrationSettings,
  subscribeLeaves,
  subscribeNotices,
  subscribeQueries,
  subscribeUsers,
} from '../../lib/firestoreService';
import {
  resolveClassSheetTarget,
  syncAttendanceRowsToSheet,
  syncExamMarksRowsToSheet,
} from '../../lib/googleSheets';
import {
  normalizeClassKey,
  type AcademicSettings,
  type AttendanceRecord,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type Homework,
  type IntegrationSettings,
  type LeaveRequest,
  type Notice,
  type ParentQuery,
  type UserAccount,
} from '../../types/school';
import {
  ConfirmActionModal,
  DesktopTopPillNav,
  MobileBottomDock,
  SchoolFooter,
  type NavTabItem,
} from '../SharedUI';
import { TeacherAttendanceTab } from './TeacherAttendanceTab';
import { TeacherMyClassTab } from './TeacherMyClassTab';
import { TeacherPostTab } from './TeacherPostTab';
import { TeacherProfileTab } from './TeacherProfileTab';

type TeacherTab = 'MY_CLASS' | 'ATTENDANCE' | 'POST' | 'PROFILE';

export function TeacherPortal({
  teacher,
  onSignOut,
  onNotify,
}: {
  teacher: UserAccount;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [liveTeacher, setLiveTeacher] = useState<UserAccount>(teacher);
  const [tab, setTab] = useState<TeacherTab>('MY_CLASS');
  const [students, setStudents] = useState<UserAccount[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [examMarks, setExamMarks] = useState<ExamMark[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [queries, setQueries] = useState<ParentQuery[]>([]);
  const [routines, setRoutines] = useState<ClassRoutine[]>([]);
  const [classSheets, setClassSheets] = useState<ClassSheetConfig[]>([]);
  const [academics, setAcademics] = useState<AcademicSettings>({});
  const [integrations, setIntegrations] = useState<IntegrationSettings>({});

  // In-memory Google Sheets token (never persisted to storage)
  const [sheetsToken, setSheetsToken] = useState(() => getSheetsAccessToken() || '');
  const [pendingSync, setPendingSync] = useState<{
    kind: 'ATTENDANCE' | 'MARKS';
    classSection: string;
    records: AttendanceRecord[] | ExamMark[];
  } | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    setLiveTeacher(teacher);
  }, [teacher]);

  useEffect(() => {
    return subscribeSheetsToken((tok) => setSheetsToken(tok || ''));
  }, []);

  useEffect(() => {
    if (!teacher.id) return;
    return onSnapshot(
      doc(db, 'users', teacher.id),
      (snap) => {
        if (!snap.exists()) return;
        const fresh = { id: snap.id, ...(snap.data() as Omit<UserAccount, 'id'>) };
        setLiveTeacher(fresh);
      },
      () => {
        // Ignore transient offline snapshot errors
      }
    );
  }, [teacher.id]);

  useEffect(() => {
    const unsubs = [
      subscribeUsers('STUDENT', setStudents),
      subscribeAttendance(setAttendance),
      subscribeExamMarks(setExamMarks),
      subscribeHomework(setHomework),
      subscribeNotices(setNotices),
      subscribeLeaves(setLeaves),
      subscribeQueries(setQueries),
      subscribeClassRoutines(setRoutines),
      subscribeClassSheets(setClassSheets),
      subscribeAcademicSettings(setAcademics),
      subscribeIntegrationSettings(setIntegrations),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (pendingSync) {
        e.preventDefault();
        setPendingSync(null);
      } else if (tab !== 'MY_CLASS') {
        e.preventDefault();
        setTab('MY_CLASS');
      }
    };
    window.addEventListener('creane:android-back', onNativeBack);
    return () => window.removeEventListener('creane:android-back', onNativeBack);
  }, [pendingSync, tab]);

  // Strictly enforce assignedClasses only (never leak an unassigned class like 1-A!)
  const assignedClasses = useMemo(() => {
    const raw = (liveTeacher.assignedClasses || []).map((c) => c.trim()).filter(Boolean);
    return Array.from(new Set(raw));
  }, [liveTeacher.assignedClasses]);

  const [activeClass, setActiveClass] = useState<string>(assignedClasses[0] || '');
  useEffect(() => {
    if (assignedClasses.length === 0) {
      setActiveClass('');
    } else if (!assignedClasses.includes(activeClass)) {
      setActiveClass(assignedClasses[0]);
    }
  }, [assignedClasses, activeClass]);

  const activeClassSheetConfig = useMemo(
    () => classSheets.find((cs) => normalizeClassKey(cs.classSection) === normalizeClassKey(activeClass)),
    [classSheets, activeClass]
  );

  const activeClassTarget = useMemo(
    () => resolveClassSheetTarget(activeClass, activeClassSheetConfig, integrations.googleSheetId),
    [activeClass, activeClassSheetConfig, integrations.googleSheetId]
  );

  const pendingActionCount = useMemo(() => {
    if (!activeClass) return 0;
    const pLeaves = leaves.filter((l) => l.classSection === activeClass && l.status === 'PENDING').length;
    const pQueries = queries.filter((q) => q.classSection === activeClass && q.status !== 'RESOLVED').length;
    return pLeaves + pQueries;
  }, [leaves, queries, activeClass]);

  const navItems: NavTabItem<TeacherTab>[] = [
    { key: 'MY_CLASS', label: 'My Class', icon: BookOpen, badgeCount: pendingActionCount || undefined },
    { key: 'ATTENDANCE', label: 'Attendance & Sheet', icon: ClipboardCheck },
    { key: 'POST', label: 'Homework & Notice', icon: PenSquare },
    { key: 'PROFILE', label: 'Profile', icon: UserCircle2 },
  ];

  const handleConnectSheets = async () => {
    try {
      const existing = getSheetsAccessToken();
      if (existing) {
        setSheetsToken(existing);
        onNotify('success', 'Google Sheets connected for this session.');
        return;
      }
      const { accessToken } = await signInWithGoogleForApp();
      setSheetsToken(accessToken);
      onNotify('success', 'Google Sheets connected for this session.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Google Sheets sign-in cancelled.');
    }
  };

  const handleConfirmSheetSync = async () => {
    if (!pendingSync || !sheetsToken) return;
    const cfg = classSheets.find(
      (cs) => normalizeClassKey(cs.classSection) === normalizeClassKey(pendingSync.classSection)
    );
    const target = resolveClassSheetTarget(pendingSync.classSection, cfg, integrations.googleSheetId);
    if (!target.spreadsheetId) return;

    setSyncBusy(true);
    try {
      if (pendingSync.kind === 'ATTENDANCE') {
        const count = await syncAttendanceRowsToSheet(
          target.spreadsheetId,
          target.attendanceTab,
          pendingSync.records as AttendanceRecord[],
          sheetsToken,
          pendingSync.classSection
        );
        await recordClassSheetSync(pendingSync.classSection, teacher.loginId);
        onNotify(
          'success',
          `Synced ${count} attendance row(s) to isolated tab "${target.attendanceTab}" (Class ${pendingSync.classSection}).`
        );
      } else {
        const count = await syncExamMarksRowsToSheet(
          target.spreadsheetId,
          target.examMarksTab,
          pendingSync.records as ExamMark[],
          sheetsToken,
          pendingSync.classSection
        );
        await recordClassSheetSync(pendingSync.classSection, teacher.loginId);
        onNotify(
          'success',
          `Synced ${count} exam mark row(s) to isolated tab "${target.examMarksTab}" (Class ${pendingSync.classSection}).`
        );
      }
      setPendingSync(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Google Sheets sync failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  const pendingTarget = pendingSync
    ? resolveClassSheetTarget(
        pendingSync.classSection,
        classSheets.find(
          (cs) => normalizeClassKey(cs.classSection) === normalizeClassKey(pendingSync.classSection)
        ),
        integrations.googleSheetId
      )
    : null;

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top">
      <header className="sticky top-0 z-30 frosted-header">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#6B7280] leading-none">Teacher Portal</p>
            <h1 className="text-base sm:text-lg font-bold text-[#111827] truncate mt-1 leading-none">
              {teacher.fullName}
            </h1>
          </div>

          <DesktopTopPillNav
            items={navItems}
            activeKey={tab}
            onSelect={setTab}
            layoutId="teacher-desktop-nav"
          />

          <span className="px-3 py-1.5 rounded-full bg-white border border-black/[0.06] text-xs font-bold text-[#312E81] whitespace-nowrap shrink-0">
            {activeClass ? `Class ${activeClass}` : 'Unassigned'}
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Assigned Class Switcher Chips */}
        {tab !== 'PROFILE' && assignedClasses.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {assignedClasses.map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setActiveClass(cls)}
                className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  activeClass === cls
                    ? 'bg-[#312E81] text-white'
                    : 'bg-white text-[#4B5563] border border-black/[0.06]'
                }`}
              >
                Class {cls}
              </button>
            ))}
          </div>
        )}

        {tab !== 'PROFILE' && assignedClasses.length === 0 ? (
          <div className="card-soft p-10 text-center space-y-2.5 max-w-lg mx-auto">
            <Lock className="w-8 h-8 text-[#6B7280] mx-auto" />
            <h2 className="text-base font-bold text-[#111827]">No Class Section Assigned</h2>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              Your teacher account currently has no assigned classes. Ask the Principal or Super Admin to assign your class section so your dedicated class sheet and roster appear here.
            </p>
          </div>
        ) : (
          <>
            {tab === 'MY_CLASS' && (
              <TeacherMyClassTab
                teacher={liveTeacher}
                activeClass={activeClass}
                students={students}
                leaves={leaves}
                queries={queries}
                routines={routines}
                onNotify={onNotify}
              />
            )}

            {tab === 'ATTENDANCE' && (
              <TeacherAttendanceTab
                teacher={liveTeacher}
                activeClass={activeClass}
                assignedClasses={assignedClasses}
                students={students}
                attendance={attendance}
                examMarks={examMarks}
                classSheets={classSheets}
                academics={academics}
                integrations={integrations}
                hasClassSheetTarget={Boolean(activeClassTarget.spreadsheetId)}
                sheetsConnected={Boolean(sheetsToken)}
                onConnectSheets={() => void handleConnectSheets()}
                onRequestSheetSync={(kind, records) =>
                  setPendingSync({ kind, classSection: activeClass, records })
                }
                onNotify={onNotify}
              />
            )}

            {tab === 'POST' && (
              <TeacherPostTab
                teacher={liveTeacher}
                activeClass={activeClass}
                homework={homework}
                notices={notices}
                onNotify={onNotify}
              />
            )}
          </>
        )}

        {tab === 'PROFILE' && (
          <TeacherProfileTab
            teacher={liveTeacher}
            sheetsConnected={Boolean(sheetsToken)}
            hasSheetConfigured={Boolean(activeClassTarget.spreadsheetId)}
            onConnectSheets={() => void handleConnectSheets()}
            onSignOut={onSignOut}
          />
        )}
      </main>

      <SchoolFooter hasBottomDock />
      <MobileBottomDock items={navItems} activeKey={tab} onSelect={setTab} layoutId="teacher-mobile-dock" />

      <ConfirmActionModal
        open={Boolean(pendingSync)}
        title={`Sync Class ${pendingSync?.classSection || activeClass} Isolated Sheet?`}
        description={
          pendingSync?.kind === 'ATTENDANCE'
            ? `Write ${pendingSync.records.length} attendance rows strictly to "${pendingTarget?.attendanceTab || 'Class Attendance'}" for Class ${pendingSync.classSection} (zero overwrite of other classes).`
            : `Write ${pendingSync?.records.length || 0} exam mark rows strictly to "${pendingTarget?.examMarksTab || 'Class Marks'}" for Class ${pendingSync?.classSection || activeClass} (zero overwrite of other classes).`
        }
        confirmLabel="Sync Class Sheet"
        busy={syncBusy}
        onCancel={() => setPendingSync(null)}
        onConfirm={() => void handleConfirmSheetSync()}
      />
    </div>
  );
}
