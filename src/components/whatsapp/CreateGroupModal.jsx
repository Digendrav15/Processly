import React, { useState, useMemo } from 'react';
import { X, Users, Search, Check, Plus, Phone, UserPlus } from 'lucide-react';
import {
  buildDefaultAvatar,
  normalizePhoneToWaId
} from '../../services/whatsappStorageService';

export default function CreateGroupModal({
  isOpen,
  onClose,
  contacts = [],
  initialMemberIds = [],
  onCreateGroup
}) {
  const [groupName, setGroupName] = useState('');
  const [description, setDescription] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedWaIds, setSelectedWaIds] = useState(() => {
    const map = {};
    initialMemberIds.forEach((id) => {
      const found = contacts.find((c) => c.id === id);
      if (found) {
        map[found.waId || normalizePhoneToWaId(found.phone)] = found;
      }
    });
    return map;
  });
  const [manualPhone, setManualPhone] = useState('');
  const [manualName, setManualName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const individualContacts = useMemo(
    () => contacts.filter((c) => !c.isGroup),
    [contacts]
  );

  const filteredContacts = useMemo(() => {
    if (!searchTerm.trim()) return individualContacts;
    const q = searchTerm.toLowerCase();
    return individualContacts.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.waId?.includes(q)
    );
  }, [individualContacts, searchTerm]);

  if (!isOpen) return null;

  const toggleMember = (contact) => {
    const key = contact.waId || normalizePhoneToWaId(contact.phone);
    if (!key) return;
    setSelectedWaIds((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = {
          chatId: contact.id,
          waId: key,
          name: contact.name,
          phone: contact.phone,
          avatar: contact.avatar
        };
      }
      return next;
    });
  };

  const handleAddManualMember = () => {
    const waId = normalizePhoneToWaId(manualPhone);
    if (!waId || waId.length < 10) {
      setError('Valid phone number (with country code) daalein.');
      return;
    }
    setError('');
    const displayPhone = manualPhone.trim().startsWith('+') ? manualPhone.trim() : `+${waId}`;
    const displayName = manualName.trim() || displayPhone;
    setSelectedWaIds((prev) => ({
      ...prev,
      [waId]: {
        chatId: null,
        waId,
        name: displayName,
        phone: displayPhone,
        avatar: buildDefaultAvatar(displayName)
      }
    }));
    setManualPhone('');
    setManualName('');
  };

  const selectedList = Object.values(selectedWaIds);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!groupName.trim()) {
      setError('Group name zaroori hai.');
      return;
    }
    if (selectedList.length === 0) {
      setError('Kam se kam 1 member select karein.');
      return;
    }

    setSaving(true);
    try {
      await onCreateGroup({
        name: groupName.trim(),
        description: description.trim(),
        members: selectedList
      });
      setGroupName('');
      setDescription('');
      setSelectedWaIds({});
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to create group.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Create Broadcast Group
              </h3>
              <p className="text-[11px] text-slate-400">
                Sends individually via Meta API (Real phone groups require OBA checkmark)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 font-semibold">
              {error}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Group Name *
            </label>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g. VIP Patients / OPD Updates / Dispatch Team"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 uppercase mb-1">
              Group Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional group details..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {/* Selected Members Chips */}
          {selectedList.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-teal-600 dark:text-teal-400">
                Selected Members ({selectedList.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectedList.map((m) => (
                  <span
                    key={m.waId}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-[11px] font-semibold"
                  >
                    <span>{m.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedWaIds((prev) => {
                          const next = { ...prev };
                          delete next[m.waId];
                          return next;
                        })
                      }
                      className="hover:text-rose-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Add Phone Manually */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
            <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
              <UserPlus className="w-3 h-3" /> Add Number Directly
            </span>
            <div className="grid grid-cols-5 gap-2">
              <div className="col-span-2 relative">
                <Phone className="w-3 h-3 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Member Name"
                className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddManualMember}
                className="px-2 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          {/* Existing Contacts Picker */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search contacts to add..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {filteredContacts.length === 0 ? (
                <p className="p-4 text-center text-slate-400">
                  No contacts found — add a number above.
                </p>
              ) : (
                filteredContacts.map((c) => {
                  const key = c.waId || normalizePhoneToWaId(c.phone);
                  const checked = Boolean(selectedWaIds[key]);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleMember(c)}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={c.avatar || buildDefaultAvatar(c.name)}
                          alt={c.name}
                          className="w-8 h-8 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400 truncate">
                            {c.phone}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl disabled:opacity-60"
            >
              {saving ? 'Creating Group...' : `Create Group (${selectedList.length})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
