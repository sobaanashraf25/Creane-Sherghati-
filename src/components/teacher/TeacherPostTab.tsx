import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Megaphone,
  Paperclip,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  appendAuditLog,
  createHomework,
  createNotice,
  deleteHomework,
  deleteNotice,
  uploadHomeworkFile,
  uploadNoticeFile,
} from '../../lib/firestoreService';
import {
  buildNoticeWhatsAppText,
  buildWhatsAppHref,
  computeExpiryDate,
  getTodayIST,
} from '../../lib/pdfAndWhatsApp';
import { downloadAttachmentFile } from '../../lib/platform';
import {
  normalizeClassKey,
  SUBJECT_LIST,
  type Homework,
  type Notice,
  type NoticeExpiryPreset,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function TeacherPostTab({
  teacher,
  activeClass,
  homework,
  notices,
  onNotify,
}: {
  teacher: UserAccount;
  activeClass: string;
  homework: Homework[];
  notices: Notice[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [sub, setSub] = useState<'HOMEWORK' | 'NOTICE'>('HOMEWORK');

  // Homework form
  const [subject, setSubject] = useState<string>(teacher.subject || SUBJECT_LIST[0]);
  const [hwTitle, setHwTitle] = useState('');
  const [hwDesc, setHwDesc] = useState('');
  const [dueDate, setDueDate] = useState(getTodayIST());
  const [file, setFile] = useState<File | null>(null);
  const [postingHw, setPostingHw] = useState(false);

  // Notice form
  const [ntcTitle, setNtcTitle] = useState('');
  const [ntcBody, setNtcBody] = useState('');
  const [expiry, setExpiry] = useState<NoticeExpiryPreset>('7d');
  const [ntcFile, setNtcFile] = useState<File | null>(null);
  const [postingNtc, setPostingNtc] = useState(false);

  const myHomework = homework.filter(
    (h) =>
      normalizeClassKey(h.classSection) === normalizeClassKey(activeClass) &&
      h.teacherId === teacher.loginId
  );
  const myNotices = notices.filter(
    (n) => n.authorId === teacher.loginId
  );

  const handlePostHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwTitle.trim() || !hwDesc.trim()) {
      onNotify('error', 'Enter homework title and instructions.');
      return;
    }
    setPostingHw(true);
    try {
      let attachmentUrl = '';
      let attachmentName = '';
      let attachmentType = '';
      if (file) {
        const uploaded = await uploadHomeworkFile(file, activeClass);
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.name;
        attachmentType = uploaded.type;
      }
      const created = await createHomework({
        classSection: activeClass,
        subject,
        title: hwTitle.trim(),
        description: hwDesc.trim(),
        dueDate,
        attachmentUrl: attachmentUrl || undefined,
        attachmentName: attachmentName || undefined,
        attachmentType: attachmentType || undefined,
        teacherId: teacher.loginId,
        teacherName: teacher.fullName,
      });
      await appendAuditLog({
        action: 'POST_HOMEWORK',
        actorId: teacher.loginId,
        actorRole: 'TEACHER',
        targetType: 'homework',
        targetId: created.id,
        summary: `Posted ${subject} homework for Class ${activeClass}: ${hwTitle.trim()}`,
      });
      setHwTitle('');
      setHwDesc('');
      setFile(null);
      onNotify('success', `Homework posted to Class ${activeClass}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to post homework.');
    } finally {
      setPostingHw(false);
    }
  };

  const handlePostNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacher.permissions?.canPostNotices) {
      onNotify('error', 'Notice posting is disabled for your account.');
      return;
    }
    if (!ntcTitle.trim() || !ntcBody.trim()) {
      onNotify('error', 'Enter notice title and message.');
      return;
    }
    setPostingNtc(true);
    try {
      let attachmentUrl = '';
      let attachmentName = '';
      let attachmentType = '';
      if (ntcFile) {
        const uploaded = await uploadNoticeFile(ntcFile);
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.name;
        attachmentType = uploaded.type;
      }
      const created = await createNotice({
        title: ntcTitle.trim(),
        body: ntcBody.trim(),
        targetClass: activeClass,
        expiryPreset: expiry,
        expiryDate: computeExpiryDate(expiry),
        pinned: false,
        attachmentUrl: attachmentUrl || undefined,
        attachmentName: attachmentName || undefined,
        attachmentType: attachmentType || undefined,
        authorId: teacher.loginId,
        authorName: teacher.fullName,
        authorRole: 'TEACHER',
        whatsappSent: false,
      });
      await appendAuditLog({
        action: 'POST_CLASS_NOTICE',
        actorId: teacher.loginId,
        actorRole: 'TEACHER',
        targetType: 'notice',
        targetId: created.id,
        summary: `Posted Class ${activeClass} notice: ${ntcTitle.trim()}`,
      });
      setNtcTitle('');
      setNtcBody('');
      setNtcFile(null);
      onNotify('success', `Notice published to Class ${activeClass}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to publish notice.');
    } finally {
      setPostingNtc(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="p-1.5 rounded-2xl bg-[#F3F2EE] inline-grid grid-cols-2 gap-1">
        {([
          { key: 'HOMEWORK', label: 'Homework', icon: BookOpen },
          { key: 'NOTICE', label: 'Class Notice', icon: Megaphone },
        ] as const).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSub(item.key)}
              className={`relative px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                sub === item.key ? 'text-[#111827]' : 'text-[#6B7280]'
              }`}
            >
              {sub === item.key && (
                <motion.span layoutId="teacher-post-seg" className="absolute inset-0 rounded-xl bg-white shadow-xs" />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {sub === 'HOMEWORK' ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <form onSubmit={handlePostHomework} className="card-soft p-6 space-y-4 lg:col-span-2">
            <h3 className="text-base font-bold text-[#111827]">Assign Homework · Class {activeClass}</h3>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold"
              >
                {SUBJECT_LIST.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold tabular-nums"
              />
            </div>
            <input
              type="text"
              value={hwTitle}
              onChange={(e) => setHwTitle(e.target.value)}
              placeholder="Topic / Chapter title"
              className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
            />
            <textarea
              rows={4}
              value={hwDesc}
              onChange={(e) => setHwDesc(e.target.value)}
              placeholder="Write clear homework instructions…"
              className="w-full p-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
            />
            <label className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#FAF9F6] border border-dashed border-black/15 cursor-pointer text-xs font-semibold text-[#4B5563]">
              <span className="inline-flex items-center gap-2 truncate">
                <Upload className="w-4 h-4 text-[#4F46E5] shrink-0" />
                <span className="truncate">{file ? file.name : 'Attach PDF or Image (optional)'}</span>
              </span>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
            <button
              type="submit"
              disabled={postingHw}
              className="w-full h-12 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>{postingHw ? 'Publishing…' : 'Publish Homework'}</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-3">
            <h3 className="text-sm font-bold text-[#111827] px-1">
              Your Posted Homework ({myHomework.length})
            </h3>
            {myHomework.length === 0 ? (
              <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
                No homework posted for Class {activeClass} yet.
              </div>
            ) : (
              myHomework.map((hw) => (
                <div key={hw.id} className="card-soft p-5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusBadge tone="indigo" label={hw.subject} />
                        <span className="text-xs text-[#6B7280] tabular-nums">Due {hw.dueDate}</span>
                      </div>
                      <h4 className="text-sm font-bold text-[#111827] mt-1.5">{hw.title}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteHomework(hw.id);
                          onNotify('info', 'Homework deleted.');
                        } catch (err) {
                          onNotify('error', err instanceof Error ? err.message : 'Unable to delete homework.');
                        }
                      }}
                      aria-label="Delete homework"
                      className="p-2 rounded-xl text-[#9CA3AF] hover:text-[#E11D48] hover:bg-[#FFF1F2]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[#4B5563] whitespace-pre-wrap">{hw.description}</p>
                  {hw.attachmentUrl && (
                    <button
                      type="button"
                      onClick={() => void downloadAttachmentFile(hw.attachmentUrl!, hw.attachmentName)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#4F46E5] hover:underline"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{hw.attachmentName || 'Download Attachment'}</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <form onSubmit={handlePostNotice} className="card-soft p-6 space-y-4 lg:col-span-2">
            <h3 className="text-base font-bold text-[#111827]">Post Notice · Class {activeClass}</h3>
            {!teacher.permissions?.canPostNotices ? (
              <p className="text-xs text-[#EA580C] bg-[#FFF7ED] p-4 rounded-2xl">
                Notice publishing is currently disabled by Super Admin for your account.
              </p>
            ) : (
              <>
                <input
                  type="text"
                  value={ntcTitle}
                  onChange={(e) => setNtcTitle(e.target.value)}
                  placeholder="Notice headline"
                  className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
                />
                <textarea
                  rows={4}
                  value={ntcBody}
                  onChange={(e) => setNtcBody(e.target.value)}
                  placeholder="Write announcement for parents and students…"
                  className="w-full p-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
                />
                <select
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value as NoticeExpiryPreset)}
                  className="w-full h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold"
                >
                  <option value="24h">Expires in 24 Hours</option>
                  <option value="3d">Expires in 3 Days</option>
                  <option value="7d">Expires in 7 Days</option>
                  <option value="permanent">Permanent Notice</option>
                </select>
                <label className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#FAF9F6] border border-dashed border-black/15 cursor-pointer text-xs font-semibold text-[#4B5563]">
                  <span className="inline-flex items-center gap-2 truncate">
                    <Upload className="w-4 h-4 text-[#4F46E5] shrink-0" />
                    <span className="truncate">
                      {ntcFile ? ntcFile.name : 'Attach PDF or Image (optional)'}
                    </span>
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/*,.doc,.docx"
                    onChange={(e) => setNtcFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <button
                  type="submit"
                  disabled={postingNtc}
                  className="w-full h-12 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{postingNtc ? 'Publishing…' : 'Publish Class Notice'}</span>
                </button>
              </>
            )}
          </form>

          <div className="space-y-3 lg:col-span-3">
            <h3 className="text-sm font-bold text-[#111827] px-1">
              Your Notices ({myNotices.length})
            </h3>
            {myNotices.length === 0 ? (
              <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
                Notices you publish will appear here.
              </div>
            ) : (
              myNotices.map((n) => (
                <div key={n.id} className="card-soft p-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <StatusBadge tone="neutral" label={`Class ${n.targetClass}`} />
                      <h4 className="text-sm font-bold text-[#111827] mt-1.5">{n.title}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await deleteNotice(n.id);
                          onNotify('info', 'Notice deleted.');
                        } catch (err) {
                          onNotify('error', err instanceof Error ? err.message : 'Unable to delete notice.');
                        }
                      }}
                      aria-label="Delete notice"
                      className="p-2 rounded-xl text-[#9CA3AF] hover:text-[#E11D48] hover:bg-[#FFF1F2]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[#4B5563] whitespace-pre-wrap">{n.body}</p>
                  {n.attachmentUrl && (
                    <button
                      type="button"
                      onClick={() => void downloadAttachmentFile(n.attachmentUrl!, n.attachmentName)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4F46E5] hover:underline"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{n.attachmentName || 'Download Attachment'}</span>
                    </button>
                  )}
                  {teacher.permissions?.canSendWhatsApp && (
                    <a
                      href={buildWhatsAppHref(undefined, buildNoticeWhatsAppText(n))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669]"
                    >
                      <span>Share on WhatsApp →</span>
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
