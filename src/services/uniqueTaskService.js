import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  workingCalendarService,
  parseLocalDate,
  formatDateYYYYMMDD,
  normalizeFrequencyName,
} from './workingCalendarService';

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
  } catch {
    return [];
  }
}

function setLocal(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new CustomEvent('otd_storage_update', { detail: { key } }));
    window.dispatchEvent(new CustomEvent('task_update'));
  } catch (e) {
    console.error('Failed to save to local storage', key, e);
  }
}

function addMonthsPreservingDay(baseDate, monthsToAdd) {
  const targetYear = baseDate.getFullYear();
  const targetMonth = baseDate.getMonth() + monthsToAdd;
  const origDay = baseDate.getDate();
  const firstOfTargetMonth = new Date(targetYear, targetMonth, 1);
  const lastDayOfTargetMonth = new Date(
    firstOfTargetMonth.getFullYear(),
    firstOfTargetMonth.getMonth() + 1,
    0
  ).getDate();
  return new Date(
    firstOfTargetMonth.getFullYear(),
    firstOfTargetMonth.getMonth(),
    Math.min(origDay, lastDayOfTargetMonth)
  );
}

// Calculate delay between planned date and actual date
export function calculateTimeDelay(plannedDate, actualDate) {
  if (!plannedDate || !actualDate) return 'On Time';
  try {
    const p = parseLocalDate(plannedDate);
    const a = parseLocalDate(actualDate);
    if (!p || !a) return 'On Time';
    const diffMs = a.getTime() - p.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) {
      if (diffDays === 0) return 'On Time';
      return `${Math.abs(diffDays)} Day${Math.abs(diffDays) > 1 ? 's' : ''} Early`;
    }
    return `${diffDays} Day${diffDays > 1 ? 's' : ''} Late`;
  } catch {
    return 'On Time';
  }
}

/**
 * Generates calendar-aware planned dates for all Checklist frequencies:
 * [Daily, Weekly, Monthly, Quarterly, Half-Yearly/Halfly, Yearly, Custom, Event Based]
 * - Week Off days (e.g. Sunday): Zero tasks generated (Daily skipped; others shift next working day)
 * - Holiday dates: Zero tasks generated on Holiday; Daily skipped; others shift -1 day prior
 * - Calendar End Date (1-year default): Throws Working Date Missing if range exceeds endDate
 */
export function generateDatesForFrequency(startDateStr, endDateStr, frequency, customIntervalDays = 1) {
  const start = parseLocalDate(startDateStr) || parseLocalDate(new Date());
  const rawEnd = parseLocalDate(endDateStr) || new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const targetEnd = rawEnd < start ? new Date(start.getFullYear(), start.getMonth(), start.getDate()) : rawEnd;

  const normFreq = normalizeFrequencyName(frequency);
  const startValidation = workingCalendarService.validatePlannedDate(start, normFreq);
  const endValidation = workingCalendarService.validatePlannedDate(targetEnd, normFreq);

  if (startValidation.isMissing) {
    workingCalendarService.triggerWorkingDateMissingPopup(startValidation.info);
    throw new Error(
      `Working Date Missing: Start date ${startValidation.info.date} exceeds Task Calendar limit (${startValidation.info.endDate}).`
    );
  }
  if (endValidation.isMissing) {
    workingCalendarService.triggerWorkingDateMissingPopup(endValidation.info);
    throw new Error(
      `Working Date Missing: End date ${endValidation.info.date} exceeds Task Calendar limit (${endValidation.info.endDate}).`
    );
  }

  const seenDates = new Set();

  if (normFreq === 'Event Based') {
    const resolved = workingCalendarService.resolveScheduledDate(start, 'Event Based');
    if (!resolved.skipDay && resolved.plannedDate) {
      seenDates.add(resolved.plannedDate);
    }
    return Array.from(seenDates);
  }

  let curr = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let stepIndex = 0;
  const maxIterations = 1200;
  const customStep = Math.max(1, Number.parseInt(customIntervalDays, 10) || 1);

  while (curr <= targetEnd && stepIndex < maxIterations) {
    const resolved = workingCalendarService.resolveScheduledDate(curr, normFreq);
    if (resolved.isMissing) {
      workingCalendarService.triggerWorkingDateMissingPopup(resolved.info);
      throw new Error(
        `Working Date Missing: Planned date ${resolved.info.date} exceeds Task Calendar limit (${resolved.info.endDate}).`
      );
    }

    if (!resolved.skipDay && resolved.plannedDate) {
      seenDates.add(resolved.plannedDate);
    }

    stepIndex++;
    if (normFreq === 'Daily') {
      curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + 1);
    } else if (normFreq === 'Weekly') {
      curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + 7);
    } else if (normFreq === 'Monthly') {
      curr = addMonthsPreservingDay(start, stepIndex);
    } else if (normFreq === 'Quarterly') {
      curr = addMonthsPreservingDay(start, stepIndex * 3);
    } else if (normFreq === 'Half-Yearly') {
      curr = addMonthsPreservingDay(start, stepIndex * 6);
    } else if (normFreq === 'Yearly') {
      curr = addMonthsPreservingDay(start, stepIndex * 12);
    } else if (normFreq === 'Custom') {
      curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + customStep);
    } else {
      break;
    }
  }

  return Array.from(seenDates);
}

