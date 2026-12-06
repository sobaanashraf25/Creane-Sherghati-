import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ArrowLeft,
  Equal,
  Home,
  MessageSquare,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  subscribeAcademicSettings,
  subscribeAttendance,
  subscribeClassRoutines,
  subscribeExamMarks,
  subscribeFees,
  subscribeHolidays,
  subscribeHomework,
  subscribeIntegrationSettings,
  subscribeLeaves,
  subscribeNotices,
  subscribeQueries,
  subscribeUsers,
} from '../../lib/firestoreService';
import { isNoticeExpired } from '../../lib/pdfAndWhatsApp';
import { SCHOOL_LOGO_SRC } from '../../lib/schoolBrand';
import {
  FOOTER_CREDIT,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type AcademicSettings,
  type AttendanceRecord,
  type ClassRoutine,
  type ExamMark,
  type FeeRecord,
  type Holiday,
  type Homework,
  type IntegrationSettings,
  type LeaveRequest,
  type Notice,
  type ParentQuery,
  type UserAccount,
} from '../../types/school';
import {
  StudentDrawerMenu,
  type StudentViewKey,
} from './StudentDrawerMenu';
import { StudentHomeTab } from './StudentHomeTab';
import { StudentMessagesTab } from './StudentMessagesTab';
import {
  ComposeMessageSheet,
  HomeworkDetailSheet,
  LeaveRequestSheet,
  ManageAccountsSheet,
  NoticeDetailSheet,
  UpiPaymentSheet,
} from './StudentModals';
import { StudentCalendarView } from './StudentCalendarView';
import { StudentProfileTab } from './StudentProfileTab';
import { StudentReportCardView } from './StudentReportCardView';
import {
  StudentAnnouncementsView,
  StudentAssignmentsView,
  StudentAttendanceView,
  StudentFeeView,
  StudentIdCardView,
  StudentSyllabusView,
  StudentTeachersView,
  StudentTimetableView,
} from './StudentSubViews';

const VIEW_TITLES: Record<StudentViewKey, string> = {
  HOME: 'Home',
  MESSAGES: 'Messages',
  PROFILE: 'Profile',
  FEE: 'Fee Management',
  ANNOUNCEMENTS: 'Announcements',
  QUESTIONNAIRE: 'Questionnaire',
  TEACHERS: 'Know Your Teacher',
  ATTENDANCE: 'Attendance & Leave',
  ASSIGNMENTS: 'Assignments',
  SYLLABUS: 'Syllabus',
  TIMETABLE: 'Timetable',
  CALENDAR: 'Academic Calendar',
  ID_CARD: 'Digital ID Card',
  REPORT_CARD: 'Report Card',
};

function normId(val?: string): string {
  return (val || '').trim().toUpperCase();
}

