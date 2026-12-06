import React, { useState } from 'react';
import { Layers, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { appendAuditLog, saveAcademicSettings } from '../../lib/firestoreService';
import {
  CLASS_SECTIONS,
  SUPER_ADMIN_EMAIL,
  type UserAccount,
} from '../../types/school';

export function AdminSectionsManager({
  classSections,
  students,
  onNotify,
}: {
  classSections: string[];
  students: UserAccount[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [newSection, setNewSection] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSection.trim().replace(/\s+/g, '-').slice(0, 20);
    if (!cleaned) {
      onNotify('error', 'Enter a section name (e.g. 1-C, Nursery-A, 11-A).');
      return;
    }
    if (classSections.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      onNotify('info', `Section "${cleaned}" already exists.`);
      return;
    }
    if (classSections.length >= 60) {
      onNotify('error', 'Maximum 60 class sections reached.');
      return;
    }

    setSaving(true);
    try {
      const next = [...classSections, cleaned];
      await saveAcademicSettings({ classSections: next });
      await appendAuditLog({
        action: 'ADD_CLASS_SECTION',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'academics',
        targetId: cleaned,
        summary: `Added new class section "${cleaned}"`,
      });
      setNewSection('');
      onNotify('success', `Added class section "${cleaned}" across all portals.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add class section.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (sec: string) => {
    if (classSections.length <= 1) {
      onNotify('error', 'At least one class section must remain.');
      return;
    }
    setSaving(true);
    try {
      const next = classSections.filter((c) => c !== sec);
      await saveAcademicSettings({ classSections: next });
      await appendAuditLog({
        action: 'DELETE_CLASS_SECTION',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'academics',
        targetId: sec,
        summary: `Removed class section "${sec}"`,
      });
      onNotify('info', `Deleted class section "${sec}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete section.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    try {
      await saveAcademicSettings({ classSections: [...CLASS_SECTIONS] });
      onNotify('success', 'Restored default sections (1-A to 10-B).');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to reset sections.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card-soft p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-2xl bg-[#EEF2FF] text-[#312E81] flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-bold text-[#111827]">
              Class Sections Manager ({classSections.length})
            </h3>
            <p className="text-xs text-[#6B7280]">
              Add or delete class sections live across Admin, Principal, Teacher & Student portals
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleResetDefaults()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF9F6] hover:bg-[#F3F2EE] text-xs font-semibold text-[#4B5563]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset 1-A to 10-B</span>
        </button>
      </div>

      {/* Add Section Form */}
      <form onSubmit={handleAddSection} className="flex items-center gap-2.5">
        <input
          type="text"
          value={newSection}
          onChange={(e) => setNewSection(e.target.value)}
          placeholder="Add section (e.g. Nursery-A, LKG-A, 1-C, 11-A)"
          className="flex-1 h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm text-[#111827]"
        />
        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 rounded-xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
        >
          <Plus className="w-4 h-4" />
          <span>Add Section</span>
        </button>
      </form>

      {/* Active Sections Grid */}
      <div className="flex flex-wrap gap-2">
        {classSections.map((sec) => {
          const count = students.filter((s) => s.active && s.classSection === sec).length;
          return (
            <div
              key={sec}
              className="inline-flex items-center gap-2 pl-3.5 pr-2 py-2 rounded-xl bg-[#FAF9F6] border border-black/[0.06]"
            >
              <span className="text-xs font-bold text-[#111827]">{sec}</span>
              <span className="text-[11px] text-[#6B7280] tabular-nums">({count})</span>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDeleteSection(sec)}
                aria-label={`Delete section ${sec}`}
                className="w-6 h-6 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#E11D48] hover:bg-[#FFF1F2] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
