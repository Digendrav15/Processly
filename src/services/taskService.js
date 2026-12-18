import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { userService } from './userService';
import { notificationService } from './notificationService';
import { holidayService } from './holidayService';
import { workingCalendarService, formatDateYYYYMMDD, normalizeFrequencyName } from './workingCalendarService';
import { uniqueTaskService, isDelegationFrequency } from './uniqueTaskService';

export function isChecklistTodayOrOverdue(task) {
  if (!task) return false;
  const plannedYmd = formatDateYYYYMMDD(task.planned_date || task.due_date);
  if (!plannedYmd) return false;
  const todayYmd = formatDateYYYYMMDD(new Date());
  return plannedYmd <= todayYmd;
}

export function notifyTasksUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('task_update'));
  }
}

export function mapUniqueTableTask(r, tableType) {
  const isOneTime = isDelegationFrequency(r.frequency) || tableType === 'delegation';
  const type = tableType === 'unique' ? 'unique' : isOneTime ? 'delegation' : 'checklist';
  const plannedYmd = formatDateYYYYMMDD(r.planned_date || r.end_date);
  const dueDateIso = plannedYmd ? `${plannedYmd}T12:00:00` : new Date().toISOString();
  return {
    id: r.id ? `db-${tableType}-${r.id}` : `ut-${r.task_id}`,
    original_id: r.id,
    task_id: r.task_id,
    table_type: tableType,
    unique_id: r.unique_id,
    task_code: r.unique_id || `UT-${r.task_id}`,
    title: r.description || r.title || 'Operational Task',
    description: r.description || r.title || '',
    name: r.name,
    assigned_to: r.name,
    assigned_to_name: r.name,
    given_by: r.given_by,
    assigned_by: r.given_by,
    assigned_by_name: r.given_by || 'Admin',
    department: r.department,
    department_name: r.department || 'Operations',
    priority: r.priority || 'Medium',
    frequency: r.frequency || (isOneTime ? 'One Time' : 'Daily'),
    start_date: formatDateYYYYMMDD(r.start_date) || formatDateYYYYMMDD(new Date()),
    planned_date: r.planned_date || r.end_date,
    due_date: dueDateIso,
    actual_date: r.actual_date,
    completed_at: r.actual_date,
    time_delay: r.time_delay,
    status: r.status || 'Pending',
    remarks: r.remarks || '',
    completion_remarks: r.remarks || '',
    attachment: r.attachment,
    proof_doc_url: r.attachment,
    required_attachment: Boolean(r.attachment_enable),
    attachment_enable: Boolean(r.attachment_enable),
    reminder_enabled: Boolean(r.reminder_required),
    reminder_required: Boolean(r.reminder_required),
    type,
    created_at: r.created_at || new Date().toISOString(),
  };
}

const LOCAL_TASKS_KEY = 'corporate_system_tasks';
const LOCAL_CHECKLISTS_KEY = 'corporate_system_checklists';
const LOCAL_HISTORY_KEY = 'corporate_system_history';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUUID(val) {
  return typeof val === 'string' && UUID_REGEX.test(val);
}

function getStoredTasks() {
  const stored = localStorage.getItem(LOCAL_TASKS_KEY);
  if (!stored) {
    return [];
  }
  try {
    const list = JSON.parse(stored);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (t) =>
        !t.assigned_to?.startsWith?.('usr-') &&
        !t.assigned_by?.startsWith?.('usr-') &&
        !t.assigned_to_name?.includes?.('Vikramaditya') &&
        !t.assigned_to_name?.includes?.('Rahul Verma') &&
        !t.assigned_to_name?.includes?.('Ananya') &&
        !t.assigned_to_name?.includes?.('Priya') &&
        !t.assigned_to_name?.includes?.('Siddharth')
    );
  } catch (e) {
    return [];
  }
}

function saveStoredTasks(tasks) {
  localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(tasks));
}

