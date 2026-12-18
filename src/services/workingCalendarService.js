/**
 * Working Day Calendar & 1-Year Task Calendar Service
 * Manages enterprise 1-year working date ranges, weekly off rules (e.g. Sunday Off),
 * Holiday 1-day-prior (-1 day) shift rule, manual calendar extension, and
 * validates planned dates against calendar end dates + Supabase `working_calendar_config`.
 */
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { holidayService } from './holidayService';

const STORAGE_KEY = 'corporate_working_day_calendar';

const DAY_NAMES_DDD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseLocalDate(dateInput) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    if (Number.isNaN(dateInput.getTime())) return null;
    return new Date(dateInput.getFullYear(), dateInput.getMonth(), dateInput.getDate());
  }
  const str = String(dateInput).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    return new Date(y, m, d);
  }
  const fallback = new Date(str);
  if (Number.isNaN(fallback.getTime())) return null;
  return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
}

export function formatDateYYYYMMDD(dateInput) {
  const d = parseLocalDate(dateInput);
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToDateStr(dateInput, days) {
  const d = parseLocalDate(dateInput);
  if (!d) return '';
  d.setDate(d.getDate() + days);
  return formatDateYYYYMMDD(d);
}

export function getDefaultOneYearConfig() {
  const start = new Date();
  const startLocal = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endLocal = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate());
  endLocal.setDate(endLocal.getDate() - 1);
  return {
    startDate: formatDateYYYYMMDD(startLocal),
    endDate: formatDateYYYYMMDD(endLocal),
    // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    weeklyOffDays: [0],
    customOffDates: [],
    updatedBy: 'System Default (1-Year Window)',
  };
}

export const DEFAULT_CALENDAR_CONFIG = getDefaultOneYearConfig();

/**
 * Calculates standard ISO week number for a given date
 */
export function getWeekNumber(dateInput) {
  const d = parseLocalDate(dateInput);
  if (!d) return 'W1';
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.getTime();
  target.setUTCMonth(0, 4);
  const targetDayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - targetDayNr + 3);
  const weekNum = 1 + Math.round((firstThursday - target.getTime()) / 604800000);
  return `Week ${weekNum}`;
}

export function getDayDDD(dateInput) {
  const d = parseLocalDate(dateInput);
  if (!d) return 'N/A';
  return DAY_NAMES_DDD[d.getDay()];
}

export function normalizeFrequencyName(freq) {
  const raw = String(freq || 'One Time')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
  if (raw === 'one time' || raw === 'onetime' || raw === 'on time' || raw === 'once') return 'One Time';
  if (raw === 'daily') return 'Daily';
  if (raw === 'weekly') return 'Weekly';
  if (raw === 'monthly') return 'Monthly';
  if (raw === 'quarterly') return 'Quarterly';
  if (raw === 'half yearly' || raw === 'halfly' || raw === 'half year' || raw === 'semi annual' || raw === 'semiannual') {
    return 'Half-Yearly';
  }
  if (raw === 'yearly' || raw === 'annual' || raw === 'annually') return 'Yearly';
  if (raw === 'custom') return 'Custom';
  if (raw === 'event based' || raw === 'event base' || raw === 'event') return 'Event Based';
  return freq || 'One Time';
}

