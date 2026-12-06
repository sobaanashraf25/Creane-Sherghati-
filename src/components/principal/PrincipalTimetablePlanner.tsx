import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import { appendAuditLog, saveClassRoutine } from '../../lib/firestoreService';
import {
  DEFAULT_PERIOD_SLOTS,
  normalizeClassKey,
  SUBJECT_LIST,
  TIMETABLE_DAYS,
  TIMETABLE_SUBJECT_OPTIONS,
  type ClassRoutine,
  type RoutinePeriod,
  type TimetableDay,
  type UserAccount,
} from '../../types/school';

type WeeklyGrid = Record<TimetableDay, Record<number, RoutinePeriod | null>>;

const SUBJECT_STYLES: Record<string, { bg: string; border: string; text: string }> = {
  Maths: { bg: 'bg-[#EEF2FF]', border: 'border-[#C7D2FE]', text: 'text-[#3730A3]' },
  Science: { bg: 'bg-[#ECFDF5]', border: 'border-[#A7F3D0]', text: 'text-[#065F46]' },
  English: { bg: 'bg-[#FFF7ED]', border: 'border-[#FED7AA]', text: 'text-[#9A3412]' },
  Hindi: { bg: 'bg-[#FEF2F2]', border: 'border-[#FECACA]', text: 'text-[#991B1B]' },
  'Social Studies': { bg: 'bg-[#FFFBEB]', border: 'border-[#FDE68A]', text: 'text-[#92400E]' },
  'Computer Science': { bg: 'bg-[#F0F9FF]', border: 'border-[#BAE6FD]', text: 'text-[#075985]' },
  'General Knowledge': { bg: 'bg-[#F5F3FF]', border: 'border-[#DDD6FE]', text: 'text-[#5B21B6]' },
  'Sanskrit / Urdu': { bg: 'bg-[#FDF2F8]', border: 'border-[#FBCFE8]', text: 'text-[#9D174D]' },
  'Games / PT': { bg: 'bg-[#ECF7ED]', border: 'border-[#BBF7D0]', text: 'text-[#166534]' },
  'Library / Reading': { bg: 'bg-[#F3F4F6]', border: 'border-[#E5E7EB]', text: 'text-[#374151]' },
  'Art & Craft': { bg: 'bg-[#FEFCE8]', border: 'border-[#FEF08A]', text: 'text-[#854D0E]' },
};

function getSubjectStyle(subject: string) {
  return (
    SUBJECT_STYLES[subject] || {
      bg: 'bg-[#F5F6F8]',
      border: 'border-black/[0.08]',
      text: 'text-[#1F2937]',
    }
  );
}

function createEmptyGrid(): WeeklyGrid {
  const grid = {} as WeeklyGrid;
  for (const day of TIMETABLE_DAYS) {
    grid[day] = {};
    for (const slot of DEFAULT_PERIOD_SLOTS) {
      grid[day][slot.periodNo] = null;
    }
  }
  return grid;
}

function routineToGrid(routine?: ClassRoutine): WeeklyGrid {
  const grid = createEmptyGrid();
  if (!routine) return grid;

  const hasWeekly =
    routine.weeklySchedule &&
    TIMETABLE_DAYS.some((d) => (routine.weeklySchedule?.[d]?.length || 0) > 0);

  if (hasWeekly && routine.weeklySchedule) {
    for (const day of TIMETABLE_DAYS) {
      const list = routine.weeklySchedule[day] || [];
      for (const p of list) {
        if (p.periodNo >= 1 && p.periodNo <= DEFAULT_PERIOD_SLOTS.length) {
          grid[day][p.periodNo] = { ...p };
        }
      }
    }
  } else if (routine.periods && routine.periods.length > 0) {
    // Legacy flat routine: populate across Mon–Sat cleanly
    for (const day of TIMETABLE_DAYS) {
      for (const p of routine.periods) {
        if (p.periodNo >= 1 && p.periodNo <= DEFAULT_PERIOD_SLOTS.length) {
          grid[day][p.periodNo] = { ...p };
        }
      }
    }
  }

  return grid;
}

