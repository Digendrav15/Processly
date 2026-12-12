import React, { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  Phone,
  MapPin,
  Mail,
  Globe,
  Building2,
  ShieldCheck,
  Save,
  RefreshCw,
  AlertCircle,
  Info
} from 'lucide-react';
import {
  fetchWhatsAppBusinessProfile,
  updateWhatsAppBusinessProfile,
  buildDefaultAvatar
} from '../../services/whatsappStorageService';

const VERTICAL_OPTIONS = [
  'HEALTH',
  'OTHER',
  'AUTO',
  'BEAUTY',
  'APPAREL',
  'EDU',
  'ENTERTAIN',
  'EVENT_PLAN',
  'FINANCE',
  'GROCERY',
  'GOVT',
  'HOTEL',
  'NONPROFIT',
  'PROF_SERVICES',
  'RETAIL',
  'TRAVEL',
  'RESTAURANT'
];

export default function WhatsAppBusinessProfileModal({ isOpen, onClose, onProfileLoaded }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [profile, setProfile] = useState({
    connected: false,
    verifiedName: '',
    displayPhoneNumber: '',
    qualityRating: '',
    status: '',
    profilePictureUrl: '',
    about: '',
    description: '',
    address: '',
    email: '',
    websites: [],
    vertical: 'OTHER'
  });

  const loadProfile = async () => {
    setLoading(true);
    setFeedback({ type: '', message: '' });
    try {
      const data = await fetchWhatsAppBusinessProfile();
      setProfile(data);
      if (onProfileLoaded) onProfileLoaded(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadProfile();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback({ type: '', message: '' });
    try {
      await updateWhatsAppBusinessProfile({
        about: profile.about,
        description: profile.description,
        address: profile.address,
        email: profile.email,
        vertical: profile.vertical,
        websites: profile.websites
      });
      setFeedback({ type: 'success', message: 'WhatsApp Business Profile updated on Meta!' });
      await loadProfile();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Unable to update profile.' });
    } finally {
      setSaving(false);
    }
  };

  const primaryWebsite = Array.isArray(profile.websites) ? profile.websites[0] || '' : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-emerald-600 text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5" />
            <div>
              <h3 className="text-sm font-extrabold">WhatsApp Business Profile</h3>
              <p className="text-[11px] text-emerald-100">
                Official Meta Cloud API Business Identity
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={loadProfile}
              disabled={loading}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="Refresh from Meta"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Avatar + Verified Header */}
          <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
            <img
              src={
                profile.profilePictureUrl ||
                buildDefaultAvatar(profile.verifiedName || 'WhatsApp Business')
              }
              alt={profile.verifiedName}
              className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500 shadow-sm shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                  {profile.verifiedName || 'WhatsApp Business'}
                </h4>
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              </div>
              {profile.displayPhoneNumber && (
                <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" />
                  <span>{profile.displayPhoneNumber}</span>
                </p>
              )}
              <div className="flex items-center gap-2 text-[10px] font-bold">
                {profile.status && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                    {profile.status}
                  </span>
                )}
                {profile.qualityRating && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                    Quality: {profile.qualityRating}
                  </span>
                )}
              </div>
            </div>
          </div>

          {feedback.message && (
            <div
              className={`p-3 rounded-xl font-semibold flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Profile Fields */}
          <div className="space-y-3">
            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px] mb-1">
                About (Status Line)
              </label>
              <input
                type="text"
                maxLength={139}
                value={profile.about || ''}
                onChange={(e) => setProfile({ ...profile, about: e.target.value })}
                placeholder="e.g. 24x7 Multispeciality Care & Emergency Support"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px] mb-1">
                Business Description
              </label>
              <textarea
                rows={2}
                maxLength={512}
                value={profile.description || ''}
                onChange={(e) => setProfile({ ...profile, description: e.target.value })}
                placeholder="Describe your business or hospital services..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px] mb-1">
                  Category / Vertical
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <select
                    value={profile.vertical || 'OTHER'}
                    onChange={(e) => setProfile({ ...profile, vertical: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    {VERTICAL_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px] mb-1">
                  Support Email
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    value={profile.email || ''}
                    onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                    placeholder="contact@hospital.com"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px] mb-1">
                Business Address
              </label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={profile.address || ''}
                  onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                  placeholder="Full street address..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-600 dark:text-slate-300 uppercase text-[10px] mb-1">
                Website URL
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="url"
                  value={primaryWebsite}
                  onChange={(e) =>
                    setProfile({ ...profile, websites: e.target.value ? [e.target.value] : [] })
                  }
                  placeholder="https://yourwebsite.com"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 text-[11px] text-blue-700 dark:text-blue-300 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              WhatsApp Business Display Picture & Verified Name Meta Business Manager se manage hote hain; baaki details aap yaha se live update kar sakte hain.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-semibold"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving || loading}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Updating Meta...' : 'Save Business Profile'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