function sanitizeStoredConfig(parsed) {
  const defaults = getDefaultOneYearConfig();
  if (!parsed || typeof parsed !== 'object') return defaults;

  // Auto-migrate legacy unedited 3-year seed ('2026-01-01' .. '2028-12-31') to strict 1-year window
  const isLegacyThreeYearSeed = parsed.startDate === '2026-01-01' && parsed.endDate === '2028-12-31';
  if (isLegacyThreeYearSeed) {
    const migrated = {
      ...defaults,
      weeklyOffDays: Array.isArray(parsed.weeklyOffDays) ? parsed.weeklyOffDays : [0],
      customOffDates: [],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    return migrated;
  }

  return {
    ...defaults,
    ...parsed,
    weeklyOffDays: Array.isArray(parsed.weeklyOffDays) ? parsed.weeklyOffDays : defaults.weeklyOffDays,
    customOffDates: Array.isArray(parsed.customOffDates) ? parsed.customOffDates : [],
  };
}

export const workingCalendarService = {
  /**
   * Sync configuration from Supabase `working_calendar_config` (plus holidays)
   */
  async syncFromSupabase() {
    if (!isSupabaseConfigured) return this.getConfig();
    try {
      await holidayService.syncFromSupabase();
      const { data, error } = await supabase
        .from('working_calendar_config')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        const synced = {
          ...this.getConfig(),
          startDate: formatDateYYYYMMDD(data.start_date) || getDefaultOneYearConfig().startDate,
          endDate: formatDateYYYYMMDD(data.end_date) || getDefaultOneYearConfig().endDate,
          weeklyOffDays: Array.isArray(data.weekly_off_days) ? data.weekly_off_days : [0],
          updatedBy: data.updated_by || 'Supabase Sync',
          customOffDates: [],
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
        window.dispatchEvent(new CustomEvent('working_calendar_updated', { detail: synced }));
        return synced;
      }
      if (error && error.code !== 'PGRST205') {
        console.warn('[workingCalendarService] Supabase sync warning:', error.message);
      }
    } catch (err) {
      console.warn('[workingCalendarService] Sync fallback to local storage:', err.message);
    }
    return this.getConfig();
  },

  /**
   * Get the current Working Day Calendar Configuration (1-Year default unless manually extended)
   */
  getConfig() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) {
        const defaults = getDefaultOneYearConfig();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
        return defaults;
      }
      return sanitizeStoredConfig(JSON.parse(stored));
    } catch {
      return getDefaultOneYearConfig();
    }
  },

  /**
   * Save / Update Working Day Calendar Configuration (syncs to local + Supabase `working_calendar_config`)
   */
  async saveConfigAsync(newConfig) {
    const updated = {
      ...this.getConfig(),
      ...newConfig,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('working_calendar_updated', { detail: updated }));

    if (isSupabaseConfigured) {
      try {
        const payload = {
          id: 1,
          start_date: updated.startDate,
          end_date: updated.endDate,
          weekly_off_days: updated.weeklyOffDays || [0],
          updated_by: updated.updatedBy || 'Admin',
          updated_at: new Date().toISOString(),
        };
        const { error } = await supabase
          .from('working_calendar_config')
          .upsert([payload], { onConflict: 'id' });
        if (error && error.code !== 'PGRST205') {
          console.warn('[workingCalendarService] Failed to save config to Supabase:', error.message);
        }
      } catch (err) {
        console.warn('[workingCalendarService] Supabase config save failed:', err.message);
      }
    }

    return updated;
  },

  saveConfig(newConfig) {
    const updated = {
      ...this.getConfig(),
      ...newConfig,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('working_calendar_updated', { detail: updated }));

    if (isSupabaseConfigured) {
      supabase
        .from('working_calendar_config')
        .upsert(
          [
            {
              id: 1,
              start_date: updated.startDate,
              end_date: updated.endDate,
              weekly_off_days: updated.weeklyOffDays || [0],
              updated_by: updated.updatedBy || 'Admin',
              updated_at: new Date().toISOString(),
            },
          ],
          { onConflict: 'id' }
        )
        .then(({ error }) => {
          if (error && error.code !== 'PGRST205') {
            console.warn('[workingCalendarService] Background sync warning:', error.message);
          }
        })
        .catch(() => {});
    }

    return updated;
  },

  /**
   * Manually extend the Task Calendar End Date via form / modal (RPC extend_task_calendar + fallback upsert)
   */
  async extendCalendarRange(newEndDate, weeklyOffDays = null, updatedBy = 'Admin') {
    const current = this.getConfig();
    const cleanEnd = formatDateYYYYMMDD(newEndDate);
    if (!cleanEnd || cleanEnd < current.startDate) {
      throw new Error(`End Date (${cleanEnd || 'empty'}) cannot be before Start Date (${current.startDate}).`);
    }

    const finalOffDays = Array.isArray(weeklyOffDays) ? weeklyOffDays : current.weeklyOffDays;

    if (isSupabaseConfigured) {
      try {
        const { error: rpcError } = await supabase.rpc('extend_task_calendar', {
          p_new_end_date: cleanEnd,
          p_weekly_off_days: finalOffDays,
          p_updated_by: updatedBy,
        });
        if (rpcError && rpcError.code !== 'PGRST205' && rpcError.code !== 'PGRST202') {
          console.warn('[workingCalendarService] extend_task_calendar RPC note:', rpcError.message);
        }
      } catch {
        // Fallback to direct saveConfigAsync below
      }
    }

    return await this.saveConfigAsync({
      endDate: cleanEnd,
      weeklyOffDays: finalOffDays,
      updatedBy,
    });
  },

  /**
   * Checks ONLY configured Week Off weekday(s) (e.g. Sunday = 0)
   */
  isWeekOffOnlyDate(dateInput) {
    const d = parseLocalDate(dateInput);
    if (!d) return false;
    const config = this.getConfig();
    return Array.isArray(config.weeklyOffDays) && config.weeklyOffDays.includes(d.getDay());
  },

  /**
   * Returns active holiday object for a date (from holidayService / Supabase holidays)
   */
  getHolidayInfo(dateInput) {
    const ymd = formatDateYYYYMMDD(dateInput);
    if (!ymd) return null;
    const hol = holidayService.getHolidayForDate(ymd);
    if (hol) return hol;
    const config = this.getConfig();
    if (Array.isArray(config.customOffDates) && config.customOffDates.includes(ymd)) {
      return { name: 'Custom Off Day', type: 'Company Holiday', date: ymd };
    }
    return null;
  },

  isHolidayDate(dateInput) {
    return Boolean(this.getHolidayInfo(dateInput));
  },

  /**
   * Checks whether a specific date is either a Week Off OR an active Holiday
   */
  isWeekOffDate(dateInput) {
    return this.isWeekOffOnlyDate(dateInput) || this.isHolidayDate(dateInput);
  },

  /**
   * Checks whether a date is within the configured calendar range [startDate, endDate]
   */
  isDateWithinRange(dateInput) {
    const ymd = formatDateYYYYMMDD(dateInput);
    if (!ymd) return false;
    const config = this.getConfig();
    return ymd >= config.startDate && ymd <= config.endDate;
  },

  /**
   * Checks if date is beyond the calendar end date (> endDate)
   */
  isDateBeyondRange(dateInput) {
    const ymd = formatDateYYYYMMDD(dateInput);
    if (!ymd) return false;
    const config = this.getConfig();
    return ymd > config.endDate;
  },

  /**
   * Previous Working Day Lookback (-1 day step until working day; used for Holidays)
   */
  getPreviousWorkingDate(dateInput) {
    const d = parseLocalDate(dateInput);
    if (!d) return null;
    const config = this.getConfig();
    const probe = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    let steps = 0;

    while (steps < 30) {
      const ymd = formatDateYYYYMMDD(probe);
      if (ymd < config.startDate && steps > 0) break;
      if (!this.isWeekOffDate(probe)) {
        return probe;
      }
      probe.setDate(probe.getDate() - 1);
      steps++;
    }
    return null;
  },

  /**
   * Next Working Day Rollover (+1 day step; used when a periodic date falls on Week Off)
   */
  getNextWorkingDate(dateInput) {
    const d = parseLocalDate(dateInput);
    if (!d) return dateInput;
    const config = this.getConfig();
    const probe = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    let count = 0;

    while (count < 30) {
      const ymd = formatDateYYYYMMDD(probe);
      if (ymd > config.endDate) return null;
      if (!this.isWeekOffDate(probe)) {
        return probe;
      }
      probe.setDate(probe.getDate() + 1);
      count++;
    }

    return d;
  },

  /**
   * Full Calendar-Aware Resolution matching SQL `fn_resolve_task_planned_date`:
   * 1. Rejects dates > config.endDate (`isMissing: true`)
   * 2. Daily tasks skip Week Off & Holiday completely (`skipDay: true`, zero tasks generated)
   * 3. Holiday dates NEVER receive tasks; non-daily tasks shift strictly 1 DAY BEFORE (`-1 day` to prior working day)
   * 4. Week Off dates (e.g. Sunday) NEVER receive tasks; non-daily tasks shift to next working day (or prior if at endDate)
   */
  resolveScheduledDate(dateInput, frequency = 'One Time') {
    const d = parseLocalDate(dateInput);
    if (!d) {
      return {
        isValid: false,
        isMissing: true,
        skipDay: false,
        wasAdjusted: false,
        adjustedDate: null,
        plannedDate: null,
        info: { date: 'N/A', dayDDD: 'N/A', weekNo: 'N/A', endDate: this.getConfig().endDate },
      };
    }

    const config = this.getConfig();
    const normFreq = normalizeFrequencyName(frequency);
    const ymd = formatDateYYYYMMDD(d);
    const dayDDD = getDayDDD(d);
    const weekNo = getWeekNumber(d);
    const info = {
      date: ymd,
      dayDDD,
      weekNo,
      endDate: config.endDate,
      startDate: config.startDate,
    };

    if (ymd > config.endDate) {
      return {
        isValid: false,
        isMissing: true,
        skipDay: false,
        wasAdjusted: false,
        adjustedDate: ymd,
        plannedDate: null,
        info,
      };
    }

    const holiday = this.getHolidayInfo(d);
    const isWeekOffOnly = this.isWeekOffOnlyDate(d);

    // Daily: Never generate on Sunday/Week Off or Holiday (skip cleanly without duplicating adjacent days)
    if (normFreq === 'Daily' && (holiday || isWeekOffOnly)) {
      return {
        isValid: true,
        isMissing: false,
        skipDay: true,
        wasAdjusted: false,
        adjustType: holiday ? 'holiday_skip' : 'weekoff_skip',
        adjustReason: holiday
          ? `Holiday (${holiday.name}): Daily task skipped on ${ymd}`
          : `Week Off (${dayDDD}): Daily task skipped on ${ymd}`,
        originalDate: ymd,
        adjustedDate: null,
        plannedDate: null,
        info,
      };
    }

    // Valid Working Day -> keep original planned date
    if (!holiday && !isWeekOffOnly) {
      return {
        isValid: true,
        isMissing: false,
        skipDay: false,
        wasAdjusted: false,
        adjustType: null,
        adjustReason: null,
        originalDate: ymd,
        adjustedDate: ymd,
        plannedDate: ymd,
        info,
      };
    }

    // Holiday Rule: schedule strictly 1 DAY BEFORE (-1 day to nearest prior working day)
    if (holiday) {
      const prior = this.getPreviousWorkingDate(d);
      const priorYmd = prior ? formatDateYYYYMMDD(prior) : null;
      if (priorYmd) {
        return {
          isValid: true,
          isMissing: false,
          skipDay: false,
          wasAdjusted: true,
          adjustType: 'holiday_prior',
          adjustReason: `Holiday (${holiday.name}): Scheduled 1 day early on ${priorYmd}`,
          holidayName: holiday.name,
          originalDate: ymd,
          adjustedDate: priorYmd,
          plannedDate: priorYmd,
          adjustedDayDDD: getDayDDD(prior),
          adjustedWeekNo: getWeekNumber(prior),
          info,
        };
      }
    }

    // Week Off Rule (e.g. Sunday): roll to next working day (fallback prior if at boundary)
    const nextWorking = this.getNextWorkingDate(d) || this.getPreviousWorkingDate(d);
    const nextYmd = nextWorking ? formatDateYYYYMMDD(nextWorking) : null;
    if (!nextYmd) {
      return {
        isValid: false,
        isMissing: true,
        skipDay: false,
        wasAdjusted: false,
        adjustedDate: ymd,
        plannedDate: null,
        info,
      };
    }

    return {
      isValid: true,
      isMissing: false,
      skipDay: false,
      wasAdjusted: true,
      adjustType: 'weekoff_rollover',
      adjustReason: `Week Off (${dayDDD}): Moved to working day ${nextYmd}`,
      originalDate: ymd,
      adjustedDate: nextYmd,
      plannedDate: nextYmd,
      adjustedDayDDD: getDayDDD(nextWorking),
      adjustedWeekNo: getWeekNumber(nextWorking),
      info,
    };
  },

  /**
   * Validate Planned Date (delegates to resolveScheduledDate for unified rule enforcement)
   */
  validatePlannedDate(dateInput, frequency = 'One Time') {
    return this.resolveScheduledDate(dateInput, frequency);
  },

  /**
   * Dispatches the global "Working Date Missing" popup event
   */
  triggerWorkingDateMissingPopup(missingDateInfo) {
    window.dispatchEvent(
      new CustomEvent('working_date_missing_popup', {
        detail: missingDateInfo,
      })
    );
  },

  /**
   * Generate calendar day items for a specific month (respecting 1-year bounds, Week Off & Holidays)
   */
  getCalendarDaysForMonth(year, month) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const result = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      const ymd = formatDateYYYYMMDD(date);
      const isWeekOff = this.isWeekOffOnlyDate(date);
      const holiday = this.getHolidayInfo(date);
      const isHoliday = Boolean(holiday);
      const isWorkingDay = !isWeekOff && !isHoliday;
      const dayDDD = getDayDDD(date);
      const weekNo = getWeekNumber(date);
      const withinRange = this.isDateWithinRange(date);

      let status = 'Working Day';
      if (isHoliday) status = `Holiday: ${holiday.name}`;
      else if (isWeekOff) status = 'Week Off';

      result.push({
        date: ymd,
        dayNumber: day,
        dayDDD,
        dayName: DAY_NAMES_FULL[date.getDay()],
        weekNo,
        isWeekOff,
        isHoliday,
        holidayName: holiday?.name || null,
        isWorkingDay,
        withinRange,
        status,
      });
    }

    return result;
  },
};