function gridToPayload(grid: WeeklyGrid): {
  weeklySchedule: Record<TimetableDay, RoutinePeriod[]>;
  periods: RoutinePeriod[];
} {
  const weeklySchedule = {} as Record<TimetableDay, RoutinePeriod[]>;
  for (const day of TIMETABLE_DAYS) {
    const dayPeriods: RoutinePeriod[] = [];
    for (const slot of DEFAULT_PERIOD_SLOTS) {
      const entry = grid[day][slot.periodNo];
      if (entry && entry.subject.trim()) {
        dayPeriods.push({
          periodNo: slot.periodNo,
          time: entry.time || slot.time,
          subject: entry.subject.trim(),
          teacherName: entry.teacherName.trim() || 'Faculty',
          ...(entry.teacherId ? { teacherId: entry.teacherId } : {}),
        });
      }
    }
    weeklySchedule[day] = dayPeriods;
  }

  // Keep top-level `periods` synced to Monday (or first non-empty day) for backwards compatibility
  const primaryDay =
    TIMETABLE_DAYS.find((d) => weeklySchedule[d].length > 0) || 'Mon';

  return {
    weeklySchedule,
    periods: weeklySchedule[primaryDay],
  };
}

/**
 * Generates a balanced, conflict-aware Mon–Sat weekly schedule for a class section
 * using active teachers matched by subject and assigned class.
 */
function buildSmartWeeklyGrid(
  classSection: string,
  classIndex: number,
  activeTeachers: UserAccount[],
  occupiedMap: Map<string, Set<string>>
): { grid: WeeklyGrid; suggestedClassTeacher?: UserAccount } {
  const grid = createEmptyGrid();
  const classKey = normalizeClassKey(classSection);

  const classAssignedTeachers = activeTeachers.filter((t) =>
    t.assignedClasses?.some((c) => normalizeClassKey(c) === classKey)
  );
  const suggestedClassTeacher = classAssignedTeachers[0] || activeTeachers[classIndex % Math.max(activeTeachers.length, 1)];

  const coreSubjects = [...SUBJECT_LIST];
  // Rotate starting subject per class and per day so consecutive classes don't collide on the same teacher
  for (let dayIdx = 0; dayIdx < TIMETABLE_DAYS.length; dayIdx += 1) {
    const day = TIMETABLE_DAYS[dayIdx];
    const isSaturday = day === 'Sat';
    const slotsForDay = isSaturday ? DEFAULT_PERIOD_SLOTS.slice(0, 5) : DEFAULT_PERIOD_SLOTS;

    for (let slotIdx = 0; slotIdx < slotsForDay.length; slotIdx += 1) {
      const slot = slotsForDay[slotIdx];
      let subject: string;
      if (isSaturday && slotIdx === 4) {
        subject = 'Games / PT';
      } else if (day === 'Wed' && slotIdx === 6) {
        subject = 'Library / Reading';
      } else if (day === 'Fri' && slotIdx === 6) {
        subject = 'Art & Craft';
      } else {
        subject = coreSubjects[(classIndex * 2 + dayIdx * 3 + slotIdx) % coreSubjects.length];
      }

      const busyKey = `${day}_${slot.periodNo}`;
      const busyTeachers = occupiedMap.get(busyKey) || new Set<string>();

      // Priority 1: Assigned to this class + matching subject + free at this slot
      // Priority 2: Matching subject + free at this slot
      // Priority 3: Assigned to this class + free at this slot
      // Priority 4: Any free active teacher
      // Priority 5: Fallback class teacher or Faculty
      const matchSubject = (t: UserAccount) =>
        (t.subject || '').trim().toLowerCase() === subject.toLowerCase();

      const chosen =
        classAssignedTeachers.find((t) => matchSubject(t) && !busyTeachers.has(t.loginId)) ||
        activeTeachers.find((t) => matchSubject(t) && !busyTeachers.has(t.loginId)) ||
        classAssignedTeachers.find((t) => !busyTeachers.has(t.loginId)) ||
        activeTeachers.find((t) => !busyTeachers.has(t.loginId)) ||
        classAssignedTeachers[0] ||
        activeTeachers[0];

      if (chosen) {
        busyTeachers.add(chosen.loginId);
        occupiedMap.set(busyKey, busyTeachers);
      }

      grid[day][slot.periodNo] = {
        periodNo: slot.periodNo,
        time: slot.time,
        subject,
        teacherName: chosen ? chosen.fullName : 'Faculty',
        ...(chosen ? { teacherId: chosen.loginId } : {}),
      };
    }
  }

  return { grid, suggestedClassTeacher };
}

