import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  Bell,
  Calendar as CalendarIcon,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  CreditCard,
  HelpCircle,
  Megaphone,
  MessageSquare,
  Paperclip,
  Plus,
  SlidersHorizontal,
  UserCog,
  Wallet,
} from 'lucide-react';
import { getTodayIST, isNoticeExpired } from '../../lib/pdfAndWhatsApp';
import type {
  AttendanceRecord,
  ClassRoutine,
  ExamMark,
  FeeRecord,
  Holiday,
  Homework,
  Notice,
  ParentQuery,
  UserAccount,
} from '../../types/school';
import type { StudentViewKey } from './StudentDrawerMenu';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function StudentHomeTab({
  student,
  attendance,
  fees,
  homework,
  notices,
  readNoticeIds,
  unreadNoticeCount,
  unreadQueryCount,
  teachers,
  examMarks,
  queries,
  holidays,
  routine,
  onNavigateView,
  onOpenNotice,
  onOpenHomework,
  onOpenManageAccounts,
  onOpenComposeMessage,
}: {
  student: UserAccount;
  attendance: AttendanceRecord[];
  fees: FeeRecord[];
  homework: Homework[];
  notices: Notice[];
  readNoticeIds: string[];
  unreadNoticeCount: number;
  unreadQueryCount: number;
  teachers: UserAccount[];
  examMarks: ExamMark[];
  queries: ParentQuery[];
  holidays: Holiday[];
  routine?: ClassRoutine;
  onNavigateView: (view: StudentViewKey) => void;
  onOpenNotice: (notice: Notice) => void;
  onOpenHomework: (hw: Homework) => void;
  onOpenManageAccounts: () => void;
  onOpenComposeMessage: () => void;
}) {
  const [overviewOpen, setOverviewOpen] = useState(true);
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [questionnaireOpen, setQuestionnaireOpen] = useState(true);
  const [feedOpen, setFeedOpen] = useState(true);

  const todayIso = getTodayIST();
  const [calMonth, setCalMonth] = useState(() => {
    const [y, m] = todayIso.split('-').map(Number);
    return { year: y || 2026, month: (m || 1) - 1 };
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const activeNotices = useMemo(() => notices.filter((n) => !isNoticeExpired(n)), [notices]);

  const teacherPhotoMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of teachers) {
      if (t.photoUrl) {
        map.set(t.loginId.trim().toUpperCase(), t.photoUrl);
        map.set(t.fullName.trim().toLowerCase(), t.photoUrl);
      }
    }
    return map;
  }, [teachers]);

  const presentDays = attendance.filter((a) => a.status === 'PRESENT').length;
  const totalDays = attendance.length;
  const attendancePct = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 100;

  const pendingFees = fees.filter((f) => f.status === 'PENDING');
  const pendingTotal = pendingFees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);

  const latestMark = useMemo(() => {
    if (examMarks.length === 0) return null;
    return [...examMarks].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  }, [examMarks]);

  const latestPct = useMemo(() => {
    if (!latestMark) return null;
    const total =
      (Number(latestMark.maths) || 0) +
      (Number(latestMark.science) || 0) +
      (Number(latestMark.english) || 0) +
      (Number(latestMark.hindi) || 0) +
      (Number(latestMark.socialStudies) || 0);
    return Number(((total / 500) * 100).toFixed(1));
  }, [latestMark]);

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const a of attendance) map.set(a.date, a);
    return map;
  }, [attendance]);

  const holidayByDate = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const h of holidays) map.set(h.date, h);
    return map;
  }, [holidays]);

  // Calendar grid generation
  const calendarDays = useMemo(() => {
    const first = new Date(calMonth.year, calMonth.month, 1);
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0
    const cells: { iso: string; day: number }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ iso: `empty_${i}`, day: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(calMonth.month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ iso: `${calMonth.year}-${mm}-${dd}`, day: d });
    }
    return cells;
  }, [calMonth]);

  const monthLabel = new Date(calMonth.year, calMonth.month, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta: number) => {
    setCalMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const selectedDayAtt = attendanceByDate.get(selectedDate);
  const selectedDayHol = holidayByDate.get(selectedDate);
  const selectedDayHw = homework.filter((h) => h.dueDate === selectedDate);

  const initials = student.fullName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const overviewCards: {
    key: StudentViewKey;
    label: string;
    value: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBg: string;
    iconColor: string;
    hasRedDot?: boolean;
  }[] = [
    {
      key: 'MESSAGES',
      label: 'New Message',
      value: String(unreadQueryCount),
      sub:
        unreadQueryCount > 0
          ? unreadQueryCount === 1
            ? '1 unread reply'
            : `${unreadQueryCount} unread replies`
          : 'All caught up',
      icon: MessageSquare,
      iconBg: 'bg-[#EEF2FF]',
      iconColor: 'text-[#4F46E5]',
      hasRedDot: unreadQueryCount > 0,
    },
    {
      key: 'ANNOUNCEMENTS',
      label: 'New Notice',
      value: String(unreadNoticeCount),
      sub:
        unreadNoticeCount > 0
          ? unreadNoticeCount === 1
            ? '1 unread notice'
            : `${unreadNoticeCount} unread notices`
          : activeNotices.length > 0
          ? 'All read'
          : 'No notices',
      icon: Megaphone,
      iconBg: 'bg-[#FEF3C7]',
      iconColor: 'text-[#D97706]',
      hasRedDot: unreadNoticeCount > 0,
    },
    {
      key: 'ASSIGNMENTS',
      label: 'Assignment',
      value: String(homework.length),
      sub: homework.length > 0 ? `Class ${student.classSection || '—'}` : 'None pending',
      icon: ClipboardList,
      iconBg: 'bg-[#E0F2FE]',
      iconColor: 'text-[#0284C7]',
    },
    {
      key: 'ATTENDANCE',
      label: 'My Attendance',
      value: `${attendancePct}%`,
      sub: totalDays > 0 ? `${presentDays}/${totalDays} days` : 'Session 2026–27',
      icon: CalendarCheck,
      iconBg: 'bg-[#ECF7ED]',
      iconColor: 'text-[#52A656]',
    },
    {
      key: 'REPORT_CARD',
      label: 'Report Card',
      value: latestPct !== null ? `${latestPct}%` : 'View',
      sub: latestMark ? latestMark.term.replace(/\s*\(.*?\)/, '') : 'Check marks',
      icon: Award,
      iconBg: 'bg-[#F3E8FF]',
      iconColor: 'text-[#7C3AED]',
    },
    {
      key: 'FEE',
      label: 'Fee Dues',
      value: pendingTotal > 0 ? `₹${pendingTotal.toLocaleString('en-IN')}` : 'Paid',
      sub: pendingFees.length > 0 ? `${pendingFees.length} due` : 'All clear',
      icon: Wallet,
      iconBg: pendingTotal > 0 ? 'bg-[#FFE4E6]' : 'bg-[#ECFDF5]',
      iconColor: pendingTotal > 0 ? 'text-[#E11D48]' : 'text-[#059669]',
    },
    {
      key: 'TIMETABLE',
      label: 'Timetable',
      value: routine?.periods?.length ? `${routine.periods.length}` : 'View',
      sub: routine?.periods?.length ? 'Periods/day' : 'Class routine',
      icon: Clock,
      iconBg: 'bg-[#CCFBF1]',
      iconColor: 'text-[#0D9488]',
    },
    {
      key: 'ID_CARD',
      label: 'ID Card',
      value: student.loginId,
      sub: 'Digital Pass',
      icon: CreditCard,
      iconBg: 'bg-[#FCE7F3]',
      iconColor: 'text-[#DB2777]',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Signature Green Greeting Header */}
      <div className="bg-[#52A656] text-white px-4 sm:px-6 pt-5 pb-6 rounded-b-[28px] lg:rounded-3xl shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigateView('PROFILE')}
              className="w-11 h-11 rounded-full bg-white text-[#52A656] font-extrabold text-sm flex items-center justify-center border-2 border-white/85 shrink-0 shadow-xs overflow-hidden"
            >
              {student.photoUrl ? (
                <img
                  src={student.photoUrl}
                  alt={student.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                initials
              )}
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                Hi, {student.fullName.toUpperCase()}
              </h1>
              <p className="text-xs text-white/85 font-medium truncate">
                Class {student.classSection || '—'} · Roll {student.loginId} · Creane School
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateView('ANNOUNCEMENTS')}
              aria-label="Notifications"
              className="relative w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNoticeCount > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#EF4444] ring-2 ring-[#52A656]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('TIMETABLE')}
              aria-label="Timetable"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenManageAccounts}
              aria-label="Manage Accounts"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
            >
              <UserCog className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Body */}
      <div className="px-4 sm:px-6 lg:px-0 space-y-5">
        {/* 1. OVERVIEW SECTION */}
        <section className="space-y-3">
          <button
            type="button"
            onClick={() => setOverviewOpen((v) => !v)}
            className="w-full flex items-center justify-between px-1"
          >
            <h2 className="text-sm font-extrabold text-[#111827] tracking-tight">Overview</h2>
            <ChevronDown
              className={`w-4 h-4 text-[#6B7280] transition-transform ${
                overviewOpen ? '' : '-rotate-90'
              }`}
            />
          </button>

          {overviewOpen && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {overviewCards.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <motion.button
                    key={card.key}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.03, duration: 0.22 }}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onNavigateView(card.key)}
                    className="ecare-card p-3.5 text-left flex items-center gap-3 hover:border-[#52A656]/30 transition-colors relative"
                  >
                    <div
                      className={`relative w-11 h-11 rounded-2xl ${card.iconBg} ${card.iconColor} flex items-center justify-center shrink-0`}
                    >
                      <Icon className="w-5 h-5" />
                      {card.hasRedDot && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#EF4444] ring-2 ring-white" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-extrabold text-[#111827] tabular-nums leading-tight truncate">
                        {card.value}
                      </p>
                      <p className="text-xs font-bold text-[#374151] truncate mt-0.5">
                        {card.label}
                      </p>
                      <p className="text-[10px] text-[#6B7280] truncate">{card.sub}</p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop 2-col split for Calendar + Questionnaire/Feed */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* 2. CALENDAR SECTION */}
          <section className="lg:col-span-7 space-y-3">
            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              className="w-full flex items-center justify-between px-1"
            >
              <h2 className="text-sm font-extrabold text-[#111827] tracking-tight flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-[#52A656]" />
                <span>Calendar</span>
              </h2>
              <ChevronDown
                className={`w-4 h-4 text-[#6B7280] transition-transform ${
                  calendarOpen ? '' : '-rotate-90'
                }`}
              />
            </button>

            {calendarOpen && (
              <div className="ecare-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    aria-label="Previous month"
                    className="w-8 h-8 rounded-full bg-[#F5F6F8] hover:bg-[#E5E7EB] flex items-center justify-center text-[#374151]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <p className="text-sm font-extrabold text-[#111827]">{monthLabel}</p>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label="Next month"
                    className="w-8 h-8 rounded-full bg-[#F5F6F8] hover:bg-[#E5E7EB] flex items-center justify-center text-[#374151]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAYS.map((wd) => (
                    <span key={wd} className="text-[11px] font-bold text-[#9CA3AF] py-1">
                      {wd}
                    </span>
                  ))}
                  {calendarDays.map((cell) => {
                    if (cell.day === 0) {
                      return <div key={cell.iso} className="h-10" />;
                    }
                    const isToday = cell.iso === todayIso;
                    const isSelected = cell.iso === selectedDate;
                    const att = attendanceByDate.get(cell.iso);
                    const hol = holidayByDate.get(cell.iso);

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => setSelectedDate(cell.iso)}
                        className={`h-10 rounded-xl flex flex-col items-center justify-center relative text-xs font-bold tabular-nums transition-colors ${
                          isToday
                            ? 'bg-[#52A656] text-white shadow-xs'
                            : isSelected
                            ? 'bg-[#ECF7ED] text-[#3D8B41] ring-1 ring-[#52A656]'
                            : 'text-[#1F2937] hover:bg-[#F5F6F8]'
                        }`}
                      >
                        <span>{cell.day}</span>
                        <span className="flex items-center gap-0.5 mt-0.5 h-1.5">
                          {att?.status === 'PRESENT' && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isToday ? 'bg-white' : 'bg-[#52A656]'
                              }`}
                            />
                          )}
                          {(att?.status === 'ABSENT' || hol) && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isToday ? 'bg-[#FEE2E2]' : 'bg-[#EF4444]'
                              }`}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Legend + Selected Date Details */}
                <div className="pt-3 border-t border-black/[0.05] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-3 text-[#6B7280] font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#52A656]" />
                      Present
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                      Absent / Holiday
                    </span>
                  </div>
                  <span className="font-bold text-[#111827] tabular-nums">{selectedDate}</span>
                </div>

                <div className="p-3 rounded-xl bg-[#F5F6F8] text-xs text-[#374151] space-y-1">
                  {selectedDayHol ? (
                    <p className="font-bold text-[#E11D48]">
                      Holiday: {selectedDayHol.title} ({selectedDayHol.category})
                    </p>
                  ) : selectedDayAtt ? (
                    <p
                      className={`font-bold ${
                        selectedDayAtt.status === 'PRESENT' ? 'text-[#3D8B41]' : 'text-[#E11D48]'
                      }`}
                    >
                      Attendance: {selectedDayAtt.status}
                    </p>
                  ) : (
                    <p className="text-[#6B7280]">No attendance or holiday recorded on {selectedDate}.</p>
                  )}
                  {selectedDayHw.length > 0 && (
                    <p className="text-[#4F46E5] font-semibold">
                      Due Homework: {selectedDayHw.map((h) => h.subject).join(', ')}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 3. QUESTIONNAIRE + 4. FEED */}
          <div className="lg:col-span-5 space-y-5">
            {/* QUESTIONNAIRE */}
            <section className="space-y-3">
              <button
                type="button"
                onClick={() => setQuestionnaireOpen((v) => !v)}
                className="w-full flex items-center justify-between px-1"
              >
                <h2 className="text-sm font-extrabold text-[#111827] tracking-tight flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#52A656]" />
                  <span>Questionnaire</span>
                </h2>
                <ChevronDown
                  className={`w-4 h-4 text-[#6B7280] transition-transform ${
                    questionnaireOpen ? '' : '-rotate-90'
                  }`}
                />
              </button>

              {questionnaireOpen && (
                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={onOpenComposeMessage}
                    className="ecare-card p-4 min-w-[170px] shrink-0 flex flex-col items-start justify-between gap-3 border-dashed border-[#52A656]/40 bg-[#ECF7ED]/60 text-left"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#52A656] text-white flex items-center justify-center">
                      <Plus className="w-5 h-5" />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-[#111827]">Ask a Teacher</p>
                      <p className="text-[11px] text-[#3D8B41] mt-0.5">Start a new query</p>
                    </div>
                  </button>

                  {queries.slice(0, 5).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onNavigateView('MESSAGES')}
                      className="ecare-card p-4 min-w-[220px] max-w-[240px] shrink-0 text-left space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            q.status === 'RESOLVED'
                              ? 'bg-[#ECF7ED] text-[#3D8B41]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                          }`}
                        >
                          {q.status}
                        </span>
                        <span className="text-[10px] text-[#9CA3AF] tabular-nums">
                          {q.messages.length} msgs
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#111827] line-clamp-1">{q.subject}</p>
                      <p className="text-[11px] text-[#6B7280] line-clamp-2">
                        {q.messages[q.messages.length - 1]?.text || 'Tap to view thread'}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* FEED */}
            <section className="space-y-3">
              <button
                type="button"
                onClick={() => setFeedOpen((v) => !v)}
                className="w-full flex items-center justify-between px-1"
              >
                <h2 className="text-sm font-extrabold text-[#111827] tracking-tight">Feed</h2>
                <ChevronDown
                  className={`w-4 h-4 text-[#6B7280] transition-transform ${
                    feedOpen ? '' : '-rotate-90'
                  }`}
                />
              </button>

              {feedOpen && (
                <div className="space-y-2.5">
                  {activeNotices.length === 0 && homework.length === 0 ? (
                    <div className="ecare-card p-6 text-center text-xs text-[#6B7280]">
                      School notices and homework updates will appear in your live feed.
                    </div>
                  ) : (
                    <>
                      {activeNotices.slice(0, 3).map((n) => {
                        const isUnread = !readNoticeIds.includes(n.id);
                        const authorPhoto =
                          teacherPhotoMap.get((n.authorId || '').trim().toUpperCase()) ||
                          teacherPhotoMap.get((n.authorName || '').trim().toLowerCase());
                        return (
                          <motion.button
                            key={n.id}
                            type="button"
                            whileTap={{ scale: 0.985 }}
                            onClick={() => onOpenNotice(n)}
                            className="ecare-card p-4 w-full text-left flex items-start gap-3 hover:border-[#52A656]/30 transition-colors"
                          >
                            <div className="relative w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0 overflow-hidden">
                              {authorPhoto ? (
                                <img
                                  src={authorPhoto}
                                  alt={n.authorName}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Megaphone className="w-4 h-4" />
                              )}
                              {isUnread && (
                                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#EF4444] ring-2 ring-white" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="text-xs font-bold text-[#111827] truncate">
                                    {n.title}
                                  </p>
                                  {isUnread && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[9px] font-extrabold shrink-0">
                                      NEW
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-[#9CA3AF] shrink-0">
                                  {new Date(n.createdAt).toLocaleDateString('en-IN', {
                                    day: 'numeric',
                                    month: 'short',
                                  })}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#6B7280] line-clamp-2 mt-0.5">
                                {n.body}
                              </p>
                              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] font-semibold text-[#9CA3AF]">
                                  {n.authorName} · {n.authorRole === 'TEACHER' ? 'Teacher' : n.authorRole}
                                </span>
                                {n.attachmentUrl && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[10px] font-bold">
                                    <Paperclip className="w-3 h-3" />
                                    <span className="truncate max-w-[140px]">
                                      {n.attachmentName || 'Attachment'}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </motion.button>
                        );
                      })}

                      {homework.slice(0, 2).map((hw) => (
                        <motion.button
                          key={hw.id}
                          type="button"
                          whileTap={{ scale: 0.985 }}
                          onClick={() => onOpenHomework(hw)}
                          className="ecare-card p-4 w-full text-left flex items-start gap-3 hover:border-[#52A656]/30 transition-colors"
                        >
                          <div className="w-10 h-10 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0">
                            <ClipboardList className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-[#111827] truncate">
                                {hw.subject}: {hw.title}
                              </p>
                              <span className="text-[10px] text-[#0284C7] font-semibold shrink-0 tabular-nums">
                                Due {hw.dueDate}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#6B7280] line-clamp-1 mt-0.5">
                              {hw.description}
                            </p>
                            {hw.attachmentUrl && (
                              <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[10px] font-bold">
                                <Paperclip className="w-3 h-3" />
                                <span className="truncate max-w-[140px]">
                                  {hw.attachmentName || 'Attachment'}
                                </span>
                              </span>
                            )}
                          </div>
                        </motion.button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
