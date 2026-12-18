import { supabase, isSupabaseConfigured } from '../lib/supabase';

const OTD_HOLIDAYS_KEY = 'otd_holidays';
const LOCAL_HOLIDAYS_KEY = 'corporate_system_holidays';

// No hardcoded dummy holidays; entries come strictly from Supabase public.holidays
const INITIAL_HOLIDAYS = [];

function formatLocalDate(dateInput) {
  if (!dateInput) return '';
  if (typeof dateInput === 'string') {
    return dateInput.includes('T') ? dateInput.split('T')[0] : dateInput.slice(0, 10);
  }
  if (dateInput instanceof Date && !Number.isNaN(dateInput.getTime())) {
    const y = dateInput.getFullYear();
    const m = String(dateInput.getMonth() + 1).padStart(2, '0');
    const d = String(dateInput.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
}

function mapSupabaseHoliday(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    date: formatLocalDate(row.holiday_date || row.date),
    type: row.holiday_type || row.type || 'Public Holiday',
    status: row.status || 'Active',
    description: row.description || '',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function getStoredHolidays() {
  try {
    const otdStored = localStorage.getItem(OTD_HOLIDAYS_KEY);
    if (otdStored) {
      const parsed = JSON.parse(otdStored);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }

    const legacyStored = localStorage.getItem(LOCAL_HOLIDAYS_KEY);
    if (legacyStored) {
      const parsedLegacy = JSON.parse(legacyStored);
      if (Array.isArray(parsedLegacy)) {
        localStorage.setItem(OTD_HOLIDAYS_KEY, JSON.stringify(parsedLegacy));
        return parsedLegacy;
      }
    }

    return INITIAL_HOLIDAYS;
  } catch {
    return [];
  }
}

function saveHolidays(holidays) {
  try {
    localStorage.setItem(OTD_HOLIDAYS_KEY, JSON.stringify(holidays));
    localStorage.setItem(LOCAL_HOLIDAYS_KEY, JSON.stringify(holidays));
    window.dispatchEvent(new CustomEvent('otd_storage_update', { detail: { key: 'otd_holidays' } }));
    window.dispatchEvent(new CustomEvent('storage', { detail: { key: 'otd_holidays' } }));
  } catch (e) {
    console.error('Error saving holidays:', e);
  }
}

export const holidayService = {
  async syncFromSupabase() {
    if (!isSupabaseConfigured) return getStoredHolidays();
    try {
      const { data, error } = await supabase
        .from('holidays')
        .select('*')
        .order('holiday_date', { ascending: true });

      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapSupabaseHoliday).filter(Boolean);
        saveHolidays(mapped);
        return mapped;
      }
      if (error) {
        console.warn('[holidayService] Supabase holidays sync error:', error.message);
      }
    } catch (err) {
      console.warn('[holidayService] Failed to sync holidays from Supabase:', err.message);
    }
    saveHolidays([]);
    return [];
  },

  async getHolidays() {
    return await this.syncFromSupabase();
  },

  getHolidaysSync() {
    return getStoredHolidays();
  },

  async addHoliday(holidayData) {
    const cleanDate = formatLocalDate(holidayData.date || holidayData.holiday_date);
    const payload = {
      name: (holidayData.name || '').trim(),
      holiday_date: cleanDate,
      holiday_type: holidayData.type || holidayData.holiday_type || 'Public Holiday',
      status: holidayData.status || 'Active',
      description: holidayData.description || '',
    };

    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('holidays')
        .insert([payload])
        .select()
        .single();

      if (error) {
        throw new Error(error.message || 'Failed to save holiday in Supabase');
      }
      const mapped = mapSupabaseHoliday(data);
      const list = getStoredHolidays().filter((h) => h.id !== mapped.id);
      list.unshift(mapped);
      saveHolidays(list);
      return mapped;
    }

    const list = getStoredHolidays();
    const newHol = {
      id: holidayData.id || `HOL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: payload.name,
      date: cleanDate,
      type: payload.holiday_type,
      status: payload.status,
      description: payload.description,
      createdAt: new Date().toISOString(),
    };
    list.unshift(newHol);
    saveHolidays(list);
    return newHol;
  },

  async updateHoliday(id, holidayData) {
    const list = getStoredHolidays();
    const existing = list.find((h) => h.id === id);
    const cleanDate = formatLocalDate(holidayData.date || holidayData.holiday_date || existing?.date);
    const payload = {
      name: (holidayData.name ?? existing?.name ?? '').trim(),
      holiday_date: cleanDate,
      holiday_type: holidayData.type ?? existing?.type ?? 'Public Holiday',
      status: holidayData.status ?? existing?.status ?? 'Active',
      description: holidayData.description ?? existing?.description ?? '',
    };

    let updatedItem = {
      ...(existing || { id }),
      name: payload.name,
      date: cleanDate,
      type: payload.holiday_type,
      status: payload.status,
      description: payload.description,
    };

    if (isSupabaseConfigured) {
      const isUuid = typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id);
      let query = supabase.from('holidays').update(payload);
      if (isUuid) {
        query = query.eq('id', id);
      } else if (existing) {
        query = query.eq('holiday_date', formatLocalDate(existing.date)).eq('name', existing.name);
      }
      const { data, error } = await query.select().maybeSingle();
      if (error) {
        throw new Error(error.message || 'Failed to update holiday in Supabase');
      }
      if (data) {
        updatedItem = mapSupabaseHoliday(data);
      }
    }

    const updatedList = list.map((h) => (h.id === id ? updatedItem : h));
    saveHolidays(updatedList);
    return updatedItem;
  },

  async deleteHoliday(id) {
    const list = getStoredHolidays();
    const target = list.find((h) => h.id === id);

    if (isSupabaseConfigured) {
      const isUuid = typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id);
      let query = supabase.from('holidays').delete();
      if (isUuid) {
        query = query.eq('id', id);
      } else if (target) {
        query = query.eq('holiday_date', formatLocalDate(target.date)).eq('name', target.name);
      }
      const { error } = await query;
      if (error) {
        throw new Error(error.message || 'Failed to delete holiday from Supabase');
      }
    }

    const filtered = list.filter((h) => h.id !== id);
    saveHolidays(filtered);
  },

  getHolidayForDate(dateStr) {
    const formatted = formatLocalDate(dateStr);
    if (!formatted) return null;
    const list = getStoredHolidays();
    return (
      list.find((h) => {
        const hDate = formatLocalDate(h.date || h.holiday_date);
        return hDate === formatted && h.status !== 'Inactive';
      }) || null
    );
  },

  isHolidayDate(dateStr) {
    return Boolean(this.getHolidayForDate(dateStr));
  },
};