export function StudentPortal({
  initialStudent,
  initialSiblings: _initialSiblings,
  onSignOut,
  onNotify,
}: {
  initialStudent: UserAccount;
  initialSiblings: UserAccount[];
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  // Strictly start ONLY with the authenticated student (fixes false sibling switching leak!)
  const [verifiedAccounts, setVerifiedAccounts] = useState<UserAccount[]>([initialStudent]);
  const [activeStudent, setActiveStudent] = useState<UserAccount>(initialStudent);
  const [activeView, setActiveView] = useState<StudentViewKey>('HOME');
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Live Firestore Subscriptions
  const [notices, setNotices] = useState<Notice[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [examMarks, setExamMarks] = useState<ExamMark[]>([]);
  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [queries, setQueries] = useState<ParentQuery[]>([]);
  const [routines, setRoutines] = useState<ClassRoutine[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [teachers, setTeachers] = useState<UserAccount[]>([]);
  const [academics, setAcademics] = useState<AcademicSettings>({});
  const [integrations, setIntegrations] = useState<IntegrationSettings>({});

  // Sheets State
  const [payingFee, setPayingFee] = useState<FeeRecord | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [manageAccountsOpen, setManageAccountsOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTeacherId, setComposeTeacherId] = useState<string | undefined>(undefined);
  const [viewingNotice, setViewingNotice] = useState<Notice | null>(null);
  const [viewingHomework, setViewingHomework] = useState<Homework | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeNotices(setNotices),
      subscribeHomework(setHomework),
      subscribeAttendance(setAttendance),
      subscribeExamMarks(setExamMarks),
      subscribeFees(setFees),
      subscribeLeaves(setLeaves),
      subscribeQueries(setQueries),
      subscribeClassRoutines(setRoutines),
      subscribeHolidays(setHolidays),
      subscribeUsers('TEACHER', setTeachers),
      subscribeAcademicSettings(setAcademics),
      subscribeIntegrationSettings(setIntegrations),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  // Native Android hardware Back button: close active sheet/drawer or return to Home tab
  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (viewingNotice) {
        e.preventDefault();
        setViewingNotice(null);
      } else if (viewingHomework) {
        e.preventDefault();
        setViewingHomework(null);
      } else if (payingFee) {
        e.preventDefault();
        setPayingFee(null);
      } else if (leaveOpen) {
        e.preventDefault();
        setLeaveOpen(false);
      } else if (composeOpen) {
        e.preventDefault();
        setComposeOpen(false);
        setComposeTeacherId(undefined);
      } else if (manageAccountsOpen) {
        e.preventDefault();
        setManageAccountsOpen(false);
      } else if (drawerOpen) {
        e.preventDefault();
        setDrawerOpen(false);
      } else if (activeView !== 'HOME') {
        e.preventDefault();
        setActiveView('HOME');
      }
    };
    window.addEventListener('creane:android-back', onNativeBack);
    return () => window.removeEventListener('creane:android-back', onNativeBack);
  }, [
    viewingNotice,
    viewingHomework,
    payingFee,
    leaveOpen,
    composeOpen,
    manageAccountsOpen,
    drawerOpen,
    activeView,
  ]);

  // Live-sync active student record (so newly uploaded ID Card photos appear immediately)
  useEffect(() => {
    if (!activeStudent.id) return;
    const unsub = onSnapshot(
      doc(db, 'users', activeStudent.id),
      (snap) => {
        if (!snap.exists()) return;
        const fresh = { id: snap.id, ...(snap.data() as Omit<UserAccount, 'id'>) };
        setActiveStudent((prev) =>
          prev.id === fresh.id &&
          prev.updatedAt === fresh.updatedAt &&
          prev.photoUrl === fresh.photoUrl &&
          prev.fullName === fresh.fullName &&
          prev.classSection === fresh.classSection
            ? prev
            : fresh
        );
        setVerifiedAccounts((prev) =>
          prev.map((acc) => (acc.id === fresh.id ? fresh : acc))
        );
      },
      () => {
        // Ignore transient offline snapshot errors
      }
    );
    return () => unsub();
  }, [activeStudent.id]);

  const studentClass = (activeStudent.classSection || '').trim();
  const studentRollNorm = normId(activeStudent.loginId);

  // Per-student persistent read-notice tracking (clears red dots & unread count when opened)
  const readStorageKey = `creane_read_notices_${studentRollNorm}`;
  const [readNoticeIds, setReadNoticeIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(readStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(readStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      setReadNoticeIds(
        Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      );
    } catch {
      setReadNoticeIds([]);
    }
  }, [readStorageKey]);

  const handleOpenNotice = (notice: Notice) => {
    setViewingNotice(notice);
    setReadNoticeIds((prev) => {
      if (prev.includes(notice.id)) return prev;
      const next = [...prev, notice.id];
      try {
        localStorage.setItem(readStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  // Per-student persistent read-query tracking (only Teacher/Principal replies trigger unread count)
  const readQueriesStorageKey = `creane_read_queries_${studentRollNorm}`;
  const [readQueryMap, setReadQueryMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(readQueriesStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : {};
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(readQueriesStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : {};
      setReadQueryMap(
        parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
      );
    } catch {
      setReadQueryMap({});
    }
  }, [readQueriesStorageKey]);

  const handleMarkQueryRead = (q: ParentQuery) => {
    const count = q.messages.length;
    setReadQueryMap((prev) => {
      if ((prev[q.id] || 0) >= count) return prev;
      const next = { ...prev, [q.id]: count };
      try {
        localStorage.setItem(readQueriesStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  // Per-student persistent homework completion tracker
  const doneHwStorageKey = `creane_done_homework_${studentRollNorm}`;
  const [completedHomeworkIds, setCompletedHomeworkIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(doneHwStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(doneHwStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      setCompletedHomeworkIds(
        Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      );
    } catch {
      setCompletedHomeworkIds([]);
    }
  }, [doneHwStorageKey]);

  const handleToggleHomeworkDone = (hwId: string) => {
    setCompletedHomeworkIds((prev) => {
      const exists = prev.includes(hwId);
      const next = exists ? prev.filter((id) => id !== hwId) : [...prev, hwId];
      try {
        localStorage.setItem(doneHwStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      onNotify(
        exists ? 'info' : 'success',
        exists ? 'Marked homework as pending.' : 'Homework marked as completed!'
      );
      return next;
    });
  };

  const myNotices = useMemo(
    () =>
      notices.filter(
        (n) =>
          n.targetClass === 'ALL' ||
          normId(n.targetClass) === normId(studentClass)
      ),
    [notices, studentClass]
  );

  const myHomework = useMemo(
    () => homework.filter((h) => normId(h.classSection) === normId(studentClass)),
    [homework, studentClass]
  );

  const myAttendance = useMemo(
    () => attendance.filter((a) => normId(a.rollNo) === studentRollNorm),
    [attendance, studentRollNorm]
  );

  const myMarks = useMemo(
    () => examMarks.filter((m) => normId(m.rollNo) === studentRollNorm),
    [examMarks, studentRollNorm]
  );

  const myFees = useMemo(
    () => fees.filter((f) => normId(f.rollNo) === studentRollNorm),
    [fees, studentRollNorm]
  );

  const myLeaves = useMemo(
    () => leaves.filter((l) => normId(l.rollNo) === studentRollNorm),
    [leaves, studentRollNorm]
  );

  const myQueries = useMemo(
    () => queries.filter((q) => normId(q.rollNo) === studentRollNorm),
    [queries, studentRollNorm]
  );

  const myRoutine = useMemo(
    () => routines.find((r) => normId(r.classSection) === normId(studentClass)),
    [routines, studentClass]
  );

  const classTeacher = useMemo(() => {
    if (myRoutine?.classTeacherId) {
      const exact = teachers.find((t) => normId(t.loginId) === normId(myRoutine.classTeacherId));
      if (exact) return exact;
    }
    return teachers.find(
      (t) =>
        t.active &&
        t.assignedClasses?.some((c) => normId(c) === normId(studentClass))
    );
  }, [teachers, myRoutine, studentClass]);

  const unreadNoticeCount = useMemo(
    () =>
      myNotices.filter((n) => !isNoticeExpired(n) && !readNoticeIds.includes(n.id)).length,
    [myNotices, readNoticeIds]
  );

  // Only count a query as unread when a Teacher/Principal sent the latest reply and student hasn't opened it yet
  const unreadQueryCount = useMemo(
    () =>
      myQueries.filter((q) => {
        const last = q.messages[q.messages.length - 1];
        if (!last || last.senderRole === 'PARENT') return false;
        return (readQueryMap[q.id] || 0) < q.messages.length;
      }).length,
    [myQueries, readQueryMap]
  );

  const unreadBadgeCount = unreadQueryCount + unreadNoticeCount;
  const pendingFeeCount = myFees.filter((f) => f.status === 'PENDING').length;

  const viewingNoticeAuthorPhoto = useMemo(() => {
    if (!viewingNotice) return undefined;
    const byId = teachers.find(
      (t) => t.photoUrl && normId(t.loginId) === normId(viewingNotice.authorId)
    );
    if (byId?.photoUrl) return byId.photoUrl;
    const byName = teachers.find(
      (t) =>
        t.photoUrl &&
        t.fullName.trim().toLowerCase() === viewingNotice.authorName.trim().toLowerCase()
    );
    return byName?.photoUrl;
  }, [viewingNotice, teachers]);

  const viewingHomeworkTeacherPhoto = useMemo(() => {
    if (!viewingHomework) return undefined;
    const byId = teachers.find(
      (t) => t.photoUrl && normId(t.loginId) === normId(viewingHomework.teacherId)
    );
    if (byId?.photoUrl) return byId.photoUrl;
    const byName = teachers.find(
      (t) =>
        t.photoUrl &&
        t.fullName.trim().toLowerCase() === viewingHomework.teacherName.trim().toLowerCase()
    );
    return byName?.photoUrl;
  }, [viewingHomework, teachers]);

  const shortTag = useMemo(() => {
    const first = activeStudent.fullName.trim().split(/\s+/)[0] || 'ME';
    return first.slice(0, 6).toUpperCase();
  }, [activeStudent.fullName]);

  const initials = activeStudent.fullName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const openCompose = (teacherId?: string) => {
    setComposeTeacherId(teacherId);
    setComposeOpen(true);
  };

  const handleSelectView = (view: StudentViewKey) => {
    if (view === 'QUESTIONNAIRE') {
      setActiveView('MESSAGES');
    } else {
      setActiveView(view);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isPrimaryTab =
    activeView === 'HOME' || activeView === 'MESSAGES' || activeView === 'PROFILE';

  return (
    <div className="min-h-screen bg-[#F5F6F8] flex flex-col safe-top">
      {/* Desktop Top Navigation Bar (Expansive on Desktop, Hidden on Mobile) */}
      <header className="hidden lg:block sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-black/[0.06] no-print">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open Menu"
              className="w-10 h-10 rounded-xl bg-[#ECF7ED] text-[#52A656] hover:bg-[#52A656] hover:text-white flex items-center justify-center transition-colors"
            >
              <Equal className="w-5 h-5" />
            </button>
            <img
              src={SCHOOL_LOGO_SRC}
              alt={SCHOOL_NAME}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-contain bg-white border border-black/[0.06] p-0.5 shrink-0"
            />
            <div>
              <p className="text-sm font-extrabold text-[#111827] leading-none">{SCHOOL_NAME}</p>
              <p className="text-[11px] font-medium text-[#6B7280] mt-0.5">
                Student Portal · Session {SCHOOL_SESSION}
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 bg-[#F5F6F8] p-1 rounded-full">
            {([
              { key: 'HOME', label: 'Home' },
              { key: 'CALENDAR', label: 'Calendar' },
              { key: 'REPORT_CARD', label: 'Report Card' },
              { key: 'FEE', label: 'Fees' },
              { key: 'ASSIGNMENTS', label: 'Assignments' },
              { key: 'MESSAGES', label: 'Messages' },
              { key: 'PROFILE', label: 'Profile' },
            ] as const).map((item) => {
              const active = activeView === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectView(item.key)}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#52A656] text-white shadow-xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setManageAccountsOpen(true)}
            className="flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full bg-[#F5F6F8] hover:bg-[#ECF7ED] transition-colors"
          >
            <span className="w-8 h-8 rounded-full bg-[#52A656] text-white font-extrabold text-xs flex items-center justify-center overflow-hidden">
              {activeStudent.photoUrl ? (
                <img
                  src={activeStudent.photoUrl}
                  alt={activeStudent.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </span>
            <span className="text-xs font-bold text-[#111827]">{shortTag}</span>
          </button>
        </div>
      </header>

      {/* Main Content Container with Silky App Transitions */}
      <main className="flex-1 w-full max-w-6xl mx-auto lg:px-6 lg:py-6 pb-28 lg:pb-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeView}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeView === 'HOME' && (
              <StudentHomeTab
                student={activeStudent}
                attendance={myAttendance}
                fees={myFees}
                homework={myHomework}
                notices={myNotices}
                readNoticeIds={readNoticeIds}
                unreadNoticeCount={unreadNoticeCount}
                unreadQueryCount={unreadQueryCount}
                teachers={teachers}
                examMarks={myMarks}
                queries={myQueries}
                holidays={holidays}
                routine={myRoutine}
                onNavigateView={handleSelectView}
                onOpenNotice={handleOpenNotice}
                onOpenHomework={setViewingHomework}
                onOpenManageAccounts={() => setManageAccountsOpen(true)}
                onOpenComposeMessage={() => openCompose()}
              />
            )}

            {activeView === 'MESSAGES' && (
              <StudentMessagesTab
                student={activeStudent}
                queries={myQueries}
                notices={myNotices}
                readNoticeIds={readNoticeIds}
                readQueryMap={readQueryMap}
                homework={myHomework}
                leaves={myLeaves}
                teachers={teachers}
                onOpenNotice={handleOpenNotice}
                onOpenHomework={setViewingHomework}
                onMarkQueryRead={handleMarkQueryRead}
                onComposeNew={openCompose}
                onNotify={onNotify}
              />
            )}

            {activeView === 'PROFILE' && (
              <StudentProfileTab
                student={activeStudent}
                accountCount={verifiedAccounts.length}
                attendance={myAttendance}
                leaves={myLeaves}
                examMarks={myMarks}
                classTeacherName={classTeacher?.fullName}
                onOpenManageAccounts={() => setManageAccountsOpen(true)}
                onNavigateView={handleSelectView}
                onSignOut={onSignOut}
              />
            )}

            {/* Sub-Views with Green Back Header */}
            {!isPrimaryTab && (
              <div className="space-y-4">
                <div className="bg-[#52A656] text-white px-4 sm:px-6 py-4 rounded-b-[24px] lg:rounded-3xl flex items-center justify-between gap-3 shadow-sm no-print">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleSelectView('HOME')}
                      aria-label="Back to Home"
                      className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <h1 className="text-base font-extrabold truncate">{VIEW_TITLES[activeView]}</h1>
                      <p className="text-[11px] text-white/85 truncate">
                        {activeStudent.fullName} · Class {studentClass || '—'} · Roll{' '}
                        {activeStudent.loginId}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open menu"
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 lg:hidden"
                  >
                    <Equal className="w-4 h-4" />
                  </button>
                </div>

                <div className="px-4 sm:px-6 lg:px-0">
                  {activeView === 'REPORT_CARD' && (
                    <StudentReportCardView
                      student={activeStudent}
                      examMarks={myMarks}
                      publishedTerms={academics.publishedTerms || []}
                      onNotify={onNotify}
                    />
                  )}

                  {activeView === 'FEE' && (
                    <StudentFeeView
                      fees={myFees}
                      upiVpa={integrations.upiVpa || 'creaneschool@sbi'}
                      onOpenPayFee={setPayingFee}
                      onNotify={onNotify}
                    />
                  )}

                  {activeView === 'ANNOUNCEMENTS' && (
                    <StudentAnnouncementsView
                      notices={myNotices}
                      readNoticeIds={readNoticeIds}
                      teachers={teachers}
                      onOpenNotice={handleOpenNotice}
                    />
                  )}

                  {activeView === 'ASSIGNMENTS' && (
                    <StudentAssignmentsView
                      homework={myHomework}
                      teachers={teachers}
                      classSection={studentClass}
                      completedHomeworkIds={completedHomeworkIds}
                      onToggleHomeworkDone={handleToggleHomeworkDone}
                      onOpenHomework={setViewingHomework}
                    />
                  )}

                  {activeView === 'ATTENDANCE' && (
                    <StudentAttendanceView
                      attendance={myAttendance}
                      leaves={myLeaves}
                      onApplyLeave={() => setLeaveOpen(true)}
                    />
                  )}

                  {activeView === 'TEACHERS' && (
                    <StudentTeachersView
                      teachers={teachers}
                      classSection={studentClass}
                      onMessageTeacher={(tid) => openCompose(tid)}
                    />
                  )}

                  {activeView === 'TIMETABLE' && (
                    <StudentTimetableView routine={myRoutine} classSection={studentClass} />
                  )}

                  {activeView === 'CALENDAR' && (
                    <StudentCalendarView
                      holidays={holidays}
                      attendance={myAttendance}
                      homework={myHomework}
                      leaves={myLeaves}
                      notices={myNotices}
                      classSection={studentClass}
                      completedHomeworkIds={completedHomeworkIds}
                      onOpenNotice={handleOpenNotice}
                      onOpenHomework={setViewingHomework}
                      onApplyLeave={() => setLeaveOpen(true)}
                    />
                  )}

                  {activeView === 'SYLLABUS' && (
                    <StudentSyllabusView classSection={studentClass} homework={myHomework} />
                  )}

                  {activeView === 'ID_CARD' && (
                    <StudentIdCardView student={activeStudent} onNotify={onNotify} />
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Plain-Text Footer Only (Zero Confidential/Admin Icons) */}
      <footer className="py-5 pb-28 lg:pb-6 text-center text-xs text-[#9CA3AF] font-medium no-print">
        {FOOTER_CREDIT}
      </footer>

      {/* Exact Floating White Pill Bottom Navigation Dock (Menu | Home | Message + badge | Avatar + Name) */}
      <nav
        aria-label="Primary student navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pb-3 safe-bottom pointer-events-none no-print"
      >
        <div className="ecare-pill-dock pointer-events-auto max-w-md mx-auto rounded-full px-3 py-2 grid grid-cols-4 items-center">
          {/* 1. Menu */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1 text-[#1F2937]"
          >
            <Equal className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Menu</span>
          </button>

          {/* 2. Home */}
          <button
            type="button"
            onClick={() => handleSelectView('HOME')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-colors ${
              activeView === 'HOME' ? 'text-[#52A656]' : 'text-[#1F2937]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Home</span>
          </button>

          {/* 3. Message with Red Unread Badge */}
          <button
            type="button"
            onClick={() => handleSelectView('MESSAGES')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-colors ${
              activeView === 'MESSAGES' ? 'text-[#52A656]' : 'text-[#1F2937]'
            }`}
          >
            <span className="relative">
              <MessageSquare className="w-5 h-5" />
              {unreadBadgeCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EF4444] text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                  {unreadBadgeCount > 99 ? '99+' : unreadBadgeCount}
                </span>
              )}
            </span>
            <span className="text-[11px] font-semibold">Message</span>
          </button>

          {/* 4. Student Avatar + Short Name */}
          <button
            type="button"
            onClick={() => handleSelectView('PROFILE')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-colors ${
              activeView === 'PROFILE' ? 'text-[#52A656]' : 'text-[#1F2937]'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full text-[10px] font-extrabold flex items-center justify-center border overflow-hidden ${
                activeView === 'PROFILE'
                  ? 'bg-[#52A656] text-white border-[#52A656]'
                  : 'bg-[#ECF7ED] text-[#52A656] border-[#52A656]/60'
              }`}
            >
              {activeStudent.photoUrl ? (
                <img
                  src={activeStudent.photoUrl}
                  alt={activeStudent.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </span>
            <span className="text-[11px] font-bold truncate max-w-[64px]">{shortTag}</span>
          </button>
        </div>
      </nav>

      {/* Categorized Slide-Out Drawer Menu */}
      <StudentDrawerMenu
        open={drawerOpen}
        student={activeStudent}
        accountCount={verifiedAccounts.length}
        unreadMessages={unreadBadgeCount}
        pendingFees={pendingFeeCount}
        activeView={activeView}
        onSelectView={handleSelectView}
        onOpenManageAccounts={() => setManageAccountsOpen(true)}
        onClose={() => setDrawerOpen(false)}
      />

      {/* Stable Top-Level Bottom Sheets */}
      <UpiPaymentSheet
        fee={payingFee}
        upiVpa={integrations.upiVpa || 'creaneschool@sbi'}
        onClose={() => setPayingFee(null)}
        onNotify={onNotify}
      />

      <LeaveRequestSheet
        open={leaveOpen}
        student={activeStudent}
        onClose={() => setLeaveOpen(false)}
        onNotify={onNotify}
      />

      <ManageAccountsSheet
        open={manageAccountsOpen}
        accounts={verifiedAccounts}
        activeId={activeStudent.id}
        onSelect={(child) => {
          setActiveStudent(child);
          onNotify('info', `Switched to ${child.fullName} (Class ${child.classSection || '—'}).`);
        }}
        onAddVerifiedAccount={(child) => {
          setVerifiedAccounts((prev) =>
            prev.some((a) => a.id === child.id) ? prev : [...prev, child]
          );
          setActiveStudent(child);
        }}
        onRemoveAccount={(id) => {
          setVerifiedAccounts((prev) => prev.filter((a) => a.id !== id));
          onNotify('info', 'Account removed from this device.');
        }}
        onClose={() => setManageAccountsOpen(false)}
        onNotify={onNotify}
      />

      <ComposeMessageSheet
        open={composeOpen}
        student={activeStudent}
        teachers={teachers.filter((t) => t.active)}
        preselectedTeacherId={composeTeacherId}
        onClose={() => {
          setComposeOpen(false);
          setComposeTeacherId(undefined);
        }}
        onNotify={onNotify}
      />

      <NoticeDetailSheet
        notice={viewingNotice}
        authorPhotoUrl={viewingNoticeAuthorPhoto}
        onClose={() => setViewingNotice(null)}
        onNotify={onNotify}
      />

      <HomeworkDetailSheet
        homework={viewingHomework}
        teacherPhotoUrl={viewingHomeworkTeacherPhoto}
        isCompleted={viewingHomework ? completedHomeworkIds.includes(viewingHomework.id) : false}
        onToggleComplete={handleToggleHomeworkDone}
        onClose={() => setViewingHomework(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
