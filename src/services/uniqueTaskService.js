import { supabase, isSupabaseConfigured } from '../lib/supabase';

const STORAGE_KEYS = {
  UNIQUE_TASKS: 'processly_unique_tasks',
  DELEGATION: 'processly_delegation',
  CHECKLIST: 'processly_checklist',
  ADMIN_DONE: 'processly_admin_done',
};

// Local storage helpers
function getLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function setLocal(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.error('Failed to save to local storage', key, e);
  }
}

// Calculate delay between planned date and actual date
export function calculateTimeDelay(plannedDate, actualDate) {
  if (!plannedDate || !actualDate) return 'On Time';
  try {
    const p = new Date(plannedDate);
    const a = new Date(actualDate);
    p.setHours(0, 0, 0, 0);
    a.setHours(0, 0, 0, 0);
    const diffMs = a.getTime() - p.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) {
      if (diffDays === 0) return 'On Time';
      return `${Math.abs(diffDays)} Day${Math.abs(diffDays) > 1 ? 's' : ''} Early`;
    }
    return `${diffDays} Day${diffDays > 1 ? 's' : ''} Late`;
  } catch (e) {
    return 'On Time';
  }
}

// Generate recurring dates between start and end date
function generateDatesForFrequency(startDateStr, endDateStr, frequency) {
  const dates = [];
  const start = startDateStr ? new Date(startDateStr) : new Date();
  const end = endDateStr ? new Date(endDateStr) : new Date(start);

  if (isNaN(start.getTime())) {
    return [new Date().toISOString().split('T')[0]];
  }

  const freq = (frequency || '').toLowerCase().trim();
  const curr = new Date(start);
  const targetEnd = isNaN(end.getTime()) || end < start ? new Date(start) : new Date(end);

  if (freq === 'daily') {
    while (curr <= targetEnd) {
      dates.push(curr.toISOString().split('T')[0]);
      curr.setDate(curr.getDate() + 1);
    }
  } else if (freq === 'weekly') {
    while (curr <= targetEnd) {
      dates.push(curr.toISOString().split('T')[0]);
      curr.setDate(curr.getDate() + 7);
    }
  } else if (freq === 'monthly') {
    while (curr <= targetEnd) {
      dates.push(curr.toISOString().split('T')[0]);
      curr.setMonth(curr.getMonth() + 1);
    }
  } else {
    // Default single instance
    dates.push(curr.toISOString().split('T')[0]);
  }

  return dates.length > 0 ? dates : [start.toISOString().split('T')[0]];
}

// Helper to determine if frequency represents One Time / Delegation
export function isDelegationFrequency(frequency) {
  if (!frequency) return false;
  const f = String(frequency).toLowerCase().trim();
  return (
    f === 'one time' ||
    f === 'on time' ||
    f === 'one-time' ||
    f === 'on-time' ||
    f === 'onetime' ||
    f === 'once'
  );
}

