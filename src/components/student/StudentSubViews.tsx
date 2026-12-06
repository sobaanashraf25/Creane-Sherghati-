import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coffee,
  Download,
  FileText,
  Loader2,
  Megaphone,
  Paperclip,
  Pin,
  Plus,
  Printer,
  Users,
  Wallet,
} from 'lucide-react';
import {
  generateFeeReceiptPdf,
  generateStudentIdCardPdf,
  isNoticeExpired,
} from '../../lib/pdfAndWhatsApp';
import { isImageAttachment, isNativeCapacitor, isPdfAttachment } from '../../lib/platform';
import { SCHOOL_LOGO_SRC } from '../../lib/schoolBrand';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  SUBJECT_LIST,
  TIMETABLE_DAYS,
  type AttendanceRecord,
  type ClassRoutine,
  type FeeRecord,
  type Homework,
  type LeaveRequest,
  type Notice,
  type TimetableDay,
  type UserAccount,
} from '../../types/school';

// 1. FEE VIEW
export function StudentFeeView({
  fees,
  upiVpa,
  onOpenPayFee,
  onNotify,
}: {
  fees: FeeRecord[];
  upiVpa: string;
  onOpenPayFee: (fee: FeeRecord) => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [downloadingFeeId, setDownloadingFeeId] = useState<string | null>(null);
  const pending = fees.filter((f) => f.status === 'PENDING');
  const paid = fees.filter((f) => f.status === 'PAID');
  const totalDue = pending.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);

  const handleDownloadReceipt = async (fee: FeeRecord) => {
    setDownloadingFeeId(fee.id);
    try {
      const outcome = await generateFeeReceiptPdf(fee, upiVpa);
      onNotify?.(
        'success',
        outcome === 'downloaded'
          ? `Fee receipt downloaded for ${fee.term}.`
          : `Fee receipt ready to save/open for ${fee.term}.`
      );
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : 'Unable to generate receipt PDF.');
    } finally {
      setDownloadingFeeId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="ecare-card p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#6B7280]">Total Fee Balance</p>
          <p className="text-2xl font-extrabold text-[#111827] tabular-nums mt-0.5">
            {totalDue > 0 ? `₹${totalDue.toLocaleString('en-IN')}` : '₹0 · All Paid'}
          </p>
        </div>
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
            totalDue > 0 ? 'bg-[#FFE4E6] text-[#E11D48]' : 'bg-[#ECF7ED] text-[#52A656]'
          }`}
        >
          <Wallet className="w-6 h-6" />
        </div>
      </div>

      {pending.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-[#6B7280] uppercase tracking-wider px-1">
            Pending Dues ({pending.length})
          </h3>
          {pending.map((fee) => (
            <div key={fee.id} className="ecare-card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#111827] truncate">{fee.term}</p>
                <p className="text-xs font-extrabold text-[#E11D48] tabular-nums mt-0.5">
                  ₹{Number(fee.amount || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => onOpenPayFee(fee)}
                className="px-4 py-2.5 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold shrink-0"
              >
                Pay via UPI
              </motion.button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[#6B7280] uppercase tracking-wider px-1">
          Payment Receipts ({paid.length})
        </h3>
        {paid.length === 0 ? (
          <div className="ecare-card p-6 text-center text-xs text-[#6B7280]">
            Paid fee receipts will appear here for instant PDF download.
          </div>
        ) : (
          paid.map((fee) => (
            <div key={fee.id} className="ecare-card p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#52A656] shrink-0" />
                  <p className="text-sm font-bold text-[#111827] truncate">{fee.term}</p>
                </div>
                <p className="text-xs text-[#6B7280] tabular-nums mt-0.5">
                  ₹{Number(fee.amount || 0).toLocaleString('en-IN')} · UTR:{' '}
                  {fee.upiTxnId || 'Counter'}
                </p>
              </div>
              <button
                type="button"
                disabled={downloadingFeeId === fee.id}
                onClick={() => void handleDownloadReceipt(fee)}
                className="px-3.5 py-2 rounded-full border border-[#52A656] text-[#52A656] hover:bg-[#ECF7ED] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
              >
                {downloadingFeeId === fee.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloadingFeeId === fee.id ? 'Saving…' : 'Receipt'}</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// 2. ANNOUNCEMENTS VIEW (Filter & Sort by Teachers / Principal / Unread + Read Tracking)
export function StudentAnnouncementsView({
  notices,
  readNoticeIds,
  teachers,
  onOpenNotice,
}: {
  notices: Notice[];
  readNoticeIds: string[];
  teachers: UserAccount[];
  onOpenNotice: (notice: Notice) => void;
}) {
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'TEACHER' | 'OFFICE' | 'UNREAD'>('ALL');
  const [selectedTeacher, setSelectedTeacher] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'PINNED' | 'NEWEST' | 'TEACHER'>('PINNED');

  const active = useMemo(() => notices.filter((n) => !isNoticeExpired(n)), [notices]);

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

  const teacherAuthors = useMemo(() => {
    const seen = new Map<string, { name: string; photo?: string; count: number }>();
    for (const n of active) {
      if (n.authorRole === 'TEACHER') {
        const key = n.authorName.trim();
        const existing = seen.get(key);
        const photo =
          teacherPhotoMap.get((n.authorId || '').trim().toUpperCase()) ||
          teacherPhotoMap.get(key.toLowerCase());
        seen.set(key, {
          name: key,
          photo: existing?.photo || photo,
          count: (existing?.count || 0) + 1,
        });
      }
    }
    return Array.from(seen.values());
  }, [active, teacherPhotoMap]);

  const unreadCount = useMemo(
    () => active.filter((n) => !readNoticeIds.includes(n.id)).length,
    [active, readNoticeIds]
  );
  const teacherNoticeCount = useMemo(
    () => active.filter((n) => n.authorRole === 'TEACHER').length,
    [active]
  );

  const filtered = useMemo(() => {
    let list = active.filter((n) => {
      if (sourceFilter === 'TEACHER' && n.authorRole !== 'TEACHER') return false;
      if (sourceFilter === 'OFFICE' && n.authorRole === 'TEACHER') return false;
      if (sourceFilter === 'UNREAD' && readNoticeIds.includes(n.id)) return false;
      if (selectedTeacher !== 'ALL' && n.authorName.trim() !== selectedTeacher) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'TEACHER') {
        const aIsTeacher = a.authorRole === 'TEACHER' ? 0 : 1;
        const bIsTeacher = b.authorRole === 'TEACHER' ? 0 : 1;
        if (aIsTeacher !== bIsTeacher) return aIsTeacher - bIsTeacher;
        const nameCmp = a.authorName.localeCompare(b.authorName);
        if (nameCmp !== 0) return nameCmp;
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sortBy === 'NEWEST') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      // PINNED first, then newest
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return list;
  }, [active, sourceFilter, selectedTeacher, sortBy, readNoticeIds]);

  if (active.length === 0) {
    return (
      <div className="ecare-card p-8 text-center space-y-2">
        <Megaphone className="w-8 h-8 text-[#52A656] mx-auto" />
        <p className="text-sm font-bold text-[#111827]">No Active Announcements</p>
        <p className="text-xs text-[#6B7280]">School circulars and notices will appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Filter & Sort Controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {([
            { key: 'ALL', label: `All (${active.length})` },
            { key: 'TEACHER', label: `Teachers (${teacherNoticeCount})` },
            { key: 'OFFICE', label: 'Principal / Office' },
            { key: 'UNREAD', label: unreadCount > 0 ? `Unread (${unreadCount})` : 'Unread' },
          ] as const).map((tab) => {
            const isSelected = sourceFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSourceFilter(tab.key);
                  if (tab.key !== 'TEACHER') setSelectedTeacher('ALL');
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                  isSelected
                    ? 'bg-[#52A656] text-white shadow-xs'
                    : 'bg-white text-[#4B5563] border border-black/[0.06] hover:border-[#52A656]/30'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'PINNED' | 'NEWEST' | 'TEACHER')}
          aria-label="Sort notices"
          className="h-8 px-3 rounded-full bg-white border border-black/[0.08] text-[11px] font-bold text-[#374151] focus:outline-none focus:border-[#52A656]"
        >
          <option value="PINNED">Sort: Pinned First</option>
          <option value="TEACHER">Sort: By Teachers</option>
          <option value="NEWEST">Sort: Newest</option>
        </select>
      </div>

      {/* Per-Teacher Quick Chips (visible when filtering or sorting by Teachers) */}
      {(sourceFilter === 'TEACHER' || sortBy === 'TEACHER') && teacherAuthors.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedTeacher('ALL')}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
              selectedTeacher === 'ALL'
                ? 'bg-[#111827] text-white'
                : 'bg-white text-[#4B5563] border border-black/[0.06]'
            }`}
          >
            All Teachers
          </button>
          {teacherAuthors.map((ta) => {
            const activeChip = selectedTeacher === ta.name;
            const initials = ta.name
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <button
                key={ta.name}
                type="button"
                onClick={() => setSelectedTeacher(ta.name)}
                className={`pl-1.5 pr-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                  activeChip
                    ? 'bg-[#ECF7ED] text-[#3D8B41] ring-1 ring-[#52A656]'
                    : 'bg-white text-[#374151] border border-black/[0.06]'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-[#ECF7ED] text-[#52A656] text-[9px] font-extrabold flex items-center justify-center overflow-hidden shrink-0">
                  {ta.photo ? (
                    <img
                      src={ta.photo}
                      alt={ta.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </span>
                <span>{ta.name}</span>
                <span className="text-[10px] opacity-70">({ta.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Notice Cards */}
      {filtered.length === 0 ? (
        <div className="ecare-card p-8 text-center space-y-1.5">
          <CheckCircle2 className="w-7 h-7 text-[#52A656] mx-auto" />
          <p className="text-sm font-bold text-[#111827]">
            {sourceFilter === 'UNREAD' ? 'All Notices Read' : 'No Notices Match Filter'}
          </p>
          <p className="text-xs text-[#6B7280]">
            {sourceFilter === 'UNREAD'
              ? 'You have opened every active circular.'
              : 'Try switching back to All notices.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((n, idx) => {
            const isUnread = !readNoticeIds.includes(n.id);
            const authorPhoto =
              teacherPhotoMap.get((n.authorId || '').trim().toUpperCase()) ||
              teacherPhotoMap.get((n.authorName || '').trim().toLowerCase());
            return (
              <motion.button
                key={n.id}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.035, 0.25), duration: 0.22 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onOpenNotice(n)}
                className={`ecare-card p-5 space-y-2.5 w-full text-left hover:border-[#52A656]/40 transition-colors ${
                  isUnread ? 'border-[#52A656]/30' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {isUnread ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[10px] font-extrabold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                        NEW
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#6B7280] text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3 text-[#52A656]" />
                        Read
                      </span>
                    )}
                    {n.pinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold">
                        <Pin className="w-3 h-3" />
                        Pinned
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[10px] font-bold">
                      {n.targetClass === 'ALL' ? 'All Classes' : `Class ${n.targetClass}`}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#9CA3AF] shrink-0">
                    {new Date(n.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                <h3 className="text-sm font-extrabold text-[#111827]">{n.title}</h3>
                <p className="text-xs text-[#4B5563] line-clamp-3 whitespace-pre-line leading-relaxed">
                  {n.body}
                </p>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-black/[0.04] flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[#ECF7ED] text-[#52A656] text-[10px] font-extrabold flex items-center justify-center overflow-hidden shrink-0">
                      {authorPhoto ? (
                        <img
                          src={authorPhoto}
                          alt={n.authorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        n.authorName.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <p className="text-[11px] font-semibold text-[#6B7280] truncate">
                      {n.authorName} · {n.authorRole === 'TEACHER' ? 'Teacher' : n.authorRole}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {n.attachmentUrl && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[11px] font-bold">
                        <Paperclip className="w-3 h-3" />
                        <span className="truncate max-w-[140px]">
                          {n.attachmentName || 'Attachment'}
                        </span>
                      </span>
                    )}
                    <span className="text-[11px] font-bold text-[#52A656]">Open →</span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// 3. ASSIGNMENTS / HOMEWORK VIEW (Completion Tracker + Expandable cards with PDF & Image Access)
export function StudentAssignmentsView({
  homework,
  teachers,
  classSection,
  completedHomeworkIds = [],
  onToggleHomeworkDone,
  onOpenHomework,
}: {
  homework: Homework[];
  teachers: UserAccount[];
  classSection: string;
  completedHomeworkIds?: string[];
  onToggleHomeworkDone?: (hwId: string) => void;
  onOpenHomework: (hw: Homework) => void;
}) {
  const [subject, setSubject] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');
  const subjects = useMemo(() => {
    const unique = Array.from(new Set(homework.map((h) => h.subject)));
    return ['ALL', ...unique];
  }, [homework]);

  const completedSet = useMemo(() => new Set(completedHomeworkIds), [completedHomeworkIds]);
  const completedCount = useMemo(
    () => homework.filter((h) => completedSet.has(h.id)).length,
    [homework, completedSet]
  );
  const completionPct =
    homework.length > 0 ? Math.round((completedCount / homework.length) * 100) : 0;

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

  const filtered = useMemo(() => {
    return homework.filter((h) => {
      if (subject !== 'ALL' && h.subject !== subject) return false;
      const done = completedSet.has(h.id);
      if (statusFilter === 'PENDING' && done) return false;
      if (statusFilter === 'DONE' && !done) return false;
      return true;
    });
  }, [homework, subject, statusFilter, completedSet]);

  return (
    <div className="space-y-4">
      {/* Homework Completion Progress Strip */}
      {homework.length > 0 && (
        <div className="ecare-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-[#111827]">Homework Progress</p>
              <p className="text-[11px] text-[#6B7280] tabular-nums">
                {completedCount} of {homework.length} task{homework.length === 1 ? '' : 's'} completed
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-xs font-extrabold tabular-nums">
              {completionPct}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#F1F3F5] overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${completionPct}%` }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="h-full rounded-full bg-[#52A656]"
            />
          </div>
          <div className="flex items-center gap-1.5 pt-0.5">
            {([
              { key: 'ALL', label: `All (${homework.length})` },
              { key: 'PENDING', label: `Pending (${homework.length - completedCount})` },
              { key: 'DONE', label: `Completed (${completedCount})` },
            ] as const).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                  statusFilter === tab.key
                    ? 'bg-[#111827] text-white'
                    : 'bg-[#F5F6F8] text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {subjects.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {subjects.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => setSubject(sub)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                subject === sub
                  ? 'bg-[#52A656] text-white'
                  : 'bg-white text-[#4B5563] border border-black/[0.06]'
              }`}
            >
              {sub === 'ALL' ? 'All Subjects' : sub}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="ecare-card p-8 text-center space-y-2">
          <ClipboardList className="w-8 h-8 text-[#52A656] mx-auto" />
          <p className="text-sm font-bold text-[#111827]">
            {homework.length === 0
              ? 'No Assignments Posted'
              : statusFilter === 'PENDING'
              ? 'All Homework Completed!'
              : 'No Matching Assignments'}
          </p>
          <p className="text-xs text-[#6B7280]">
            {homework.length === 0
              ? `Homework assigned to Class ${classSection || '—'} will show up here.`
              : 'Switch filters above to view other tasks.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((hw, idx) => {
            const hasImage = isImageAttachment(hw.attachmentUrl, hw.attachmentName, hw.attachmentType);
            const hasPdf = isPdfAttachment(hw.attachmentUrl, hw.attachmentName, hw.attachmentType);
            const isDone = completedSet.has(hw.id);
            const teacherPhoto =
              teacherPhotoMap.get((hw.teacherId || '').trim().toUpperCase()) ||
              teacherPhotoMap.get((hw.teacherName || '').trim().toLowerCase());
            return (
              <motion.div
                key={hw.id}
                role="button"
                tabIndex={0}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.035, 0.25), duration: 0.22 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => onOpenHomework(hw)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenHomework(hw);
                  }
                }}
                className={`ecare-card p-5 space-y-3 w-full text-left cursor-pointer hover:border-[#52A656]/40 transition-colors ${
                  isDone ? 'border-[#52A656]/30 bg-[#FAFDFA]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E0F2FE] text-[#0284C7] text-[11px] font-bold">
                      {hw.subject}
                    </span>
                    {isDone && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[10px] font-extrabold">
                        <Check className="w-3 h-3" />
                        Done
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-[#E11D48] tabular-nums">
                    Due: {hw.dueDate}
                  </span>
                </div>
                <h3
                  className={`text-sm font-extrabold ${
                    isDone ? 'text-[#4B5563] line-through' : 'text-[#111827]'
                  }`}
                >
                  {hw.title}
                </h3>
                <p className="text-xs text-[#4B5563] line-clamp-3 whitespace-pre-line leading-relaxed">
                  {hw.description}
                </p>

                {hasImage && hw.attachmentUrl && (
                  <div className="rounded-xl overflow-hidden border border-black/[0.06] bg-[#F5F6F8] max-h-40 flex items-center justify-center">
                    <img
                      src={hw.attachmentUrl}
                      alt={hw.attachmentName || hw.title}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-40 object-cover"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.05] flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[#ECF7ED] text-[#52A656] text-[10px] font-extrabold flex items-center justify-center overflow-hidden shrink-0">
                      {teacherPhoto ? (
                        <img
                          src={teacherPhoto}
                          alt={hw.teacherName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        hw.teacherName.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span className="text-[11px] text-[#6B7280] font-semibold truncate">
                      {hw.teacherName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {hw.attachmentUrl && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[11px] font-bold">
                        <Paperclip className="w-3 h-3" />
                        <span className="truncate max-w-[120px]">
                          {hasPdf ? 'PDF' : hasImage ? 'Image' : hw.attachmentName || 'File'}
                        </span>
                      </span>
                    )}
                    {onToggleHomeworkDone && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleHomeworkDone(hw.id);
                        }}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors ${
                          isDone
                            ? 'bg-[#52A656] text-white'
                            : 'bg-[#F5F6F8] hover:bg-[#ECF7ED] text-[#374151] hover:text-[#3D8B41]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isDone ? 'Completed' : 'Mark Done'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// 4. ATTENDANCE & LEAVE VIEW
export function StudentAttendanceView({
  attendance,
  leaves,
  onApplyLeave,
}: {
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  onApplyLeave: () => void;
}) {
  const present = attendance.filter((a) => a.status === 'PRESENT').length;
  const absent = attendance.filter((a) => a.status === 'ABSENT').length;
  const pct = attendance.length > 0 ? Math.round((present / attendance.length) * 100) : 100;

  return (
    <div className="space-y-4">
      <div className="ecare-card p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[#ECF7ED] text-[#52A656] font-extrabold text-lg flex items-center justify-center tabular-nums">
            {pct}%
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#111827]">Attendance Summary</p>
            <p className="text-xs text-[#6B7280] tabular-nums mt-0.5">
              {present} Present · {absent} Absent · {attendance.length} Total Days
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onApplyLeave}
          className="px-4 py-2.5 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Apply Leave</span>
        </button>
      </div>

      {/* Leave Applications */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[#6B7280] uppercase tracking-wider px-1">
          Leave Requests ({leaves.length})
        </h3>
        {leaves.length === 0 ? (
          <div className="ecare-card p-5 text-xs text-[#6B7280]">No leave requests submitted.</div>
        ) : (
          leaves.map((l) => (
            <div key={l.id} className="ecare-card p-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#111827] tabular-nums">
                  {l.fromDate} → {l.toDate}
                </p>
                <p className="text-xs text-[#4B5563] mt-0.5">{l.reason}</p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${
                  l.status === 'APPROVED'
                    ? 'bg-[#ECF7ED] text-[#3D8B41]'
                    : l.status === 'REJECTED'
                    ? 'bg-[#FFE4E6] text-[#E11D48]'
                    : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {l.status}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Daily Attendance Log */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-[#6B7280] uppercase tracking-wider px-1">
          Daily Register ({attendance.length})
        </h3>
        {attendance.length === 0 ? (
          <div className="ecare-card p-6 text-center text-xs text-[#6B7280]">
            <CalendarCheck className="w-7 h-7 text-[#52A656] mx-auto mb-2" />
            Attendance records marked by your Class Teacher will appear here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {attendance.slice(0, 30).map((a) => (
              <div
                key={a.id}
                className="ecare-card px-4 py-3 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-bold text-[#111827] tabular-nums">{a.date}</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    a.status === 'PRESENT'
                      ? 'bg-[#ECF7ED] text-[#3D8B41]'
                      : 'bg-[#FFE4E6] text-[#E11D48]'
                  }`}
                >
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// 5. KNOW YOUR TEACHER VIEW
export function StudentTeachersView({
  teachers,
  classSection,
  onMessageTeacher,
}: {
  teachers: UserAccount[];
  classSection: string;
  onMessageTeacher: (teacherId: string) => void;
}) {
  const active = teachers.filter((t) => t.active);
  const myTeachers = active.filter((t) =>
    classSection ? t.assignedClasses?.includes(classSection) : false
  );
  const display = myTeachers.length > 0 ? myTeachers : active;

  if (display.length === 0) {
    return (
      <div className="ecare-card p-8 text-center space-y-2">
        <Users className="w-8 h-8 text-[#52A656] mx-auto" />
        <p className="text-sm font-bold text-[#111827]">Faculty Directory Updating</p>
        <p className="text-xs text-[#6B7280]">Assigned teachers for your class will appear here.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {display.map((t, idx) => {
        const av = t.fullName
          .split(/\s+/)
          .map((w) => w[0])
          .join('')
          .slice(0, 2)
          .toUpperCase();
        return (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(idx * 0.04, 0.25), duration: 0.22 }}
            className="ecare-card p-4 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-[#ECF7ED] text-[#52A656] font-extrabold text-sm flex items-center justify-center shrink-0 overflow-hidden border-2 border-[#52A656]/20 shadow-xs">
                {t.photoUrl ? (
                  <img
                    src={t.photoUrl}
                    alt={t.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  av
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#111827] truncate">{t.fullName}</p>
                <p className="text-xs font-semibold text-[#52A656] truncate">
                  {t.subject || 'Subject Teacher'}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">
                  ID: {t.loginId}
                  {t.assignedClasses?.length ? ` · ${t.assignedClasses.join(', ')}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onMessageTeacher(t.loginId)}
              className="px-3.5 py-2 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold shrink-0 transition-colors"
            >
              Message
            </button>
          </motion.div>
        );
      })}
    </div>
  );
}

// 6. TIMETABLE VIEW (Interactive Mon–Sat Calendar Schedule)
function getTodayTimetableDay(): TimetableDay {
  try {
    const wd = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
    }).format(new Date());
    if ((TIMETABLE_DAYS as readonly string[]).includes(wd)) {
      return wd as TimetableDay;
    }
  } catch {
    // Fallback below
  }
  return 'Mon';
}

export function StudentTimetableView({
  routine,
  classSection,
}: {
  routine?: ClassRoutine;
  classSection: string;
}) {
  const todayDay = useMemo(() => getTodayTimetableDay(), []);
  const [selectedDay, setSelectedDay] = useState<TimetableDay>(todayDay);

  const hasWeekly = Boolean(
    routine?.weeklySchedule &&
      TIMETABLE_DAYS.some((d) => (routine.weeklySchedule?.[d]?.length || 0) > 0)
  );

  const hasAnyPeriods =
    hasWeekly || Boolean(routine?.periods && routine.periods.length > 0);

  if (!routine || !hasAnyPeriods) {
    return (
      <div className="ecare-card p-8 text-center space-y-2">
        <Clock className="w-8 h-8 text-[#52A656] mx-auto" />
        <p className="text-sm font-bold text-[#111827]">Timetable Not Published Yet</p>
        <p className="text-xs text-[#6B7280]">
          The weekly schedule for Class {classSection || '—'} will appear here once posted by the Principal.
        </p>
      </div>
    );
  }

  const dayPeriods = hasWeekly
    ? routine.weeklySchedule?.[selectedDay] || []
    : routine.periods || [];

  return (
    <div className="space-y-3.5">
      {routine.classTeacherName && (
        <div className="ecare-card p-4 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#6B7280]">Class Teacher</span>
          <span className="text-xs font-extrabold text-[#52A656]">{routine.classTeacherName}</span>
        </div>
      )}

      {/* Mon–Sat Calendar Day Switcher */}
      <div className="ecare-card p-1.5 grid grid-cols-6 gap-1">
        {TIMETABLE_DAYS.map((day) => {
          const active = selectedDay === day;
          const isToday = day === todayDay;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`relative py-2 rounded-xl text-xs font-extrabold transition-colors flex flex-col items-center justify-center ${
                active ? 'text-white' : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="student-timetable-day-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-[#52A656] shadow-xs"
                />
              )}
              <span className="relative z-10">{day}</span>
              {isToday && (
                <span
                  className={`relative z-10 w-1 h-1 rounded-full mt-0.5 ${
                    active ? 'bg-white' : 'bg-[#52A656]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Day Schedule */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selectedDay}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-2.5"
        >
          {dayPeriods.length === 0 ? (
            <div className="ecare-card p-6 text-center text-xs text-[#6B7280]">
              No periods scheduled for {selectedDay}.
            </div>
          ) : (
            dayPeriods.map((p, idx) => {
              const showRecessBefore =
                p.periodNo === 4 && (idx === 0 || dayPeriods[idx - 1].periodNo < 4);
              return (
                <React.Fragment key={`${selectedDay}_${p.periodNo}`}>
                  {showRecessBefore && (
                    <div className="px-4 py-2.5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A]/70 flex items-center justify-between text-xs font-bold text-[#92400E]">
                      <span className="inline-flex items-center gap-1.5">
                        <Coffee className="w-3.5 h-3.5" />
                        <span>Recess / Lunch Break</span>
                      </span>
                      <span className="tabular-nums text-[11px]">10:15 - 10:35</span>
                    </div>
                  )}
                  <div className="ecare-card p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-[#ECF7ED] text-[#52A656] font-extrabold text-xs flex items-center justify-center shrink-0 tabular-nums">
                        P{p.periodNo}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#111827] truncate">{p.subject}</p>
                        <p className="text-xs text-[#6B7280] truncate">{p.teacherName}</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#374151] tabular-nums shrink-0">
                      {p.time}
                    </span>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// 7. SYLLABUS VIEW
export function StudentSyllabusView({
  classSection,
  homework,
}: {
  classSection: string;
  homework: Homework[];
}) {
  return (
    <div className="space-y-3">
      <div className="ecare-card p-5 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-[#ECF7ED] text-[#52A656] flex items-center justify-center shrink-0">
          <BookOpen className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-sm font-extrabold text-[#111827]">
            Class {classSection || '—'} Curriculum · {SCHOOL_SESSION}
          </h3>
          <p className="text-xs text-[#6B7280]">Core subjects and recent class topics</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SUBJECT_LIST.map((subj) => {
          const matchingHw = homework.filter(
            (h) => h.subject.toLowerCase() === subj.toLowerCase()
          );
          return (
            <div key={subj} className="ecare-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-extrabold text-[#111827]">{subj}</p>
                <span className="text-[11px] font-bold text-[#52A656] tabular-nums">
                  {matchingHw.length} tasks
                </span>
              </div>
              <p className="text-xs text-[#6B7280]">
                {matchingHw[0]
                  ? `Latest: ${matchingHw[0].title}`
                  : 'Standard NCERT / Creane School term syllabus'}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 9. DIGITAL STUDENT ID CARD VIEW (Official Logo + Admin-Uploaded Portrait + Auto-Generated QR + PDF Download)
export function StudentIdCardView({
  student,
  onNotify,
}: {
  student: UserAccount;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [downloadingId, setDownloadingId] = useState(false);

  const initials = student.fullName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const qrPayload = JSON.stringify({
    school: SCHOOL_CODE,
    rollNo: student.loginId,
    name: student.fullName,
    classSection: student.classSection || '',
    session: SCHOOL_SESSION,
  });

  const handleDownloadIdPdf = async () => {
    setDownloadingId(true);
    try {
      const outcome = await generateStudentIdCardPdf(student);
      onNotify?.(
        'success',
        outcome === 'downloaded'
          ? 'Digital ID Card PDF downloaded.'
          : 'Digital ID Card PDF ready to save or share.'
      );
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : 'Unable to generate ID Card PDF.');
    } finally {
      setDownloadingId(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto space-y-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="ecare-card overflow-hidden border-2 border-[#52A656]/25 shadow-md"
      >
        <div className="bg-[#52A656] p-5 text-white flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white p-1 shadow-xs shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={SCHOOL_LOGO_SRC}
              alt={SCHOOL_NAME}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="text-left min-w-0">
            <p className="text-[10px] font-bold tracking-widest uppercase text-white/85">
              STUDENT ID CARD · {SCHOOL_SESSION}
            </p>
            <h3 className="text-sm sm:text-base font-extrabold leading-tight truncate mt-0.5">
              {SCHOOL_NAME}
            </h3>
            <p className="text-[11px] text-white/85">School Code: {SCHOOL_CODE}</p>
          </div>
        </div>

        <div className="p-6 flex flex-col items-center text-center space-y-3.5 bg-white">
          <div className="w-24 h-24 rounded-2xl bg-[#ECF7ED] border-4 border-[#52A656] text-[#52A656] font-extrabold text-2xl flex items-center justify-center overflow-hidden shadow-sm">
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
          </div>
          <div>
            <h4 className="text-base font-extrabold text-[#111827] uppercase tracking-tight">
              {student.fullName}
            </h4>
            <p className="text-xs font-bold text-[#52A656] mt-0.5 tabular-nums">
              Class {student.classSection || '—'} · Roll No. {student.loginId}
            </p>
          </div>

          <div className="w-full grid grid-cols-2 gap-2.5 text-left p-3.5 rounded-2xl bg-[#F5F6F8] text-xs">
            <div>
              <p className="text-[10px] text-[#6B7280] font-medium">Father&apos;s Name</p>
              <p className="font-bold text-[#111827] truncate">
                {student.fatherName || student.parentName || '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#6B7280] font-medium">Contact</p>
              <p className="font-bold text-[#111827] tabular-nums truncate">
                {student.fatherPhone || student.parentWhatsApp || '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#6B7280] font-medium">Date of Birth</p>
              <p className="font-bold text-[#111827] tabular-nums truncate">
                {student.dob || '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#6B7280] font-medium">Blood Group</p>
              <p className="font-bold text-[#E11D48] truncate">
                {student.bloodGroup || '—'}
              </p>
            </div>
            {student.address && (
              <div className="col-span-2 pt-1 border-t border-black/[0.05]">
                <p className="text-[10px] text-[#6B7280] font-medium">Address</p>
                <p className="font-semibold text-[#374151] text-[11px] leading-snug">
                  {[student.address, student.city, student.pincode].filter(Boolean).join(', ')}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <div className="p-3 rounded-2xl border border-black/[0.08] bg-white shadow-2xs">
              <QRCodeSVG value={qrPayload} size={120} level="M" />
            </div>
            <span className="text-[10px] font-bold text-[#52A656] tracking-wide uppercase">
              Verified Auto-Generated QR
            </span>
          </div>

          <p className="text-[10px] text-[#9CA3AF] inline-flex items-center gap-1">
            <FileText className="w-3 h-3" />
            <span>Valid for Academic Session {SCHOOL_SESSION}</span>
          </p>
        </div>
      </motion.div>

      <div className="space-y-2 no-print">
        <motion.button
          type="button"
          disabled={downloadingId}
          whileTap={{ scale: 0.98 }}
          onClick={() => void handleDownloadIdPdf()}
          className="w-full h-11 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60"
        >
          {downloadingId ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{downloadingId ? 'Preparing ID Card PDF…' : 'Download / Save ID Card PDF'}</span>
        </motion.button>

        {!isNativeCapacitor() && (
          <button
            type="button"
            onClick={() => window.print()}
            className="w-full h-10 rounded-full bg-white border border-[#52A656] text-[#52A656] hover:bg-[#ECF7ED] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Print Digital ID Card</span>
          </button>
        )}
      </div>
    </div>
  );
}
