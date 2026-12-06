import React from 'react';
import { motion } from 'motion/react';
import { FileSpreadsheet, LogOut } from 'lucide-react';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function TeacherProfileTab({
  teacher,
  sheetsConnected,
  hasSheetConfigured,
  onConnectSheets,
  onSignOut,
}: {
  teacher: UserAccount;
  sheetsConnected: boolean;
  hasSheetConfigured: boolean;
  onConnectSheets: () => void;
  onSignOut: () => void;
}) {
  const initials = teacher.fullName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-5 max-w-xl mx-auto">
      <section className="rounded-3xl p-6 sm:p-7 bg-gradient-to-br from-[#312E81] via-[#3730A3] to-[#4338CA] text-white shadow-lg space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/75">
              {SCHOOL_NAME}
            </p>
            <p className="text-xs text-white/70 mt-0.5 tabular-nums">
              {SCHOOL_CODE} · Session {SCHOOL_SESSION}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold">Faculty ID</span>
        </div>

        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/18 flex items-center justify-center text-lg font-extrabold shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold truncate">{teacher.fullName}</h2>
            <p className="text-sm text-white/85 font-mono tabular-nums mt-0.5">
              {teacher.loginId} · {teacher.subject || 'Faculty'}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-white/15 space-y-1">
          <p className="text-xs text-white/65">Assigned Classes</p>
          <p className="text-sm font-semibold text-white">
            {(teacher.assignedClasses || []).join(', ') || 'None assigned yet'}
          </p>
        </div>
      </section>

      <div className="card-soft p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-[#6B7280]">Account Permissions</p>
        <div className="flex flex-wrap gap-2">
          <StatusBadge
            tone={teacher.permissions?.canPostNotices ? 'emerald' : 'neutral'}
            label={teacher.permissions?.canPostNotices ? 'Notices Enabled' : 'Notices Off'}
          />
          <StatusBadge
            tone={teacher.permissions?.canSendWhatsApp ? 'emerald' : 'neutral'}
            label={teacher.permissions?.canSendWhatsApp ? 'WhatsApp Enabled' : 'WhatsApp Off'}
          />
          <StatusBadge
            tone={teacher.permissions?.canEditMarks ? 'emerald' : 'neutral'}
            label={teacher.permissions?.canEditMarks ? 'Marks Entry Enabled' : 'Marks Entry Off'}
          />
        </div>
      </div>

      {hasSheetConfigured && (
        <button
          type="button"
          onClick={onConnectSheets}
          className="card-soft w-full px-5 py-4 flex items-center justify-between gap-3 hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </span>
            <div className="text-left">
              <p className="text-sm font-bold text-[#111827]">Google Sheets Sync</p>
              <p className="text-xs text-[#6B7280]">
                {sheetsConnected ? 'Connected for this session' : 'Connect to sync Attendance & Marks'}
              </p>
            </div>
          </div>
          <StatusBadge tone={sheetsConnected ? 'emerald' : 'neutral'} label={sheetsConnected ? 'Active' : 'Connect'} />
        </button>
      )}

      <motion.button
        type="button"
        whileTap={{ scale: 0.98 }}
        onClick={onSignOut}
        className="w-full h-13 rounded-2xl bg-white hover:bg-[#FFF1F2] text-[#E11D48] border border-[#FECDD3] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>Sign Out</span>
      </motion.button>
    </div>
  );
}
