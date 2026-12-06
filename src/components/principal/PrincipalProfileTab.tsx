import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CalendarPlus, LogOut, Trash2 } from 'lucide-react';
import { deleteHoliday, saveHoliday } from '../../lib/firestoreService';
import { getTodayIST } from '../../lib/pdfAndWhatsApp';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type Holiday,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function PrincipalProfileTab({
  principal,
  holidays,
  onSignOut,
  onNotify,
}: {
  principal: UserAccount;
  holidays: Holiday[];
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [date, setDate] = useState(getTodayIST());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Festival');
  const [saving, setSaving] = useState(false);

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await saveHoliday({ date, title: title.trim(), category });
      setTitle('');
      onNotify('success', 'Holiday added to school calendar.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save holiday.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <section className="rounded-3xl p-6 sm:p-7 bg-gradient-to-br from-[#312E81] via-[#3730A3] to-[#4338CA] text-white shadow-lg space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/75">
              {SCHOOL_NAME}
            </p>
            <p className="text-xs text-white/70 mt-0.5 tabular-nums">
              {SCHOOL_CODE} · Session {SCHOOL_SESSION}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold">Principal Office</span>
        </div>
        <div>
          <h2 className="text-xl font-bold">{principal.fullName}</h2>
          <p className="text-sm text-white/85 font-mono tabular-nums mt-0.5">
            ID: {principal.loginId} · School-Wide Supervision
          </p>
        </div>
      </section>

      {/* School Holiday Calendar Manager */}
      <section className="card-soft p-6 space-y-4">
        <h3 className="text-base font-bold text-[#111827]">School Holiday Calendar</h3>
        <form onSubmit={handleAddHoliday} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold tabular-nums"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Holiday title"
            className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs sm:col-span-2"
          />
          <button
            type="submit"
            disabled={saving}
            className="h-11 rounded-xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>

        <div className="flex items-center gap-2 flex-wrap">
          {['Festival', 'National', 'Vacation', 'Exam', 'Event', 'PTM'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                category === c ? 'bg-[#312E81] text-white' : 'bg-[#FAF9F6] text-[#4B5563]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {holidays.map((h) => (
            <div
              key={h.id}
              className="px-4 py-3 rounded-2xl bg-[#FAF9F6] flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-xs font-bold text-[#111827]">{h.title}</p>
                <p className="text-[11px] text-[#6B7280] tabular-nums">{h.date}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge tone="indigo" label={h.category} />
                <button
                  type="button"
                  onClick={() => void deleteHoliday(h.id)}
                  aria-label="Delete holiday"
                  className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#E11D48]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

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
