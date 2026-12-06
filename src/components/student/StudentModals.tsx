import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Paperclip,
  Pin,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  authenticatePortalUser,
  createLeaveRequest,
  createParentQuery,
  markFeePaid,
} from '../../lib/firestoreService';
import { buildUpiIntentUrl, getTodayIST } from '../../lib/pdfAndWhatsApp';
import {
  dataUrlToBlob,
  downloadAttachmentFile,
  isImageAttachment,
  isPdfAttachment,
  isSafeAttachmentUrl,
  launchUpiDeepLink,
  openSafeAttachmentLink,
} from '../../lib/platform';
import type { FeeRecord, Homework, Notice, UserAccount } from '../../types/school';

// --- Reusable Smooth Animated Bottom Sheet (Mobile) / Soft Modal (Desktop) ---
export function StudentBottomSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 no-print">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[#E5E7EB]" />
            </div>
            <div className="px-6 pt-4 pb-3 flex items-start justify-between gap-3 hairline-b shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#111827] truncate">{title}</h3>
                {subtitle && <p className="text-xs text-[#6B7280] mt-0.5 truncate">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-[#F5F6F8] hover:bg-[#E5E7EB] flex items-center justify-center text-[#4B5563] shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 safe-bottom">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// --- UPI Payment Sheet (Deep-link + QRCodeSVG + UTR confirmation) ---
export function UpiPaymentSheet({
  fee,
  upiVpa,
  onClose,
  onNotify,
}: {
  fee: FeeRecord | null;
  upiVpa: string;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [utr, setUtr] = useState('');
  const [saving, setSaving] = useState(false);

  const upiUrl = fee ? buildUpiIntentUrl(upiVpa, fee.amount, fee.rollNo, fee.term) : '';

  const handleConfirmUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fee) return;
    if (utr.trim().length < 6) {
      onNotify('error', 'Please enter a valid UPI UTR / Transaction ID.');
      return;
    }
    setSaving(true);
    try {
      await markFeePaid(fee.id, utr.trim());
      onNotify('success', `Fee payment recorded for ${fee.term}.`);
      setUtr('');
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StudentBottomSheet
      open={Boolean(fee)}
      title="Pay School Fee via UPI"
      subtitle={fee ? `${fee.term} · ₹${fee.amount.toLocaleString('en-IN')}` : undefined}
      onClose={onClose}
    >
      {fee && (
        <div className="space-y-5">
          <div className="p-4 rounded-2xl bg-[#F5F6F8] flex items-center justify-between">
            <div>
              <p className="text-xs text-[#6B7280] font-medium">Amount Payable</p>
              <p className="text-2xl font-bold text-[#111827] tabular-nums mt-0.5">
                ₹{fee.amount.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#6B7280] font-medium">School UPI ID</p>
              <p className="text-xs font-mono font-semibold text-[#52A656] mt-0.5">
                {upiVpa || 'creaneschool@sbi'}
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              const launched = launchUpiDeepLink(upiUrl);
              if (!launched) onNotify('info', 'Scan the QR code below with any UPI app.');
            }}
            className="w-full h-12 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <span>Open UPI App (GPay / PhonePe / Paytm)</span>
            <ArrowUpRight className="w-4 h-4" />
          </motion.button>

          {upiUrl && (
            <div className="flex flex-col items-center justify-center p-4 rounded-2xl border border-black/[0.06] bg-white">
              <QRCodeSVG value={upiUrl} size={172} level="M" includeMargin />
              <p className="text-xs text-[#6B7280] mt-2">Scan with any UPI app on another phone</p>
            </div>
          )}

          <form onSubmit={handleConfirmUtr} className="space-y-3 pt-1">
            <label className="block text-xs font-semibold text-[#4B5563]">
              Completed payment? Enter UPI UTR / Reference No.
            </label>
            <input
              type="text"
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 423198765432"
              className="w-full h-12 px-4 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm font-mono text-[#111827] focus:outline-none focus:bg-white focus:border-[#52A656]"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full h-12 rounded-full bg-[#111827] hover:bg-[#1F2937] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Confirm Payment & Unlock Receipt</span>
            </button>
          </form>
        </div>
      )}
    </StudentBottomSheet>
  );
}

// --- Leave Application Bottom Sheet ---
export function LeaveRequestSheet({
  open,
  student,
  onClose,
  onNotify,
}: {
  open: boolean;
  student: UserAccount;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const today = getTodayIST();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      onNotify('error', 'Please enter a brief reason for leave.');
      return;
    }
    setSubmitting(true);
    try {
      await createLeaveRequest({
        rollNo: student.loginId,
        studentName: student.fullName,
        classSection: student.classSection || '',
        fromDate,
        toDate: toDate < fromDate ? fromDate : toDate,
        reason: reason.trim(),
        parentWhatsApp: student.parentWhatsApp || '',
      });
      setReason('');
      onNotify('success', 'Leave request sent to your Class Teacher.');
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StudentBottomSheet
      open={open}
      title="Apply for Leave"
      subtitle={`${student.fullName} · Class ${student.classSection || '—'}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#4B5563]">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full h-12 px-3.5 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm font-medium text-[#111827] tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#4B5563]">To Date</label>
            <input
              type="date"
              value={toDate}
              min={fromDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full h-12 px-3.5 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm font-medium text-[#111827] tabular-nums"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-[#4B5563]">Reason</label>
          <textarea
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Fever / family function"
            className="w-full p-4 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#52A656]"
          />
        </div>
        <motion.button
          type="submit"
          disabled={submitting}
          whileTap={{ scale: 0.98 }}
          className="w-full h-12 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>Submit Leave Request</span>
        </motion.button>
      </form>
    </StudentBottomSheet>
  );
}

// --- Verified Manage Accounts Sheet (NO auto-sibling leak! Requires Roll No + PIN to add) ---
export function ManageAccountsSheet({
  open,
  accounts,
  activeId,
  onSelect,
  onAddVerifiedAccount,
  onRemoveAccount,
  onClose,
  onNotify,
}: {
  open: boolean;
  accounts: UserAccount[];
  activeId: string;
  onSelect: (child: UserAccount) => void;
  onAddVerifiedAccount: (child: UserAccount) => void;
  onRemoveAccount: (accountId: string) => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [rollNo, setRollNo] = useState('');
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoll = rollNo.trim().toUpperCase();
    const cleanPin = pin.trim();
    if (!cleanRoll || !cleanPin) {
      onNotify('error', 'Enter both Roll Number and PIN to link another student account.');
      return;
    }
    if (accounts.some((a) => a.loginId.trim().toUpperCase() === cleanRoll)) {
      onNotify('info', 'This student account is already signed in here.');
      return;
    }
    setVerifying(true);
    try {
      const res = await authenticatePortalUser('STUDENT', cleanRoll, cleanPin);
      if (!res.ok) {
        onNotify('error', res.error);
        return;
      }
      onAddVerifiedAccount(res.user);
      setRollNo('');
      setPin('');
      setShowAddForm(false);
      onNotify('success', `Verified & added ${res.user.fullName} (Class ${res.user.classSection || '—'}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to verify student credentials.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <StudentBottomSheet
      open={open}
      title="Manage Accounts"
      subtitle="Only PIN-verified student accounts appear here"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="space-y-2.5">
          {accounts.map((child) => {
            const selected = child.id === activeId;
            const initials = child.fullName
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <div
                key={child.id}
                className={`p-3.5 rounded-2xl flex items-center justify-between gap-3 border transition-all ${
                  selected
                    ? 'bg-[#ECF7ED] border-[#52A656]/40'
                    : 'bg-[#F5F6F8] border-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelect(child);
                    onClose();
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left"
                >
                  {child.photoUrl ? (
                    <img
                      src={child.photoUrl}
                      alt={child.fullName}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover border border-[#52A656]/40 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-white text-[#52A656] border border-[#52A656]/30 font-extrabold text-sm flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">{child.fullName}</p>
                    <p className="text-xs text-[#6B7280] tabular-nums">
                      Class {child.classSection || '—'} · Roll {child.loginId}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {selected ? (
                    <span className="w-7 h-7 rounded-full bg-[#52A656] text-white flex items-center justify-center">
                      <Check className="w-4 h-4" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveAccount(child.id)}
                      aria-label={`Remove ${child.fullName}`}
                      className="w-8 h-8 rounded-full bg-white hover:bg-[#FFF1F2] text-[#9CA3AF] hover:text-[#E11D48] flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {!showAddForm ? (
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="w-full h-11 rounded-full border border-[#52A656] text-[#52A656] hover:bg-[#ECF7ED] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Another Child Account (PIN Required)</span>
          </button>
        ) : (
          <form onSubmit={handleAddAccount} className="p-4 rounded-2xl bg-[#F5F6F8] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#111827] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#52A656]" />
                <span>Verify Sibling Credentials</span>
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-xs font-semibold text-[#6B7280]"
              >
                Cancel
              </button>
            </div>
            <input
              type="text"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              placeholder="Student Roll Number / ID"
              className="w-full h-11 px-3.5 rounded-xl bg-white border border-black/[0.08] text-sm text-[#111827] focus:outline-none focus:border-[#52A656]"
            />
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Student PIN"
              className="w-full h-11 px-3.5 rounded-xl bg-white border border-black/[0.08] text-sm text-[#111827] focus:outline-none focus:border-[#52A656]"
            />
            <button
              type="submit"
              disabled={verifying}
              className="w-full h-11 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Verify & Add Account</span>
            </button>
          </form>
        )}
      </div>
    </StudentBottomSheet>
  );
}

// --- Compose New Message to Teacher Sheet ---
export function ComposeMessageSheet({
  open,
  student,
  teachers,
  preselectedTeacherId,
  onClose,
  onNotify,
}: {
  open: boolean;
  student: UserAccount;
  teachers: UserAccount[];
  preselectedTeacherId?: string;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [teacherId, setTeacherId] = useState(preselectedTeacherId || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const effectiveTeacherId =
    teacherId || preselectedTeacherId || teachers[0]?.loginId || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      onNotify('error', 'Please enter a subject and your message.');
      return;
    }
    const chosenTeacher = teachers.find((t) => t.loginId === effectiveTeacherId);
    setSending(true);
    try {
      await createParentQuery({
        rollNo: student.loginId,
        studentName: student.fullName,
        classSection: student.classSection || '',
        teacherId: chosenTeacher?.loginId || '',
        teacherName: chosenTeacher?.fullName || 'Class Teacher',
        parentWhatsApp: student.parentWhatsApp || '',
        subject: subject.trim(),
        messages: [
          {
            senderRole: 'PARENT',
            senderName: student.parentName || student.fullName,
            text: message.trim(),
            sentAt: new Date().toISOString(),
          },
        ],
        escalatedToPrincipal: false,
        status: 'OPEN',
      });
      setSubject('');
      setMessage('');
      onNotify('success', `Message sent to ${chosenTeacher?.fullName || 'Class Teacher'}.`);
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <StudentBottomSheet
      open={open}
      title="New Message"
      subtitle="Direct communication with Creane School faculty"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-[#4B5563]">Select Teacher</label>
          <select
            value={effectiveTeacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm font-medium text-[#111827] focus:outline-none focus:border-[#52A656]"
          >
            {teachers.length === 0 ? (
              <option value="">Class Teacher (School Office)</option>
            ) : (
              teachers.map((t) => (
                <option key={t.id} value={t.loginId}>
                  {t.fullName} {t.subject ? `(${t.subject})` : ''}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-[#4B5563]">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Maths notebook / Exam syllabus doubt"
            className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm text-[#111827] focus:outline-none focus:bg-white focus:border-[#52A656]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-[#4B5563]">Message</label>
          <textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write your message here…"
            className="w-full p-3.5 rounded-2xl bg-[#F5F6F8] border border-black/[0.08] text-sm text-[#111827] focus:outline-none focus:bg-white focus:border-[#52A656]"
          />
        </div>

        <button
          type="submit"
          disabled={sending}
          className="w-full h-12 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>Send Message</span>
        </button>
      </form>
    </StudentBottomSheet>
  );
}

// --- Inline Attachment Previewer (Safe URL Validation + Global Mobile & Desktop PDF/Image Access) ---
export function AttachmentPreviewCard({
  url,
  name,
  type,
  onNotify,
}: {
  url: string;
  name?: string;
  type?: string;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const safeUrl = isSafeAttachmentUrl(url) ? url : '';
  const isImage = isImageAttachment(safeUrl, name, type);
  const isPdf = isPdfAttachment(safeUrl, name, type);
  const [downloading, setDownloading] = useState(false);

  const pdfBlobUrl = useMemo(() => {
    if (!isPdf || !safeUrl) return '';
    if (!safeUrl.startsWith('data:')) return safeUrl;
    const blob = dataUrlToBlob(safeUrl);
    return blob ? URL.createObjectURL(blob) : '';
  }, [isPdf, safeUrl]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl && pdfBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(pdfBlobUrl);
      }
    };
  }, [pdfBlobUrl]);

  const handleDownload = async () => {
    if (!safeUrl) {
      onNotify?.('error', 'Attachment link is unavailable or invalid.');
      return;
    }
    setDownloading(true);
    try {
      const outcome = await downloadAttachmentFile(safeUrl, name);
      onNotify?.(
        'success',
        outcome === 'downloaded'
          ? `Downloaded ${name || 'attachment'}.`
          : `Ready to save or open ${name || 'attachment'}.`
      );
    } catch {
      onNotify?.('error', 'Unable to download attachment.');
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenExternal = () => {
    if (!safeUrl) return;
    const opened = openSafeAttachmentLink(safeUrl, name);
    if (!opened) {
      void handleDownload();
    }
  };

  if (!safeUrl) {
    return (
      <div className="rounded-2xl border border-black/[0.08] bg-[#F5F6F8] p-4 text-xs text-[#6B7280]">
        This attachment could not be verified for safe preview.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-[#F5F6F8] overflow-hidden">
      <div className="px-4 py-3 bg-white border-b border-black/[0.06] flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="w-8 h-8 rounded-xl bg-[#ECF7ED] text-[#52A656] flex items-center justify-center shrink-0">
            <Paperclip className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#111827] truncate">
              {name || 'Attached File'}
            </p>
            <p className="text-[10px] text-[#6B7280]">
              {isImage ? 'Image Attachment' : isPdf ? 'PDF Document' : 'School Attachment'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenExternal}
            className="px-3 py-2 rounded-full bg-[#ECF7ED] hover:bg-[#DCFCE7] text-[#3D8B41] text-xs font-bold inline-flex items-center gap-1"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open</span>
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownload()}
            className="px-3.5 py-2 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {downloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Download</span>
          </button>
        </div>
      </div>

      {isImage && (
        <div className="p-3 bg-[#F5F6F8] flex justify-center">
          <img
            src={safeUrl}
            alt={name || 'School attachment'}
            referrerPolicy="no-referrer"
            onClick={handleOpenExternal}
            className="max-h-[360px] w-auto rounded-xl object-contain border border-black/[0.06] bg-white cursor-pointer"
          />
        </div>
      )}

      {isPdf && (
        <div className="p-3 space-y-2.5">
          {/* Mobile-friendly PDF open bar (Android Chrome & iOS Safari do not render blob PDFs inside iframes reliably) */}
          <div className="sm:hidden p-4 rounded-xl bg-white border border-black/[0.06] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#FFE4E6] text-[#E11D48] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827] truncate">
                  {name || 'PDF Document'}
                </p>
                <p className="text-[11px] text-[#6B7280]">Tap Open or Download to view PDF</p>
              </div>
            </div>
          </div>

          {pdfBlobUrl && (
            <iframe
              src={pdfBlobUrl}
              title={name || 'PDF Preview'}
              className="hidden sm:block w-full h-[340px] rounded-xl border border-black/[0.08] bg-white"
            />
          )}
        </div>
      )}

      {!isImage && !isPdf && (
        <div className="p-5 flex items-center gap-3 text-xs text-[#4B5563]">
          <FileText className="w-5 h-5 text-[#52A656] shrink-0" />
          <span>Tap Open or Download above to view this document on your device.</span>
        </div>
      )}
    </div>
  );
}

// --- Cool Animated Full Notice Reader Modal ---
export function NoticeDetailSheet({
  notice,
  authorPhotoUrl,
  onClose,
  onNotify,
}: {
  notice: Notice | null;
  authorPhotoUrl?: string;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  return (
    <AnimatePresence>
      {notice && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 no-print">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 42, scale: 0.93 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.95 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            className="relative z-10 w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            {/* Animated Emerald Header Band */}
            <div className="bg-[#52A656] px-6 pt-5 pb-4 text-white shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {authorPhotoUrl ? (
                    <img
                      src={authorPhotoUrl}
                      alt={notice.authorName}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover border-2 border-white/80 shrink-0 shadow-xs"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-white/20 border border-white/40 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                      {notice.authorName
                        .split(/\s+/)
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-white/85 uppercase tracking-wider truncate">
                      {notice.authorRole === 'TEACHER'
                        ? 'Teacher Notice'
                        : notice.authorRole === 'PRINCIPAL'
                        ? 'Principal Circular'
                        : 'School Circular'}
                    </p>
                    <h3 className="text-base font-extrabold leading-snug line-clamp-2 mt-0.5">
                      {notice.title}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close notice"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4 safe-bottom">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[11px] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Read
                </span>
                {notice.pinned && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-[11px] font-bold">
                    <Pin className="w-3 h-3" />
                    Pinned
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-[#F5F6F8] text-[#374151] text-[11px] font-bold">
                  {notice.targetClass === 'ALL' ? 'All Classes' : `Class ${notice.targetClass}`}
                </span>
                <span className="text-[11px] text-[#6B7280] font-medium ml-auto tabular-nums">
                  {new Date(notice.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.25 }}
                className="p-4 rounded-2xl bg-[#F5F6F8] text-sm text-[#1F2937] whitespace-pre-wrap leading-relaxed"
              >
                {notice.body}
              </motion.div>

              <p className="text-xs font-semibold text-[#6B7280]">
                Issued by <span className="text-[#111827] font-bold">{notice.authorName}</span> (
                {notice.authorRole})
              </p>

              {notice.attachmentUrl && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.14, duration: 0.25 }}
                >
                  <AttachmentPreviewCard
                    url={notice.attachmentUrl}
                    name={notice.attachmentName}
                    type={notice.attachmentType}
                    onNotify={onNotify}
                  />
                </motion.div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// --- Cool Animated Expandable Homework / Assignment Reader Modal (with PDF & Image Access) ---
export function HomeworkDetailSheet({
  homework,
  teacherPhotoUrl,
  isCompleted = false,
  onToggleComplete,
  onClose,
  onNotify,
}: {
  homework: Homework | null;
  teacherPhotoUrl?: string;
  isCompleted?: boolean;
  onToggleComplete?: (hwId: string) => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  return (
    <AnimatePresence>
      {homework && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 no-print">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 42, scale: 0.93 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.95 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            className="relative z-10 w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            {/* Header Band */}
            <div className="bg-[#52A656] px-6 pt-5 pb-4 text-white shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {teacherPhotoUrl ? (
                    <img
                      src={teacherPhotoUrl}
                      alt={homework.teacherName}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover border-2 border-white/80 shrink-0 shadow-xs"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-white/20 border border-white/40 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-white/85 uppercase tracking-wider truncate">
                      {homework.subject} · Class {homework.classSection}
                    </p>
                    <h3 className="text-base font-extrabold leading-snug line-clamp-2 mt-0.5">
                      {homework.title}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close homework"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4 safe-bottom">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFE4E6] text-[#E11D48] text-[11px] font-bold tabular-nums">
                  <Calendar className="w-3 h-3" />
                  Due: {homework.dueDate}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#0284C7] text-[11px] font-bold">
                  {homework.subject}
                </span>
                <span className="text-[11px] text-[#6B7280] font-medium ml-auto tabular-nums">
                  {new Date(homework.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.25 }}
                className="p-4 rounded-2xl bg-[#F5F6F8] text-sm text-[#1F2937] whitespace-pre-wrap leading-relaxed"
              >
                {homework.description}
              </motion.div>

              <p className="text-xs font-semibold text-[#6B7280]">
                Assigned by <span className="text-[#111827] font-bold">{homework.teacherName}</span>
              </p>

              {homework.attachmentUrl ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.14, duration: 0.25 }}
                >
                  <AttachmentPreviewCard
                    url={homework.attachmentUrl}
                    name={homework.attachmentName}
                    type={homework.attachmentType}
                    onNotify={onNotify}
                  />
                </motion.div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-[#F9FAFB] border border-black/[0.05] text-xs text-[#6B7280]">
                  No PDF or image attached to this homework.
                </div>
              )}

              {onToggleComplete && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onToggleComplete(homework.id)}
                  className={`w-full h-11 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                    isCompleted
                      ? 'bg-[#ECF7ED] text-[#3D8B41] border border-[#52A656]/40 hover:bg-[#DCFCE7]'
                      : 'bg-[#52A656] hover:bg-[#46944A] text-white shadow-xs'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isCompleted ? 'Marked as Completed ✓ (Tap to Undo)' : 'Mark Homework as Completed'}</span>
                </motion.button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// --- Standalone Attachment Viewer Sheet (For Direct Attachment Access) ---
export function AttachmentViewerSheet({
  attachment,
  onClose,
  onNotify,
}: {
  attachment: { url: string; name?: string; type?: string; title?: string } | null;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  return (
    <StudentBottomSheet
      open={Boolean(attachment)}
      title={attachment?.title || attachment?.name || 'Attachment'}
      subtitle={attachment?.name}
      onClose={onClose}
    >
      {attachment && (
        <AttachmentPreviewCard
          url={attachment.url}
          name={attachment.name}
          type={attachment.type}
          onNotify={onNotify}
        />
      )}
    </StudentBottomSheet>
  );
}
