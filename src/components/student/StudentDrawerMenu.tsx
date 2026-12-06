import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BookOpen,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  HelpCircle,
  Megaphone,
  MessageSquare,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { SCHOOL_LOGO_SRC } from '../../lib/schoolBrand';
import { SCHOOL_NAME, SCHOOL_SESSION, type UserAccount } from '../../types/school';

export type StudentViewKey =
  | 'HOME'
  | 'MESSAGES'
  | 'PROFILE'
  | 'FEE'
  | 'ANNOUNCEMENTS'
  | 'QUESTIONNAIRE'
  | 'TEACHERS'
  | 'ATTENDANCE'
  | 'ASSIGNMENTS'
  | 'SYLLABUS'
  | 'TIMETABLE'
  | 'CALENDAR'
  | 'ID_CARD'
  | 'REPORT_CARD';

interface DrawerCategory {
  id: string;
  label: string;
  items: {
    key: StudentViewKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[];
}

export function StudentDrawerMenu({
  open,
  student,
  accountCount,
  unreadMessages,
  pendingFees,
  activeView,
  onSelectView,
  onOpenManageAccounts,
  onClose,
}: {
  open: boolean;
  student: UserAccount;
  accountCount: number;
  unreadMessages: number;
  pendingFees: number;
  activeView: StudentViewKey;
  onSelectView: (view: StudentViewKey) => void;
  onOpenManageAccounts: () => void;
  onClose: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const categories: DrawerCategory[] = [
    {
      id: 'fee',
      label: 'MANAGE FEE',
      items: [{ key: 'FEE', label: 'Fee', icon: Wallet, badge: pendingFees > 0 ? pendingFees : undefined }],
    },
    {
      id: 'comm',
      label: 'COMMUNICATION & ANNOUNCEMENT',
      items: [
        { key: 'MESSAGES', label: 'Message', icon: MessageSquare, badge: unreadMessages > 0 ? unreadMessages : undefined },
        { key: 'ANNOUNCEMENTS', label: 'Announcement', icon: Megaphone },
        { key: 'QUESTIONNAIRE', label: 'Questionnaire', icon: HelpCircle },
      ],
    },
    {
      id: 'staff',
      label: 'STAFF',
      items: [{ key: 'TEACHERS', label: 'Know Your Teacher', icon: Users }],
    },
    {
      id: 'att',
      label: 'ATTENDANCE & LEAVE',
      items: [{ key: 'ATTENDANCE', label: 'Attendance & Leave', icon: CalendarCheck }],
    },
    {
      id: 'learn',
      label: 'LEARNING & ASSESSMENT',
      items: [
        { key: 'ASSIGNMENTS', label: 'Assignment', icon: ClipboardList },
        { key: 'SYLLABUS', label: 'Syllabus', icon: BookOpen },
      ],
    },
    {
      id: 'ops',
      label: 'OPERATIONS & TASK',
      items: [
        { key: 'TIMETABLE', label: 'Timetable', icon: Clock },
        { key: 'CALENDAR', label: 'Calendar', icon: Calendar },
      ],
    },
    {
      id: 'res',
      label: 'LEARNING & OTHER RESOURCES',
      items: [{ key: 'ID_CARD', label: 'ID Card', icon: CreditCard }],
    },
    {
      id: 'rep',
      label: 'REPORTS & ANALYSIS',
      items: [{ key: 'REPORT_CARD', label: 'Report Card', icon: Award }],
    },
  ];

  const initials = student.fullName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex no-print">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="relative z-10 w-[84vw] max-w-[330px] h-full bg-white shadow-2xl flex flex-col overflow-hidden safe-top"
          >
            {/* Green School Header inside Drawer */}
            <div className="bg-[#52A656] px-5 pt-5 pb-4 text-white shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                    <img
                      src={SCHOOL_LOGO_SRC}
                      alt={SCHOOL_NAME}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold leading-tight truncate">{SCHOOL_NAME}</h2>
                    <p className="text-[11px] text-white/85 font-medium mt-0.5">
                      Session {SCHOOL_SESSION}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close menu"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Active Student Bar */}
              <div className="mt-4 p-2.5 rounded-2xl bg-white/15 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {student.photoUrl ? (
                    <img
                      src={student.photoUrl}
                      alt={student.fullName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border-2 border-white shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-white text-[#52A656] font-extrabold text-xs flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{student.fullName}</p>
                    <p className="text-[10px] text-white/85 truncate tabular-nums">
                      Class {student.classSection || '—'} · Roll {student.loginId}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenManageAccounts();
                  }}
                  className="px-2.5 py-1.5 rounded-full bg-white text-[#52A656] text-[10px] font-bold shrink-0"
                >
                  {accountCount > 1 ? `Switch (${accountCount})` : 'Accounts'}
                </button>
              </div>
            </div>

            {/* Categorized Menu List */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 safe-bottom">
              {categories.map((cat) => {
                const isClosed = Boolean(collapsed[cat.id]);
                return (
                  <div key={cat.id} className="border-b border-black/[0.05] pb-2 last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setCollapsed((p) => ({ ...p, [cat.id]: !p[cat.id] }))}
                      className="w-full px-2.5 py-2 flex items-center justify-between text-left"
                    >
                      <span className="text-[10px] font-bold tracking-wider text-[#6B7280] uppercase">
                        {cat.label}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[#9CA3AF] transition-transform ${
                          isClosed ? '-rotate-90' : ''
                        }`}
                      />
                    </button>

                    {!isClosed && (
                      <div className="space-y-0.5 mt-0.5">
                        {cat.items.map((item) => {
                          const Icon = item.icon;
                          const active = activeView === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => {
                                onSelectView(item.key);
                                onClose();
                              }}
                              className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                                active
                                  ? 'bg-[#ECF7ED] text-[#3D8B41] font-bold'
                                  : 'text-[#1F2937] hover:bg-[#F5F6F8] font-medium'
                              }`}
                            >
                              <span className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                    active
                                      ? 'bg-[#52A656] text-white'
                                      : 'bg-[#F5F6F8] text-[#52A656]'
                                  }`}
                                >
                                  <Icon className="w-4 h-4" />
                                </span>
                                <span className="text-[13px] truncate">{item.label}</span>
                              </span>
                              {item.badge !== undefined && item.badge > 0 && (
                                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                                  {item.badge > 99 ? '99+' : item.badge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="pt-2 px-3 pb-4 flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                <FileText className="w-3.5 h-3.5" />
                <span>Made by Sobaan Ashraf</span>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
