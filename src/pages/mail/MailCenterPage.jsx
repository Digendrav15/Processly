import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import { formatRelativeTime } from '../../services/notificationService';
import { getData as getOTDData, STORAGE_KEYS } from '../../services/otdStorageService';
import { ComposeMailModal } from '../../components/mail/ComposeMailModal';
import {
  Mail,
  Package,
  Send,
  FileEdit,
  CheckCircle,
  Plus,
  Search,
  ExternalLink,
  Clock,
  Check,
  ChevronRight,
  Sparkles,
  Inbox,
  User,
  ShoppingBag,
  RefreshCw,
  Eye,
  EyeOff,
  Bell,
  ArrowLeft,
  Share2,
  Trash2,
  CornerDownRight,
  MessageCircle,
  FileText
} from 'lucide-react';

export function MailCenterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const {
    mailItems,
    orderItems,
    sentMailItems,
    draftMailItems,
    fetchNotifications,
    markAsRead,
    markAsUnread,
    markAllAsRead,
    updateStatus,
    addReply,
  } = useNotifications();

  // Tab from URL query param or default to 'all'
  const tabParam = searchParams.get('tab')?.toUpperCase() || 'ALL';
  const [activeTab, setActiveTab] = useState(
    ['ALL', 'ORDERS', 'SENT', 'DRAFT'].includes(tabParam) ? tabParam : 'ALL'
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedMailId, setSelectedMailId] = useState(searchParams.get('id') || null);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);

  // Sync tab with URL
  useEffect(() => {
    const t = searchParams.get('tab')?.toUpperCase();
    if (t && ['ALL', 'ORDERS', 'SENT', 'DRAFT'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setSearchParams((prev) => {
      prev.set('tab', tabId.toLowerCase());
      return prev;
    });
  };

  // Pull in OTD orders so the "Orders" tab shows every order received in the system
  const otdOrders = useMemo(() => {
    try {
      const list = getOTDData(STORAGE_KEYS.ORDERS, []);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }, []);

  // Unified orders collection
  const unifiedOrders = useMemo(() => {
    const list = [...orderItems];

    otdOrders.forEach((o) => {
      const orderNum = o.orderNumber || o.id;
      const alreadyHas = list.some(
        (item) =>
          item.metadata?.order_number === orderNum ||
          item.title?.includes(orderNum)
      );
      if (!alreadyHas) {
        list.push({
          id: `otd-${o.id}`,
          title: `Order #${orderNum} - ${o.customerName || 'Direct Customer'}`,
          message: `Sales Order for ${o.systemName || 'OTD System'}.\nStage: ${o.currentStage || 'New Order'}\nPriority: ${o.priority || 'Normal'}\nPayment Terms: ${o.paymentTerms || 'Standard'}\nRemarks: ${o.remarks || 'None'}`,
          sender_email: o.salesPerson ? `${o.salesPerson.toLowerCase().replace(/\s+/g, '.')}@processly.com` : 'sales@processly.com',
          created_at: o.orderDate || o.createdAt || new Date().toISOString(),
          type: 'order_received',
          status: 'sent',
          is_read: true,
          link_url: '/sales/orders',
          metadata: {
            order_number: orderNum,
            customer_name: o.customerName,
            amount: o.totalAmount ? `₹ ${o.totalAmount.toLocaleString('en-IN')}` : undefined,
            status: o.currentStage || 'Processing',
          },
        });
      }
    });

    return list;
  }, [orderItems, otdOrders]);

  // Tab list
  const activeList = useMemo(() => {
    if (activeTab === 'ORDERS') return unifiedOrders;
    if (activeTab === 'SENT') return sentMailItems;
    if (activeTab === 'DRAFT') return draftMailItems;
    return mailItems;
  }, [activeTab, unifiedOrders, sentMailItems, draftMailItems, mailItems]);

  // Filter with search & unread
  const filteredList = useMemo(() => {
    return activeList.filter((item) => {
      if (unreadOnly && item.is_read) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        item.title?.toLowerCase().includes(q) ||
        item.message?.toLowerCase().includes(q) ||
        item.sender_email?.toLowerCase().includes(q) ||
        item.metadata?.customer_name?.toLowerCase().includes(q) ||
        item.metadata?.order_number?.toLowerCase().includes(q)
      );
    });
  }, [activeList, unreadOnly, searchQuery]);

  // Selected Mail item
  const selectedMail = useMemo(() => {
    if (selectedMailId) {
      const found = activeList.find((m) => m.id === selectedMailId);
      if (found) return found;
    }
    return filteredList[0] || null;
  }, [selectedMailId, activeList, filteredList]);

  // Auto-mark as read when selecting
  const handleSelectMail = (item) => {
    setSelectedMailId(item.id);
    setSearchParams((prev) => {
      prev.set('id', item.id);
      return prev;
    });
    if (!item.is_read && item.id && !item.id.startsWith('otd-')) {
      markAsRead(item.id);
    }
  };

  // Gmail redirect
  const handleOpenInGmail = (item) => {
    if (item.id && !item.id.startsWith('otd-')) markAsRead(item.id);
    const threadId = item.metadata?.thread_id;
    if (threadId) {
      window.open(`https://mail.google.com/mail/u/0/#inbox/${threadId}`, '_blank', 'noopener,noreferrer');
    } else {
      const q = item.sender_email || item.title || '';
      window.open(`https://mail.google.com/mail/u/0/#search/${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
    }
  };

  // Post reply
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedMail?.id) return;
    setIsSendingReply(true);
    try {
      await addReply(selectedMail.id, replyText.trim());
      setReplyText('');
    } catch (err) {
      alert(err.message || 'Failed to submit reply');
    } finally {
      setIsSendingReply(false);
    }
  };

  const tabsConfig = [
    { id: 'ALL', label: 'All Mails', icon: Mail, count: mailItems.length, unread: mailItems.filter((i) => !i.is_read).length },
    { id: 'ORDERS', label: 'Orders', icon: Package, count: unifiedOrders.length, unread: unifiedOrders.filter((i) => !i.is_read).length },
    { id: 'SENT', label: 'Sent', icon: Send, count: sentMailItems.length, unread: 0 },
    { id: 'DRAFT', label: 'Draft', icon: FileEdit, count: draftMailItems.length, unread: 0 },
  ];

  return (
    <>
      <ComposeMailModal isOpen={isComposeOpen} onClose={() => setIsComposeOpen(false)} />

      <div className="space-y-4">
        {/* Top Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-violet-500/20">
              <Mail className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-black text-slate-900 dark:text-white">Mail & Orders Center</h1>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                  Inbox
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Incoming client mails, received orders, dispatched quotes & draft communications.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/notifications"
              className="px-3 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl flex items-center gap-1.5 transition-colors border border-slate-200 dark:border-slate-800"
              title="Open Module Alerts & Tasks"
            >
              <Bell className="w-3.5 h-3.5 text-slate-400" />
              <span>Module Alerts</span>
            </Link>

            <button
              onClick={() => fetchNotifications()}
              className="p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors border border-slate-200 dark:border-slate-800"
              title="Refresh inbox"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              onClick={() => setIsComposeOpen(true)}
              className="px-4 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-violet-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Compose Mail</span>
            </button>
          </div>
        </div>

        {/* 4 Tabs Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
            {tabsConfig.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                    isActive
                      ? 'bg-violet-600 text-white shadow-sm shadow-violet-500/30'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                  {tab.unread > 0 && (
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Filters */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={activeTab === 'ORDERS' ? 'Search by Order #, Customer...' : 'Search mails...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-violet-500 text-slate-900 dark:text-white"
              />
            </div>

            <button
              onClick={() => setUnreadOnly(!unreadOnly)}
              className={`p-2 rounded-xl border text-xs font-bold flex items-center gap-1 transition-colors ${
                unreadOnly
                  ? 'bg-violet-50 dark:bg-violet-950/50 border-violet-300 dark:border-violet-800 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="Toggle Unread Only"
            >
              {unreadOnly ? <Eye className="w-4 h-4 text-violet-600" /> : <EyeOff className="w-4 h-4" />}
            </button>

            <button
              onClick={markAllAsRead}
              className="px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl transition-colors"
            >
              Mark All Read
            </button>
          </div>
        </div>

        {/* Split View: Left List, Right Detail */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Mail List */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col max-h-[720px]">
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between text-xs font-bold text-slate-500">
              <span>{filteredList.length} Items</span>
              <span>Showing: {activeTab}</span>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 flex-1">
              {filteredList.length === 0 ? (
                <div className="py-16 text-center space-y-3 px-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                    {activeTab === 'ORDERS' ? <Package className="w-6 h-6" /> : <Inbox className="w-6 h-6" />}
                  </div>
                  <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    {activeTab === 'ORDERS' ? 'No orders to display' : 'No emails found'}
                  </h4>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto">
                    {activeTab === 'ORDERS'
                      ? 'Whenever customer orders are received through email or Sales system, they will show here.'
                      : 'Try resetting your search query or switching tabs.'}
                  </p>
                </div>
              ) : (
                filteredList.map((item) => {
                  const isOrder = item.type === 'order_received' || Boolean(item.metadata?.order_number);
                  const isSelected = selectedMail?.id === item.id;
                  const isUnread = !item.is_read;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleSelectMail(item)}
                      className={`p-4 cursor-pointer transition-all border-l-4 ${
                        isSelected
                          ? 'border-violet-600 bg-violet-50/50 dark:bg-violet-950/30'
                          : isUnread
                          ? 'border-violet-400 bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOrder ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">
                              <Package className="w-3 h-3" />
                              <span>Order</span>
                            </span>
                          ) : item.status === 'draft' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                              <FileEdit className="w-3 h-3" />
                              <span>Draft</span>
                            </span>
                          ) : item.status === 'sent' || item.is_email_sent ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                              <Send className="w-3 h-3" />
                              <span>Sent</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300 border border-violet-200 dark:border-violet-800 shrink-0">
                              <Mail className="w-3 h-3" />
                              <span>Mail</span>
                            </span>
                          )}

                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                            {item.metadata?.customer_name || item.sender_email?.split('@')[0] || 'Customer'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-slate-400 font-medium">
                            {formatRelativeTime(item.created_at)}
                          </span>
                          {isUnread && (
                            <span className="w-2 h-2 rounded-full bg-violet-600 ring-2 ring-violet-200 dark:ring-violet-900" />
                          )}
                        </div>
                      </div>

                      <h4 className={`text-xs mb-1 line-clamp-1 ${isUnread ? 'font-black text-slate-900 dark:text-white' : 'font-semibold text-slate-700 dark:text-slate-300'}`}>
                        {item.title}
                      </h4>

                      {/* Order quick chips */}
                      {isOrder && (item.metadata?.amount || item.metadata?.order_number) && (
                        <div className="flex items-center gap-2 mb-1 text-[11px] font-bold">
                          {item.metadata?.order_number && (
                            <span className="px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded font-mono text-[10px]">
                              {item.metadata.order_number}
                            </span>
                          )}
                          {item.metadata?.amount && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {item.metadata.amount}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {item.message}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Mail / Order Detail View */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-6 space-y-6 min-h-[580px]">
            {selectedMail ? (
              <>
                {/* Mail Header */}
                <div className="border-b border-slate-100 dark:border-slate-800 pb-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {selectedMail.type === 'order_received' || selectedMail.metadata?.order_number ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-black bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            <Package className="w-3.5 h-3.5" />
                            <span>Customer Order</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-black bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email</span>
                          </span>
                        )}
                        <span className="text-xs text-slate-400 font-medium">
                          {formatRelativeTime(selectedMail.created_at)}
                        </span>
                      </div>
                      <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                        {selectedMail.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          selectedMail.is_read
                            ? markAsUnread(selectedMail.id)
                            : markAsRead(selectedMail.id)
                        }
                        className="p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors border border-slate-200 dark:border-slate-800"
                        title={selectedMail.is_read ? 'Mark as Unread' : 'Mark as Read'}
                      >
                        {selectedMail.is_read ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>

                      <button
                        onClick={() => handleOpenInGmail(selectedMail)}
                        className="px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center gap-1.5 transition-colors"
                        title="Open in Gmail"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Gmail</span>
                      </button>
                    </div>
                  </div>

                  {/* Sender & Recipient details */}
                  <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-medium">From:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200 font-mono">
                        {selectedMail.sender_email || selectedMail.sender_raw || 'system@processly.com'}
                      </span>
                    </div>
                    {selectedMail.metadata?.customer_name && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400 font-medium">Customer:</span>
                        <span className="font-bold text-violet-600 dark:text-violet-400">
                          {selectedMail.metadata.customer_name}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-medium">Status:</span>
                      <span className="font-bold uppercase text-[10px] px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                        {selectedMail.status}
                      </span>
                    </div>
                  </div>
                </div>

                {/* If Order: Order Highlight Banner */}
                {(selectedMail.type === 'order_received' || selectedMail.metadata?.order_number) && (
                  <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 p-4 rounded-2xl border border-blue-200 dark:border-blue-900/60 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                        <span className="text-xs font-black text-blue-900 dark:text-blue-200">
                          Order Specifications
                        </span>
                      </div>
                      {selectedMail.metadata?.status && (
                        <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-blue-600 text-white shadow-2xs">
                          {selectedMail.metadata.status}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 text-xs">
                      <div>
                        <p className="text-[10px] text-slate-400 font-semibold uppercase">Order / PO #</p>
                        <p className="font-mono font-bold text-slate-800 dark:text-slate-100">
                          {selectedMail.metadata?.order_number || 'ORD-NEW'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 font-semibold uppercase">Total Value</p>
                        <p className="font-bold text-emerald-600 dark:text-emerald-400">
                          {selectedMail.metadata?.amount || 'To be calculated'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 font-semibold uppercase">Action</p>
                        <Link
                          to="/sales/orders"
                          className="font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                        >
                          <span>View in Sales</span>
                          <ArrowLeft className="w-3 h-3 rotate-180" />
                        </Link>
                      </div>
                    </div>
                  </div>
                )}

                {/* Message Body Content */}
                <div className="prose prose-slate dark:prose-invert max-w-none text-xs sm:text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:text-slate-200 bg-slate-50/50 dark:bg-slate-800/30 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                  {selectedMail.message}
                </div>

                {/* Thread Replies if any */}
                {Array.isArray(selectedMail.replies) && selectedMail.replies.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <CornerDownRight className="w-3.5 h-3.5 text-violet-500" />
                      <span>Thread History ({selectedMail.replies.length})</span>
                    </h4>
                    <div className="space-y-2">
                      {selectedMail.replies.map((r, idx) => (
                        <div
                          key={r.id || idx}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span className="font-bold text-slate-700 dark:text-slate-300">
                              {r.user_name || 'Associate'}
                            </span>
                            <span>{formatRelativeTime(r.created_at)}</span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-300">{r.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Reply Form */}
                <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Quick Reply / Add Note to Thread:
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Type your response or internal note..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      className="flex-1 px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-violet-500 text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={isSendingReply || !replyText.trim()}
                      className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSendingReply ? 'Sending...' : 'Reply'}</span>
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="py-24 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                  <Mail className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">No Mail Selected</h3>
                <p className="text-xs text-slate-400">Select an email or order from the list to view details.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
