import React, { useState } from 'react';
import { Camera, KeyRound, Loader2, Power, Send, Trash2, UserPlus } from 'lucide-react';
import {
  appendAuditLog,
  createOrUpdateUserAccount,
  deleteUserAccount,
  generatePin,
  patchUserAccount,
  uploadProfilePhoto,
} from '../../lib/firestoreService';
import {
  SUBJECT_LIST,
  SUPER_ADMIN_EMAIL,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function AdminTeachersSection({
  teachers,
  classSections,
  onOpenSlip,
  onNotify,
}: {
  teachers: UserAccount[];
  classSections: string[];
  onOpenSlip: (user: UserAccount) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const nextId = `TCH${String(teachers.length + 1).padStart(3, '0')}`;
  const [fullName, setFullName] = useState('');
  const [loginId, setLoginId] = useState(nextId);
  const [pin, setPin] = useState(() => generatePin(4));
  const [subject, setSubject] = useState<string>(SUBJECT_LIST[0]);
  const [phone, setPhone] = useState('');
  const [selectedClasses, setSelectedClasses] = useState<string[]>([classSections[0] || '1-A']);
  const [canPostNotices, setCanPostNotices] = useState(true);
  const [canSendWhatsApp, setCanSendWhatsApp] = useState(true);
  const [canEditMarks, setCanEditMarks] = useState(true);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleClass = (cls: string) => {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !loginId.trim()) {
      onNotify('error', 'Enter Teacher name and ID.');
      return;
    }
    setBusy(true);
    try {
      const cleanId = loginId.trim().toUpperCase();
      let photoUrl = '';
      if (photoFile) {
        photoUrl = await uploadProfilePhoto(photoFile, 'TEACHER', cleanId);
      }
      const created = await createOrUpdateUserAccount({
        role: 'TEACHER',
        loginId: cleanId,
        pinOrPassword: pin.trim() || generatePin(4),
        fullName: fullName.trim(),
        subject,
        assignedClasses: selectedClasses,
        parentWhatsApp: phone.trim(),
        photoUrl,
        permissions: { canPostNotices, canSendWhatsApp, canEditMarks },
        active: true,
        createdBy: SUPER_ADMIN_EMAIL,
      });
      await appendAuditLog({
        action: 'CREATE_TEACHER',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'user',
        targetId: created.loginId,
        summary: `Saved teacher ${created.fullName} (${created.loginId}) for ${selectedClasses.join(', ')}`,
      });
      setFullName('');
      setPhotoFile(null);
      setLoginId(`TCH${String(teachers.length + 2).padStart(3, '0')}`);
      setPin(generatePin(4));
      onOpenSlip(created);
      onNotify('success', `Teacher ${created.fullName} (${created.loginId}) saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save teacher.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTeacherPhoto = async (teacher: UserAccount, file: File) => {
    setUploadingPhotoId(teacher.id);
    try {
      const photoUrl = await uploadProfilePhoto(file, 'TEACHER', teacher.loginId);
      await patchUserAccount(teacher.id, { photoUrl });
      onNotify('success', `Profile photo updated for ${teacher.fullName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingPhotoId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
      <form onSubmit={handleCreate} className="card-soft p-6 space-y-4 lg:col-span-2 h-fit">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#4F46E5]" />
          <h3 className="text-base font-bold text-[#111827]">Create Teacher Account</h3>
        </div>
        <input
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Teacher Full Name"
          className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            type="text"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="TCH001"
            className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-mono uppercase"
          />
          <input
            type="text"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="4-digit PIN"
            className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-mono tabular-nums"
          />
        </div>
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
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="WhatsApp (opt.)"
            className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#4B5563]">Assign Classes</p>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-xl bg-[#FAF9F6]">
            {classSections.map((cls) => {
              const active = selectedClasses.includes(cls);
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => toggleClass(cls)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    active ? 'bg-[#312E81] text-white' : 'bg-white text-[#4B5563]'
                  }`}
                >
                  {cls}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-xs font-semibold text-[#111827]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={canPostNotices}
              onChange={(e) => setCanPostNotices(e.target.checked)}
              className="accent-[#312E81]"
            />
            <span>Notices</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={canSendWhatsApp}
              onChange={(e) => setCanSendWhatsApp(e.target.checked)}
              className="accent-[#312E81]"
            />
            <span>WhatsApp</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={canEditMarks}
              onChange={(e) => setCanEditMarks(e.target.checked)}
              className="accent-[#312E81]"
            />
            <span>Edit Marks</span>
          </label>
        </div>

        <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-dashed border-black/15 cursor-pointer text-xs font-semibold text-[#4B5563]">
          <span className="inline-flex items-center gap-2 truncate">
            <Camera className="w-4 h-4 text-[#52A656] shrink-0" />
            <span className="truncate">
              {photoFile ? photoFile.name : 'Upload Teacher Profile Photo (optional)'}
            </span>
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
            className="hidden"
          />
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full h-12 rounded-2xl bg-[#312E81] text-white text-sm font-bold disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Create Teacher & Generate Slip'}
        </button>
      </form>

      <div className="space-y-3 lg:col-span-3">
        <h3 className="text-sm font-bold text-[#111827] px-1">Teachers ({teachers.length})</h3>
        {teachers.length === 0 ? (
          <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
            No teachers created yet.
          </div>
        ) : (
          teachers.map((t) => {
            const av = t.fullName
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            return (
              <div key={t.id} className="card-soft p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  {t.photoUrl ? (
                    <img
                      src={t.photoUrl}
                      alt={t.fullName}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-full object-cover border-2 border-[#52A656]/40 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-[#ECF7ED] text-[#52A656] font-extrabold text-xs flex items-center justify-center shrink-0">
                      {av}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[#111827] truncate">{t.fullName}</p>
                      <StatusBadge tone={t.active ? 'emerald' : 'rose'} label={t.active ? 'Active' : 'Off'} />
                    </div>
                    <p className="text-xs text-[#6B7280] font-mono tabular-nums mt-0.5">
                      {t.loginId} · PIN {t.pinOrPassword} · {t.subject || 'Faculty'}
                    </p>
                    <p className="text-[11px] text-[#4B5563] mt-0.5">
                      Classes: {(t.assignedClasses || []).join(', ') || 'None'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <label
                    title="Upload / Change Teacher Photo"
                    className="px-2.5 py-2 rounded-xl bg-[#ECF7ED] text-[#3D8B41] text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#52A656] hover:text-white transition-colors"
                  >
                    {uploadingPhotoId === t.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>{t.photoUrl ? 'Photo' : 'Add Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUpdateTeacherPhoto(t, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => onOpenSlip(t)}
                    className="px-3 py-2 rounded-xl bg-[#EEF2FF] text-[#312E81] text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Slip</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const nextPin = generatePin(4);
                        await patchUserAccount(t.id, { pinOrPassword: nextPin });
                        onOpenSlip({ ...t, pinOrPassword: nextPin });
                        onNotify('success', `PIN reset for ${t.fullName}.`);
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Unable to reset Teacher PIN.');
                      }
                    }}
                    aria-label="Reset PIN"
                    className="p-2 rounded-xl bg-[#FAF9F6] text-[#4B5563]"
                  >
                    <KeyRound className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await patchUserAccount(t.id, { active: !t.active });
                        onNotify('info', `${t.fullName} ${t.active ? 'deactivated' : 'activated'}.`);
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Unable to update Teacher status.');
                      }
                    }}
                    aria-label="Toggle active"
                    className="p-2 rounded-xl bg-[#FAF9F6] text-[#4B5563]"
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteUserAccount(t.id);
                        onNotify('info', `Deleted Teacher ${t.fullName}.`);
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Unable to delete Teacher.');
                      }
                    }}
                    aria-label="Delete teacher"
                    className="p-2 rounded-xl bg-[#FFF1F2] text-[#E11D48]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
