import React, { useState } from 'react';
import { Paperclip, Pin, Send, Trash2, Upload } from 'lucide-react';
import {
  appendAuditLog,
  createNotice,
  deleteNotice,
  updateNotice,
  uploadNoticeFile,
} from '../../lib/firestoreService';
import {
  buildNoticeWhatsAppText,
  buildWhatsAppHref,
  computeExpiryDate,
  isNoticeExpired,
} from '../../lib/pdfAndWhatsApp';
import { downloadAttachmentFile } from '../../lib/platform';
import type { Notice, NoticeExpiryPreset, UserAccount } from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function PrincipalNoticesTab({
  principal,
  classSections,
  notices,
  onNotify,
}: {
  principal: UserAccount;
  classSections: string[];
  notices: Notice[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetClass, setTargetClass] = useState('ALL');
  const [expiry, setExpiry] = useState<NoticeExpiryPreset>('7d');
  const [pinned, setPinned] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      onNotify('error', 'Enter a notice title and body.');
      return;
    }
    setBusy(true);
    try {
      let attachmentUrl = '';
      let attachmentName = '';
      let attachmentType = '';
      if (file) {
        const uploaded = await uploadNoticeFile(file);
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.name;
        attachmentType = uploaded.type;
      }
      const created = await createNotice({
        title: title.trim(),
        body: body.trim(),
        targetClass,
        expiryPreset: expiry,
        expiryDate: computeExpiryDate(expiry),
        pinned,
        attachmentUrl: attachmentUrl || undefined,
        attachmentName: attachmentName || undefined,
        attachmentType: attachmentType || undefined,
        authorId: principal.loginId,
        authorName: principal.fullName,
        authorRole: 'PRINCIPAL',
        whatsappSent: false,
      });
      await appendAuditLog({
        action: 'PRINCIPAL_PUBLISH_NOTICE',
        actorId: principal.loginId,
        actorRole: 'PRINCIPAL',
        targetType: 'notice',
        targetId: created.id,
        summary: `Published circular "${title.trim()}" for ${targetClass === 'ALL' ? 'All Classes' : `Class ${targetClass}`}`,
      });
      setTitle('');
      setBody('');
      setFile(null);
      onNotify('success', 'Official circular published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to publish circular.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
      <form onSubmit={handlePublish} className="card-soft p-6 space-y-4 lg:col-span-2 h-fit">
        <h3 className="text-base font-bold text-[#111827]">Publish Official Circular</h3>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Circular headline"
          className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
        />

        <textarea
          rows={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write official school notice for parents & students…"
          className="w-full p-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
        />

        <div className="grid grid-cols-2 gap-3">
          <select
            value={targetClass}
            onChange={(e) => setTargetClass(e.target.value)}
            className="h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold"
          >
            <option value="ALL">All Classes</option>
            {classSections.map((c) => (
              <option key={c} value={c}>
                Class {c}
              </option>
            ))}
          </select>

          <select
            value={expiry}
            onChange={(e) => setExpiry(e.target.value as NoticeExpiryPreset)}
            className="h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold"
          >
            <option value="24h">24 Hours</option>
            <option value="3d">3 Days</option>
            <option value="7d">7 Days</option>
            <option value="permanent">Permanent</option>
          </select>
        </div>

        <label className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#FAF9F6] border border-dashed border-black/15 cursor-pointer text-xs font-semibold text-[#4B5563]">
          <span className="inline-flex items-center gap-2 truncate">
            <Upload className="w-4 h-4 text-[#4F46E5] shrink-0" />
            <span className="truncate">{file ? file.name : 'Attach Circular PDF or Image (optional)'}</span>
          </span>
          <input
            type="file"
            accept=".pdf,image/*,.doc,.docx"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="hidden"
          />
        </label>

        <label className="flex items-center gap-2.5 text-xs font-semibold text-[#111827] cursor-pointer">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="w-4 h-4 accent-[#312E81]"
          />
          <span>Pin urgent notice to top of all student portals</span>
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full h-12 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Send className="w-4 h-4" />
          <span>{busy ? 'Publishing…' : 'Publish Circular'}</span>
        </button>
      </form>

      <div className="space-y-3 lg:col-span-3">
        <h3 className="text-sm font-bold text-[#111827] px-1">
          All School & Teacher Notices ({notices.length})
        </h3>
        {notices.length === 0 ? (
          <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
            No notices published yet.
          </div>
        ) : (
          notices.map((n) => {
            const expired = isNoticeExpired(n);
            return (
              <div key={n.id} className="card-soft p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {n.pinned && <StatusBadge tone="amber" label="Pinned" />}
                    <StatusBadge
                      tone="indigo"
                      label={n.targetClass === 'ALL' ? 'All Classes' : `Class ${n.targetClass}`}
                    />
                    {expired && <StatusBadge tone="neutral" label="Expired" />}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void updateNotice(n.id, { pinned: !n.pinned })}
                      aria-label="Toggle pin"
                      className={`p-2 rounded-xl ${
                        n.pinned ? 'bg-[#FFF7ED] text-[#EA580C]' : 'text-[#9CA3AF] hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteNotice(n.id);
                        onNotify('info', 'Notice deleted.');
                      }}
                      aria-label="Delete notice"
                      className="p-2 rounded-xl text-[#9CA3AF] hover:text-[#E11D48] hover:bg-[#FFF1F2]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <h4 className="text-sm font-bold text-[#111827]">{n.title}</h4>
                <p className="text-xs text-[#4B5563] whitespace-pre-wrap">{n.body}</p>
                {n.attachmentUrl && (
                  <button
                    type="button"
                    onClick={() => void downloadAttachmentFile(n.attachmentUrl!, n.attachmentName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF2FF] text-[#312E81] text-xs font-bold hover:bg-[#E0E7FF]"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span className="truncate max-w-[220px]">{n.attachmentName || 'Download Attachment'}</span>
                  </button>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  <span className="text-[11px] text-[#9CA3AF]">
                    By {n.authorName} ({n.authorRole})
                  </span>
                  <a
                    href={buildWhatsAppHref(undefined, buildNoticeWhatsAppText(n))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-bold text-[#059669] hover:underline"
                  >
                    WhatsApp Broadcast →
                  </a>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