export const uniqueTaskService = {
  // 1. CREATE UNIQUE TASK (Routes to delegation or checklist)
  async createUniqueTask(taskData, currentUser) {
    const isOneTime = isDelegationFrequency(taskData.frequency);

    const uniqueId = taskData.unique_id || `UT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const givenBy = taskData.given_by || currentUser?.full_name || currentUser?.name || 'Admin';
    const doerName = taskData.name || taskData.assigned_to_name || 'Team Member';
    const department = taskData.department || 'Operations';
    const description = taskData.description || taskData.title || '';
    const startDate = taskData.start_date || new Date().toISOString().split('T')[0];
    const endDate = taskData.end_date || taskData.due_date ? (taskData.end_date || taskData.due_date).split('T')[0] : startDate;
    const frequency = isOneTime ? 'One Time' : (taskData.frequency || 'Daily');
    const reminderRequired = Boolean(taskData.reminder_required ?? taskData.reminder_enabled);
    const attachmentEnable = Boolean(taskData.attachment_enable ?? taskData.required_attachment);

    const uniquePayload = {
      unique_id: uniqueId,
      given_by: givenBy,
      name: doerName,
      department,
      description,
      start_date: startDate,
      end_date: endDate,
      frequency,
      reminder_required: reminderRequired,
      attachment_enable: attachmentEnable,
    };

    let insertedUnique = null;

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('unique_tasks')
          .insert([uniquePayload])
          .select()
          .single();

        if (!error && data) {
          insertedUnique = data;
        } else if (error) {
          console.warn('[uniqueTaskService] insert unique_tasks error:', error.message);
        }
      } catch (err) {
        console.warn('[uniqueTaskService] Supabase insert failed, fallback:', err);
      }
    }

    if (!insertedUnique) {
      const localList = getLocal(STORAGE_KEYS.UNIQUE_TASKS);
      insertedUnique = {
        task_id: Date.now(),
        ...uniquePayload,
        created_at: new Date().toISOString(),
      };
      localList.unshift(insertedUnique);
      setLocal(STORAGE_KEYS.UNIQUE_TASKS, localList);
    }

    const taskId = insertedUnique.task_id;

    // Dual-Layer Routing check:
    // If DB trigger ran in Postgres, record is already inserted. If not, client handles routing:
    if (isOneTime) {
      let delExisting = false;
      if (isSupabaseConfigured) {
        try {
          const { data } = await supabase.from('delegation').select('id').eq('unique_id', uniqueId);
          if (data && data.length > 0) delExisting = true;
        } catch (e) {}
      }

      if (!delExisting) {
        const delPayload = {
          task_id: taskId,
          unique_id: uniqueId,
          given_by: givenBy,
          name: doerName,
          department,
          description,
          start_date: startDate,
          frequency: 'One Time',
          reminder_required: reminderRequired,
          attachment_enable: attachmentEnable,
          planned_date: endDate || startDate,
          actual_date: null,
          time_delay: null,
          status: 'Pending',
          remarks: null,
          attachment: null,
        };

        if (isSupabaseConfigured) {
          try {
            await supabase.from('delegation').insert([delPayload]);
          } catch (e) {
            console.warn('[uniqueTaskService] delegation insert fallback:', e);
          }
        }

        const localDel = getLocal(STORAGE_KEYS.DELEGATION);
        localDel.unshift({
          id: Date.now(),
          ...delPayload,
          created_at: new Date().toISOString(),
        });
        setLocal(STORAGE_KEYS.DELEGATION, localDel);
      }
    } else {
      // Checklist Recurring Routing
      let chkExisting = false;
      if (isSupabaseConfigured) {
        try {
          const { data } = await supabase.from('checklist').select('id').eq('unique_id', uniqueId);
          if (data && data.length > 0) chkExisting = true;
        } catch (e) {}
      }

      if (!chkExisting) {
        const dates = generateDatesForFrequency(startDate, endDate, frequency);
        const checklistRows = dates.map((plannedDate, index) => ({
          task_id: taskId,
          unique_id: uniqueId,
          given_by: givenBy,
          name: doerName,
          department,
          description,
          start_date: startDate,
          frequency,
          reminder_required: reminderRequired,
          attachment_enable: attachmentEnable,
          planned_date: plannedDate,
          actual_date: null,
          time_delay: null,
          status: 'Pending',
          remarks: null,
          attachment: null,
        }));

        if (isSupabaseConfigured) {
          try {
            await supabase.from('checklist').insert(checklistRows);
          } catch (e) {
            console.warn('[uniqueTaskService] checklist insert fallback:', e);
          }
        }

        const localChk = getLocal(STORAGE_KEYS.CHECKLIST);
        checklistRows.forEach((row, idx) => {
          localChk.unshift({
            id: Date.now() + idx,
            ...row,
            created_at: new Date().toISOString(),
          });
        });
        setLocal(STORAGE_KEYS.CHECKLIST, localChk);
      }
    }

    return insertedUnique;
  },

  // 2. GET UNIQUE TASKS
  async getUniqueTasks(filters = {}) {
    let list = [];
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('unique_tasks')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          list = data;
          setLocal(STORAGE_KEYS.UNIQUE_TASKS, list);
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getUniqueTasks failed:', e);
      }
    }

    if (list.length === 0) {
      list = getLocal(STORAGE_KEYS.UNIQUE_TASKS);
    }

    // Tab filter: checklist (recurring) vs delegation (one-time / on-time)
    if (filters.tab === 'delegation') {
      list = list.filter((t) => isDelegationFrequency(t.frequency));
    } else if (filters.tab === 'checklist') {
      list = list.filter((t) => !isDelegationFrequency(t.frequency));
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (t) =>
          (t.unique_id && t.unique_id.toLowerCase().includes(q)) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.name && t.name.toLowerCase().includes(q)) ||
          (t.given_by && t.given_by.toLowerCase().includes(q)) ||
          (t.department && t.department.toLowerCase().includes(q))
      );
    }

    if (filters.department && filters.department !== 'All') {
      list = list.filter((t) => t.department === filters.department);
    }

    if (filters.frequency && filters.frequency !== 'All') {
      list = list.filter((t) => t.frequency?.toLowerCase() === filters.frequency.toLowerCase());
    }

    if (filters.userName) {
      const u = filters.userName.toLowerCase();
      list = list.filter(
        (t) =>
          (t.name && t.name.toLowerCase().includes(u)) ||
          (t.given_by && t.given_by.toLowerCase().includes(u))
      );
    }

    return list;
  },

  // 3. GET DELEGATION TASKS
  async getDelegationTasks(filters = {}) {
    let list = [];
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('delegation')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          list = data;
          setLocal(STORAGE_KEYS.DELEGATION, list);
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getDelegationTasks failed:', e);
      }
    }

    if (list.length === 0) {
      list = getLocal(STORAGE_KEYS.DELEGATION);
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (t) =>
          (t.unique_id && t.unique_id.toLowerCase().includes(q)) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.name && t.name.toLowerCase().includes(q)) ||
          (t.given_by && t.given_by.toLowerCase().includes(q))
      );
    }

    if (filters.department && filters.department !== 'All') {
      list = list.filter((t) => t.department === filters.department);
    }

    if (filters.userName) {
      const u = filters.userName.toLowerCase();
      list = list.filter((t) => t.name && t.name.toLowerCase().includes(u));
    }

    if (filters.status && filters.status !== 'All') {
      list = list.filter((t) => t.status === filters.status);
    }

    return list;
  },

  // 4. GET CHECKLIST TASKS
  async getChecklistTasks(filters = {}) {
    let list = [];
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('checklist')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          list = data;
          setLocal(STORAGE_KEYS.CHECKLIST, list);
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getChecklistTasks failed:', e);
      }
    }

    if (list.length === 0) {
      list = getLocal(STORAGE_KEYS.CHECKLIST);
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (t) =>
          (t.unique_id && t.unique_id.toLowerCase().includes(q)) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.name && t.name.toLowerCase().includes(q)) ||
          (t.given_by && t.given_by.toLowerCase().includes(q))
      );
    }

    if (filters.department && filters.department !== 'All') {
      list = list.filter((t) => t.department === filters.department);
    }

    if (filters.userName) {
      const u = filters.userName.toLowerCase();
      list = list.filter((t) => t.name && t.name.toLowerCase().includes(u));
    }

    if (filters.status && filters.status !== 'All') {
      list = list.filter((t) => t.status === filters.status);
    }

    return list;
  },

  // 5. USER SUBMITS TASK -> UPDATES DELEGATION/CHECKLIST & PUSHES TO ADMIN_DONE
  async submitTaskCompletion({ tableType, id, status = 'Completed', remarks = '', attachment = '', currentUser }) {
    const table = tableType === 'delegation' ? 'delegation' : 'checklist';
    const localKey = tableType === 'delegation' ? STORAGE_KEYS.DELEGATION : STORAGE_KEYS.CHECKLIST;

    // 1. Fetch current task
    let task = null;
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase.from(table).select('*').eq('id', id).single();
        if (data) task = data;
      } catch (e) {}
    }

    if (!task) {
      const localList = getLocal(localKey);
      task = localList.find((t) => String(t.id) === String(id));
    }

    if (!task) throw new Error('Task not found.');

    const actualDate = new Date().toISOString().split('T')[0];
    const timeDelay = calculateTimeDelay(task.planned_date, actualDate);

    const updatePayload = {
      actual_date: actualDate,
      time_delay: timeDelay,
      status: status || 'Completed',
      remarks: remarks || '',
      attachment: attachment || null,
    };

    // Update in Supabase
    if (isSupabaseConfigured) {
      try {
        await supabase.from(table).update(updatePayload).eq('id', id);
      } catch (e) {
        console.warn(`[uniqueTaskService] update ${table} error:`, e);
      }
    }

    // Update locally
    const localList = getLocal(localKey);
    const updatedList = localList.map((t) => (String(t.id) === String(id) ? { ...t, ...updatePayload } : t));
    setLocal(localKey, updatedList);

    // 2. Dual-Layer Admin Done Push
    // Check if Postgres trigger already inserted into admin_done
    let alreadyInAdminDone = false;
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('admin_done')
          .select('id')
          .eq('task_id', task.task_id)
          .eq('planned_date', task.planned_date);
        if (data && data.length > 0) alreadyInAdminDone = true;
      } catch (e) {}
    }

    const adminDonePayload = {
      task_id: task.task_id,
      unique_id: task.unique_id,
      given_by: task.given_by,
      name: task.name,
      department: task.department,
      description: task.description,
      start_date: task.start_date,
      frequency: task.frequency,
      reminder_required: task.reminder_required,
      attachment_enable: task.attachment_enable,
      planned_date: task.planned_date,
      actual_date: actualDate,
      time_delay: timeDelay,
      status: status || 'Completed',
      remarks: remarks || '',
      attachment: attachment || null,
      admin_status: 'Pending Approval',
      admin_approved_date: null,
    };

    if (!alreadyInAdminDone) {
      if (isSupabaseConfigured) {
        try {
          await supabase.from('admin_done').insert([adminDonePayload]);
        } catch (e) {
          console.warn('[uniqueTaskService] admin_done insert fallback:', e);
        }
      }

      const localAdminDone = getLocal(STORAGE_KEYS.ADMIN_DONE);
      localAdminDone.unshift({
        id: Date.now(),
        ...adminDonePayload,
        created_at: new Date().toISOString(),
      });
      setLocal(STORAGE_KEYS.ADMIN_DONE, localAdminDone);
    }

    return { ...task, ...updatePayload };
  },

  // 6. GET ADMIN DONE RECORDS (For Admin Approval Page)
  async getAdminDoneTasks(filters = {}) {
    let list = [];
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('admin_done')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          list = data;
          setLocal(STORAGE_KEYS.ADMIN_DONE, list);
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getAdminDoneTasks failed:', e);
      }
    }

    if (list.length === 0) {
      list = getLocal(STORAGE_KEYS.ADMIN_DONE);
    }

    if (filters.adminStatus && filters.adminStatus !== 'All') {
      list = list.filter((t) => t.admin_status === filters.adminStatus);
    }

    if (filters.department && filters.department !== 'All') {
      list = list.filter((t) => t.department === filters.department);
    }

    if (filters.frequency && filters.frequency !== 'All') {
      list = list.filter((t) => t.frequency === filters.frequency);
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (t) =>
          (t.unique_id && t.unique_id.toLowerCase().includes(q)) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          (t.name && t.name.toLowerCase().includes(q)) ||
          (t.given_by && t.given_by.toLowerCase().includes(q)) ||
          (t.remarks && t.remarks.toLowerCase().includes(q))
      );
    }

    return list;
  },

  // 7. ADMIN APPROVAL: APPROVE TASK
  async approveAdminTask(id, adminNotes = '', currentUser) {
    const updatePayload = {
      admin_status: 'Approved',
      admin_approved_date: new Date().toISOString(),
    };

    if (isSupabaseConfigured) {
      try {
        await supabase.from('admin_done').update(updatePayload).eq('id', id);
      } catch (e) {
        console.warn('[uniqueTaskService] approveAdminTask Supabase error:', e);
      }
    }

    const localList = getLocal(STORAGE_KEYS.ADMIN_DONE);
    const updated = localList.map((t) => (String(t.id) === String(id) ? { ...t, ...updatePayload } : t));
    setLocal(STORAGE_KEYS.ADMIN_DONE, updated);

    return true;
  },

  // 8. ADMIN APPROVAL: REJECT TASK
  async rejectAdminTask(id, rejectionReason = '', currentUser) {
    const updatePayload = {
      admin_status: 'Rejected',
      admin_approved_date: new Date().toISOString(),
      remarks: rejectionReason ? `[Rejected: ${rejectionReason}]` : '[Rejected]',
    };

    let targetItem = null;
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase.from('admin_done').select('*').eq('id', id).single();
        targetItem = data;
        await supabase.from('admin_done').update(updatePayload).eq('id', id);
      } catch (e) {
        console.warn('[uniqueTaskService] rejectAdminTask Supabase error:', e);
      }
    }

    const localList = getLocal(STORAGE_KEYS.ADMIN_DONE);
    if (!targetItem) targetItem = localList.find((t) => String(t.id) === String(id));
    const updated = localList.map((t) => (String(t.id) === String(id) ? { ...t, ...updatePayload } : t));
    setLocal(STORAGE_KEYS.ADMIN_DONE, updated);

    // If task was rejected, reopen it in delegation or checklist so the user can resubmit
    if (targetItem) {
      const isOneTime = (targetItem.frequency || '').toLowerCase().trim() === 'one time';
      const targetTable = isOneTime ? 'delegation' : 'checklist';
      const reopenPayload = {
        status: 'Pending',
        actual_date: null,
        time_delay: null,
        remarks: rejectionReason ? `Admin Feedback: ${rejectionReason}` : 'Rejected by Admin, please resubmit.',
      };

      if (isSupabaseConfigured) {
        try {
          await supabase
            .from(targetTable)
            .update(reopenPayload)
            .eq('task_id', targetItem.task_id)
            .eq('planned_date', targetItem.planned_date);
        } catch (e) {}
      }

      const localTableKey = isOneTime ? STORAGE_KEYS.DELEGATION : STORAGE_KEYS.CHECKLIST;
      const targetLocalList = getLocal(localTableKey);
      const reloaded = targetLocalList.map((t) =>
        t.task_id === targetItem.task_id && t.planned_date === targetItem.planned_date
          ? { ...t, ...reopenPayload }
          : t
      );
      setLocal(localTableKey, reloaded);
    }

    return true;
  },

  // 8b. UPDATE UNIQUE TASK
  async updateUniqueTask(taskId, uniqueId, updates) {
    if (isSupabaseConfigured) {
      try {
        const query = supabase.from('unique_tasks').update(updates);
        if (taskId) {
          await query.eq('task_id', taskId);
        } else if (uniqueId) {
          await query.eq('unique_id', uniqueId);
        }
      } catch (e) {
        console.warn('[uniqueTaskService] updateUniqueTask Supabase error:', e);
      }
    }

    const localList = getLocal(STORAGE_KEYS.UNIQUE_TASKS);
    const updated = localList.map((t) =>
      t.task_id === taskId || (uniqueId && t.unique_id === uniqueId)
        ? { ...t, ...updates }
        : t
    );
    setLocal(STORAGE_KEYS.UNIQUE_TASKS, updated);
    return true;
  },

  // 9. DELETE UNIQUE TASK (Cascades delete to delegation, checklist, admin_done)
  async deleteUniqueTask(taskId, uniqueId) {
    if (isSupabaseConfigured) {
      try {
        if (taskId) {
          await supabase.from('unique_tasks').delete().eq('task_id', taskId);
        } else if (uniqueId) {
          await supabase.from('unique_tasks').delete().eq('unique_id', uniqueId);
        }
      } catch (e) {
        console.warn('[uniqueTaskService] deleteUniqueTask Supabase error:', e);
      }
    }

    // Local cascade deletion
    const filterFn = (item) =>
      !(item.task_id === taskId || (uniqueId && item.unique_id === uniqueId));

    setLocal(STORAGE_KEYS.UNIQUE_TASKS, getLocal(STORAGE_KEYS.UNIQUE_TASKS).filter(filterFn));
    setLocal(STORAGE_KEYS.DELEGATION, getLocal(STORAGE_KEYS.DELEGATION).filter(filterFn));
    setLocal(STORAGE_KEYS.CHECKLIST, getLocal(STORAGE_KEYS.CHECKLIST).filter(filterFn));
    setLocal(STORAGE_KEYS.ADMIN_DONE, getLocal(STORAGE_KEYS.ADMIN_DONE).filter(filterFn));

    return true;
  },
};
