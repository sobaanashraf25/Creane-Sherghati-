import React, { useState } from 'react';
import { KeyRound, Power, Send, Trash2, UserPlus } from 'lucide-react';
import {
  appendAuditLog,
  createOrUpdateUserAccount,
  deleteUserAccount,
  generatePin,
  patchUserAccount,
} from '../../lib/firestoreService';
import { SUPER_ADMIN_EMAIL, type UserAccount } from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function AdminPrincipalSection({
  principals,
  onOpenSlip,
  onNotify,
}: {
  principals: UserAccount[];
  onOpenSlip: (user: UserAccount) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [loginId, setLoginId] = useState('PRN001');
  const [pin, setPin] = useState(() => generatePin(6));
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !loginId.trim() || pin.trim().length < 4) {
      onNotify('error', 'Enter Principal name, ID, and at least a 4-digit PIN.');
      return;
    }
    setBusy(true);
    try {
      const created = await createOrUpdateUserAccount({
        role: 'PRINCIPAL',
        loginId: loginId.trim().toUpperCase(),
        pinOrPassword: pin.trim(),
        fullName: fullName.trim(),
        parentWhatsApp: phone.trim(),
        active: true,
        createdBy: SUPER_ADMIN_EMAIL,
      });
      await appendAuditLog({
        action: 'CREATE_PRINCIPAL',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'user',
        targetId: created.loginId,
        summary: `Created/updated Principal account ${created.fullName} (${created.loginId})`,
      });
      setFullName('');
      setPin(generatePin(6));
      onOpenSlip(created);
      onNotify('success', `Principal ${created.fullName} (${created.loginId}) saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to create Principal.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (p: UserAccount) => {
    try {
      await patchUserAccount(p.id, { active: !p.active });
      onNotify('info', `${p.fullName} ${p.active ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update Principal status.');
    }
  };

  const handleResetPin = async (p: UserAccount) => {
    try {
      const nextPin = generatePin(6);
      await patchUserAccount(p.id, { pinOrPassword: nextPin });
      onOpenSlip({ ...p, pinOrPassword: nextPin });
      onNotify('success', `PIN reset for ${p.fullName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to reset Principal PIN.');
    }
  };

  const handleDelete = async (p: UserAccount) => {
    try {
      await deleteUserAccount(p.id);
      onNotify('info', `Deleted Principal account ${p.fullName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete Principal.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
      <form onSubmit={handleCreate} className="card-soft p-6 space-y-4 lg:col-span-2 h-fit">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#4F46E5]" />
          <h3 className="text-base font-bold text-[#111827]">Create / Update Principal</h3>
        </div>
        <input
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Principal Full Name"
          className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            type="text"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="PRN001"
            className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-mono uppercase"
          />
          <input
            type="text"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="6-digit PIN"
            className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-mono tabular-nums"
          />
        </div>
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="WhatsApp Number (optional)"
          className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm tabular-nums"
        />
        <button
          type="submit"
          disabled={busy}
          className="w-full h-12 rounded-2xl bg-[#312E81] text-white text-sm font-bold disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save Principal Account'}
        </button>
      </form>

      <div className="space-y-3 lg:col-span-3">
        <h3 className="text-sm font-bold text-[#111827] px-1">
          Principal Accounts ({principals.length})
        </h3>
        {principals.length === 0 ? (
          <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
            No Principal account created yet. Use the form to create PRN001.
          </div>
        ) : (
          principals.map((p) => (
            <div key={p.id} className="card-soft p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-[#111827]">{p.fullName}</p>
                  <StatusBadge tone={p.active ? 'emerald' : 'rose'} label={p.active ? 'Active' : 'Inactive'} />
                </div>
                <p className="text-xs text-[#6B7280] font-mono tabular-nums mt-0.5">
                  ID: {p.loginId} · PIN: {p.pinOrPassword}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenSlip(p)}
                  className="px-3 py-2 rounded-xl bg-[#EEF2FF] text-[#312E81] text-xs font-bold inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetPin(p)}
                  aria-label="Reset PIN"
                  className="p-2 rounded-xl bg-[#FAF9F6] text-[#4B5563] hover:text-[#111827]"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleActive(p)}
                  aria-label="Toggle active"
                  className="p-2 rounded-xl bg-[#FAF9F6] text-[#4B5563] hover:text-[#EA580C]"
                >
                  <Power className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(p)}
                  aria-label="Delete principal"
                  className="p-2 rounded-xl bg-[#FFF1F2] text-[#E11D48]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