// Helper to determine if frequency represents One Time / Delegation
export function isDelegationFrequency(frequency) {
  return normalizeFrequencyName(frequency) === 'One Time';
}

export const uniqueTaskService = {
  // 1. CREATE UNIQUE TASK (Routes One Time -> delegation, recurring/event -> checklist)
  async createUniqueTask(taskData, currentUser) {
    const normFreq = normalizeFrequencyName(taskData.frequency || 'One Time');
    const isOneTime = normFreq === 'One Time';

    const uniqueId =
      taskData.unique_id ||
      `UT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const givenBy = taskData.given_by || currentUser?.full_name || currentUser?.name || 'Admin';
    const doerName = taskData.name || taskData.assigned_to_name || 'Team Member';
    const department = taskData.department || taskData.department_name || 'Operations';
    const priority = taskData.priority || 'Medium';
    const description = taskData.description || taskData.title || '';
    const startDate = formatDateYYYYMMDD(taskData.start_date || new Date());
    const rawEnd = taskData.end_date || taskData.due_date || startDate;
    const endDate = formatDateYYYYMMDD(rawEnd) || startDate;
    const customIntervalDays = Math.max(1, Number.parseInt(taskData.custom_interval_days ?? taskData.customIntervalDays ?? 1, 10) || 1);
    const eventName = taskData.event_name || taskData.eventName || null;
    const reminderRequired = Boolean(taskData.reminder_required ?? taskData.reminder_enabled);
    const attachmentEnable = Boolean(taskData.attachment_enable ?? taskData.required_attachment);

    // Enforce 1-Year / Configured Task Calendar Boundary before creating any record
    const startValidation = workingCalendarService.validatePlannedDate(startDate, normFreq);
    const endValidation = workingCalendarService.validatePlannedDate(endDate, normFreq);
    if (startValidation.isMissing || endValidation.isMissing) {
      const missingInfo = startValidation.isMissing ? startValidation.info : endValidation.info;
      workingCalendarService.triggerWorkingDateMissingPopup(missingInfo);
      throw new Error(
        `Working Date Missing: Date ${missingInfo.date} exceeds Task Calendar limit (${missingInfo.endDate}). Please extend the Task Calendar manually.`
      );
    }

    const baseUniquePayload = {
      unique_id: uniqueId,
      given_by: givenBy,
      name: doerName,
      department,
      description,
      start_date: startDate,
      end_date: endDate,
      frequency: normFreq,
      reminder_required: reminderRequired,
      attachment_enable: attachmentEnable,
    };

    const fullUniquePayload = {
      ...baseUniquePayload,
      priority,
      custom_interval_days: customIntervalDays,
      event_name: eventName,
    };

    let insertedUnique = null;

    if (isSupabaseConfigured) {
      let { data, error } = await supabase
        .from('unique_tasks')
        .insert([fullUniquePayload])
        .select()
        .single();

      // Retry without optional columns if schema hasn't added them yet
      if (error && error.code === 'PGRST204') {
        const retry = await supabase
          .from('unique_tasks')
          .insert([baseUniquePayload])
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        if (String(error.message || '').includes('WORKING_DATE_MISSING')) {
          workingCalendarService.triggerWorkingDateMissingPopup(endValidation.info);
        }
        throw new Error(error.message || 'Failed to insert task into Supabase unique_tasks.');
      }

      insertedUnique = data;
      const localList = getLocal(STORAGE_KEYS.UNIQUE_TASKS).filter(
        (t) => t.unique_id !== insertedUnique.unique_id
      );
      localList.unshift(insertedUnique);
      setLocal(STORAGE_KEYS.UNIQUE_TASKS, localList);
    } else {
      const localList = getLocal(STORAGE_KEYS.UNIQUE_TASKS);
      insertedUnique = {
        task_id: Date.now() + Math.floor(Math.random() * 100),
        ...fullUniquePayload,
        created_at: new Date().toISOString(),
      };
      localList.unshift(insertedUnique);
      setLocal(STORAGE_KEYS.UNIQUE_TASKS, localList);
    }

    const taskId = insertedUnique.task_id;

    // Dual-Layer Routing check:
    // If Postgres trigger ran inside Supabase, rows already exist. Otherwise client fallback routes accurately:
    if (isOneTime) {
      let delExisting = false;
      if (isSupabaseConfigured) {
        try {
          const { data } = await supabase.from('delegation').select('id').eq('unique_id', uniqueId).limit(1);
          if (data && data.length > 0) delExisting = true;
        } catch {
          // ignore
        }
      }

      if (!delExisting) {
        const resolvedDelegation = workingCalendarService.resolveScheduledDate(endDate || startDate, 'One Time');
        if (resolvedDelegation.plannedDate) {
          const delPayload = {
            task_id: taskId,
            unique_id: uniqueId,
            given_by: givenBy,
            name: doerName,
            department,
            priority,
            description,
            start_date: startDate,
            frequency: 'One Time',
            reminder_required: reminderRequired,
            attachment_enable: attachmentEnable,
            planned_date: resolvedDelegation.plannedDate,
            actual_date: null,
            time_delay: null,
            status: 'Pending',
            remarks: null,
            attachment: null,
          };

          if (isSupabaseConfigured) {
            try {
              const { error: delErr } = await supabase.from('delegation').insert([delPayload]);
              if (delErr && delErr.code === 'PGRST204') {
                const { priority: _p, ...baseDelPayload } = delPayload;
                await supabase.from('delegation').insert([baseDelPayload]);
              }
            } catch (e) {
              console.warn('[uniqueTaskService] delegation insert fallback:', e);
            }
          }

          const localDel = getLocal(STORAGE_KEYS.DELEGATION);
          localDel.unshift({
            id: Date.now() + Math.floor(Math.random() * 100),
            ...delPayload,
            created_at: new Date().toISOString(),
          });
          setLocal(STORAGE_KEYS.DELEGATION, localDel);
        }
      }
    } else {
      // Checklist Recurring / Event Based Routing
      let chkExisting = false;
      if (isSupabaseConfigured) {
        try {
          const { data } = await supabase.from('checklist').select('id').eq('unique_id', uniqueId).limit(1);
          if (data && data.length > 0) chkExisting = true;
        } catch {
          // ignore
        }
      }

      if (!chkExisting) {
        const dates = generateDatesForFrequency(startDate, endDate, normFreq, customIntervalDays);
        if (dates.length > 0) {
          const checklistRows = dates.map((plannedDate) => ({
            task_id: taskId,
            unique_id: uniqueId,
            given_by: givenBy,
            name: doerName,
            department,
            priority,
            description,
            start_date: startDate,
            frequency: normFreq,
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
              const { error: chkErr } = await supabase.from('checklist').insert(checklistRows);
              if (chkErr && chkErr.code === 'PGRST204') {
                const baseRows = checklistRows.map(({ priority: _p, ...rest }) => rest);
                await supabase.from('checklist').insert(baseRows);
              }
            } catch (e) {
              console.warn('[uniqueTaskService] checklist insert fallback:', e);
            }
          }

          const localChk = getLocal(STORAGE_KEYS.CHECKLIST);
          const baseId = Date.now();
          checklistRows.forEach((row, idx) => {
            localChk.unshift({
              id: baseId + idx,
              ...row,
              created_at: new Date().toISOString(),
            });
          });
          setLocal(STORAGE_KEYS.CHECKLIST, localChk);
        }
      }
    }

    return insertedUnique;
  },

  // 1B. BULK UPLOAD UNIQUE TASKS (Excel / CSV -> unique_tasks -> triggers Delegation / Checklist)
  async createBulkUniqueTasks(rows = [], currentUser) {
    const summary = {
      total: rows.length,
      created: 0,
      delegationCount: 0,
      checklistCount: 0,
      failed: 0,
      errors: [],
    };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        const normFreq = normalizeFrequencyName(row.frequency || 'One Time');
        const created = await this.createUniqueTask(
          {
            ...row,
            frequency: normFreq,
          },
          currentUser
        );
        if (created) {
          summary.created++;
          if (normFreq === 'One Time') summary.delegationCount++;
          else summary.checklistCount++;
        }
      } catch (err) {
        summary.failed++;
        summary.errors.push(`Row ${i + 1}: ${err.message}`);
      }
    }

    return summary;
  },

  // 2. GET UNIQUE TASKS (Strictly from Supabase when configured; zero local dummy fallback)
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
        } else {
          if (error) console.warn('[uniqueTaskService] getUniqueTasks Supabase error:', error.message);
          setLocal(STORAGE_KEYS.UNIQUE_TASKS, []);
          list = [];
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getUniqueTasks failed:', e);
        setLocal(STORAGE_KEYS.UNIQUE_TASKS, []);
        list = [];
      }
    } else {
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

  // 3. GET DELEGATION TASKS (Strictly from Supabase when configured; zero local dummy fallback)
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
        } else {
          if (error) console.warn('[uniqueTaskService] getDelegationTasks Supabase error:', error.message);
          setLocal(STORAGE_KEYS.DELEGATION, []);
          list = [];
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getDelegationTasks failed:', e);
        setLocal(STORAGE_KEYS.DELEGATION, []);
        list = [];
      }
    } else {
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

  // 4. GET CHECKLIST TASKS (Strictly from Supabase when configured; zero local dummy fallback)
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
        } else {
          if (error) console.warn('[uniqueTaskService] getChecklistTasks Supabase error:', error.message);
          setLocal(STORAGE_KEYS.CHECKLIST, []);
          list = [];
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getChecklistTasks failed:', e);
        setLocal(STORAGE_KEYS.CHECKLIST, []);
        list = [];
      }
    } else {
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
      const { data, error } = await supabase.from(table).select('*').eq('id', id).single();
      if (error) {
        throw new Error(error.message || `Task not found in Supabase ${table}.`);
      }
      task = data;
    } else {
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
      const { error: updErr } = await supabase.from(table).update(updatePayload).eq('id', id);
      if (updErr) {
        throw new Error(updErr.message || `Failed to update ${table} in Supabase.`);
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

  // 6. GET ADMIN DONE RECORDS (Strictly from Supabase when configured; zero local dummy fallback)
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
        } else {
          if (error) console.warn('[uniqueTaskService] getAdminDoneTasks Supabase error:', error.message);
          setLocal(STORAGE_KEYS.ADMIN_DONE, []);
          list = [];
        }
      } catch (e) {
        console.warn('[uniqueTaskService] getAdminDoneTasks failed:', e);
        setLocal(STORAGE_KEYS.ADMIN_DONE, []);
        list = [];
      }
    } else {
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
      const { error } = await supabase.from('admin_done').update(updatePayload).eq('id', id);
      if (error) {
        throw new Error(error.message || 'Failed to approve task in Supabase.');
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
      const query = supabase.from('unique_tasks').update(updates);
      const { error } = taskId
        ? await query.eq('task_id', taskId)
        : uniqueId
          ? await query.eq('unique_id', uniqueId)
          : { error: null };
      if (error) {
        throw new Error(error.message || 'Failed to update unique_tasks in Supabase.');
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
      const { error } = taskId
        ? await supabase.from('unique_tasks').delete().eq('task_id', taskId)
        : uniqueId
          ? await supabase.from('unique_tasks').delete().eq('unique_id', uniqueId)
          : { error: null };
      if (error) {
        throw new Error(error.message || 'Failed to delete task from Supabase.');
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