export function PrincipalTimetablePlanner({
  principal,
  classSections,
  teachers,
  routines,
  initialClass,
  onNotify,
}: {
  principal: UserAccount;
  classSections: string[];
  teachers: UserAccount[];
  routines: ClassRoutine[];
  initialClass?: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const activeTeachers = useMemo(() => teachers.filter((t) => t.active), [teachers]);
  const [activeClass, setActiveClass] = useState<string>(
    initialClass && classSections.includes(initialClass)
      ? initialClass
      : classSections[0] || '1-A'
  );
  const [mobileDay, setMobileDay] = useState<TimetableDay>('Mon');

  const currentRoutine = useMemo(
    () =>
      routines.find(
        (r) => normalizeClassKey(r.classSection) === normalizeClassKey(activeClass)
      ),
    [routines, activeClass]
  );

  const [grid, setGrid] = useState<WeeklyGrid>(() => routineToGrid(currentRoutine));
  const [classTeacherId, setClassTeacherId] = useState<string>(
    currentRoutine?.classTeacherId || ''
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmAutoAll, setConfirmAutoAll] = useState(false);

  // Slot Quick-Picker Sheet State
  const [editingSlot, setEditingSlot] = useState<{
    day: TimetableDay;
    periodNo: number;
  } | null>(null);
  const [slotSubject, setSlotSubject] = useState<string>(SUBJECT_LIST[0]);
  const [slotTeacherId, setSlotTeacherId] = useState<string>('');
  const [slotTime, setSlotTime] = useState<string>(DEFAULT_PERIOD_SLOTS[0].time);
  const [applyAllDays, setApplyAllDays] = useState(false);

  // Re-hydrate grid whenever activeClass or remote saved routine changes (if not dirty)
  useEffect(() => {
    setGrid(routineToGrid(currentRoutine));
    setClassTeacherId(currentRoutine?.classTeacherId || '');
    setDirty(false);
  }, [activeClass, currentRoutine?.updatedAt]);

  // Index scheduled classes count
  const scheduledClassKeys = useMemo(() => {
    const set = new Set<string>();
    for (const r of routines) {
      const hasPeriods =
        (r.periods?.length || 0) > 0 ||
        Boolean(
          r.weeklySchedule &&
            TIMETABLE_DAYS.some((d) => (r.weeklySchedule?.[d]?.length || 0) > 0)
        );
      if (hasPeriods) {
        set.add(normalizeClassKey(r.classSection));
      }
    }
    return set;
  }, [routines]);

  // Conflict detector: maps "Day_PeriodNo" -> Map<teacherIdOrName, otherClassSection>
  const otherClassesTeacherBusy = useMemo(() => {
    const map = new Map<string, Map<string, string>>();
    const activeKey = normalizeClassKey(activeClass);
    for (const r of routines) {
      if (normalizeClassKey(r.classSection) === activeKey) continue;
      const rGrid = routineToGrid(r);
      for (const day of TIMETABLE_DAYS) {
        for (const slot of DEFAULT_PERIOD_SLOTS) {
          const cell = rGrid[day][slot.periodNo];
          if (!cell) continue;
          const key = `${day}_${slot.periodNo}`;
          let slotMap = map.get(key);
          if (!slotMap) {
            slotMap = new Map<string, string>();
            map.set(key, slotMap);
          }
          if (cell.teacherId) slotMap.set(cell.teacherId.toUpperCase(), r.classSection);
          if (cell.teacherName && cell.teacherName !== 'Faculty') {
            slotMap.set(cell.teacherName.trim().toLowerCase(), r.classSection);
          }
        }
      }
    }
    return map;
  }, [routines, activeClass]);

  const getConflictClass = (
    day: TimetableDay,
    periodNo: number,
    teacherId?: string,
    teacherName?: string
  ): string | undefined => {
    const slotMap = otherClassesTeacherBusy.get(`${day}_${periodNo}`);
    if (!slotMap) return undefined;
    if (teacherId) {
      const hit = slotMap.get(teacherId.toUpperCase());
      if (hit) return hit;
    }
    if (teacherName && teacherName !== 'Faculty') {
      return slotMap.get(teacherName.trim().toLowerCase());
    }
    return undefined;
  };

  const openSlotEditor = (day: TimetableDay, periodNo: number) => {
    const existing = grid[day][periodNo];
    const defaultSlot =
      DEFAULT_PERIOD_SLOTS.find((s) => s.periodNo === periodNo) || DEFAULT_PERIOD_SLOTS[0];

    setSlotSubject(existing?.subject || SUBJECT_LIST[0]);
    const matchedTeacher = existing?.teacherId
      ? activeTeachers.find((t) => t.loginId === existing.teacherId)
      : existing?.teacherName
      ? activeTeachers.find(
          (t) => t.fullName.trim().toLowerCase() === existing.teacherName.trim().toLowerCase()
        )
      : undefined;
    setSlotTeacherId(matchedTeacher?.loginId || '');
    setSlotTime(existing?.time || defaultSlot.time);
    setApplyAllDays(false);
    setEditingSlot({ day, periodNo });
  };

  const handleSaveSlot = () => {
    if (!editingSlot) return;
    const pickedTeacher = activeTeachers.find((t) => t.loginId === slotTeacherId);
    const defaultSlot =
      DEFAULT_PERIOD_SLOTS.find((s) => s.periodNo === editingSlot.periodNo) ||
      DEFAULT_PERIOD_SLOTS[0];

    const entry: RoutinePeriod = {
      periodNo: editingSlot.periodNo,
      time: slotTime.trim() || defaultSlot.time,
      subject: slotSubject,
      teacherName: pickedTeacher?.fullName || 'Faculty',
      ...(pickedTeacher ? { teacherId: pickedTeacher.loginId } : {}),
    };

    setGrid((prev) => {
      const next = { ...prev };
      const targetDays = applyAllDays ? [...TIMETABLE_DAYS] : [editingSlot.day];
      for (const d of targetDays) {
        next[d] = { ...next[d], [editingSlot.periodNo]: { ...entry } };
      }
      return next;
    });
    setDirty(true);
    setEditingSlot(null);
  };

  const handleClearSlot = () => {
    if (!editingSlot) return;
    setGrid((prev) => {
      const next = { ...prev };
      const targetDays = applyAllDays ? [...TIMETABLE_DAYS] : [editingSlot.day];
      for (const d of targetDays) {
        next[d] = { ...next[d], [editingSlot.periodNo]: null };
      }
      return next;
    });
    setDirty(true);
    setEditingSlot(null);
  };

  const handleCopyMondayToWeek = () => {
    setGrid((prev) => {
      const next = { ...prev };
      for (const day of TIMETABLE_DAYS) {
        if (day === 'Mon') continue;
        next[day] = {};
        for (const slot of DEFAULT_PERIOD_SLOTS) {
          const monCell = prev.Mon[slot.periodNo];
          next[day][slot.periodNo] = monCell ? { ...monCell } : null;
        }
      }
      return next;
    });
    setDirty(true);
    onNotify('info', `Copied Monday's periods across Tue–Sat for Class ${activeClass}.`);
  };

  const handleCopyFromClass = (sourceClass: string) => {
    if (!sourceClass) return;
    const srcRoutine = routines.find(
      (r) => normalizeClassKey(r.classSection) === normalizeClassKey(sourceClass)
    );
    if (!srcRoutine) return;
    setGrid(routineToGrid(srcRoutine));
    setDirty(true);
    onNotify('info', `Copied Class ${sourceClass} schedule into Class ${activeClass}. Tap Save to publish.`);
  };

  const handleAutoFillCurrentClass = () => {
    // Build occupied teacher map from all OTHER classes
    const occupied = new Map<string, Set<string>>();
    for (const [key, slotMap] of otherClassesTeacherBusy.entries()) {
      occupied.set(key, new Set(Array.from(slotMap.keys())));
    }
    const clsIdx = Math.max(0, classSections.indexOf(activeClass));
    const { grid: generated, suggestedClassTeacher } = buildSmartWeeklyGrid(
      activeClass,
      clsIdx,
      activeTeachers,
      occupied
    );
    setGrid(generated);
    if (!classTeacherId && suggestedClassTeacher) {
      setClassTeacherId(suggestedClassTeacher.loginId);
    }
    setDirty(true);
    onNotify('success', `Auto-filled Mon–Sat calendar for Class ${activeClass}. Tap Save & Publish.`);
  };

  const handleSaveClassRoutine = async () => {
    setSaving(true);
    try {
      const assignedTeacher = activeTeachers.find((t) => t.loginId === classTeacherId);
      const { weeklySchedule, periods } = gridToPayload(grid);
      await saveClassRoutine({
        classSection: activeClass,
        classTeacherId: assignedTeacher?.loginId || '',
        classTeacherName: assignedTeacher?.fullName || '',
        periods,
        weeklySchedule,
        updatedBy: principal.loginId,
      });
      await appendAuditLog({
        action: 'PUBLISH_CLASS_TIMETABLE',
        actorId: principal.loginId,
        actorRole: 'PRINCIPAL',
        targetType: 'classRoutine',
        targetId: `rtn_${activeClass.replace(/[^a-zA-Z0-9]/g, '_')}`,
        summary: `Published Mon–Sat weekly timetable for Class ${activeClass}`,
      });
      setDirty(false);
      onNotify('success', `Published live weekly timetable for Class ${activeClass}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save timetable.');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoGenerateAllClasses = async () => {
    setBulkBusy(true);
    setConfirmAutoAll(false);
    try {
      // Seed occupied slots with already-scheduled classes so we don't clash with existing ones
      const occupied = new Map<string, Set<string>>();
      for (const r of routines) {
        const rGrid = routineToGrid(r);
        for (const day of TIMETABLE_DAYS) {
          for (const slot of DEFAULT_PERIOD_SLOTS) {
            const cell = rGrid[day][slot.periodNo];
            if (cell?.teacherId) {
              const key = `${day}_${slot.periodNo}`;
              const set = occupied.get(key) || new Set<string>();
              set.add(cell.teacherId);
              occupied.set(key, set);
            }
          }
        }
      }

      const targets = classSections.filter(
        (c) => !scheduledClassKeys.has(normalizeClassKey(c))
      );
      const listToGenerate = targets.length > 0 ? targets : classSections;

      let count = 0;
      for (let i = 0; i < listToGenerate.length; i += 1) {
        const cls = listToGenerate[i];
        const clsIdx = Math.max(0, classSections.indexOf(cls));
        const { grid: generated, suggestedClassTeacher } = buildSmartWeeklyGrid(
          cls,
          clsIdx,
          activeTeachers,
          occupied
        );
        const { weeklySchedule, periods } = gridToPayload(generated);
        await saveClassRoutine({
          classSection: cls,
          classTeacherId: suggestedClassTeacher?.loginId || '',
          classTeacherName: suggestedClassTeacher?.fullName || '',
          periods,
          weeklySchedule,
          updatedBy: principal.loginId,
        });
        count += 1;
      }

      await appendAuditLog({
        action: 'BULK_GENERATE_TIMETABLES',
        actorId: principal.loginId,
        actorRole: 'PRINCIPAL',
        targetType: 'classRoutine',
        summary: `Auto-generated weekly calendar timetables for ${count} class sections`,
      });
      setDirty(false);
      onNotify('success', `Generated & published weekly timetables for ${count} classes.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate timetables.');
    } finally {
      setBulkBusy(false);
    }
  };

  // Teachers sorted cleanly inside the Slot Picker (recommended for class/subject first)
  const sortedPickerTeachers = useMemo(() => {
    const classKey = normalizeClassKey(activeClass);
    return [...activeTeachers].sort((a, b) => {
      const aScore =
        ((a.subject || '').toLowerCase() === slotSubject.toLowerCase() ? 2 : 0) +
        (a.assignedClasses?.some((c) => normalizeClassKey(c) === classKey) ? 1 : 0);
      const bScore =
        ((b.subject || '').toLowerCase() === slotSubject.toLowerCase() ? 2 : 0) +
        (b.assignedClasses?.some((c) => normalizeClassKey(c) === classKey) ? 1 : 0);
      return bScore - aScore || a.fullName.localeCompare(b.fullName);
    });
  }, [activeTeachers, activeClass, slotSubject]);

  const unscheduledCount = classSections.filter(
    (c) => !scheduledClassKeys.has(normalizeClassKey(c))
  ).length;

  return (
    <div className="space-y-4">
      {/* Header & Class Selector Strip */}
      <section className="card-soft p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#4F46E5]" />
              <h2 className="text-base font-extrabold text-[#111827]">
                Weekly Timetable Calendar
              </h2>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
              {scheduledClassKeys.size} of {classSections.length} classes scheduled · Tap any slot to pick subject & teacher
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!confirmAutoAll ? (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setConfirmAutoAll(true)}
                className="h-9 px-3.5 rounded-xl bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#312E81] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {bulkBusy
                    ? 'Generating…'
                    : unscheduledCount > 0
                    ? `Auto-Schedule ${unscheduledCount} Remaining`
                    : 'Regenerate All Classes'}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-[#FFFBEB] border border-[#FDE68A] px-3 py-1.5 rounded-xl">
                <span className="text-[11px] font-bold text-[#92400E]">
                  {unscheduledCount > 0
                    ? `Generate ${unscheduledCount} classes?`
                    : `Rebuild all ${classSections.length} classes?`}
                </span>
                <button
                  type="button"
                  onClick={() => void handleAutoGenerateAllClasses()}
                  className="px-2.5 py-1 rounded-lg bg-[#312E81] text-white text-[11px] font-bold"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAutoAll(false)}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[#6B7280]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Class Section Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {classSections.map((cls) => {
            const isSelected = cls === activeClass;
            const hasSchedule = scheduledClassKeys.has(normalizeClassKey(cls));
            return (
              <button
                key={cls}
                type="button"
                onClick={() => setActiveClass(cls)}
                className={`relative px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                  isSelected
                    ? 'bg-[#312E81] text-white shadow-xs'
                    : 'bg-[#FAF9F6] text-[#374151] border border-black/[0.06] hover:border-[#312E81]/30'
                }`}
              >
                <span>Class {cls}</span>
                {hasSchedule && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSelected ? 'bg-[#34D399]' : 'bg-[#10B981]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Active Class Smart Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-black/[0.06]">
          <div className="flex items-center gap-2 bg-[#FAF9F6] border border-black/[0.08] rounded-xl px-3 h-10">
            <UserCheck className="w-4 h-4 text-[#4F46E5] shrink-0" />
            <select
              value={classTeacherId}
              onChange={(e) => {
                setClassTeacherId(e.target.value);
                setDirty(true);
              }}
              aria-label="Class Teacher"
              className="flex-1 bg-transparent text-xs font-bold text-[#111827] focus:outline-none truncate"
            >
              <option value="">Class Teacher: Unassigned</option>
              {activeTeachers.map((t) => (
                <option key={t.id} value={t.loginId}>
                  {t.fullName} ({t.loginId})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleAutoFillCurrentClass}
            className="h-10 px-3.5 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#047857] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Auto-Fill Class {activeClass}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyMondayToWeek}
            className="h-10 px-3.5 rounded-xl bg-[#FAF9F6] hover:bg-[#F3F2EE] border border-black/[0.08] text-[#374151] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Mon → Tue–Sat</span>
          </button>

          <select
            value=""
            onChange={(e) => handleCopyFromClass(e.target.value)}
            aria-label="Copy timetable from another class"
            className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold text-[#374151] focus:outline-none"
          >
            <option value="">Copy from another class…</option>
            {routines
              .filter(
                (r) =>
                  normalizeClassKey(r.classSection) !== normalizeClassKey(activeClass) &&
                  scheduledClassKeys.has(normalizeClassKey(r.classSection))
              )
              .map((r) => (
                <option key={r.id} value={r.classSection}>
                  Copy Class {r.classSection}
                </option>
              ))}
          </select>
        </div>
      </section>

      {/* Mobile Day Selector (< lg) */}
      <div className="lg:hidden grid grid-cols-6 gap-1 p-1.5 rounded-2xl bg-white border border-black/[0.06]">
        {TIMETABLE_DAYS.map((day) => {
          const active = mobileDay === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setMobileDay(day)}
              className={`relative py-2 rounded-xl text-xs font-extrabold transition-colors ${
                active ? 'text-white' : 'text-[#4B5563]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="principal-tt-mobile-day"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-[#312E81]"
                />
              )}
              <span className="relative z-10">{day}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile Single-Day Slot Stack (< lg) */}
      <div className="lg:hidden space-y-2.5">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeClass}_${mobileDay}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="space-y-2.5"
          >
            {DEFAULT_PERIOD_SLOTS.map((slot) => {
              const cell = grid[mobileDay][slot.periodNo];
              const style = cell ? getSubjectStyle(cell.subject) : null;
              const conflict = cell
                ? getConflictClass(mobileDay, slot.periodNo, cell.teacherId, cell.teacherName)
                : undefined;

              return (
                <React.Fragment key={slot.periodNo}>
                  {slot.periodNo === 4 && (
                    <div className="px-4 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]/70 flex items-center justify-between text-[11px] font-bold text-[#92400E]">
                      <span className="inline-flex items-center gap-1.5">
                        <Coffee className="w-3.5 h-3.5" />
                        <span>Short Recess / Lunch Break</span>
                      </span>
                      <span className="tabular-nums">10:15 - 10:35</span>
                    </div>
                  )}

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    onClick={() => openSlotEditor(mobileDay, slot.periodNo)}
                    className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-center justify-between gap-3 ${
                      cell && style
                        ? `${style.bg} ${style.border}`
                        : 'bg-white border-dashed border-black/15 hover:border-[#312E81]/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/90 text-[#312E81] font-extrabold text-xs flex flex-col items-center justify-center shrink-0 shadow-2xs tabular-nums">
                        <span>{slot.label}</span>
                      </div>
                      <div className="min-w-0">
                        {cell ? (
                          <>
                            <p className={`text-sm font-extrabold truncate ${style?.text}`}>
                              {cell.subject}
                            </p>
                            <p className="text-xs text-[#4B5563] truncate">{cell.teacherName}</p>
                            {conflict && (
                              <p className="text-[10px] font-bold text-[#D97706] inline-flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3" />
                                <span>Busy in Class {conflict}</span>
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-xs font-bold text-[#9CA3AF] inline-flex items-center gap-1">
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tap to assign subject & teacher</span>
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#6B7280] tabular-nums shrink-0">
                      {cell?.time || slot.time}
                    </span>
                  </motion.button>
                </React.Fragment>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Desktop Full Mon–Sat Visual Calendar Matrix (lg+) */}
      <section className="hidden lg:block card-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse table-fixed">
            <thead>
              <tr className="bg-[#FAF9F6] border-b border-black/[0.06]">
                <th className="w-32 py-3.5 px-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-[#6B7280]">
                  Period / Time
                </th>
                {TIMETABLE_DAYS.map((day) => (
                  <th
                    key={day}
                    className="py-3.5 px-2 text-center text-xs font-extrabold text-[#111827]"
                  >
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DEFAULT_PERIOD_SLOTS.map((slot) => (
                <React.Fragment key={slot.periodNo}>
                  {slot.periodNo === 4 && (
                    <tr className="bg-[#FFFBEB]/80 border-y border-[#FDE68A]/70">
                      <td
                        colSpan={7}
                        className="py-2 px-4 text-center text-[11px] font-bold text-[#92400E]"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Coffee className="w-3.5 h-3.5" />
                          <span>Recess / Break · 10:15 - 10:35</span>
                        </span>
                      </td>
                    </tr>
                  )}
                  <tr className="border-b border-black/[0.05] last:border-b-0">
                    <td className="p-3 bg-[#FAF9F6]/60 align-middle">
                      <p className="text-xs font-extrabold text-[#312E81] tabular-nums">
                        Period {slot.periodNo}
                      </p>
                      <p className="text-[11px] text-[#6B7280] tabular-nums mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{slot.time}</span>
                      </p>
                    </td>
                    {TIMETABLE_DAYS.map((day) => {
                      const cell = grid[day][slot.periodNo];
                      const style = cell ? getSubjectStyle(cell.subject) : null;
                      const conflict = cell
                        ? getConflictClass(day, slot.periodNo, cell.teacherId, cell.teacherName)
                        : undefined;
                      return (
                        <td key={`${day}_${slot.periodNo}`} className="p-1.5 align-top">
                          <button
                            type="button"
                            onClick={() => openSlotEditor(day, slot.periodNo)}
                            className={`w-full min-h-[76px] p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                              cell && style
                                ? `${style.bg} ${style.border} hover:shadow-xs`
                                : 'bg-white border-dashed border-black/12 hover:border-[#312E81]/40 hover:bg-[#FAF9F6] items-center justify-center'
                            }`}
                          >
                            {cell ? (
                              <>
                                <p className={`text-xs font-extrabold leading-tight line-clamp-2 ${style?.text}`}>
                                  {cell.subject}
                                </p>
                                <div className="mt-1.5 space-y-0.5">
                                  <p className="text-[11px] font-medium text-[#4B5563] truncate">
                                    {cell.teacherName}
                                  </p>
                                  {conflict && (
                                    <p className="text-[10px] font-bold text-[#D97706] inline-flex items-center gap-0.5">
                                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">In {conflict}</span>
                                    </p>
                                  )}
                                </div>
                              </>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#9CA3AF] inline-flex items-center gap-1">
                                <Plus className="w-3.5 h-3.5" />
                                <span>Assign</span>
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Publish Bar */}
      <div className="card-soft p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-xs">
          {dirty ? (
            <span className="font-bold text-[#D97706]">
              Unsaved changes for Class {activeClass}
            </span>
          ) : scheduledClassKeys.has(normalizeClassKey(activeClass)) ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[#059669]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Class {activeClass} timetable is live for students</span>
            </span>
          ) : (
            <span className="text-[#6B7280]">
              Tap Auto-Fill or click calendar slots, then publish.
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveClassRoutine()}
          className="h-11 px-5 rounded-xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 transition-colors"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Publishing…' : `Save & Publish Class ${activeClass}`}</span>
        </button>
      </div>

      {/* Zero-Typing Slot Quick-Picker Modal */}
      <AnimatePresence>
        {editingSlot && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setEditingSlot(null)}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 max-h-[88vh] overflow-y-auto shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">
                    Class {activeClass} · {editingSlot.day} · Period {editingSlot.periodNo}
                  </p>
                  <h3 className="text-base font-extrabold text-[#111827] mt-0.5">
                    Pick Subject & Teacher
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingSlot(null)}
                  aria-label="Close picker"
                  className="w-9 h-9 rounded-full bg-[#F5F6F8] text-[#4B5563] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Subject Chips */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#374151]">Subject</p>
                <div className="flex flex-wrap gap-1.5">
                  {TIMETABLE_SUBJECT_OPTIONS.map((subj) => {
                    const active = slotSubject === subj;
                    const style = getSubjectStyle(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setSlotSubject(subj)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                          active
                            ? 'bg-[#312E81] text-white border-[#312E81] shadow-xs'
                            : `${style.bg} ${style.border} ${style.text}`
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Teacher Chips with Live Conflict Indicator */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#374151]">Teacher</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => setSlotTeacherId('')}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-colors ${
                      slotTeacherId === ''
                        ? 'bg-[#312E81] text-white border-[#312E81]'
                        : 'bg-[#FAF9F6] text-[#4B5563] border-black/[0.08]'
                    }`}
                  >
                    Any / Faculty
                  </button>
                  {sortedPickerTeachers.map((t) => {
                    const active = slotTeacherId === t.loginId;
                    const busyIn = getConflictClass(
                      editingSlot.day,
                      editingSlot.periodNo,
                      t.loginId,
                      t.fullName
                    );
                    const isSubjectMatch =
                      (t.subject || '').toLowerCase() === slotSubject.toLowerCase();
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSlotTeacherId(t.loginId)}
                        className={`p-2.5 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#312E81] text-white border-[#312E81]'
                            : busyIn
                            ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                            : 'bg-[#FAF9F6] border-black/[0.08] text-[#111827] hover:border-[#312E81]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold truncate">{t.fullName}</span>
                          {isSubjectMatch && !active && (
                            <span className="text-[9px] font-extrabold text-[#059669] shrink-0">
                              Match
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[10px] truncate mt-0.5 ${
                            active ? 'text-white/80' : busyIn ? 'text-[#B45309]' : 'text-[#6B7280]'
                          }`}
                        >
                          {busyIn ? `Busy in Class ${busyIn}` : t.subject || t.loginId}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time & Repeat Across Week */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-[#6B7280] mb-1">
                    Period Timing
                  </label>
                  <input
                    type="text"
                    value={slotTime}
                    onChange={(e) => setSlotTime(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold tabular-nums"
                  />
                </div>
                <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#FAF9F6] border border-black/[0.08] cursor-pointer self-end h-10">
                  <input
                    type="checkbox"
                    checked={applyAllDays}
                    onChange={(e) => setApplyAllDays(e.target.checked)}
                    className="w-4 h-4 accent-[#312E81]"
                  />
                  <span className="text-xs font-bold text-[#111827]">
                    Apply to all days (Mon–Sat)
                  </span>
                </label>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleClearSlot}
                  className="h-11 px-4 rounded-xl bg-[#FFF1F2] text-[#E11D48] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveSlot}
                  className="flex-1 h-11 rounded-xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold"
                >
                  Apply to Calendar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
