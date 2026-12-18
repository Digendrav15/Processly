import React, { useState, useEffect, useMemo } from 'react';
import { uniqueTaskService } from '../../services/uniqueTaskService';
import { useAuth } from '../../context/AuthContext';
import { DEPARTMENTS } from '../../config/constants';
import { formatDate } from '../../lib/utils';
import {
  CheckSquare,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  Filter,
  Eye,
  FileText,
  Download,
  RotateCcw,
  ShieldCheck,
  Calendar,
  User,
  Paperclip,
  Check,
  X,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';

export function AdminApprovalPage() {
  const { user, isAdmin, isManager } = useAuth();

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('Pending Approval'); // 'All' | 'Pending Approval' | 'Approved' | 'Rejected'

  // Filters
  const [filters, setFilters] = useState({
    search: '',
    department: 'All',
    frequency: 'All',
  });

  // Modal states
  const [detailModalItem, setDetailModalItem] = useState(null);
  const [rejectModalItem, setRejectModalItem] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [approveModalItem, setApproveModalItem] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    loadRecords();
  }, [filters]);

  useEffect(() => {
    const handleTaskUpdate = () => loadRecords();
    window.addEventListener('task_update', handleTaskUpdate);
    return () => window.removeEventListener('task_update', handleTaskUpdate);
  }, [filters]);

  const loadRecords = async () => {
    setLoading(true);
    try {
      const data = await uniqueTaskService.getAdminDoneTasks({
        ...filters,
        adminStatus: 'All',
      });
      setRecords(data || []);
    } catch (err) {
      console.error('Failed to load admin done records:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleResetFilters = () => {
    setFilters({
      search: '',
      department: 'All',
      frequency: 'All',
    });
  };

  // Metrics & Tab Filtering (always accurate across tabs)
  const visibleRecords = useMemo(() => {
    if (activeTab === 'All') return records;
    return records.filter((r) => r.admin_status === activeTab);
  }, [records, activeTab]);

  const totalCount = records.length;
  const pendingCount = useMemo(() => records.filter((r) => r.admin_status === 'Pending Approval').length, [records]);
  const approvedCount = useMemo(() => records.filter((r) => r.admin_status === 'Approved').length, [records]);
  const rejectedCount = useMemo(() => records.filter((r) => r.admin_status === 'Rejected').length, [records]);

  // Approve action
  const handleConfirmApprove = async () => {
    if (!approveModalItem) return;
    setActionLoading(true);
    try {
      await uniqueTaskService.approveAdminTask(approveModalItem.id, adminNotes, user);
      setApproveModalItem(null);
      setAdminNotes('');
      loadRecords();
    } catch (err) {
      alert(err.message || 'Failed to approve task.');
    } finally {
      setActionLoading(false);
    }
  };

  // Reject action
  const handleConfirmReject = async () => {
    if (!rejectModalItem) return;
    if (!rejectionReason.trim()) {
      alert('Please enter a rejection reason.');
      return;
    }
    setActionLoading(true);
    try {
      await uniqueTaskService.rejectAdminTask(rejectModalItem.id, rejectionReason, user);
      setRejectModalItem(null);
      setRejectionReason('');
      loadRecords();
    } catch (err) {
      alert(err.message || 'Failed to reject task.');
    } finally {
      setActionLoading(false);
    }
  };

  // Bulk Approve
  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to approve ${selectedIds.length} selected task(s)?`)) return;
    setActionLoading(true);
    try {
      for (const id of selectedIds) {
        await uniqueTaskService.approveAdminTask(id, 'Bulk Approved by Admin', user);
      }
      setSelectedIds([]);
      loadRecords();
    } catch (err) {
      alert('Bulk approval encountered an error.');
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelectAll = () => {
    const pendingOnScreen = visibleRecords.filter((r) => r.admin_status === 'Pending Approval').map((r) => r.id);
    if (selectedIds.length === pendingOnScreen.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingOnScreen);
    }
  };

  const toggleSelectItem = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (visibleRecords.length === 0) {
      alert('No records to export.');
      return;
    }
    const headers = ['Unique ID', 'Task Description', 'Assigned To', 'Given By', 'Department', 'Frequency', 'Planned Date', 'Actual Date', 'Time Delay', 'Status', 'Remarks', 'Admin Status', 'Approved Date'];
    const rows = visibleRecords.map((r) => [
      r.unique_id || '',
      `"${(r.description || '').replace(/"/g, '""')}"`,
      r.name || '',
      r.given_by || '',
      r.department || '',
      r.frequency || '',
      r.planned_date || '',
      r.actual_date || '',
      r.time_delay || '',
      r.status || '',
      `"${(r.remarks || '').replace(/"/g, '""')}"`,
      r.admin_status || '',
      r.admin_approved_date || '',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `admin_approval_tasks_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 rounded-2xl shadow-xs">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-xl border border-indigo-100 dark:border-indigo-900/60 shadow-xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                Admin Approval Hub
              </h1>
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                Checklist & Delegation
              </span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                Pending Count: {pendingCount}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Review, verify proofs, inspect time delay, and approve or reject completed tasks
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {selectedIds.length > 0 && (
            <button
              onClick={handleBulkApprove}
              disabled={actionLoading}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Bulk Approve ({selectedIds.length})</span>
            </button>
          )}

          <button
            onClick={handleExportCSV}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all cursor-pointer border border-slate-200 dark:border-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={loadRecords}
            className="flex items-center space-x-1 px-3 py-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 hover:bg-indigo-100 dark:hover:bg-indigo-900 rounded-xl transition-all cursor-pointer border border-indigo-200 dark:border-indigo-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Submissions</span>
            <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <FileText className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1.5">{totalCount}</div>
          <span className="text-[10px] text-slate-400">All submitted items</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/60 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Pending Approval</span>
            <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400">
              <Clock className="w-3.5 h-3.5 animate-pulse" />
            </div>
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1.5">{pendingCount}</div>
          <span className="text-[10px] text-amber-500/80">Requires your review</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Approved Tasks</span>
            <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5">{approvedCount}</div>
          <span className="text-[10px] text-emerald-500/80">Successfully verified</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">Rejected / Redo</span>
            <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400">
              <XCircle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1.5">{rejectedCount}</div>
          <span className="text-[10px] text-rose-500/80">Sent back for revision</span>
        </div>
      </div>

      {/* Filter and Tab Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-2xl shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700">
            {['Pending Approval', 'Approved', 'Rejected', 'All'].map((tab) => {
              const tabCount =
                tab === 'Pending Approval'
                  ? pendingCount
                  : tab === 'Approved'
                  ? approvedCount
                  : tab === 'Rejected'
                  ? rejectedCount
                  : totalCount;
              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    activeTab === tab
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab === 'Pending Approval' ? 'Pending' : tab} ({tabCount})
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by Unique ID, Description, Assignee, Given By, Remarks..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-1 focus:ring-indigo-500 focus:outline-none dark:text-white"
            />
          </div>
        </div>

        {/* Dropdown Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Department</label>
            <select
              value={filters.department}
              onChange={(e) => setFilters({ ...filters, department: e.target.value })}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-1 focus:ring-indigo-500 focus:outline-none dark:text-white text-xs"
            >
              <option value="All">All Departments</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept.id} value={dept.name}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Frequency</label>
            <select
              value={filters.frequency}
              onChange={(e) => setFilters({ ...filters, frequency: e.target.value })}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-1 focus:ring-indigo-500 focus:outline-none dark:text-white text-xs"
            >
              <option value="All">All Frequencies</option>
              <option value="One Time">One Time (Delegation)</option>
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Half-Yearly">Half-Yearly</option>
              <option value="Yearly">Yearly</option>
              <option value="Custom">Custom</option>
              <option value="Event Based">Event Based</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              onClick={handleResetFilters}
              className="flex items-center space-x-1 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-16 text-center space-y-2">
            <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
              Loading admin approval records...
            </p>
          </div>
        ) : visibleRecords.length === 0 ? (
          <div className="p-16 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              No tasks found under {activeTab}
            </p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              When users complete their assigned tasks from Delegation or Checklist modules, they will automatically appear here for verification.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-100/95 dark:bg-slate-800/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-700 text-[10px] font-black text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  <th className="px-3 py-2 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={
                        selectedIds.length > 0 &&
                        selectedIds.length === visibleRecords.filter((r) => r.admin_status === 'Pending Approval').length
                      }
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-2 w-28">Actions</th>
                  <th className="px-3 py-2">Unique ID</th>
                  <th className="px-3 py-2">Description / Instructions</th>
                  <th className="px-3 py-2">Assigned To (Name)</th>
                  <th className="px-3 py-2">Given By</th>
                  <th className="px-3 py-2">Department</th>
                  <th className="px-3 py-2">Frequency</th>
                  <th className="px-3 py-2">Planned Date</th>
                  <th className="px-3 py-2">Actual (Submitted) Date</th>
                  <th className="px-3 py-2">Time Delay</th>
                  <th className="px-3 py-2">Remarks</th>
                  <th className="px-3 py-2">Proof / Attachment</th>
                  <th className="px-3 py-2">Admin Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleRecords.map((r) => {
                  const isPending = r.admin_status === 'Pending Approval';
                  const isApproved = r.admin_status === 'Approved';
                  const isRejected = r.admin_status === 'Rejected';

                  // Delay badge style
                  const isLate = (r.time_delay || '').toLowerCase().includes('late');
                  const isEarly = (r.time_delay || '').toLowerCase().includes('early');

                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      {/* Checkbox */}
                      <td className="px-3 py-2 text-center">
                        {isPending && (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(r.id)}
                            onChange={() => toggleSelectItem(r.id)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        )}
                      </td>

                      {/* Action buttons */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="flex items-center space-x-1.5">
                          {isPending ? (
                            <>
                              <button
                                onClick={() => {
                                  setApproveModalItem(r);
                                  setAdminNotes('');
                                }}
                                title="Approve Task"
                                className="p-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-600 hover:text-white rounded-lg border border-emerald-200 dark:border-emerald-800 transition-all cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  setRejectModalItem(r);
                                  setRejectionReason('');
                                }}
                                title="Reject Task"
                                className="p-1.5 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white rounded-lg border border-rose-200 dark:border-rose-800 transition-all cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400">
                              {isApproved ? 'Approved' : 'Rejected'}
                            </span>
                          )}

                          <button
                            onClick={() => setDetailModalItem(r)}
                            title="View Full Details"
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* Unique ID */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded text-[11px] border border-indigo-100 dark:border-indigo-900/60">
                          {r.unique_id}
                        </span>
                      </td>

                      {/* Description */}
                      <td className="px-3 py-2 font-bold text-slate-900 dark:text-white max-w-xs truncate" title={r.description}>
                        {r.description}
                      </td>

                      {/* Assigned To */}
                      <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {r.name}
                      </td>

                      {/* Given By */}
                      <td className="px-3 py-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {r.given_by || 'Admin'}
                      </td>

                      {/* Department */}
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {r.department || 'Operations'}
                      </td>

                      {/* Frequency */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {r.frequency || 'One Time'}
                        </span>
                      </td>

                      {/* Planned Date */}
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {r.planned_date ? formatDate(r.planned_date) : '-'}
                      </td>

                      {/* Actual Date */}
                      <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                        {r.actual_date ? formatDate(r.actual_date) : '-'}
                      </td>

                      {/* Time Delay */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isLate
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
                              : isEarly
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400 border border-blue-200 dark:border-blue-800'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                          }`}
                        >
                          {r.time_delay || 'On Time'}
                        </span>
                      </td>

                      {/* Remarks */}
                      <td className="px-3 py-2 max-w-xs truncate text-slate-600 dark:text-slate-300" title={r.remarks}>
                        {r.remarks || '-'}
                      </td>

                      {/* Proof / Attachment */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        {r.attachment ? (
                          <button
                            onClick={() => setDetailModalItem(r)}
                            className="flex items-center space-x-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>View Proof</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">None</span>
                        )}
                      </td>

                      {/* Admin Status */}
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center space-x-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            isPending
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                              : isApproved
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                          }`}
                        >
                          {isPending && <Clock className="w-2.5 h-2.5" />}
                          {isApproved && <CheckCircle2 className="w-2.5 h-2.5" />}
                          {isRejected && <XCircle className="w-2.5 h-2.5" />}
                          <span>{r.admin_status || 'Pending Approval'}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* APPROVE MODAL */}
      {approveModalItem && (
        <Modal
          isOpen={Boolean(approveModalItem)}
          onClose={() => setApproveModalItem(null)}
          title="Approve Completed Task"
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-start space-x-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  Verify and Approve Task
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                  Task <strong className="font-mono">{approveModalItem.unique_id}</strong> completed by <strong>{approveModalItem.name}</strong> will be marked as Approved.
                </p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Admin Approval Notes (Optional)
              </label>
              <textarea
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Good job, verified successfully..."
                rows={3}
                className="w-full p-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-1 focus:ring-emerald-500 focus:outline-none dark:text-white"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveModalItem(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmApprove}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-xs transition-all cursor-pointer"
              >
                {actionLoading ? 'Approving...' : 'Confirm Approval'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* REJECT MODAL */}
      {rejectModalItem && (
        <Modal
          isOpen={Boolean(rejectModalItem)}
          onClose={() => setRejectModalItem(null)}
          title="Reject Task & Request Revision"
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800 flex items-start space-x-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                  Task Rejection & Re-Assignment
                </p>
                <p className="text-[11px] text-rose-700 dark:text-rose-400 mt-0.5">
                  Rejecting this task will automatically reopen it for <strong>{rejectModalItem.name}</strong> with your feedback so they can re-submit with corrections.
                </p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Rejection Reason / Required Corrections <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Missing invoice attachment, incorrect figures, please redo..."
                rows={3}
                required
                className="w-full p-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-1 focus:ring-rose-500 focus:outline-none dark:text-white"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectModalItem(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-xs transition-all cursor-pointer"
              >
                {actionLoading ? 'Rejecting...' : 'Reject & Reopen'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* DETAIL & PROOF MODAL */}
      {detailModalItem && (
        <Modal
          isOpen={Boolean(detailModalItem)}
          onClose={() => setDetailModalItem(null)}
          title={`Task Submission Details: ${detailModalItem.unique_id}`}
          maxWidth="max-w-xl"
        >
          <div className="space-y-4 text-xs">
            {/* Header info */}
            <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 px-2 py-0.5 rounded">
                  {detailModalItem.unique_id}
                </span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                  {detailModalItem.frequency}
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {detailModalItem.description}
              </h3>
            </div>

            {/* Grid Attributes */}
            <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Assigned To</span>
                <span className="font-semibold text-slate-900 dark:text-white">{detailModalItem.name}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Given By</span>
                <span className="font-semibold text-slate-900 dark:text-white">{detailModalItem.given_by || 'Admin'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Department</span>
                <span className="font-semibold text-slate-900 dark:text-white">{detailModalItem.department}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Time Delay</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">{detailModalItem.time_delay || 'On Time'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Planned Date</span>
                <span className="font-semibold text-slate-900 dark:text-white">{formatDate(detailModalItem.planned_date)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Actual (Submitted) Date</span>
                <span className="font-semibold text-slate-900 dark:text-white">{formatDate(detailModalItem.actual_date)}</span>
              </div>
            </div>

            {/* Submission Remarks */}
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold block mb-1">User Submission Remarks</span>
              <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl text-slate-800 dark:text-slate-200 font-medium">
                {detailModalItem.remarks || 'No remarks submitted.'}
              </div>
            </div>

            {/* Proof Attachment */}
            {detailModalItem.attachment && (
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Attached Proof</span>
                <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl space-y-2">
                  {detailModalItem.attachment.startsWith('data:image/') ||
                  detailModalItem.attachment.includes('.jpg') ||
                  detailModalItem.attachment.includes('.png') ||
                  detailModalItem.attachment.includes('.jpeg') ? (
                    <img
                      src={detailModalItem.attachment}
                      alt="Task Attachment"
                      className="max-h-60 rounded-lg mx-auto object-contain border border-slate-300 dark:border-slate-700 shadow-xs"
                    />
                  ) : (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <FileText className="w-5 h-5 text-indigo-600" />
                        <span className="font-semibold text-slate-800 dark:text-slate-200">Attached File / Document</span>
                      </div>
                      <a
                        href={detailModalItem.attachment}
                        download={`attachment_${detailModalItem.unique_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center space-x-1 px-3 py-1.5 bg-indigo-600 text-white rounded-lg font-bold text-xs shadow-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Admin status banner */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Current Approval Status</span>
                <span className="font-bold text-slate-900 dark:text-white">{detailModalItem.admin_status || 'Pending Approval'}</span>
              </div>
              {detailModalItem.admin_approved_date && (
                <span className="text-[10px] text-slate-500">
                  Processed: {formatDate(detailModalItem.admin_approved_date)}
                </span>
              )}
            </div>

            {/* Action buttons inside detail modal */}
            {detailModalItem.admin_status === 'Pending Approval' && (
              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setRejectModalItem(detailModalItem);
                    setDetailModalItem(null);
                  }}
                  className="px-3.5 py-1.5 text-xs font-bold bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-400 rounded-xl cursor-pointer"
                >
                  Reject Task
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setApproveModalItem(detailModalItem);
                    setDetailModalItem(null);
                  }}
                  className="px-4 py-1.5 text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl shadow-xs cursor-pointer"
                >
                  Approve Task
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

export default AdminApprovalPage;