function getStoredChecklists() {
  const stored = localStorage.getItem(LOCAL_CHECKLISTS_KEY);
  if (!stored) {
    return [];
  }
  try {
    const list = JSON.parse(stored);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveStoredChecklists(checklists) {
  localStorage.setItem(LOCAL_CHECKLISTS_KEY, JSON.stringify(checklists));
}

function getStoredHistory() {
  const stored = localStorage.getItem(LOCAL_HISTORY_KEY);
  if (!stored) {
    return [];
  }
  try {
    const list = JSON.parse(stored);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function saveLocalHistory(event) {
  const history = getStoredHistory();
  const newRecord = {
    id: `hist-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ...event,
    created_at: new Date().toISOString(),
  };
  history.unshift(newRecord);
  localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(history));
  return newRecord;
}

export const taskService = {
  // Fetch tasks with dynamic overdue check, holiday filtering & Supabase sync
  async getTasks(filters = {}) {
    let tasks = [];

    // 1. Fetch from unique_tasks, delegation, and checklist architecture
    try {
      const typeLower = (filters.taskType || '').toLowerCase();
      if (typeLower === 'unique') {
        const uniqueItems = await uniqueTaskService.getUniqueTasks(filters);
        tasks = uniqueItems.map((r) => mapUniqueTableTask(r, 'unique'));
      } else if (typeLower === 'delegation') {
        const delItems = await uniqueTaskService.getDelegationTasks(filters);
        tasks = delItems.map((r) => mapUniqueTableTask(r, 'delegation'));
      } else if (typeLower === 'checklist') {
        const chkItems = await uniqueTaskService.getChecklistTasks(filters);
        tasks = chkItems.map((r) => mapUniqueTableTask(r, 'checklist'));
      } else {
        const [delItems, chkItems] = await Promise.all([
          uniqueTaskService.getDelegationTasks(filters),
          uniqueTaskService.getChecklistTasks(filters),
        ]);
        const mappedDel = delItems.map((r) => mapUniqueTableTask(r, 'delegation'));
        const mappedChk = chkItems.map((r) => mapUniqueTableTask(r, 'checklist'));
        tasks = [...mappedDel, ...mappedChk];
      }
    } catch (err) {
      console.warn('[taskService] Failed to load from unique tables:', err);
    }

    // Merge with local stored tasks ONLY when running offline without Supabase
    if (!isSupabaseConfigured) {
      const stored = getStoredTasks();
      if (stored.length > 0) {
        const existingCodes = new Set(tasks.map((t) => t.task_code || t.unique_id));
        for (const st of stored) {
          if (!existingCodes.has(st.task_code || st.unique_id)) {
            tasks.push(st);
          }
        }
      }
    }

    // Auto-overdue status check (strictly past calendar dates only; today stays Pending)
    const todayYmd = formatDateYYYYMMDD(new Date());
    const overdueIds = [];
    tasks = tasks.map((t) => {
      const plannedYmd = formatDateYYYYMMDD(t.planned_date || t.due_date);
      if ((t.status === 'Pending' || t.status === 'In Progress') && plannedYmd && plannedYmd < todayYmd) {
        if (isValidUUID(t.id)) overdueIds.push(t.id);
        return { ...t, status: 'Overdue' };
      }
      return t;
    });

    // Sync overdue statuses to Supabase if any
    if (isSupabaseConfigured && overdueIds.length > 0) {
      supabase
        .from('tasks')
        .update({ status: 'Overdue' })
        .in('id', overdueIds)
        .then(() => {})
        .catch(() => {});
    }

    saveStoredTasks(tasks);

    // Suppress or flag tasks on Holidays & Week Offs
    if (filters.hideHolidays || filters.hideWeekOffs) {
      tasks = tasks.filter(
        (t) =>
          !holidayService.isHolidayDate(t.due_date) &&
          !workingCalendarService.isWeekOffDate(t.due_date)
      );
    }

    // Filter by User Scope
    if (filters.user) {
      const { role, id, department_name, full_name, name } = filters.user;
      const userName = (full_name || name || '').toLowerCase();
      if (role === 'EMPLOYEE') {
        tasks = tasks.filter(
          (t) =>
            t.assigned_to === id ||
            (userName && t.assigned_to_name && t.assigned_to_name.toLowerCase().includes(userName)) ||
            (userName && t.name && t.name.toLowerCase().includes(userName))
        );
      } else if (role === 'MANAGER') {
        tasks = tasks.filter(
          (t) =>
            t.department_name === department_name ||
            t.department === department_name ||
            t.assigned_by === id ||
            t.assigned_to === id ||
            (userName && t.name && t.name.toLowerCase().includes(userName))
        );
      }
    }

    // Filter by Search Query
    if (filters.search) {
      const query = filters.search.toLowerCase();
      tasks = tasks.filter(
        (t) =>
          (t.title && t.title.toLowerCase().includes(query)) ||
          (t.task_code && t.task_code.toLowerCase().includes(query)) ||
          (t.assigned_to_name && t.assigned_to_name.toLowerCase().includes(query)) ||
          (t.assigned_by_name && t.assigned_by_name.toLowerCase().includes(query))
      );
    }

    // Filter by Status
    if (filters.status && filters.status !== 'All') {
      tasks = tasks.filter((t) => t.status === filters.status);
    }

    // Filter by Priority
    if (filters.priority && filters.priority !== 'All') {
      tasks = tasks.filter((t) => t.priority === filters.priority);
    }

    // Filter by Task Type (unique vs checklist vs delegation)
    if (filters.taskType && filters.taskType !== 'All') {
      const typeLower = filters.taskType.toLowerCase();
      if (typeLower === 'unique') {
        tasks = tasks.filter(
          (t) =>
            t.type === 'unique' ||
            (t.type !== 'checklist' &&
              (t.task_code?.startsWith('UNQ-') ||
                (t.frequency === 'One Time' && t.assigned_by === t.assigned_to) ||
                (!t.type && t.frequency === 'One Time')))
        );
      } else if (typeLower === 'checklist') {
        tasks = tasks.filter(
          (t) =>
            t.type === 'checklist' ||
            t.task_code?.startsWith('TSK-') ||
            (t.frequency && t.frequency !== 'One Time')
        );
      } else if (typeLower === 'delegation') {
        tasks = tasks.filter(
          (t) =>
            t.type === 'delegation' ||
            t.task_code?.startsWith('DEL-') ||
            (t.frequency === 'One Time' && t.assigned_by !== t.assigned_to)
        );
      } else {
        tasks = tasks.filter((t) => t.type === filters.taskType);
      }
    }

    // Filter by Frequency
    if (filters.frequency && filters.frequency !== 'All') {
      tasks = tasks.filter((t) => t.frequency === filters.frequency);
    }

    // Filter by Department
    if (filters.department && filters.department !== 'All') {
      tasks = tasks.filter((t) => t.department_name === filters.department);
    }

    // Filter by Doer
    if (filters.doerId && filters.doerId !== 'All') {
      tasks = tasks.filter((t) => t.assigned_to === filters.doerId);
    }

    return tasks;
  },

  async getTaskById(id) {
    if (isSupabaseConfigured && isValidUUID(id)) {
      try {
        const { data: task, error: taskError } = await supabase
          .from('tasks')
          .select('*')
          .eq('id', id)
          .single();

        if (!taskError && task) {
          const { data: history } = await supabase
            .from('task_history')
            .select('*')
            .eq('task_id', id)
            .order('created_at', { ascending: false });

          const { data: comments } = await supabase
            .from('task_comments')
            .select('*')
            .eq('task_id', id)
            .order('created_at', { ascending: true });

          return {
            ...task,
            history: history || [],
            comments: comments || [],
          };
        }
      } catch (err) {
        console.warn('[taskService] getTaskById Supabase failed, falling back:', err);
      }
    }

    // Local fallback
    const tasks = getStoredTasks();
    const task = tasks.find((t) => t.id === id);
    if (!task) throw new Error('Task not found');

    const history = getStoredHistory().filter((h) => h.task_id === id);
    return { ...task, history };
  },

  // Multi-Doer Task Assignment Engine
  async createTaskAssignment(formData, currentUser) {
    const isOneTime = isDelegationFrequency(formData.frequency);
    const doers = formData.doers || []; // array of { id, name }
    const createdTasks = [];
    const localTasks = getStoredTasks();

    for (const doer of doers) {
      const isSelf = currentUser && (doer.id === currentUser.id || doer.id === currentUser.employee_id);
      const taskType = formData.taskType || (isOneTime ? (isSelf ? 'unique' : 'delegation') : 'checklist');
      const taskCode = taskType === 'unique'
        ? `UNQ-2026-${Math.floor(100 + Math.random() * 900)}`
        : taskType === 'delegation'
        ? `DEL-2026-${Math.floor(100 + Math.random() * 900)}`
        : `TSK-CHK-${Math.floor(1000 + Math.random() * 9000)}`;

      const assignedByUUID = isValidUUID(currentUser?.id) ? currentUser.id : null;
      const assignedToUUID = isValidUUID(doer.id) ? doer.id : null;
      const departmentUUID = isValidUUID(formData.department_id) ? formData.department_id : null;
      const checklistUUID = isValidUUID(formData.checklist_id) ? formData.checklist_id : null;

      // Validate Start & Planned Date against 1-Year / Configured Working Day Calendar Engine
      const normFreq = normalizeFrequencyName(formData.frequency || 'One Time');
      const startYmd = formatDateYYYYMMDD(formData.start_date || new Date());
      const startValidation = workingCalendarService.validatePlannedDate(startYmd, normFreq);
      if (startValidation.isMissing) {
        workingCalendarService.triggerWorkingDateMissingPopup(startValidation.info);
        throw new Error(
          `Working Date Missing: Start date ${startValidation.info.date} (${startValidation.info.dayDDD}, ${startValidation.info.weekNo}) exceeds Working Day Calendar boundary (${startValidation.info.endDate}).`
        );
      }

      const rawDueYmd = formatDateYYYYMMDD(formData.due_date || formData.end_date || startYmd);
      const dateValidation = workingCalendarService.validatePlannedDate(rawDueYmd, normFreq);

      if (dateValidation.isMissing) {
        workingCalendarService.triggerWorkingDateMissingPopup(dateValidation.info);
        throw new Error(
          `Working Date Missing: Planned date ${dateValidation.info.date} (${dateValidation.info.dayDDD}, ${dateValidation.info.weekNo}) exceeds Working Day Calendar boundary (${dateValidation.info.endDate}).`
        );
      }

      // Use resolved working date (Holiday -> -1 day prior; Week Off -> next working day)
      const finalDueYmd = dateValidation.wasAdjusted && dateValidation.adjustedDate
        ? dateValidation.adjustedDate
        : rawDueYmd;
      const finalDueDate = `${finalDueYmd}T12:00:00`;

      const baseTaskData = {
        task_code: taskCode,
        type: taskType,
        checklist_id: checklistUUID,
        title: formData.title,
        description: formData.description || '',
        department_id: departmentUUID,
        department_name: formData.department_name || 'Operations',
        assigned_by: assignedByUUID || currentUser?.id || 'usr-admin-1',
        assigned_by_name: currentUser?.full_name || 'Administrator',
        assigned_to: assignedToUUID || doer.id || 'usr-emp-1',
        assigned_to_name: doer.name || 'Team Member',
        priority: formData.priority || 'Medium',
        frequency: formData.frequency || (isOneTime ? 'One Time' : 'Daily'),
        start_date: formData.start_date || new Date().toISOString().split('T')[0],
        due_date: finalDueDate,
        original_due_date: finalDueDate,
        status: 'Pending',
        required_attachment: Boolean(formData.required_attachment),
        reminder_enabled: Boolean(formData.reminder_enabled ?? true),
        completion_date: null,
        completion_remarks: '',
        proof_image_url: null,
        proof_doc_url: formData.attachment_url || null,
        items_completed: formData.items || [],
      };

      let insertedTask = null;

      // 1. SAVE TO unique_tasks TABLE FIRST (Routes One Time -> delegation, Recurring/Event -> checklist)
      const uniqueRecord = await uniqueTaskService.createUniqueTask(
        {
          unique_id: taskCode,
          given_by: currentUser?.full_name || 'Admin',
          name: doer.name || 'Team Member',
          department: formData.department_name || 'Operations',
          priority: formData.priority || 'Medium',
          description: formData.description || formData.title || '',
          start_date: startYmd,
          end_date: rawDueYmd || startYmd,
          frequency: normFreq,
          custom_interval_days: formData.custom_interval_days || formData.customIntervalDays || 1,
          event_name: formData.event_name || formData.eventName || null,
          reminder_required: Boolean(formData.reminder_enabled ?? true),
          attachment_enable: Boolean(formData.required_attachment ?? false),
        },
        currentUser
      );

      if (uniqueRecord) {
        insertedTask = mapUniqueTableTask(uniqueRecord, isOneTime ? 'delegation' : 'checklist');
      } else if (!isSupabaseConfigured) {
        insertedTask = {
          id: `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          ...baseTaskData,
          created_at: new Date().toISOString(),
        };

        saveLocalHistory({
          task_id: insertedTask.id,
          performed_by_name: currentUser?.full_name || 'System Admin',
          action: 'Task Assigned',
          details: `Task assigned to ${doer.name} (Frequency: ${formData.frequency || 'One Time'}) due on ${new Date(
            formData.due_date || Date.now() + 86400000
          ).toLocaleDateString()}`,
        });
      }

      if (insertedTask) {
        localTasks.unshift(insertedTask);
        createdTasks.push(insertedTask);

        // Trigger realtime notification
        notificationService.notifyTaskAssigned({
          doerId: doer.id,
          taskTitle: insertedTask.title,
          assignedByName: currentUser?.full_name || 'Administrator',
        });
      }
    }

    saveStoredTasks(localTasks);
    notifyTasksUpdated();
    return createdTasks;
  },

  /**
   * Computes consistent counts for the 3 operational pages & parent Checklist & Delegation sum:
   * - checklistCount: Pending Checklist tasks due Today or Overdue ONLY
   * - delegationCount: Pending Delegation tasks
   * - adminApprovalCount: Admin Approval queue rows with status 'Pending Approval'
   * - total: checklistCount + delegationCount + adminApprovalCount
   */
  async getChecklistModuleCounts({ user = undefined, includeAdminApproval = true } = {}) {
    const [checklistTasks, delegationTasks, adminDonePending] = await Promise.all([
      this.getTasks({ taskType: 'checklist', user }).catch(() => []),
      this.getTasks({ taskType: 'delegation', user }).catch(() => []),
      includeAdminApproval
        ? uniqueTaskService.getAdminDoneTasks({ adminStatus: 'Pending Approval' }).catch(() => [])
        : Promise.resolve([]),
    ]);

    const checklistCount = (checklistTasks || []).filter(
      (t) => t.status !== 'Completed' && isChecklistTodayOrOverdue(t)
    ).length;

    const delegationCount = (delegationTasks || []).filter(
      (t) => t.status !== 'Completed'
    ).length;

    const adminApprovalCount = includeAdminApproval ? (adminDonePending || []).length : 0;

    return {
      checklistCount,
      delegationCount,
      adminApprovalCount,
      total: checklistCount + delegationCount + adminApprovalCount,
    };
  },

  // Create single delegation helper
  async createDelegation(formData, currentUser) {
    const doer = {
      id: formData.assigned_to,
      name: formData.assigned_to_name || 'Assigned User',
    };

    const tasks = await this.createTaskAssignment(
      {
        ...formData,
        frequency: 'One Time',
        doers: [doer],
        reminder_enabled: formData.reminder_setting ?? true,
      },
      currentUser
    );

    return tasks[0];
  },

  // Checklist Masters & Recurrence Template Management
  async createChecklist(formData, currentUser) {
    const checklistCode = `CHK-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const departmentUUID = isValidUUID(formData.department_id) ? formData.department_id : null;
    const assignedByUUID = isValidUUID(currentUser?.id) ? currentUser.id : null;
    const assignedToUUID = isValidUUID(formData.assigned_to) ? formData.assigned_to : null;

    const baseChecklist = {
      checklist_code: checklistCode,
      title: formData.title,
      description: formData.description || '',
      department_id: departmentUUID,
      department_name: formData.department_name || 'Operations',
      assigned_by: assignedByUUID,
      assigned_to: assignedToUUID,
      priority: formData.priority || 'Medium',
      frequency: formData.frequency || 'Daily',
      start_date: formData.start_date || new Date().toISOString().split('T')[0],
      end_date: formData.end_date || null,
      reminder_status: formData.reminder_status !== false,
      attachment_url: formData.attachment_url || null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    let createdChecklist = null;

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('checklists')
          .insert([baseChecklist])
          .select()
          .single();

        if (!error && data) {
          createdChecklist = data;

          // Insert verification checklist items if provided
          if (Array.isArray(formData.items) && formData.items.length > 0) {
            const itemsToInsert = formData.items.map((item, index) => ({
              checklist_id: data.id,
              item_title: typeof item === 'string' ? item : item.item_title || item.title || 'Task Step',
              order_index: index,
              is_required: typeof item === 'object' && item.is_required !== undefined ? item.is_required : true,
            }));

            const { data: insertedItems, error: itemsError } = await supabase
              .from('checklist_items')
              .insert(itemsToInsert)
              .select();

            if (!itemsError && insertedItems) {
              createdChecklist.items = insertedItems;
            }
          }
        } else if (error) {
          console.warn('[taskService] Supabase createChecklist warning:', error.message);
        }
      } catch (err) {
        console.warn('[taskService] Supabase createChecklist failed, using local storage:', err);
      }
    }

    if (!createdChecklist) {
      createdChecklist = {
        id: `chk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        ...baseChecklist,
        assigned_to_name: formData.assigned_to_name || 'Assigned User',
        items: (formData.items || []).map((it, idx) => ({
          id: `item-${Date.now()}-${idx}`,
          item_title: typeof it === 'string' ? it : it.item_title || it.title || 'Step',
          order_index: idx,
          is_required: true,
        })),
      };
    }

    // Keep local stored checklists updated
    const localChecklists = getStoredChecklists();
    localChecklists.unshift(createdChecklist);
    saveStoredChecklists(localChecklists);

    return createdChecklist;
  },

  async getChecklists() {
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('checklists')
          .select('*, items:checklist_items(*)')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          // Sort items by order_index
          const formatted = data.map((chk) => ({
            ...chk,
            items: Array.isArray(chk.items)
              ? chk.items.sort((a, b) => (a.order_index || 0) - (b.order_index || 0))
              : [],
          }));
          saveStoredChecklists(formatted);
          return formatted;
        } else if (error) {
          console.warn('[taskService] Supabase getChecklists warning:', error.message);
          return [];
        }
      } catch (err) {
        console.warn('[taskService] Supabase getChecklists failed:', err);
        return [];
      }
    }

    return getStoredChecklists();
  },

  async updateTask(taskId, updateData, currentUser) {
    if (updateData.due_date) {
      const rawDueYmd = formatDateYYYYMMDD(updateData.due_date);
      const dateValidation = workingCalendarService.validatePlannedDate(
        rawDueYmd,
        updateData.frequency || 'One Time'
      );
      if (dateValidation.isMissing) {
        workingCalendarService.triggerWorkingDateMissingPopup(dateValidation.info);
        throw new Error(
          `Working Date Missing: Planned date ${dateValidation.info.date} (${dateValidation.info.dayDDD}, ${dateValidation.info.weekNo}) exceeds Working Day Calendar boundary (${dateValidation.info.endDate}).`
        );
      }
      if (dateValidation.wasAdjusted && dateValidation.adjustedDate) {
        updateData.due_date = `${dateValidation.adjustedDate}T12:00:00`;
      }
    }

    const localTasks = getStoredTasks();
    const index = localTasks.findIndex((t) => t.id === taskId);
    const oldTask = index !== -1 ? localTasks[index] : null;

    let taskType = updateData.type || oldTask?.type;
    if (!taskType && updateData.frequency) {
      taskType = updateData.frequency === 'One Time' ? 'unique' : 'checklist';
    }

    const payloadToUpdate = {
      ...updateData,
      type: taskType || updateData.type,
      updated_at: new Date().toISOString(),
    };

    if (isSupabaseConfigured && isValidUUID(taskId)) {
      try {
        await supabase
          .from('tasks')
          .update(payloadToUpdate)
          .eq('id', taskId);

        await supabase.from('task_history').insert([
          {
            task_id: taskId,
            performed_by: isValidUUID(currentUser?.id) ? currentUser.id : null,
            performed_by_name: currentUser?.full_name || 'System User',
            action: 'Task Details Updated',
            details: `Task details edited by ${currentUser?.full_name || 'System User'}`,
          },
        ]);
      } catch (err) {
        console.warn('[taskService] Supabase updateTask error:', err);
      }
    }

    if (index !== -1) {
      const updated = { ...oldTask, ...payloadToUpdate };
      localTasks[index] = updated;
      saveStoredTasks(localTasks);

      saveLocalHistory({
        task_id: taskId,
        performed_by_name: currentUser?.full_name || 'System User',
        action: 'Task Details Updated',
        details: `Task details edited by ${currentUser?.full_name || 'System User'}`,
      });

      // Notify Doer
      if (updated.assigned_to) {
        notificationService.notifyTaskEdited({
          doerId: updated.assigned_to,
          taskTitle: updated.title,
          editedByName: currentUser?.full_name || 'Manager',
        });
      }

      notifyTasksUpdated();
      return updated;
    }

    notifyTasksUpdated();
    return payloadToUpdate;
  },

  async deleteTask(taskId, currentUser) {
    if (isSupabaseConfigured && isValidUUID(taskId)) {
      try {
        await supabase
          .from('tasks')
          .delete()
          .eq('id', taskId);
      } catch (err) {
        console.warn('[taskService] Supabase deleteTask error:', err);
      }
    }

    const tasks = getStoredTasks();
    const task = tasks.find((t) => t.id === taskId);
    const filtered = tasks.filter((t) => t.id !== taskId);
    saveStoredTasks(filtered);

    saveLocalHistory({
      task_id: taskId,
      performed_by_name: currentUser?.full_name || 'System User',
      action: 'Task Deleted',
      details: `Task ${task?.task_code || taskId} deleted by ${currentUser?.full_name || 'System User'}`,
    });

    if (task?.assigned_to) {
      notificationService.notifyTaskDeleted({
        doerId: task.assigned_to,
        taskTitle: task.title,
        deletedByName: currentUser?.full_name || 'System User',
      });
    }
    notifyTasksUpdated();
  },

  async updateTaskStatus(taskId, newStatus, payload = {}, currentUser) {
    const updateData = {
      status: newStatus,
      updated_at: new Date().toISOString(),
    };

    if (newStatus === 'Completed' || newStatus === 'Not Done') {
      updateData.completion_date = new Date().toISOString();
      updateData.completion_remarks = payload.remarks || '';
      if (payload.attachment_url) updateData.proof_doc_url = payload.attachment_url;
      if (payload.proof_image_url) updateData.proof_image_url = payload.proof_image_url;
      if (payload.proof_doc_url) updateData.proof_doc_url = payload.proof_doc_url;
      if (payload.items_completed) updateData.items_completed = payload.items_completed;
    }

    if (isSupabaseConfigured && isValidUUID(taskId)) {
      try {
        await supabase
          .from('tasks')
          .update(updateData)
          .eq('id', taskId);

        await supabase.from('task_history').insert([
          {
            task_id: taskId,
            performed_by: isValidUUID(currentUser?.id) ? currentUser.id : null,
            performed_by_name: currentUser ? currentUser.full_name : 'System User',
            action: `Status Updated to ${newStatus}`,
            details: `Status changed to ${newStatus}. Remarks: ${payload.remarks || 'None'}`,
          },
        ]);
      } catch (err) {
        console.warn('[taskService] Supabase updateTaskStatus error:', err);
      }
    }

    // Push to unique_tasks architecture & admin_done table
    if (newStatus === 'Completed') {
      try {
        const targetTask = payload.task || {};
        const isOneTime = targetTask.type === 'delegation' || isDelegationFrequency(targetTask.frequency);
        const tableType = isOneTime ? 'delegation' : 'checklist';

        let targetId = targetTask.original_id;
        if (!targetId && typeof taskId === 'string' && taskId.startsWith('db-')) {
          targetId = taskId.split('-')[2];
        }
        if (!targetId) targetId = targetTask.task_id || targetTask.id || taskId;

        await uniqueTaskService.submitTaskCompletion({
          tableType,
          id: targetId,
          status: newStatus,
          remarks: payload.remarks || '',
          attachment: payload.attachment || payload.attachment_url || payload.proof_doc_url || '',
          currentUser,
        });
      } catch (errSubmit) {
        console.warn('[taskService] submitTaskCompletion warning:', errSubmit);
      }
    }

    const tasks = getStoredTasks();
    const taskIndex = tasks.findIndex((t) => t.id === taskId);
    let oldTask = {};

    if (taskIndex !== -1) {
      oldTask = tasks[taskIndex];
      tasks[taskIndex] = { ...oldTask, ...updateData };
      saveStoredTasks(tasks);
    }

    saveLocalHistory({
      task_id: taskId,
      performed_by_name: currentUser ? currentUser.full_name : 'System User',
      action: `Status Updated to ${newStatus}`,
      details: `Status changed from ${oldTask.status || 'Pending'} to ${newStatus}. Remarks: ${payload.remarks || 'None'}`,
    });

    if (newStatus === 'Completed') {
      notificationService.notifyTaskCompleted({
        managerId: oldTask.assigned_by,
        taskTitle: oldTask.title,
        doerName: currentUser ? currentUser.full_name : oldTask.assigned_to_name,
      });
    }

    notifyTasksUpdated();
    return taskIndex !== -1 ? tasks[taskIndex] : updateData;
  },

  async addTaskComment(taskId, commentText, currentUser) {
    if (!commentText || !commentText.trim()) return;

    if (isSupabaseConfigured && isValidUUID(taskId) && isValidUUID(currentUser?.id)) {
      try {
        await supabase.from('task_comments').insert([
          {
            task_id: taskId,
            user_id: currentUser.id,
            comment_text: commentText.trim(),
          },
        ]);
      } catch (err) {
        console.warn('[taskService] Supabase addTaskComment error:', err);
      }
    }

    saveLocalHistory({
      task_id: taskId,
      performed_by_name: currentUser?.full_name || 'System User',
      action: 'Comment Added',
      details: commentText.trim(),
    });
  },

  // Leave Delegation / Task Transfer Engine
  async transferTasks({ fromUserId, toUserId, startDate, endDate, reason }, currentUser) {
    const tasks = getStoredTasks();
    let allUsers = [];
    try {
      allUsers = await userService.getUsers();
    } catch {
      allUsers = userService.getStoredUsers();
    }
    const fromUser = allUsers.find((u) => u.id === fromUserId) || { full_name: 'Employee' };
    const toUser = allUsers.find((u) => u.id === toUserId) || { full_name: 'Substitute' };

    if (fromUserId === toUserId) throw new Error('Cannot transfer tasks to the same user');

    const start = startDate ? new Date(startDate) : new Date('1970-01-01');
    const end = endDate ? new Date(endDate + 'T23:59:59') : new Date('2099-12-31');

    let transferredCount = 0;

    const updatedTasks = tasks.map((task) => {
      if (
        task.assigned_to === fromUserId &&
        task.status !== 'Completed' &&
        task.status !== 'Not Done'
      ) {
        const taskDueDate = new Date(task.due_date);
        if (taskDueDate >= start && taskDueDate <= end) {
          transferredCount++;

          saveLocalHistory({
            task_id: task.id,
            performed_by_name: currentUser ? currentUser.full_name : 'System Admin',
            action: 'Task Transferred (Leave Delegation)',
            details: `Transferred from ${fromUser.full_name} to ${toUser.full_name} due to leave (${startDate || 'Any'} to ${endDate || 'Any'}). Reason: ${reason || 'On Leave'}`,
          });

          if (isSupabaseConfigured && isValidUUID(task.id) && isValidUUID(toUserId)) {
            supabase
              .from('tasks')
              .update({
                assigned_to: toUserId,
                assigned_to_name: toUser.full_name,
                updated_at: new Date().toISOString(),
              })
              .eq('id', task.id)
              .then(() => {});
          }

          return {
            ...task,
            assigned_to: toUserId,
            assigned_to_name: toUser.full_name,
            transferred_from: fromUserId,
            transferred_from_name: fromUser.full_name,
            transfer_reason: reason || 'Leave Delegation',
            updated_at: new Date().toISOString(),
          };
        }
      }
      return task;
    });

    if (transferredCount === 0) {
      throw new Error('No active or pending tasks found for this user in the specified date range.');
    }

    saveStoredTasks(updatedTasks);

    // Send notification to substitute user
    notificationService.notifyTaskTransferred({
      toUserId: toUser.id,
      fromUserName: fromUser.full_name,
      taskCount: transferredCount,
      reason,
    });

    return {
      transferredCount,
      fromUserName: fromUser.full_name,
      toUserName: toUser.full_name,
    };
  },
};
