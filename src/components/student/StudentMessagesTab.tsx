import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Megaphone,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { updateParentQuery } from '../../lib/firestoreService';
import { isNoticeExpired } from '../../lib/pdfAndWhatsApp';
import type {
  Homework,
  LeaveRequest,
  Notice,
  ParentQuery,
  UserAccount,
} from '../../types/school';

type MsgSubTab = 'INBOX' | 'TIMELINE' | 'SENT' | 'TEACHERS';
type InboxFilter = 'ALL' | 'TEACHER' | 'OFFICE' | 'UNREAD';

export function StudentMessagesTab({
  student,
  queries,
  notices,
  readNoticeIds,
  readQueryMap,
  homework,
  leaves,
  teachers,
  onOpenNotice,
  onOpenHomework,
  onMarkQueryRead,
  onComposeNew,
  onNotify,
}: {
  student: UserAccount;
  queries: ParentQuery[];
  notices: Notice[];
  readNoticeIds: string[];
  readQueryMap: Record<string, number>;
  homework: Homework[];
  leaves: LeaveRequest[];
  teachers: UserAccount[];
  onOpenNotice: (notice: Notice) => void;
  onOpenHomework: (hw: Homework) => void;
  onMarkQueryRead: (q: ParentQuery) => void;
  onComposeNew: (teacherId?: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [subTab, setSubTab] = useState<MsgSubTab>('INBOX');
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('ALL');
  const [search, setSearch] = useState('');
  const [activeQueryId, setActiveQueryId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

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

  const activeQuery = useMemo(
    () => queries.find((q) => q.id === activeQueryId) || null,
    [queries, activeQueryId]
  );

  const qSearch = search.trim().toLowerCase();

  const inboxItems = useMemo(() => {
    const noticeRows = activeNotices.map((n) => ({
      id: `ntc_${n.id}`,
      kind: 'NOTICE' as const,
      sender: n.authorName,
      authorId: n.authorId || '',
      role: n.authorRole,
      title: n.title,
      snippet: n.body,
      date: n.createdAt,
      queryId: '',
      isUnread: !readNoticeIds.includes(n.id),
      notice: n as Notice | undefined,
    }));
    const replyRows = queries
      .filter((q) => q.messages.some((m) => m.senderRole !== 'PARENT'))
      .map((q) => {
        const last = q.messages[q.messages.length - 1];
        const hasUnreadTeacherReply =
          Boolean(last && last.senderRole !== 'PARENT') &&
          (readQueryMap[q.id] || 0) < q.messages.length;
        return {
          id: `qry_${q.id}`,
          kind: 'QUERY' as const,
          sender: last?.senderName || q.teacherName || 'Teacher',
          authorId: q.teacherId || '',
          role: last?.senderRole || 'TEACHER',
          title: q.subject,
          snippet: last?.text || '',
          date: q.updatedAt,
          queryId: q.id,
          query: q as ParentQuery | undefined,
          isUnread: hasUnreadTeacherReply,
          notice: undefined as Notice | undefined,
        };
      });
    return [...replyRows, ...noticeRows]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((item) => {
        if (inboxFilter === 'TEACHER' && item.role !== 'TEACHER') return false;
        if (inboxFilter === 'OFFICE' && item.role === 'TEACHER') return false;
        if (inboxFilter === 'UNREAD' && !item.isUnread) return false;
        if (!qSearch) return true;
        return (
          item.sender.toLowerCase().includes(qSearch) ||
          item.title.toLowerCase().includes(qSearch) ||
          item.snippet.toLowerCase().includes(qSearch)
        );
      });
  }, [activeNotices, queries, readNoticeIds, readQueryMap, inboxFilter, qSearch]);

  const timelineItems = useMemo(() => {
    const items: {
      id: string;
      tag: string;
      title: string;
      body: string;
      date: string;
      tone: string;
      isUnread?: boolean;
      notice?: Notice;
      homework?: Homework;
    }[] = [];
    for (const n of activeNotices) {
      items.push({
        id: `t_n_${n.id}`,
        tag: n.authorRole === 'TEACHER' ? `Teacher · ${n.authorName}` : 'School Notice',
        title: n.title,
        body: n.body,
        date: n.createdAt,
        tone:
          n.authorRole === 'TEACHER'
            ? 'bg-[#ECF7ED] text-[#3D8B41]'
            : 'bg-[#FEF3C7] text-[#B45309]',
        isUnread: !readNoticeIds.includes(n.id),
        notice: n,
      });
    }
    for (const h of homework) {
      items.push({
        id: `t_h_${h.id}`,
        tag: h.subject,
        title: h.title,
        body: `Due ${h.dueDate} · ${h.description}`,
        date: h.createdAt,
        tone: 'bg-[#E0F2FE] text-[#0284C7]',
        homework: h,
      });
    }
    for (const l of leaves) {
      items.push({
        id: `t_l_${l.id}`,
        tag: `Leave ${l.status}`,
        title: `${l.fromDate} to ${l.toDate}`,
        body: l.reason,
        date: l.updatedAt || l.createdAt,
        tone:
          l.status === 'APPROVED'
            ? 'bg-[#ECF7ED] text-[#3D8B41]'
            : l.status === 'REJECTED'
            ? 'bg-[#FFE4E6] text-[#E11D48]'
            : 'bg-[#F3F4F6] text-[#4B5563]',
      });
    }
    return items
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter(
        (i) =>
          !qSearch ||
          i.title.toLowerCase().includes(qSearch) ||
          i.body.toLowerCase().includes(qSearch)
      );
  }, [activeNotices, homework, leaves, readNoticeIds, qSearch]);

  const filteredSent = useMemo(
    () =>
      queries.filter(
        (q) =>
          !qSearch ||
          q.subject.toLowerCase().includes(qSearch) ||
          (q.teacherName || '').toLowerCase().includes(qSearch)
      ),
    [queries, qSearch]
  );

  const classTeachers = useMemo(() => {
    const active = teachers.filter((t) => t.active);
    const assigned = active.filter((t) =>
      student.classSection ? t.assignedClasses?.includes(student.classSection) : false
    );
    const list = assigned.length > 0 ? assigned : active;
    return list.filter(
      (t) =>
        !qSearch ||
        t.fullName.toLowerCase().includes(qSearch) ||
        (t.subject || '').toLowerCase().includes(qSearch)
    );
  }, [teachers, student.classSection, qSearch]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuery || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await updateParentQuery(activeQuery.id, {
        messages: [
          ...activeQuery.messages,
          {
            senderRole: 'PARENT',
            senderName: student.parentName || student.fullName,
            text: replyText.trim(),
            sentAt: new Date().toISOString(),
          },
        ],
      });
      setReplyText('');
      onNotify('success', 'Reply sent.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleEscalate = async (q: ParentQuery) => {
    try {
      await updateParentQuery(q.id, { escalatedToPrincipal: true, status: 'ESCALATED' });
      onNotify('info', 'Escalated to the Principal for review.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to escalate.');
    }
  };

  // Thread Detail View
  if (activeQuery) {
    return (
      <div className="space-y-4">
        <div className="bg-[#52A656] text-white px-4 sm:px-6 pt-5 pb-4 rounded-b-[24px] lg:rounded-3xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveQueryId(null)}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold truncate">{activeQuery.subject}</h2>
              <p className="text-[11px] text-white/85 truncate">
                {activeQuery.teacherName || 'Class Teacher'} · {activeQuery.status}
              </p>
            </div>
          </div>
          {!activeQuery.escalatedToPrincipal && activeQuery.status !== 'RESOLVED' && (
            <button
              type="button"
              onClick={() => void handleEscalate(activeQuery)}
              className="px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Escalate</span>
            </button>
          )}
        </div>

        <div className="px-4 sm:px-6 lg:px-0 space-y-3">
          <div className="ecare-card p-4 space-y-3 min-h-[260px]">
            {activeQuery.messages.map((m, idx) => {
              const isParent = m.senderRole === 'PARENT';
              return (
                <div
                  key={`${m.sentAt}_${idx}`}
                  className={`flex flex-col ${isParent ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[10px] font-semibold text-[#6B7280] mb-1 px-1">
                    {m.senderName}
                  </span>
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                      isParent
                        ? 'bg-[#52A656] text-white rounded-br-sm'
                        : 'bg-[#F5F6F8] text-[#111827] rounded-bl-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              );
            })}
          </div>

          {activeQuery.status !== 'RESOLVED' && (
            <form onSubmit={handleSendReply} className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Type a reply…"
                className="flex-1 h-11 px-4 rounded-full bg-white border border-black/[0.08] text-xs text-[#111827] focus:outline-none focus:border-[#52A656]"
              />
              <button
                type="submit"
                disabled={sendingReply}
                className="h-11 px-5 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 relative pb-14">
      {/* Green Messages Header with 4 Sub-Tabs */}
      <div className="bg-[#52A656] text-white pt-5 rounded-b-[24px] lg:rounded-3xl overflow-hidden shadow-sm">
        <div className="px-4 sm:px-6 pb-3 flex items-center justify-between">
          <h1 className="text-lg font-extrabold tracking-tight">Messages</h1>
          <span className="text-xs font-semibold text-white/85">
            Class {student.classSection || '—'}
          </span>
        </div>

        <div className="grid grid-cols-4 px-2">
          {([
            { key: 'INBOX', label: 'Inbox' },
            { key: 'TIMELINE', label: 'Timeline' },
            { key: 'SENT', label: 'Sent' },
            { key: 'TEACHERS', label: 'Teachers' },
          ] as const).map((t) => {
            const active = subTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSubTab(t.key)}
                className={`py-2.5 text-xs font-bold relative transition-opacity ${
                  active ? 'text-white opacity-100' : 'text-white/75 opacity-80'
                }`}
              >
                <span>{t.label}</span>
                {active && (
                  <motion.span
                    layoutId="msg-subtab-indicator"
                    className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-white"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Bar & Inbox Filter Pills */}
      <div className="px-4 sm:px-6 lg:px-0 space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search messages, notices, or teachers…"
            className="w-full h-11 pl-10 pr-4 rounded-full bg-white border border-black/[0.06] text-xs text-[#111827] shadow-xs focus:outline-none focus:border-[#52A656]"
          />
        </div>

        {subTab === 'INBOX' && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {([
              { key: 'ALL', label: 'All' },
              { key: 'TEACHER', label: 'Teachers' },
              { key: 'OFFICE', label: 'Principal / Office' },
              { key: 'UNREAD', label: 'Unread' },
            ] as const).map((pill) => {
              const active = inboxFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setInboxFilter(pill.key)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#52A656] text-white shadow-xs'
                      : 'bg-white text-[#4B5563] border border-black/[0.06] hover:border-[#52A656]/30'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Tab Content */}
      <div className="px-4 sm:px-6 lg:px-0 space-y-2.5">
        {subTab === 'INBOX' &&
          (inboxItems.length === 0 ? (
            <div className="ecare-card p-8 text-center text-xs text-[#6B7280]">
              {inboxFilter === 'UNREAD'
                ? 'All caught up! No unread notices or messages.'
                : 'No inbox messages match your filter.'}
            </div>
          ) : (
            inboxItems.map((row) => {
              const avatar = row.sender
                .split(/\s+/)
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              const photo =
                teacherPhotoMap.get(row.authorId.trim().toUpperCase()) ||
                teacherPhotoMap.get(row.sender.trim().toLowerCase());
              return (
                <motion.button
                  key={row.id}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    if (row.kind === 'QUERY' && row.queryId) {
                      if (row.query) onMarkQueryRead(row.query);
                      setActiveQueryId(row.queryId);
                    } else if (row.kind === 'NOTICE' && row.notice) {
                      onOpenNotice(row.notice);
                    }
                  }}
                  className="ecare-card p-4 w-full text-left flex items-start gap-3 hover:border-[#52A656]/30 transition-colors"
                >
                  <div
                    className={`relative w-10 h-10 rounded-full font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden ${
                      row.kind === 'NOTICE'
                        ? 'bg-[#FEF3C7] text-[#D97706]'
                        : 'bg-[#ECF7ED] text-[#52A656]'
                    }`}
                  >
                    {photo ? (
                      <img
                        src={photo}
                        alt={row.sender}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : row.kind === 'NOTICE' ? (
                      <Megaphone className="w-4 h-4" />
                    ) : (
                      avatar
                    )}
                    {row.isUnread && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#EF4444] ring-2 ring-white" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-xs font-extrabold text-[#111827] truncate">
                          {row.sender}
                        </p>
                        {row.isUnread && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[9px] font-extrabold shrink-0">
                            NEW
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-[#9CA3AF] shrink-0">
                        {new Date(row.date).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#374151] truncate mt-0.5">
                      {row.title}
                    </p>
                    <p className="text-[11px] text-[#6B7280] line-clamp-2 mt-0.5">{row.snippet}</p>
                    {row.notice?.attachmentUrl && (
                      <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[10px] font-bold">
                        <Paperclip className="w-3 h-3" />
                        <span className="truncate max-w-[160px]">
                          {row.notice.attachmentName || 'Attachment'}
                        </span>
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })
          ))}

        {subTab === 'TIMELINE' &&
          (timelineItems.length === 0 ? (
            <div className="ecare-card p-8 text-center text-xs text-[#6B7280]">
              Your school timeline will show notices, homework, and leave updates here.
            </div>
          ) : (
            timelineItems.map((item) => {
              const clickable = Boolean(item.notice || item.homework);
              const handleActivate = () => {
                if (item.notice) onOpenNotice(item.notice);
                else if (item.homework) onOpenHomework(item.homework);
              };
              return (
                <div
                  key={item.id}
                  onClick={clickable ? handleActivate : undefined}
                  role={clickable ? 'button' : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleActivate();
                          }
                        }
                      : undefined
                  }
                  className={`ecare-card p-4 space-y-1.5 ${
                    clickable ? 'cursor-pointer hover:border-[#52A656]/30 transition-colors' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.tone}`}>
                        {item.tag}
                      </span>
                      {item.isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                      )}
                    </div>
                    <span className="text-[10px] text-[#9CA3AF]">
                      {new Date(item.date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[#111827]">{item.title}</p>
                  <p className="text-[11px] text-[#6B7280] leading-relaxed">{item.body}</p>
                  {(item.notice?.attachmentUrl || item.homework?.attachmentUrl) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECF7ED] text-[#3D8B41] text-[10px] font-bold">
                      <Paperclip className="w-3 h-3" />
                      <span>
                        {item.notice?.attachmentName ||
                          item.homework?.attachmentName ||
                          'View Attachment'}
                      </span>
                    </span>
                  )}
                </div>
              );
            })
          ))}

        {subTab === 'SENT' &&
          (filteredSent.length === 0 ? (
            <div className="ecare-card p-8 text-center text-xs text-[#6B7280]">
              You haven&apos;t sent any messages yet. Tap + to contact your teacher.
            </div>
          ) : (
            filteredSent.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  onMarkQueryRead(q);
                  setActiveQueryId(q.id);
                }}
                className="ecare-card p-4 w-full text-left flex items-start justify-between gap-3 hover:border-[#52A656]/30 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#ECF7ED] text-[#52A656] flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#111827] truncate">{q.subject}</p>
                    <p className="text-[11px] text-[#6B7280] truncate">
                      To: {q.teacherName || 'Class Teacher'}
                    </p>
                    <p className="text-[11px] text-[#4B5563] line-clamp-1 mt-1">
                      {q.messages[q.messages.length - 1]?.text}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    q.status === 'RESOLVED'
                      ? 'bg-[#ECF7ED] text-[#3D8B41]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  {q.status}
                </span>
              </button>
            ))
          ))}

        {subTab === 'TEACHERS' &&
          (classTeachers.length === 0 ? (
            <div className="ecare-card p-8 text-center text-xs text-[#6B7280]">
              No active teachers listed yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {classTeachers.map((t) => {
                const av = t.fullName
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <div
                    key={t.id}
                    className="ecare-card p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-full bg-[#ECF7ED] text-[#52A656] font-extrabold text-xs flex items-center justify-center shrink-0 overflow-hidden border border-[#52A656]/25">
                        {t.photoUrl ? (
                          <img
                            src={t.photoUrl}
                            alt={t.fullName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          av || <Users className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#111827] truncate">{t.fullName}</p>
                        <p className="text-[11px] text-[#6B7280] truncate">
                          {t.subject || 'Faculty'} · {t.loginId}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onComposeNew(t.loginId)}
                      className="px-3.5 py-2 rounded-full border border-[#52A656] text-[#52A656] hover:bg-[#ECF7ED] text-[11px] font-bold shrink-0"
                    >
                      Message
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
      </div>

      {/* Floating Green '+' Compose FAB */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.92 }}
        onClick={() => onComposeNew()}
        aria-label="Compose new message"
        className="fixed right-5 bottom-24 lg:bottom-8 z-30 w-14 h-14 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white shadow-lg flex items-center justify-center no-print"
      >
        <Plus className="w-6 h-6" />
      </motion.button>
    </div>
  );
}
