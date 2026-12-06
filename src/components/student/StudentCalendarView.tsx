import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Calendar as CalendarIcon,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  GraduationCap,
  Megaphone,
  Paperclip,
  Plus,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { getTodayIST, isNoticeExpired } from '../../lib/pdfAndWhatsApp';
import type {
  AttendanceRecord,
  Holiday,
  Homework,
  LeaveRequest,
  Notice,
} from '../../types/school';

type CalendarFilter =
  | 'ALL'
  | 'HOLIDAY'
  | 'ACADEMIC'
  | 'ATTENDANCE'
  | 'HOMEWORK'
  | 'LEAVE'
  | 'NOTICE';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toYmd(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function isoTimestampToIstYmd(iso?: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return iso.trim();
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
}

function formatReadableDate(ymd: string): { full: string; weekday: number } {
  const parts = parseYmd(ymd);
  if (!parts) return { full: ymd, weekday: 0 };
  const localDate = new Date(parts.year, parts.month, parts.day);
  const weekday = localDate.getDay();
  const full = localDate.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return { full, weekday };
}

function isAcademicEventCategory(category: Holiday['category']): boolean {
  return category === 'Exam' || category === 'Event' || category === 'PTM';
}

interface DayEvents {
  holidays: Holiday[];
  academicEvents: Holiday[];
  attendance?: AttendanceRecord;
  homework: Homework[];
  leaves: LeaveRequest[];
  notices: Notice[];
}

export function StudentCalendarView({
  holidays,
  attendance,
  homework,
  leaves,
  notices,
  classSection,
  completedHomeworkIds = [],
  onOpenNotice,
  onOpenHomework,
  onApplyLeave,
}: {
  holidays: Holiday[];
  attendance: AttendanceRecord[];
  homework: Homework[];
  leaves: LeaveRequest[];
  notices: Notice[];
  classSection: string;
  completedHomeworkIds?: string[];
  onOpenNotice: (notice: Notice) => void;
  onOpenHomework: (hw: Homework) => void;
  onApplyLeave: () => void;
}) {
  const completedSet = useMemo(() => new Set(completedHomeworkIds), [completedHomeworkIds]);
  const todayStr = useMemo(() => getTodayIST(), []);
  const initialDate = useMemo(
    () => parseYmd(todayStr) || { year: 2026, month: 3, day: 1 },
    [todayStr]
  );

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [filter, setFilter] = useState<CalendarFilter>('ALL');

  const activeNotices = useMemo(
    () => notices.filter((n) => !isNoticeExpired(n)),
    [notices]
  );

  // Pre-index all day data by YYYY-MM-DD for O(1) rendering
  const dayMap = useMemo(() => {
    const map = new Map<string, DayEvents>();
    const ensure = (dateKey: string): DayEvents => {
      let entry = map.get(dateKey);
      if (!entry) {
        entry = {
          holidays: [],
          academicEvents: [],
          homework: [],
          leaves: [],
          notices: [],
        };
        map.set(dateKey, entry);
      }
      return entry;
    };

    for (const h of holidays) {
      if (!parseYmd(h.date)) continue;
      const bucket = ensure(h.date);
      if (isAcademicEventCategory(h.category)) {
        bucket.academicEvents.push(h);
      } else {
        bucket.holidays.push(h);
      }
    }

    for (const a of attendance) {
      if (!parseYmd(a.date)) continue;
      ensure(a.date).attendance = a;
    }

    for (const hw of homework) {
      if (!parseYmd(hw.dueDate)) continue;
      ensure(hw.dueDate).homework.push(hw);
    }

    for (const n of activeNotices) {
      const ymd = isoTimestampToIstYmd(n.createdAt);
      if (!ymd) continue;
      ensure(ymd).notices.push(n);
    }

    // Expand leave date ranges safely (cap 60 days per leave to guard against malformed ranges)
    for (const lv of leaves) {
      const start = parseYmd(lv.fromDate);
      const end = parseYmd(lv.toDate || lv.fromDate);
      if (!start || !end) continue;
      const cur = new Date(start.year, start.month, start.day);
      const endDate = new Date(end.year, end.month, end.day);
      let guard = 0;
      while (cur <= endDate && guard < 60) {
        const ymd = toYmd(cur.getFullYear(), cur.getMonth(), cur.getDate());
        ensure(ymd).leaves.push(lv);
        cur.setDate(cur.getDate() + 1);
        guard += 1;
      }
    }

    return map;
  }, [holidays, attendance, homework, leaves, activeNotices]);

  // Build 42-cell (or 35-cell) calendar grid for the current month
  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{
      ymd: string;
      day: number;
      inCurrentMonth: boolean;
      weekday: number;
    }> = [];

    // Leading days from previous month
    const prevMonthLastDay = new Date(viewYear, viewMonth, 0).getDate();
    const prevMonthDate = new Date(viewYear, viewMonth - 1, 1);
    for (let i = firstWeekday - 1; i >= 0; i -= 1) {
      const d = prevMonthLastDay - i;
      const weekday = cells.length % 7;
      cells.push({
        ymd: toYmd(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), d),
        day: d,
        inCurrentMonth: false,
        weekday,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d += 1) {
      const weekday = cells.length % 7;
      cells.push({
        ymd: toYmd(viewYear, viewMonth, d),
        day: d,
        inCurrentMonth: true,
        weekday,
      });
    }

    // Trailing days from next month to finish last week row cleanly
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const nextMonthDate = new Date(viewYear, viewMonth + 1, 1);
      for (let d = 1; d <= 7 - remainder; d += 1) {
        const weekday = cells.length % 7;
        cells.push({
          ymd: toYmd(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), d),
          day: d,
          inCurrentMonth: false,
          weekday,
        });
      }
    }

    return cells;
  }, [viewYear, viewMonth]);

  // Monthly summary metrics for currently visible month
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const monthSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let holidayCount = 0;
    let academicCount = 0;
    let homeworkCount = 0;

    for (const [dateKey, data] of dayMap.entries()) {
      if (!dateKey.startsWith(monthPrefix)) continue;
      if (data.attendance?.status === 'PRESENT') present += 1;
      if (data.attendance?.status === 'ABSENT') absent += 1;
      holidayCount += data.holidays.length;
      academicCount += data.academicEvents.length;
      homeworkCount += data.homework.length;
    }

    return {
      present,
      absent,
      events: holidayCount + academicCount,
      homework: homeworkCount,
    };
  }, [dayMap, monthPrefix]);

  const navigateMonth = (delta: 1 | -1) => {
    setSlideDir(delta);
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const jumpToToday = () => {
    const t = parseYmd(todayStr);
    if (!t) return;
    if (t.year > viewYear || (t.year === viewYear && t.month > viewMonth)) {
      setSlideDir(1);
    } else {
      setSlideDir(-1);
    }
    setViewYear(t.year);
    setViewMonth(t.month);
    setSelectedDate(todayStr);
  };

  const handleSelectCell = (cell: { ymd: string; inCurrentMonth: boolean }) => {
    setSelectedDate(cell.ymd);
    if (!cell.inCurrentMonth) {
      const p = parseYmd(cell.ymd);
      if (p) {
        setSlideDir(cell.ymd > `${monthPrefix}15` ? 1 : -1);
        setViewYear(p.year);
        setViewMonth(p.month);
      }
    }
  };

  const selectedDayData: DayEvents = dayMap.get(selectedDate) || {
    holidays: [],
    academicEvents: [],
    homework: [],
    leaves: [],
    notices: [],
  };

  const selectedReadable = useMemo(
    () => formatReadableDate(selectedDate),
    [selectedDate]
  );

  // Filter helper for both dot visibility and agenda items
  const matchesFilter = (type: Exclude<CalendarFilter, 'ALL'>) =>
    filter === 'ALL' || filter === type;

  // Upcoming timeline (sorted chronologically from today)
  const upcomingItems = useMemo(() => {
    type TimelineItem = {
      id: string;
      date: string;
      kind: 'HOLIDAY' | 'ACADEMIC' | 'HOMEWORK' | 'LEAVE';
      title: string;
      subtitle: string;
      homeworkRef?: Homework;
    };

    const items: TimelineItem[] = [];

    if (matchesFilter('HOLIDAY') || matchesFilter('ACADEMIC')) {
      for (const h of holidays) {
        if (h.date < todayStr) continue;
        const isAcad = isAcademicEventCategory(h.category);
        if (isAcad && !matchesFilter('ACADEMIC')) continue;
        if (!isAcad && !matchesFilter('HOLIDAY')) continue;
        items.push({
          id: `hol_${h.id}`,
          date: h.date,
          kind: isAcad ? 'ACADEMIC' : 'HOLIDAY',
          title: h.title,
          subtitle: h.category,
        });
      }
    }

    if (matchesFilter('HOMEWORK')) {
      for (const hw of homework) {
        if (hw.dueDate < todayStr) continue;
        items.push({
          id: `hw_${hw.id}`,
          date: hw.dueDate,
          kind: 'HOMEWORK',
          title: hw.title,
          subtitle: `${hw.subject} · Due by ${hw.dueDate}`,
          homeworkRef: hw,
        });
      }
    }

    if (matchesFilter('LEAVE')) {
      for (const lv of leaves) {
        if ((lv.toDate || lv.fromDate) < todayStr) continue;
        items.push({
          id: `lv_${lv.id}`,
          date: lv.fromDate,
          kind: 'LEAVE',
          title: `Leave (${lv.status})`,
          subtitle: `${lv.fromDate}${lv.toDate !== lv.fromDate ? ` → ${lv.toDate}` : ''} · ${lv.reason}`,
        });
      }
    }

    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 14);
  }, [holidays, homework, leaves, todayStr, filter]);

  const monthKey = `${viewYear}-${viewMonth}`;
  const isViewingCurrentMonth =
    viewYear === initialDate.year && viewMonth === initialDate.month;

  const selectedHasVisibleItems =
    (matchesFilter('HOLIDAY') && selectedDayData.holidays.length > 0) ||
    (matchesFilter('ACADEMIC') && selectedDayData.academicEvents.length > 0) ||
    (matchesFilter('ATTENDANCE') && Boolean(selectedDayData.attendance)) ||
    (matchesFilter('HOMEWORK') && selectedDayData.homework.length > 0) ||
    (matchesFilter('LEAVE') && selectedDayData.leaves.length > 0) ||
    (matchesFilter('NOTICE') && selectedDayData.notices.length > 0);

  return (
    <div className="space-y-4">
      {/* Month Summary Strip (Clean Unboxed Tabular Metrics) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="ecare-card px-5 py-4 grid grid-cols-4 divide-x divide-black/[0.06]"
      >
        <div className="pr-2 sm:pr-4">
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] truncate">
            Present
          </p>
          <p className="text-lg sm:text-xl font-extrabold text-[#52A656] tabular-nums mt-0.5">
            {monthSummary.present}
          </p>
        </div>
        <div className="px-2 sm:px-4">
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] truncate">
            Absent
          </p>
          <p className="text-lg sm:text-xl font-extrabold text-[#E11D48] tabular-nums mt-0.5">
            {monthSummary.absent}
          </p>
        </div>
        <div className="px-2 sm:px-4">
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] truncate">
            Events
          </p>
          <p className="text-lg sm:text-xl font-extrabold text-[#D97706] tabular-nums mt-0.5">
            {monthSummary.events}
          </p>
        </div>
        <div className="pl-2 sm:pl-4">
          <p className="text-[10px] sm:text-[11px] font-semibold text-[#6B7280] truncate">
            HW Due
          </p>
          <p className="text-lg sm:text-xl font-extrabold text-[#0284C7] tabular-nums mt-0.5">
            {monthSummary.homework}
          </p>
        </div>
      </motion.div>

      {/* Interactive Category Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {([
          { key: 'ALL', label: 'All Activity' },
          { key: 'HOLIDAY', label: 'Holidays' },
          { key: 'ACADEMIC', label: 'Exams & Events' },
          { key: 'ATTENDANCE', label: 'Attendance' },
          { key: 'HOMEWORK', label: 'Homework Due' },
          { key: 'LEAVE', label: 'Leaves' },
          { key: 'NOTICE', label: 'Notices' },
        ] as const).map((item) => {
          const active = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`relative px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                active
                  ? 'text-white'
                  : 'bg-white text-[#4B5563] border border-black/[0.06] hover:border-[#52A656]/40'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="student-calendar-filter-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[#52A656] shadow-xs"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split Workspace: Monthly Calendar Grid + Selected Day Agenda */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Interactive Monthly Grid */}
        <section className="ecare-card p-4 sm:p-5 lg:col-span-7 overflow-hidden">
          {/* Month Header */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#111827] tracking-tight">
                {MONTH_NAMES[viewMonth]}{' '}
                <span className="text-[#52A656] tabular-nums">{viewYear}</span>
              </h2>
              <p className="text-[11px] font-medium text-[#6B7280]">
                Class {classSection || '—'} · Tap any date to view full schedule
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(!isViewingCurrentMonth || selectedDate !== todayStr) && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={jumpToToday}
                  className="h-9 px-3 rounded-xl bg-[#ECF7ED] hover:bg-[#52A656] text-[#3D8B41] hover:text-white text-xs font-bold transition-colors"
                >
                  Today
                </motion.button>
              )}
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => navigateMonth(-1)}
                aria-label="Previous month"
                className="w-9 h-9 rounded-xl bg-[#F5F6F8] hover:bg-[#ECF7ED] text-[#374151] hover:text-[#52A656] flex items-center justify-center transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => navigateMonth(1)}
                aria-label="Next month"
                className="w-9 h-9 rounded-xl bg-[#F5F6F8] hover:bg-[#ECF7ED] text-[#374151] hover:text-[#52A656] flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </motion.button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 mb-1.5">
            {WEEKDAYS.map((dayName, idx) => (
              <div
                key={dayName}
                className={`text-center text-[11px] font-bold py-1.5 ${
                  idx === 0 ? 'text-[#E11D48]' : 'text-[#6B7280]'
                }`}
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Animated Days Grid */}
          <AnimatePresence mode="wait" custom={slideDir}>
            <motion.div
              key={monthKey}
              custom={slideDir}
              initial={{ opacity: 0, x: slideDir * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: slideDir * -24 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-7 gap-1 sm:gap-1.5"
            >
              {calendarCells.map((cell) => {
                const data = dayMap.get(cell.ymd);
                const isToday = cell.ymd === todayStr;
                const isSelected = cell.ymd === selectedDate;
                const isSunday = cell.weekday === 0;

                const hasHoliday =
                  matchesFilter('HOLIDAY') && Boolean(data?.holidays.length);
                const hasAcademic =
                  matchesFilter('ACADEMIC') && Boolean(data?.academicEvents.length);
                const attStatus = matchesFilter('ATTENDANCE')
                  ? data?.attendance?.status
                  : undefined;
                const hasHomework =
                  matchesFilter('HOMEWORK') && Boolean(data?.homework.length);
                const hasLeave =
                  matchesFilter('LEAVE') && Boolean(data?.leaves.length);
                const hasNotice =
                  matchesFilter('NOTICE') && Boolean(data?.notices.length);

                const dots: string[] = [];
                if (hasHoliday) dots.push('bg-[#E11D48]');
                if (hasAcademic) dots.push('bg-[#D97706]');
                if (attStatus === 'PRESENT') dots.push('bg-[#52A656]');
                if (attStatus === 'ABSENT') dots.push('bg-[#EF4444]');
                if (hasHomework) dots.push('bg-[#0284C7]');
                if (hasLeave) dots.push('bg-[#7C3AED]');
                if (hasNotice) dots.push('bg-[#4F46E5]');

                const cellSurface = isSelected
                  ? 'text-white'
                  : hasHoliday
                  ? 'bg-[#FFF1F2] text-[#BE123C]'
                  : attStatus === 'ABSENT'
                  ? 'bg-[#FEF2F2] text-[#DC2626]'
                  : attStatus === 'PRESENT'
                  ? 'bg-[#ECF7ED]/70 text-[#1F2937]'
                  : isSunday && cell.inCurrentMonth
                  ? 'bg-[#FAF9F6] text-[#E11D48]'
                  : 'hover:bg-[#F5F6F8] text-[#111827]';

                return (
                  <motion.button
                    key={cell.ymd}
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => handleSelectCell(cell)}
                    aria-label={`${cell.ymd}${hasHoliday ? ' Holiday' : ''}${
                      attStatus ? ` ${attStatus}` : ''
                    }`}
                    aria-pressed={isSelected}
                    className={`relative min-h-[46px] sm:min-h-[54px] rounded-2xl flex flex-col items-center justify-center gap-1 transition-colors ${cellSurface} ${
                      !cell.inCurrentMonth ? 'opacity-35' : ''
                    } ${
                      isToday && !isSelected
                        ? 'ring-2 ring-[#52A656] ring-inset font-extrabold'
                        : ''
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="calendar-selected-day"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-2xl bg-[#52A656] shadow-sm"
                      />
                    )}
                    <span className="relative z-10 text-xs sm:text-sm font-bold tabular-nums leading-none">
                      {cell.day}
                    </span>
                    <span className="relative z-10 flex items-center justify-center gap-0.5 h-1.5">
                      {dots.slice(0, 4).map((dotClass, idx) => (
                        <span
                          key={`${cell.ymd}_dot_${idx}`}
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-white' : dotClass
                          }`}
                        />
                      ))}
                    </span>
                  </motion.button>
                );
              })}
            </motion.div>
          </AnimatePresence>

          {/* Accessible Color Legend */}
          <div className="mt-4 pt-3.5 border-t border-black/[0.06] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-[#6B7280]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#E11D48]" />
              Holiday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#D97706]" />
              Exam / Event
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#52A656]" />
              Present
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
              Absent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0284C7]" />
              Homework
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#7C3AED]" />
              Leave
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#4F46E5]" />
              Notice
            </span>
          </div>
        </section>

        {/* Selected Day Live Agenda */}
        <section className="ecare-card p-5 lg:col-span-5 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-black/[0.06]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#52A656] shrink-0" />
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#52A656]">
                  {selectedDate === todayStr ? 'Today’s Schedule' : 'Selected Date'}
                </p>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#111827] mt-1">
                {selectedReadable.full}
              </h3>
            </div>
            <button
              type="button"
              onClick={onApplyLeave}
              className="px-3 py-1.5 rounded-full bg-[#ECF7ED] hover:bg-[#52A656] text-[#3D8B41] hover:text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Leave</span>
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${selectedDate}_${filter}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-3"
            >
              {/* Sunday Note */}
              {selectedReadable.weekday === 0 && (
                <div className="p-3.5 rounded-2xl bg-[#FFF1F2]/70 border border-[#FFE4E6] flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#FFE4E6] text-[#E11D48] flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-[#9F1239]">Sunday · Weekly Off</p>
                    <p className="text-[11px] text-[#BE123C]/80">
                      Regular weekend school holiday
                    </p>
                  </div>
                </div>
              )}

              {/* Holidays */}
              {matchesFilter('HOLIDAY') &&
                selectedDayData.holidays.map((h) => (
                  <div
                    key={h.id}
                    className="p-3.5 rounded-2xl bg-[#FFF1F2] border border-[#FECDD3]/60 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white text-[#E11D48] flex items-center justify-center shrink-0 shadow-2xs">
                        <CalendarIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#881337] truncate">
                          {h.title}
                        </p>
                        <p className="text-[11px] text-[#BE123C]">{h.category} Holiday</p>
                      </div>
                    </div>
                  </div>
                ))}

              {/* Academic Events / Exams / PTM */}
              {matchesFilter('ACADEMIC') &&
                selectedDayData.academicEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A]/70 flex items-center gap-3"
                  >
                    <div className="w-9 h-9 rounded-xl bg-white text-[#D97706] flex items-center justify-center shrink-0 shadow-2xs">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#92400E] truncate">{ev.title}</p>
                      <p className="text-[11px] text-[#B45309]">{ev.category}</p>
                    </div>
                  </div>
                ))}

              {/* Attendance Status */}
              {matchesFilter('ATTENDANCE') && selectedDayData.attendance && (
                <div
                  className={`p-3.5 rounded-2xl border flex items-center gap-3 ${
                    selectedDayData.attendance.status === 'PRESENT'
                      ? 'bg-[#ECF7ED] border-[#BBF7D0]'
                      : 'bg-[#FEF2F2] border-[#FECACA]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-2xs ${
                      selectedDayData.attendance.status === 'PRESENT'
                        ? 'text-[#52A656]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {selectedDayData.attendance.status === 'PRESENT' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#111827]">
                      Attendance: {selectedDayData.attendance.status}
                    </p>
                    <p className="text-[11px] text-[#4B5563] truncate">
                      Marked by {selectedDayData.attendance.markedBy || 'Class Teacher'}
                    </p>
                  </div>
                </div>
              )}

              {/* Leave Requests */}
              {matchesFilter('LEAVE') &&
                selectedDayData.leaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="p-3.5 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white text-[#7C3AED] flex items-center justify-center shrink-0 shadow-2xs">
                        <CalendarCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#4C1D95]">
                          Leave Request · {lv.status}
                        </p>
                        <p className="text-[11px] text-[#5B21B6] mt-0.5 line-clamp-2">
                          {lv.reason}
                        </p>
                        <p className="text-[10px] text-[#6D28D9]/80 tabular-nums mt-0.5">
                          {lv.fromDate} → {lv.toDate}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}

              {/* Homework Due (Interactive — Opens Full Attachment Sheet) */}
              {matchesFilter('HOMEWORK') &&
                selectedDayData.homework.map((hw) => {
                  const isDone = completedSet.has(hw.id);
                  return (
                    <motion.button
                      key={hw.id}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onOpenHomework(hw)}
                      className={`w-full text-left p-3.5 rounded-2xl border flex items-start justify-between gap-3 transition-colors ${
                        isDone
                          ? 'bg-[#ECF7ED]/70 hover:bg-[#ECF7ED] border-[#BBF7D0]'
                          : 'bg-[#F0F9FF] hover:bg-[#E0F2FE]/80 border-[#BAE6FD]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0 shadow-2xs ${
                            isDone ? 'text-[#52A656]' : 'text-[#0284C7]'
                          }`}
                        >
                          {isDone ? <CheckCircle2 className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`text-[11px] font-bold ${
                              isDone ? 'text-[#3D8B41]' : 'text-[#0369A1]'
                            }`}
                          >
                            {isDone ? 'Completed' : 'Homework Due'} · {hw.subject}
                          </p>
                          <p
                            className={`text-xs font-extrabold truncate mt-0.5 ${
                              isDone ? 'text-[#4B5563] line-through' : 'text-[#111827]'
                            }`}
                          >
                            {hw.title}
                          </p>
                          <p className="text-[11px] text-[#4B5563] line-clamp-2 mt-0.5">
                            {hw.description}
                          </p>
                          {hw.attachmentUrl && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0284C7] mt-1">
                              <Paperclip className="w-3 h-3" />
                              <span>{hw.attachmentName || 'View Attachment'}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#0284C7] shrink-0">Open →</span>
                    </motion.button>
                  );
                })}

              {/* School Notices (Interactive — Opens Full Notice Sheet & Marks Read) */}
              {matchesFilter('NOTICE') &&
                selectedDayData.notices.map((n) => (
                  <motion.button
                    key={n.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onOpenNotice(n)}
                    className="w-full text-left p-3.5 rounded-2xl bg-[#EEF2FF] hover:bg-[#E0E7FF]/80 border border-[#C7D2FE] flex items-start justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white text-[#4F46E5] flex items-center justify-center shrink-0 shadow-2xs">
                        <Megaphone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-[#4338CA]">
                          Circular · {n.authorName}
                        </p>
                        <p className="text-xs font-extrabold text-[#111827] truncate mt-0.5">
                          {n.title}
                        </p>
                        <p className="text-[11px] text-[#4B5563] line-clamp-2 mt-0.5">{n.body}</p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#4F46E5] shrink-0">Read →</span>
                  </motion.button>
                ))}

              {/* Quiet Day Fallback */}
              {!selectedHasVisibleItems && selectedReadable.weekday !== 0 && (
                <div className="py-8 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-[#F5F6F8] text-[#9CA3AF] flex items-center justify-center mx-auto">
                    <Clock className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-[#374151]">Regular School Day</p>
                  <p className="text-[11px] text-[#6B7280] max-w-[240px] mx-auto leading-relaxed">
                    No holidays, homework deadlines, or special events recorded for this date.
                  </p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      {/* Upcoming Schedule & Holidays Timeline */}
      <section className="ecare-card p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#52A656]" />
            <h3 className="text-sm font-extrabold text-[#111827]">
              Upcoming Holidays, Exams & Deadlines
            </h3>
          </div>
          <span className="text-[11px] font-bold text-[#6B7280] tabular-nums">
            {upcomingItems.length} scheduled
          </span>
        </div>

        {upcomingItems.length === 0 ? (
          <p className="text-xs text-[#6B7280] py-4 text-center">
            No upcoming holidays, exams, or homework deadlines scheduled yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {upcomingItems.map((item, idx) => {
              const parts = parseYmd(item.date);
              const shortMonth = parts ? MONTH_NAMES[parts.month].slice(0, 3) : '';
              const badgeColor =
                item.kind === 'HOLIDAY'
                  ? 'bg-[#FFF1F2] text-[#E11D48]'
                  : item.kind === 'ACADEMIC'
                  ? 'bg-[#FFFBEB] text-[#D97706]'
                  : item.kind === 'HOMEWORK'
                  ? 'bg-[#F0F9FF] text-[#0284C7]'
                  : 'bg-[#F5F3FF] text-[#7C3AED]';

              return (
                <motion.button
                  key={item.id}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx * 0.03, 0.25), duration: 0.2 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    if (item.homeworkRef) {
                      onOpenHomework(item.homeworkRef);
                      return;
                    }
                    const p = parseYmd(item.date);
                    if (p) {
                      setSlideDir(item.date >= selectedDate ? 1 : -1);
                      setViewYear(p.year);
                      setViewMonth(p.month);
                      setSelectedDate(item.date);
                    }
                  }}
                  className="w-full text-left p-3.5 rounded-2xl bg-[#FAF9F6] hover:bg-[#ECF7ED]/60 border border-black/[0.05] flex items-center gap-3.5 transition-colors"
                >
                  <div
                    className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center shrink-0 tabular-nums ${badgeColor}`}
                  >
                    <span className="text-[10px] font-bold uppercase leading-none">
                      {shortMonth}
                    </span>
                    <span className="text-base font-extrabold leading-tight mt-0.5">
                      {parts ? parts.day : '—'}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[#111827] truncate">{item.title}</p>
                    <p className="text-[11px] text-[#6B7280] truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
