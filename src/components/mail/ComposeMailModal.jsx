import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { Mail, X, Send, FileEdit, Package, Check, Sparkles, Paperclip } from 'lucide-react';

export function ComposeMailModal({ isOpen, onClose, initialData = null }) {
  const { user } = useAuth();
  const { sendMail } = useNotifications();

  const [toEmail, setToEmail] = useState(initialData?.toEmail || '');
  const [subject, setSubject] = useState(initialData?.subject || '');
  const [message, setMessage] = useState(initialData?.message || '');
  const [mailType, setMailType] = useState(initialData?.type || 'email'); // 'email' | 'order_received'
  const [orderNumber, setOrderNumber] = useState(initialData?.orderNumber || '');
  const [orderAmount, setOrderAmount] = useState(initialData?.orderAmount || '');
  const [isSending, setIsSending] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e, asDraft = false) => {
    e.preventDefault();
    if (!toEmail.trim() || !subject.trim() || !message.trim()) {
      alert('Please fill in Recipient, Subject, and Message.');
      return;
    }

    setIsSending(true);
    try {
      await sendMail({
        toEmail: toEmail.trim(),
        senderEmail: user?.email || 'sales@processly.com',
        subject: subject.trim(),
        message: message.trim(),
        type: mailType,
        status: asDraft ? 'draft' : 'sent',
        metadata: {
          to_email: toEmail.trim(),
          order_number: orderNumber ? orderNumber.trim() : undefined,
          amount: orderAmount ? orderAmount.trim() : undefined,
          customer_name: toEmail.split('@')[0],
          is_draft: asDraft,
        },
      });

      setSuccessMsg(asDraft ? 'Saved to Drafts!' : 'Email successfully sent!');
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 1000);
    } catch (err) {
      alert(err.message || 'Failed to dispatch email');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in-50 duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-xl w-full shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center font-bold">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Compose Mail / Order</h3>
              <p className="text-xs text-slate-400">Send an email communication or register an order message</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successMsg ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center mx-auto ring-4 ring-emerald-100 dark:ring-emerald-900/30">
              <Check className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">{successMsg}</p>
          </div>
        ) : (
          <form className="space-y-3.5">
            {/* Category Selector */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMailType('email')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${
                  mailType === 'email'
                    ? 'bg-violet-50 border-violet-300 text-violet-700 dark:bg-violet-950/60 dark:border-violet-800 dark:text-violet-300 shadow-2xs'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Standard Mail</span>
              </button>
              <button
                type="button"
                onClick={() => setMailType('order_received')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${
                  mailType === 'order_received'
                    ? 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/60 dark:border-blue-800 dark:text-blue-300 shadow-2xs'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Order Communication</span>
              </button>
            </div>

            {/* Recipient */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Recipient Email (To)
              </label>
              <input
                type="email"
                required
                placeholder="e.g. client@company.com or purchase@vendor.com"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-violet-500 text-slate-900 dark:text-white"
              />
            </div>

            {/* Order specific fields */}
            {mailType === 'order_received' && (
              <div className="grid grid-cols-2 gap-3 bg-blue-50/50 dark:bg-blue-950/20 p-3 rounded-xl border border-blue-100 dark:border-blue-900/40">
                <div>
                  <label className="block text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-1">
                    Order / PO Reference
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ORD-9042 or PO-118"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-1">
                    Order Value
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ₹ 8,50,000"
                    value={orderAmount}
                    onChange={(e) => setOrderAmount(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {/* Subject */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Subject
              </label>
              <input
                type="text"
                required
                placeholder="Enter email subject line..."
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-violet-500 text-slate-900 dark:text-white"
              />
            </div>

            {/* Message Body */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Message Body
              </label>
              <textarea
                required
                rows={5}
                placeholder="Type your message, order specifications, or quotation details here..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-violet-500 text-slate-900 dark:text-white resize-none"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={(e) => handleSubmit(e, true)}
                disabled={isSending}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-1.5 transition-colors border border-slate-200 dark:border-slate-700"
              >
                <FileEdit className="w-3.5 h-3.5 text-slate-400" />
                <span>Save as Draft</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={(e) => handleSubmit(e, false)}
                  disabled={isSending}
                  className="px-4 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-violet-500/20 transition-all disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSending ? 'Sending...' : 'Send Email'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
