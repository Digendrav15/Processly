import React, { useState, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import { formatRelativeTime } from '../../services/notificationService';
import { getData as getOTDData, STORAGE_KEYS } from '../../services/otdStorageService';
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
  ShoppingBag
} from 'lucide-react';

export function MailPopover({ isOpen, onClose, onOpenCompose }) {
  const navigate = useNavigate();
  const {
    mailItems,
    orderItems,
    sentMailItems,
    draftMailItems,
    markAsRead,
    markAllAsRead,
    updateStatus
  } = useNotifications();

  // Active Tab: 'ALL' | 'ORDERS' | 'SENT' | 'DRAFT'
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Also pull in-system Sales/OTD Orders so "Orders" tab shows ALL orders that came in
  const otdOrders = useMemo(() => {
    try {
      const list = getOTDData(STORAGE_KEYS.ORDERS, []);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }, [isOpen]);

  // Combine order notifications with OTD orders for the "Orders" tab
  const unifiedOrders = useMemo(() => {
    const list = [...orderItems];

    // Merge in OTD orders that aren't already represented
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
          message: `Sales Order for ${o.systemName || 'OTD System'}. Stage: ${o.currentStage || 'New Order'}. Priority: ${o.priority || 'Normal'}. Payment: ${o.paymentTerms || 'Standard'}.`,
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

  // Active list based on selected Tab
  const tabList = useMemo(() => {
    if (activeTab === 'ORDERS') return unifiedOrders;
    if (activeTab === 'SENT') return sentMailItems;
    if (activeTab === 'DRAFT') return draftMailItems;
    return mailItems; // 'ALL'
  }, [activeTab, unifiedOrders, sentMailItems, draftMailItems, mailItems]);

  // Filter with search query
  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return tabList;
    const q = searchQuery.toLowerCase();
    return tabList.filter((item) => {
      return (
        item.title?.toLowerCase().includes(q) ||
        item.message?.toLowerCase().includes(q) ||
        item.sender_email?.toLowerCase().includes(q) ||
        item.metadata?.customer_name?.toLowerCase().includes(q) ||
        item.metadata?.order_number?.toLowerCase().includes(q)
      );
    });
  }, [tabList, searchQuery]);

  if (!isOpen) return null;

  const handleItemClick = (item) => {
    if (item.id && !item.id.startsWith('otd-')) {
      markAsRead(item.id);
    }
    onClose();
    if (item.link_url) {
      navigate(item.link_url);
    } else {
      navigate(`/mail?id=${item.id}&tab=${activeTab.toLowerCase()}`);
    }
  };

  const tabsConfig = [
    { id: 'ALL', label: 'All Mails', icon: Mail, count: mailItems.length },
    { id: 'ORDERS', label: 'Orders', icon: Package, count: unifiedOrders.length },
    { id: 'SENT', label: 'Sent', icon: Send, count: sentMailItems.length },
    { id: 'DRAFT', label: 'Draft', icon: FileEdit, count: draftMailItems.length },
  ];

  return (
    <div className="absolute right-0 mt-2 w-88 sm:w-[420px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl z-50 overflow-hidden animate-in fade-in-50 duration-150">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center font-bold shadow-xs">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">
              Mail & Orders Center
            </h4>
            <p className="text-[10px] text-slate-400">Incoming emails, purchase orders & drafts</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              onClose();
              if (onOpenCompose) onOpenCompose();
            }}
            className="px-2.5 py-1 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all shadow-xs"
            title="Compose New Email or Order Inquiry"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Compose</span>
          </button>

          <button
            onClick={markAllAsRead}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition-colors"
            title="Mark all as read"
          >
            <CheckCircle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Tabs: All Mails, Orders, Sent, Draft */}
      <div className="grid grid-cols-4 bg-slate-100/70 dark:bg-slate-800/70 p-1 gap-1 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold">
        {tabsConfig.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition-all ${
                isActive
                  ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-2xs font-extrabold'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              <span
                className={`text-[9px] px-1 py-0.2 rounded-full font-black ${
                  isActive
                    ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-400'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Quick Search */}
      <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={activeTab === 'ORDERS' ? 'Search by Order #, Customer, Amount...' : 'Search emails, subject, sender...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-violet-500 text-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Mail Items List */}
      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
        {filteredItems.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2">
            <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              {activeTab === 'ORDERS' ? <Package className="w-5 h-5" /> : <Inbox className="w-5 h-5" />}
            </div>
            <p className="text-xs font-semibold text-slate-500">
              {activeTab === 'ORDERS' ? 'No orders received yet' : `No mails in ${activeTab.toLowerCase()}`}
            </p>
            {activeTab === 'ORDERS' && (
              <p className="text-[11px] text-slate-400">
                Incoming purchase orders and web sales orders will appear here.
              </p>
            )}
          </div>
        ) : (
          filteredItems.map((item) => {
            const isOrder = item.type === 'order_received' || Boolean(item.metadata?.order_number);
            const isUnread = !item.is_read;

            return (
              <div
                key={item.id}
                onClick={() => handleItemClick(item)}
                className={`p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors relative group ${
                  isUnread ? 'bg-violet-50/40 dark:bg-violet-950/20' : ''
                }`}
              >
                {/* Header line */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {/* Badge */}
                    {isOrder ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800 shrink-0">
                        <Package className="w-3 h-3" />
                        <span>Order</span>
                      </span>
                    ) : item.status === 'draft' ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                        <FileEdit className="w-3 h-3" />
                        <span>Draft</span>
                      </span>
                    ) : item.status === 'sent' || item.is_email_sent ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                        <Send className="w-3 h-3" />
                        <span>Sent</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300 border border-violet-200 dark:border-violet-800 shrink-0">
                        <Mail className="w-3 h-3" />
                        <span>Mail</span>
                      </span>
                    )}

                    <h5 className={`text-xs truncate ${isUnread ? 'font-black text-slate-900 dark:text-white' : 'font-semibold text-slate-700 dark:text-slate-200'}`}>
                      {item.title}
                    </h5>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-slate-400 font-medium">
                      {formatRelativeTime(item.created_at)}
                    </span>
                    {isUnread && (
                      <span className="w-2 h-2 rounded-full bg-violet-600 ring-2 ring-violet-200 dark:ring-violet-900 shrink-0" />
                    )}
                  </div>
                </div>

                {/* Order Highlights if this is an order */}
                {isOrder && (item.metadata?.amount || item.metadata?.order_number || item.metadata?.customer_name) && (
                  <div className="flex items-center gap-2 mt-1.5 text-[11px] font-bold">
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
                    {item.metadata?.status && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800 ml-auto font-medium">
                        {item.metadata.status}
                      </span>
                    )}
                  </div>
                )}

                {/* Snippet message body */}
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {item.message}
                </p>

                {/* Footer sender info */}
                <div className="flex items-center justify-between gap-2 mt-2 pt-1 text-[10px] text-slate-400">
                  <span className="font-mono text-violet-600 dark:text-violet-400 truncate max-w-[200px]">
                    {item.sender_email || item.sender_raw || 'system@processly.com'}
                  </span>
                  <span className="group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors flex items-center gap-0.5 font-bold">
                    <span>View</span>
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer link to Full Mail Center */}
      <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between">
        <Link
          to={`/mail?tab=${activeTab.toLowerCase()}`}
          onClick={onClose}
          className="text-xs text-violet-600 dark:text-violet-400 font-bold hover:underline flex items-center gap-1"
        >
          <span>Open Full Mail Center</span>
          <ExternalLink className="w-3 h-3" />
        </Link>

        <span className="text-[10px] text-slate-400 font-medium">
          {tabList.length} total items
        </span>
      </div>
    </div>
  );
}
