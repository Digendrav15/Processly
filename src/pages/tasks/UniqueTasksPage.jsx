import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { uniqueTaskService, isDelegationFrequency } from '../../services/uniqueTaskService';
import { DEPARTMENTS } from '../../config/constants';
import { formatDate } from '../../lib/utils';
import {
  Sparkles,
  ListTodo,
  UserCheck,
  Search,
  Plus,
  RotateCcw,
  RefreshCw,
  Eye,
  Trash2,
  Paperclip,
  Bell,
  Calendar,
  Building2,
  User,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  X,
  Layers,
  ArrowRight,
  Upload
} from 'lucide-react';
import { BulkTaskUploadModal } from '../../components/tasks/BulkTaskUploadModal';

export function UniqueTasksPage() {
  const { user, isAdmin, isManager } = useAuth();
  const navigate = useNavigate();

  // Tasks from public.unique_tasks table
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Tabs: ONLY 'checklist' vs 'delegation' (No Pending / History tab!)
  const [activeTab, setActiveTab] = useState('checklist'); // 'checklist' | 'delegation'

  // Filters
  const [filters, setFilters] = useState({
    search: '',
    department: 'All',
    frequency: 'All',
  });

  // Modal & Notification States
  const [selectedTask, setSelectedTask] = useState(null);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  // 1. Fetch data directly from public.unique_tasks table
  const loadTasks = async (showRefreshIndicator = false) => {
    if (showRefreshIndicator) setRefreshing(true);
    else setLoading(true);

    try {
      let fetchedTasks = [];

      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('unique_tasks')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          fetchedTasks = data;
          try {
            localStorage.setItem('processly_unique_tasks', JSON.stringify(data));
          } catch (e) {}
        } else {
          console.warn('[UniqueTasksPage] Supabase error, falling back to uniqueTaskService:', error?.message);
          fetchedTasks = await uniqueTaskService.getUniqueTasks();
        }
      } else {
        fetchedTasks = await uniqueTaskService.getUniqueTasks();
      }

      setTasks(fetchedTasks || []);
    } catch (err) {
      console.error('[UniqueTasksPage] Failed to fetch unique_tasks:', err);
      const fallback = await uniqueTaskService.getUniqueTasks();
      setTasks(fallback || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadTasks();

    // Supabase Realtime channel subscription for instant live sync
    if (isSupabaseConfigured) {
      const channel = supabase
        .channel('unique_tasks_live_sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'unique_tasks' },
          () => {
            loadTasks();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, []);

  // Copy Unique ID to clipboard with visual toast
  const handleCopyId = (uniqueId, e) => {
    e?.stopPropagation?.();
    if (!uniqueId) return;
    navigator.clipboard?.writeText(uniqueId);
    setCopiedId(uniqueId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Reset Filters
  const handleResetFilters = () => {
    setFilters({
      search: '',
      department: 'All',
      frequency: 'All',
    });
  };

  // Delete Task
  const handleDeleteTask = async () => {
    if (!taskToDelete) return;
    try {
      await uniqueTaskService.deleteUniqueTask(taskToDelete.task_id, taskToDelete.unique_id);
      setTaskToDelete(null);
      setFeedbackMessage({
        type: 'success',
        text: `Task ${taskToDelete.unique_id} deleted successfully.`,
      });
      setTimeout(() => setFeedbackMessage(null), 3000);
      loadTasks();
    } catch (err) {
      alert(err.message || 'Failed to delete task.');
    }
  };

  // Partition tasks into Checklist (recurring) vs Delegation (one-time / on-time)
  const checklistTasks = useMemo(() => {
    return tasks.filter((t) => !isDelegationFrequency(t.frequency));
  }, [tasks]);

  const delegationTasks = useMemo(() => {
    return tasks.filter((t) => isDelegationFrequency(t.frequency));
  }, [tasks]);

  // Current active tab list
  const activeList = activeTab === 'checklist' ? checklistTasks : delegationTasks;

  // Filter active list based on search, department, frequency
  const filteredList = useMemo(() => {
    let result = activeList;

    // Search filter across unique_id, description, name, given_by, department
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      result = result.filter(
        (t) =>
          (t.unique_id && t.unique_id.toLowerCase().includes(q)) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.name && t.name.toLowerCase().includes(q)) ||
          (t.given_by && t.given_by.toLowerCase().includes(q)) ||
          (t.department && t.department.toLowerCase().includes(q))
      );
    }

    // Department filter
    if (filters.department && filters.department !== 'All') {
      result = result.filter((t) => t.department === filters.department);
    }

    // Frequency filter
    if (filters.frequency && filters.frequency !== 'All') {
      result = result.filter((t) => t.frequency?.toLowerCase() === filters.frequency.toLowerCase());
    }

    return result;
  }, [activeList, filters]);

  // Departments list for dropdown
  const departmentOptions = useMemo(() => {
    const list = new Set(DEPARTMENTS.map((d) => d.name));
    tasks.forEach((t) => {
      if (t.department) list.add(t.department);
    });
    return Array.from(list);
  }, [tasks]);

  // Distinct frequencies for Checklist filter dropdown
  const checklistFrequencyOptions = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly', 'Custom', 'Event Based'];

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto p-2 sm:p-4 animate-fadeIn">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white shadow-lg text-sm font-medium animate-slideIn">
          <Check className="w-4 h-4" />
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      {/* Top Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/20">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  Unique Tasks
                </h1>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-950/80 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                  public.unique_tasks
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {tasks.length} Total Master Tasks
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Central registry of assigned tasks. Switch between Checklist and Delegation tabs.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Quick Refresh Button */}
            <button
              onClick={() => loadTasks(true)}
              disabled={refreshing || loading}
              title="Sync latest data from Supabase unique_tasks"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-purple-600' : ''}`} />
              <span className="hidden sm:inline">Sync DB</span>
            </button>

            {/* Bulk Upload + Quick Assign Task Buttons */}
            {(isAdmin || isManager) && (
              <>
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Tasks</span>
                </button>
                <Link
                  to={`/task-assignment?type=${activeTab === 'delegation' ? 'delegation' : 'checklist'}`}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-md shadow-purple-600/20 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Assign New Task</span>
                </Link>
              </>
            )}
          </div>
        </div>

        {/* TAB NAVIGATION: Checklist vs Delegation (Pending/History Tab Removed as Requested) */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700/60 shadow-xs">
            {/* 1. Checklist Tab */}
            <button
              type="button"
              onClick={() => setActiveTab('checklist')}
              className={`flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'checklist'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ListTodo className="w-4 h-4" />
              <span>Checklist</span>
              <span
                className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                  activeTab === 'checklist'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {checklistTasks.length}
              </span>
            </button>

            {/* 2. Delegation Tab */}
            <button
              type="button"
              onClick={() => setActiveTab('delegation')}
              className={`flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'delegation'
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Delegation</span>
              <span
                className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                  activeTab === 'delegation'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {delegationTasks.length}
              </span>
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>
              {activeTab === 'checklist'
                ? 'Showing Recurring Tasks (Daily, Weekly, Monthly, etc.)'
                : 'Showing One-Time Tasks (On-Time / One Time Deliverables)'}
            </span>
          </div>
        </div>
      </div>

      {/* 4 Metric Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Unique Tasks</p>
            <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{tasks.length}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-indigo-500">Checklist Tasks</p>
            <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-0.5">{checklistTasks.length}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900">
            <ListTodo className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-500">Delegation Tasks</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{delegationTasks.length}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-500">Departments</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{departmentOptions.length}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900">
            <Building2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[280px]">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder={`Search ${activeTab === 'checklist' ? 'Checklist' : 'Delegation'} tasks, unique ID, doer...`}
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
            />
          </div>

          {/* Department Filter */}
          <select
            value={filters.department}
            onChange={(e) => setFilters((prev) => ({ ...prev, department: e.target.value }))}
            className="text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
          >
            <option value="All">All Departments</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          {/* Frequency Filter (Context aware) */}
          {activeTab === 'checklist' && (
            <select
              value={filters.frequency}
              onChange={(e) => setFilters((prev) => ({ ...prev, frequency: e.target.value }))}
              className="text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-500"
            >
              <option value="All">All Frequencies</option>
              {checklistFrequencyOptions.map((freq) => (
                <option key={freq} value={freq}>
                  {freq}
                </option>
              ))}
            </select>
          )}

          {/* Reset Filters Button */}
          {(filters.search || filters.department !== 'All' || filters.frequency !== 'All') && (
            <button
              onClick={handleResetFilters}
              className="flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700 dark:text-rose-400 font-bold px-2.5 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
          Showing <span className="font-bold text-slate-800 dark:text-white">{filteredList.length}</span> items
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <RefreshCw className="w-8 h-8 mx-auto animate-spin text-purple-600 mb-3" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Loading Unique Tasks...</p>
            <p className="text-xs text-slate-400 mt-1">Connecting to public.unique_tasks table</p>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              {activeTab === 'checklist' ? <ListTodo className="w-7 h-7" /> : <UserCheck className="w-7 h-7" />}
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              No {activeTab === 'checklist' ? 'Checklist' : 'Delegation'} Tasks Found
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
              {filters.search || filters.department !== 'All' || filters.frequency !== 'All'
                ? 'Try adjusting your search criteria or resetting filters.'
                : activeTab === 'checklist'
                ? 'No recurring checklist tasks (Daily, Weekly, Monthly) have been created in unique_tasks yet.'
                : 'No one-time delegation tasks have been created in unique_tasks yet.'}
            </p>
            {(isAdmin || isManager) && (
              <Link
                to={`/task-assignment?type=${activeTab === 'delegation' ? 'delegation' : 'checklist'}`}
                className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-sm transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign First Task</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-3 text-center w-12">#</th>
                  <th className="py-3 px-3">Unique ID</th>
                  <th className="py-3 px-4 min-w-[240px]">Task / Description</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Assigned To (Doer)</th>
                  <th className="py-3 px-3">Given By</th>
                  <th className="py-3 px-3">Frequency</th>
                  <th className="py-3 px-3">Start Date</th>
                  <th className="py-3 px-3">End Date</th>
                  <th className="py-3 px-3 text-center">Reminder</th>
                  <th className="py-3 px-3 text-center">Attachment</th>
                  <th className="py-3 px-3">Created</th>
                  <th className="py-3 px-3 text-center w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {filteredList.map((task, idx) => {
                  const isDel = isDelegationFrequency(task.frequency);
                  const freqBadgeColor = isDel
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    : (task.frequency || '').toLowerCase() === 'daily'
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                    : (task.frequency || '').toLowerCase() === 'weekly'
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                    : 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800';

                  return (
                    <tr
                      key={task.task_id || task.unique_id || idx}
                      onClick={() => setSelectedTask(task)}
                      className="hover:bg-purple-50/40 dark:hover:bg-purple-950/20 transition-colors cursor-pointer group"
                    >
                      {/* # Number */}
                      <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      {/* Unique ID with Copy */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-[11px] border border-slate-200 dark:border-slate-700">
                            {task.unique_id || `UT-${task.task_id}`}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleCopyId(task.unique_id, e)}
                            title="Copy Unique ID"
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 transition-colors"
                          >
                            {copiedId === task.unique_id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Task / Description */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-slate-100 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors line-clamp-1">
                          {task.description || 'Operational Task'}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          ID: #{task.task_id} &bull; {task.name || 'Unassigned'}
                        </div>
                      </td>

                      {/* Department */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700">
                          <Building2 className="w-3 h-3 text-slate-400" />
                          <span>{task.department || 'Operations'}</span>
                        </span>
                      </td>

                      {/* Assigned To (Doer) */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 text-white font-black text-[10px] flex items-center justify-center shrink-0">
                            {(task.name || 'U').charAt(0).toUpperCase()}
                          </div>
                          <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {task.name || 'Team Member'}
                          </span>
                        </div>
                      </td>

                      {/* Given By */}
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-1.5 text-xs">
                          <User className="w-3 h-3 text-slate-400" />
                          <span>{task.given_by || 'Admin'}</span>
                        </div>
                      </td>

                      {/* Frequency Badge */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${freqBadgeColor}`}
                        >
                          {task.frequency || (isDel ? 'One Time' : 'Daily')}
                        </span>
                      </td>

                      {/* Start Date */}
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {task.start_date ? formatDate(task.start_date) : '-'}
                      </td>

                      {/* End Date */}
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {task.end_date ? (
                          formatDate(task.end_date)
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">No End Date</span>
                        )}
                      </td>

                      {/* Reminder Required */}
                      <td className="py-3 px-3 whitespace-nowrap text-center">
                        {task.reminder_required ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            <Bell className="w-3 h-3" />
                            <span>Yes</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">&mdash;</span>
                        )}
                      </td>

                      {/* Attachment Enable */}
                      <td className="py-3 px-3 whitespace-nowrap text-center">
                        {task.attachment_enable ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            <Paperclip className="w-3 h-3" />
                            <span>Required</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">&mdash;</span>
                        )}
                      </td>

                      {/* Created At */}
                      <td className="py-3 px-3 whitespace-nowrap text-slate-400 text-[11px]">
                        {task.created_at ? formatDate(task.created_at) : '-'}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 whitespace-nowrap text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedTask(task)}
                            title="View Task Details"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/50 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {(isAdmin || isManager) && (
                            <button
                              type="button"
                              onClick={() => setTaskToDelete(task)}
                              title="Delete Unique Task"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Task Details Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl animate-scaleUp">
            {/* Modal Header */}
            <div className="sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-100 dark:border-slate-800 p-4 sm:p-5 flex items-center justify-between z-10">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Unique Task Details</h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono text-xs font-bold text-purple-600 dark:text-purple-400">
                      {selectedTask.unique_id}
                    </span>
                    <span className="text-[10px] text-slate-400">&bull; Task ID #{selectedTask.task_id}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 sm:p-6 space-y-5 text-xs sm:text-sm">
              {/* Task Description Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Task Description / Deliverable
                </span>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {selectedTask.description || 'Operational Work Item'}
                </p>
              </div>

              {/* Key Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Department
                  </span>
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                    <Building2 className="w-4 h-4 text-purple-500" />
                    <span>{selectedTask.department || 'Operations'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Frequency
                  </span>
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                    <Layers className="w-4 h-4 text-indigo-500" />
                    <span>{selectedTask.frequency || (isDelegationFrequency(selectedTask.frequency) ? 'One Time' : 'Daily')}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Assigned To (Doer)
                  </span>
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                    <User className="w-4 h-4 text-emerald-500" />
                    <span>{selectedTask.name || 'Team Member'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Given By (Assigner)
                  </span>
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                    <User className="w-4 h-4 text-slate-400" />
                    <span>{selectedTask.given_by || 'Admin'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Start Date
                  </span>
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                    <Calendar className="w-4 h-4 text-blue-500" />
                    <span>{selectedTask.start_date ? formatDate(selectedTask.start_date) : '-'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    End Date
                  </span>
                  <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
                    <Calendar className="w-4 h-4 text-rose-500" />
                    <span>{selectedTask.end_date ? formatDate(selectedTask.end_date) : 'No End Date'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Reminder Required
                  </span>
                  <div className="flex items-center gap-2 font-bold">
                    <Bell className={`w-4 h-4 ${selectedTask.reminder_required ? 'text-amber-500' : 'text-slate-400'}`} />
                    <span className={selectedTask.reminder_required ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}>
                      {selectedTask.reminder_required ? 'Yes (Notification Enabled)' : 'No'}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                    Attachment Requirement
                  </span>
                  <div className="flex items-center gap-2 font-bold">
                    <Paperclip className={`w-4 h-4 ${selectedTask.attachment_enable ? 'text-indigo-500' : 'text-slate-400'}`} />
                    <span className={selectedTask.attachment_enable ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}>
                      {selectedTask.attachment_enable ? 'Yes (Proof Attachment Required)' : 'No'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Database Meta */}
              <div className="p-3.5 rounded-xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/60 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-700 dark:text-purple-300">
                    Database Architecture
                  </span>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Synced from <span className="font-mono font-bold">public.unique_tasks</span> &bull; Created at:{' '}
                    {selectedTask.created_at ? formatDate(selectedTask.created_at) : 'N/A'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleCopyId(selectedTask.unique_id, e)}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900 transition-colors flex items-center gap-1"
                >
                  {copiedId === selectedTask.unique_id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === selectedTask.unique_id ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="sticky bottom-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-t border-slate-100 dark:border-slate-800 p-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isDelegationFrequency(selectedTask.frequency) ? (
                  <Link
                    to="/tasks/delegation"
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-all"
                  >
                    <span>View in Delegation Tasks</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                ) : (
                  <Link
                    to="/tasks/checklist"
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-all"
                  >
                    <span>View in Checklist Tasks</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {taskToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-5 shadow-2xl animate-scaleUp">
            <div className="flex items-center gap-3 text-rose-600 mb-3">
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">Delete Unique Task?</h3>
                <p className="text-xs text-slate-400">This action will cascade delete related entries.</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 mb-4 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              Are you sure you want to permanently delete <strong className="text-slate-900 dark:text-white font-mono">{taskToDelete.unique_id}</strong> (
              {taskToDelete.description})?
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setTaskToDelete(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteTask}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/20 transition-all cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      <BulkTaskUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onSuccess={() => loadTasks(true)}
      />
    </div>
  );
}

export default UniqueTasksPage;
