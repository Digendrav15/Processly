-- ==============================================================================
-- Processly Checklist & Delegation Module — FRESH LIGHTWEIGHT ARCHITECTURE
-- Clean Reset + On-Demand 12:00 AM IST Scheduler Engine (No Bulk Future Bloat!)
--
-- HOW IT WORKS:
-- 1. Fresh Reset drops ONLY Checklist/Delegation/Calendar tables & recreates cleanly
--    (Does NOT touch public.users or WhatsApp/other modules).
-- 2. Every assigned/uploaded task lands in `public.unique_tasks` FIRST:
--    - `One Time` -> Immediately inserts 1 row into `public.delegation`.
--    - Recurring / Event (`Daily`, `Weekly`, `Monthly`, `Quarterly`, `Half-Yearly`,
--      `Yearly`, `Custom`, `Event Based`) -> Does NOT dump future dates in bulk!
--      Generates ONLY if due today (`<= IST Today`), and stores `next_trigger_date`
--      so every night at 12:00 AM IST (`fn_run_daily_checklist_scheduler()`), ONLY that
--      day's scheduled task is inserted into `public.checklist`.
-- 3. Frequency Behavior:
--    - `Daily`       : Generates 1 task/day at 12:00 AM IST (skips Week Off & Holiday).
--    - `Weekly`      : Checks selected `weekly_day` (Mon..Sun), triggers weekly.
--    - `Monthly`     : Generates 1 task every month on cadence anchor day.
--    - `Quarterly`   : Generates 1 task every 3 months.
--    - `Half-Yearly` : Generates 1 task every 6 months.
--    - `Yearly`      : Generates 1 task every 1 year.
--    - `Custom`      : Repeats every `custom_interval_days` days.
--    - `Event Based` : Takes numeric `event_days` (e.g. 5) -> triggers daily for
--                      5 working days total, then stops permanently (`is_active=false`).
-- 4. Calendar Rules:
--    - `task_calendar` strictly bounded to 1 year default (extendable via form).
--    - Week Off (e.g. Sunday): Zero tasks generated on Week Off days.
--    - Holiday: Zero tasks generated on Holiday date; non-daily shifts 1 day early (-1 day).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. FRESH RESET (Removes old Checklist, Delegation, Calendar & Legacy Task Tables)
-- ------------------------------------------------------------------------------
drop trigger if exists trg_route_unique_task on public.unique_tasks;
drop trigger if exists trg_unique_tasks_after_insert on public.unique_tasks;
drop trigger if exists trg_delegation_to_admin_done on public.delegation;
drop trigger if exists trg_checklist_to_admin_done on public.checklist;
drop trigger if exists trg_rebuild_cal_on_config on public.working_calendar_config;
drop trigger if exists trg_rebuild_cal_on_holiday on public.holidays;

drop table if exists public.admin_done cascade;
drop table if exists public.checklist cascade;
drop table if exists public.delegation cascade;
drop table if exists public.unique_tasks cascade;
drop table if exists public.task_calendar cascade;
drop table if exists public.holidays cascade;
drop table if exists public.working_calendar_config cascade;
drop table if exists public.task_extension_requests cascade;
drop table if exists public.task_comments cascade;
drop table if exists public.task_history cascade;
drop table if exists public.tasks cascade;
drop table if exists public.checklist_items cascade;
drop table if exists public.checklists cascade;
drop table if exists public.departments cascade;

drop function if exists public.fn_run_daily_checklist_scheduler() cascade;
drop function if exists public.fn_route_unique_task() cascade;
drop function if exists public.fn_push_to_admin_done() cascade;
drop function if exists public.fn_resolve_task_planned_date(date, text) cascade;
drop function if exists public.fn_advance_nominal_date(date, date, integer, text, integer) cascade;
drop function if exists public.fn_first_weekday_on_or_after(date, integer) cascade;
drop function if exists public.fn_weekday_to_dow(text, date) cascade;
drop function if exists public.fn_normalize_task_frequency(text) cascade;
drop function if exists public.extend_task_calendar(date, integer[], text) cascade;
drop function if exists public.fn_trg_rebuild_task_calendar() cascade;
drop function if exists public.fn_rebuild_task_calendar() cascade;
drop function if exists public.fn_ist_today() cascade;

-- ------------------------------------------------------------------------------
-- 1. IST TIMEZONE DATE HELPER (12:00 AM Night = Asia/Kolkata Midnight)
-- ------------------------------------------------------------------------------
create or replace function public.fn_ist_today()
returns date as $$
  select (timezone('Asia/Kolkata', now()))::date;
$$ language sql stable;

-- ------------------------------------------------------------------------------
-- 2. WORKING CALENDAR CONFIG (Default 1 Year Window + Multi-Weekday Off)
-- ------------------------------------------------------------------------------
create table public.working_calendar_config (
  id integer primary key default 1 check (id = 1),
  start_date date not null default public.fn_ist_today(),
  end_date date not null default ((public.fn_ist_today() + interval '1 year' - interval '1 day')::date),
  -- EXTRACT(DOW): 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  weekly_off_days integer[] not null default '{0}'::integer[],
  updated_by text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

insert into public.working_calendar_config (id, start_date, end_date, weekly_off_days, updated_by)
values (
  1,
  public.fn_ist_today(),
  ((public.fn_ist_today() + interval '1 year' - interval '1 day')::date),
  '{0}'::integer[],
  'System Calendar (1-Year Window)'
);

-- ------------------------------------------------------------------------------
-- 3. HOLIDAYS TABLE (Empty by default — Admin manages live entries only)
-- ------------------------------------------------------------------------------
create table public.holidays (
  id uuid not null default gen_random_uuid(),
  holiday_date date not null,
  name text not null,
  holiday_type text not null default 'Public Holiday',
  status text not null default 'Active',
  description text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint holidays_pkey primary key (id)
);

create unique index idx_holidays_date_name on public.holidays (holiday_date, name);

-- ------------------------------------------------------------------------------
-- 4. TASK CALENDAR TABLE (Strictly 1 Year Default; Extendable via Form)
-- ------------------------------------------------------------------------------
create table public.task_calendar (
  calendar_date date not null,
  day_of_week integer not null,
  day_ddd text not null,
  day_name text not null,
  week_no text not null,
  is_week_off boolean not null default false,
  is_holiday boolean not null default false,
  holiday_name text null,
  is_working_day boolean generated always as (not is_week_off and not is_holiday) stored,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint task_calendar_pkey primary key (calendar_date)
);

create index idx_task_calendar_working on public.task_calendar (calendar_date, is_working_day);

create or replace function public.fn_rebuild_task_calendar()
returns void as $$
declare
  cfg record;
  d date;
  dow_idx integer;
  ddd_arr text[] := array['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  full_arr text[] := array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  hol_name text;
  off_flag boolean;
  hol_flag boolean;
begin
  select * into cfg from public.working_calendar_config where id = 1;
  if not found then
    insert into public.working_calendar_config (id, start_date, end_date, weekly_off_days)
    values (1, public.fn_ist_today(), ((public.fn_ist_today() + interval '1 year' - interval '1 day')::date), '{0}'::integer[])
    returning * into cfg;
  end if;

  delete from public.task_calendar;

  d := cfg.start_date;
  while d <= cfg.end_date loop
    dow_idx := extract(dow from d)::integer;
    off_flag := dow_idx = any(coalesce(cfg.weekly_off_days, '{0}'::integer[]));

    select h.name into hol_name
    from public.holidays h
    where h.holiday_date = d
      and coalesce(lower(h.status), 'active') <> 'inactive'
    limit 1;

    hol_flag := hol_name is not null;

    insert into public.task_calendar (
      calendar_date, day_of_week, day_ddd, day_name, week_no,
      is_week_off, is_holiday, holiday_name
    ) values (
      d, dow_idx, ddd_arr[dow_idx + 1], full_arr[dow_idx + 1],
      'Week ' || extract(week from d)::integer::text,
      off_flag, hol_flag, hol_name
    );

    d := d + 1;
  end loop;
end;
$$ language plpgsql;

-- ------------------------------------------------------------------------------
-- 5. UNIQUE TASKS MASTER RULES TABLE (1 Row Per Assigned / Uploaded Task)
-- ------------------------------------------------------------------------------
create table public.unique_tasks (
  task_id bigserial not null,
  unique_id text not null,
  given_by text null,
  name text not null,
  department text null,
  priority text null default 'Medium',
  description text null,
  start_date date not null default public.fn_ist_today(),
  end_date date null,
  frequency text not null default 'One Time',
  weekly_day text null,
  weekly_day_index integer null,
  custom_interval_days integer null default 1,
  event_days integer null,
  event_name text null,
  generated_count integer not null default 0,
  next_nominal_date date null,
  next_trigger_date date null,
  last_triggered_date date null,
  is_active boolean not null default true,
  reminder_required boolean null default false,
  attachment_enable boolean null default false,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint unique_tasks_pkey primary key (task_id),
  constraint unique_tasks_unique_id_key unique (unique_id)
);

create index idx_unique_tasks_scheduler on public.unique_tasks (is_active, next_trigger_date)
where is_active = true;

-- ------------------------------------------------------------------------------
-- 6. DELEGATION TABLE (One Time Tasks — 1 Row)
-- ------------------------------------------------------------------------------
create table public.delegation (
  id bigserial not null,
  task_id bigint null references public.unique_tasks (task_id) on delete cascade,
  unique_id text null references public.unique_tasks (unique_id) on delete cascade,
  given_by text null,
  name text not null,
  department text null,
  priority text null default 'Medium',
  description text null,
  start_date date null,
  frequency text null default 'One Time',
  reminder_required boolean null default false,
  attachment_enable boolean null default false,
  planned_date date null,
  actual_date date null,
  time_delay text null,
  status text null default 'Pending',
  remarks text null,
  attachment text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint delegation_pkey primary key (id)
);

create index idx_delegation_planned_date on public.delegation (planned_date);
create index idx_delegation_status on public.delegation (status);

-- ------------------------------------------------------------------------------
-- 7. CHECKLIST TABLE (Only Triggered Tasks — Generated at 12:00 AM Nightly)
-- ------------------------------------------------------------------------------
create table public.checklist (
  id bigserial not null,
  task_id bigint null references public.unique_tasks (task_id) on delete cascade,
  unique_id text null references public.unique_tasks (unique_id) on delete cascade,
  given_by text null,
  name text not null,
  department text null,
  priority text null default 'Medium',
  description text null,
  start_date date null,
  frequency text null,
  reminder_required boolean null default false,
  attachment_enable boolean null default false,
  planned_date date null,
  actual_date date null,
  time_delay text null,
  status text null default 'Pending',
  remarks text null,
  attachment text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint checklist_pkey primary key (id)
);

create unique index idx_checklist_unique_task_date on public.checklist (task_id, planned_date);
create index idx_checklist_planned_date on public.checklist (planned_date);
create index idx_checklist_status on public.checklist (status);

-- ------------------------------------------------------------------------------
-- 8. ADMIN DONE / VERIFICATION QUEUE TABLE
-- ------------------------------------------------------------------------------
create table public.admin_done (
  id bigserial not null,
  task_id bigint null references public.unique_tasks (task_id) on delete cascade,
  unique_id text null references public.unique_tasks (unique_id) on delete cascade,
  given_by text null,
  name text not null,
  department text null,
  priority text null default 'Medium',
  description text null,
  start_date date null,
  frequency text null,
  reminder_required boolean null default false,
  attachment_enable boolean null default false,
  planned_date date null,
  actual_date date null,
  time_delay text null,
  status text null,
  remarks text null,
  attachment text null,
  admin_status text null default 'Pending Approval',
  admin_approved_date timestamp with time zone null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint admin_done_pkey primary key (id)
);

create index idx_admin_done_status on public.admin_done (admin_status);

-- ------------------------------------------------------------------------------
-- 9. SUPPORTING TABLES (Departments, Extensions, Notes & History)
-- ------------------------------------------------------------------------------
create table public.departments (
  id uuid not null default gen_random_uuid(),
  code text null,
  name text not null,
  status text null default 'Active',
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint departments_pkey primary key (id)
);

create table public.checklists (
  id uuid not null default gen_random_uuid(),
  checklist_code text null,
  title text not null,
  description text null,
  department_id uuid null,
  department_name text null,
  assigned_by uuid null,
  assigned_to uuid null,
  priority text null default 'Medium',
  frequency text null default 'Daily',
  start_date date null,
  end_date date null,
  reminder_status boolean null default true,
  attachment_url text null,
  is_active boolean null default true,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint checklists_pkey primary key (id)
);

create table public.checklist_items (
  id uuid not null default gen_random_uuid(),
  checklist_id uuid null references public.checklists (id) on delete cascade,
  item_title text not null,
  order_index integer null default 0,
  is_required boolean null default true,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint checklist_items_pkey primary key (id)
);

create table public.tasks (
  id uuid not null default gen_random_uuid(),
  task_code text null,
  type text null default 'checklist',
  checklist_id uuid null,
  title text not null,
  description text null,
  department_id uuid null,
  department_name text null,
  assigned_by uuid null,
  assigned_by_name text null,
  assigned_to uuid null,
  assigned_to_name text null,
  priority text null default 'Medium',
  frequency text null default 'Daily',
  start_date date null,
  due_date timestamp with time zone null,
  original_due_date timestamp with time zone null,
  status text null default 'Pending',
  required_attachment boolean null default false,
  reminder_enabled boolean null default true,
  completion_date timestamp with time zone null,
  completion_remarks text null,
  proof_image_url text null,
  proof_doc_url text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint tasks_pkey primary key (id)
);

create table public.task_history (
  id uuid not null default gen_random_uuid(),
  task_id uuid null references public.tasks (id) on delete cascade,
  performed_by uuid null,
  performed_by_name text null,
  action text not null,
  details text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint task_history_pkey primary key (id)
);

create table public.task_comments (
  id uuid not null default gen_random_uuid(),
  task_id uuid null references public.tasks (id) on delete cascade,
  user_id uuid null,
  comment_text text not null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint task_comments_pkey primary key (id)
);

create table public.task_extension_requests (
  id uuid not null default gen_random_uuid(),
  task_id uuid null references public.tasks (id) on delete cascade,
  requested_by uuid null,
  current_due_date timestamp with time zone null,
  requested_due_date timestamp with time zone null,
  reason text null,
  status text null default 'Pending',
  reviewed_by uuid null,
  reviewed_at timestamp with time zone null,
  review_remarks text null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  constraint task_extension_requests_pkey primary key (id)
);

-- ------------------------------------------------------------------------------
-- 10. FREQUENCY, WEEKDAY & CALENDAR DATE RESOLUTION FUNCTIONS
-- ------------------------------------------------------------------------------
create or replace function public.fn_normalize_task_frequency(p_freq text)
returns text as $$
declare
  f text := lower(regexp_replace(trim(coalesce(p_freq, 'one time')), '[\s_-]+', ' ', 'g'));
begin
  if f in ('one time', 'onetime', 'on time', 'once') then
    return 'One Time';
  elsif f = 'daily' then
    return 'Daily';
  elsif f = 'weekly' then
    return 'Weekly';
  elsif f = 'monthly' then
    return 'Monthly';
  elsif f = 'quarterly' then
    return 'Quarterly';
  elsif f in ('half yearly', 'halfly', 'half year', 'semi annual', 'semiannual') then
    return 'Half-Yearly';
  elsif f in ('yearly', 'annual', 'annually') then
    return 'Yearly';
  elsif f = 'custom' then
    return 'Custom';
  elsif f in ('event based', 'event base', 'event') then
    return 'Event Based';
  else
    return initcap(trim(coalesce(p_freq, 'Daily')));
  end if;
end;
$$ language plpgsql immutable;

create or replace function public.fn_weekday_to_dow(p_day text, p_fallback_date date)
returns integer as $$
declare
  d text := lower(trim(coalesce(p_day, '')));
begin
  if d in ('sunday', 'sun', '0') then return 0;
  elsif d in ('monday', 'mon', '1') then return 1;
  elsif d in ('tuesday', 'tue', '2') then return 2;
  elsif d in ('wednesday', 'wed', '3') then return 3;
  elsif d in ('thursday', 'thu', '4') then return 4;
  elsif d in ('friday', 'fri', '5') then return 5;
  elsif d in ('saturday', 'sat', '6') then return 6;
  else return extract(dow from coalesce(p_fallback_date, public.fn_ist_today()))::integer;
  end if;
end;
$$ language plpgsql immutable;

create or replace function public.fn_first_weekday_on_or_after(p_start date, p_target_dow integer)
returns date as $$
declare
  delta integer;
begin
  delta := (coalesce(p_target_dow, extract(dow from p_start)::integer) - extract(dow from p_start)::integer + 7) % 7;
  return p_start + delta;
end;
$$ language plpgsql immutable;

create or replace function public.fn_advance_nominal_date(
  p_anchor_start date,
  p_curr_nominal date,
  p_step_num integer,
  p_norm_freq text,
  p_custom_days integer default 1
)
returns date as $$
begin
  if p_norm_freq in ('Daily', 'Event Based') then
    return p_curr_nominal + 1;
  elsif p_norm_freq = 'Weekly' then
    return p_curr_nominal + 7;
  elsif p_norm_freq = 'Monthly' then
    return (p_anchor_start + make_interval(months => greatest(p_step_num, 1)))::date;
  elsif p_norm_freq = 'Quarterly' then
    return (p_anchor_start + make_interval(months => greatest(p_step_num, 1) * 3))::date;
  elsif p_norm_freq = 'Half-Yearly' then
    return (p_anchor_start + make_interval(months => greatest(p_step_num, 1) * 6))::date;
  elsif p_norm_freq = 'Yearly' then
    return (p_anchor_start + make_interval(years => greatest(p_step_num, 1)))::date;
  elsif p_norm_freq = 'Custom' then
    return p_curr_nominal + greatest(coalesce(p_custom_days, 1), 1);
  else
    return null;
  end if;
end;
$$ language plpgsql immutable;

create or replace function public.fn_resolve_task_planned_date(p_candidate date, p_norm_freq text)
returns date as $$
declare
  min_cal date;
  max_cal date;
  cal_row record;
  probe date;
  steps integer := 0;
begin
  perform public.fn_rebuild_task_calendar()
  where not exists (select 1 from public.task_calendar);

  select min(calendar_date), max(calendar_date) into min_cal, max_cal from public.task_calendar;

  if p_candidate > max_cal then
    raise exception 'WORKING_DATE_MISSING: Date % exceeds Task Calendar limit (%). Please extend Task Calendar manually via form.', p_candidate, max_cal;
  end if;

  select * into cal_row from public.task_calendar where calendar_date = p_candidate;
  if not found then
    return p_candidate;
  end if;

  -- Daily & Event Based: skip Week Off & Holiday cleanly (zero tasks on off days)
  if p_norm_freq in ('Daily', 'Event Based') then
    if cal_row.is_week_off or cal_row.is_holiday then
      return null;
    end if;
    return p_candidate;
  end if;

  if cal_row.is_working_day then
    return p_candidate;
  end if;

  -- Holiday Rule: NO tasks on Holiday date -> shift 1 DAY BEFORE (-1 day) to prior working day
  if cal_row.is_holiday then
    probe := p_candidate - 1;
    while probe >= min_cal and steps < 30 loop
      select * into cal_row from public.task_calendar where calendar_date = probe;
      if found and cal_row.is_working_day then
        return probe;
      end if;
      probe := probe - 1;
      steps := steps + 1;
    end loop;
  end if;

  -- Week Off Rule (e.g. Sunday): roll to next valid working day
  probe := p_candidate + 1;
  steps := 0;
  while probe <= max_cal and steps < 30 loop
    select * into cal_row from public.task_calendar where calendar_date = probe;
    if found and cal_row.is_working_day then
      return probe;
    end if;
    probe := probe + 1;
    steps := steps + 1;
  end loop;

  probe := p_candidate - 1;
  steps := 0;
  while probe >= min_cal and steps < 30 loop
    select * into cal_row from public.task_calendar where calendar_date = probe;
    if found and cal_row.is_working_day then
      return probe;
    end if;
    probe := probe - 1;
    steps := steps + 1;
  end loop;

  return null;
end;
$$ language plpgsql;

create or replace function public.fn_trg_rebuild_task_calendar()
returns trigger as $$
begin
  perform public.fn_rebuild_task_calendar();

  -- Keep active pending next_trigger_date synced when Holidays / Week Off change
  update public.unique_tasks u
  set next_trigger_date = case
    when public.fn_normalize_task_frequency(u.frequency) in ('Daily', 'Event Based') then (
      select min(tc.calendar_date)
      from public.task_calendar tc
      where tc.calendar_date >= u.next_nominal_date
        and tc.calendar_date <= coalesce(u.end_date, (select max(calendar_date) from public.task_calendar))
        and tc.is_working_day = true
    )
    else public.fn_resolve_task_planned_date(u.next_nominal_date, public.fn_normalize_task_frequency(u.frequency))
  end
  where u.is_active = true
    and u.next_nominal_date is not null
    and u.next_nominal_date <= (select max(calendar_date) from public.task_calendar)
    and public.fn_normalize_task_frequency(u.frequency) <> 'One Time';

  return null;
end;
$$ language plpgsql;

drop trigger if exists trg_rebuild_cal_on_config on public.working_calendar_config;
create trigger trg_rebuild_cal_on_config
after insert or update on public.working_calendar_config
for each statement
execute function public.fn_trg_rebuild_task_calendar();

drop trigger if exists trg_rebuild_cal_on_holiday on public.holidays;
create trigger trg_rebuild_cal_on_holiday
after insert or update or delete on public.holidays
for each statement
execute function public.fn_trg_rebuild_task_calendar();

create or replace function public.extend_task_calendar(
  p_new_end_date date,
  p_weekly_off_days integer[] default null,
  p_updated_by text default 'Admin'
)
returns jsonb as $$
declare
  cfg record;
begin
  select * into cfg from public.working_calendar_config where id = 1;
  if p_new_end_date < cfg.start_date then
    raise exception 'New End Date (%) cannot be before Start Date (%)', p_new_end_date, cfg.start_date;
  end if;

  update public.working_calendar_config
  set
    end_date = p_new_end_date,
    weekly_off_days = coalesce(p_weekly_off_days, weekly_off_days),
    updated_by = coalesce(p_updated_by, updated_by),
    updated_at = timezone('utc'::text, now())
  where id = 1
  returning * into cfg;

  return jsonb_build_object(
    'start_date', cfg.start_date,
    'end_date', cfg.end_date,
    'weekly_off_days', cfg.weekly_off_days
  );
end;
$$ language plpgsql security definer;

-- Build initial 1-Year Task Calendar
select public.fn_rebuild_task_calendar();

-- ------------------------------------------------------------------------------
-- 11. TASK INITIALIZATION & 12:00 AM NIGHT SCHEDULER ENGINE (NO FUTURE BULK!)
-- ------------------------------------------------------------------------------
create or replace function public.fn_process_unique_task_due(p_task_id bigint)
returns integer as $$
declare
  u record;
  norm_freq text;
  v_today date := public.fn_ist_today();
  v_max_cal date;
  v_anchor date;
  v_end date;
  v_nominal date;
  v_trig date;
  v_gen_count integer;
  v_last_trig date;
  v_active boolean;
  v_dow integer;
  v_event_limit integer;
  v_step integer := 0;
  v_guard integer := 0;
  v_inserted integer := 0;
begin
  perform public.fn_rebuild_task_calendar()
  where not exists (select 1 from public.task_calendar);

  select max(calendar_date) into v_max_cal from public.task_calendar;
  select * into u from public.unique_tasks where task_id = p_task_id for update;
  if not found or not u.is_active then
    return 0;
  end if;

  norm_freq := public.fn_normalize_task_frequency(u.frequency);
  if norm_freq = 'One Time' then
    return 0;
  end if;

  v_anchor := coalesce(u.start_date, v_today);
  v_end := coalesce(u.end_date, v_max_cal);
  v_nominal := coalesce(u.next_nominal_date, v_anchor);
  v_gen_count := coalesce(u.generated_count, 0);
  v_last_trig := u.last_triggered_date;
  v_active := true;
  v_event_limit := greatest(coalesce(u.event_days, 1), 1);

  if norm_freq = 'Weekly' then
    v_dow := coalesce(u.weekly_day_index, public.fn_weekday_to_dow(u.weekly_day, v_anchor));
    if v_gen_count = 0 and u.next_nominal_date is null then
      v_nominal := public.fn_first_weekday_on_or_after(v_anchor, v_dow);
      v_anchor := v_nominal;
    end if;
  end if;

  -- Step index from anchor for Monthly/Quarterly/Half-Yearly/Yearly cadence
  v_step := v_gen_count;

  -- Loop ONLY up to IST Today (NEVER pre-inserts future dates!)
  loop
    v_guard := v_guard + 1;
    exit when v_guard > 450;
    if norm_freq = 'Event Based' and v_gen_count >= v_event_limit then
      v_active := false;
      v_nominal := null;
      v_trig := null;
      exit;
    end if;

    if norm_freq <> 'Event Based' and v_nominal > v_end then
      v_active := false;
      v_nominal := null;
      v_trig := null;
      exit;
    end if;

    if v_max_cal is not null and v_nominal > v_max_cal then
      v_active := false;
      v_trig := null;
      exit;
    end if;

    v_trig := public.fn_resolve_task_planned_date(v_nominal, norm_freq);

    -- If Daily / Event Based hit a Week Off or Holiday -> skip this day and advance without generating
    if v_trig is null then
      v_nominal := public.fn_advance_nominal_date(v_anchor, v_nominal, v_step + 1, norm_freq, u.custom_interval_days);
      if v_nominal is null then
        v_active := false;
        exit;
      end if;
      -- For Daily & Event Based, continue probing until we find the next valid working trigger date
      continue;
    end if;

    -- Stop if next resolved trigger date is strictly in the future (wait for 12:00 AM on that day!)
    if v_trig > v_today then
      exit;
    end if;

    -- Due Today or missed past trigger date (catch-up): insert SINGLE row into public.checklist
    insert into public.checklist (
      task_id, unique_id, given_by, name, department, priority, description,
      start_date, frequency, reminder_required, attachment_enable, planned_date, status
    ) values (
      u.task_id, u.unique_id, u.given_by, u.name, u.department,
      coalesce(u.priority, 'Medium'), u.description, u.start_date, norm_freq,
      coalesce(u.reminder_required, false), coalesce(u.attachment_enable, false),
      v_trig, case when v_trig < v_today then 'Overdue' else 'Pending' end
    )
    on conflict (task_id, planned_date) do nothing;

    v_gen_count := v_gen_count + 1;
    v_last_trig := v_trig;
    v_inserted := v_inserted + 1;
    v_step := v_step + 1;

    -- Check Event Based cap immediately after generating
    if norm_freq = 'Event Based' and v_gen_count >= v_event_limit then
      v_active := false;
      v_nominal := null;
      v_trig := null;
      exit;
    end if;

    -- Compute next occurrence for tomorrow / next interval
    v_nominal := public.fn_advance_nominal_date(v_anchor, v_nominal, v_step, norm_freq, u.custom_interval_days);
    if v_nominal is null or (norm_freq <> 'Event Based' and v_nominal > v_end) or (v_max_cal is not null and v_nominal > v_max_cal) then
      v_active := false;
      v_nominal := null;
      v_trig := null;
      exit;
    end if;
  end loop;

  update public.unique_tasks
  set
    generated_count = v_gen_count,
    next_nominal_date = v_nominal,
    next_trigger_date = v_trig,
    last_triggered_date = v_last_trig,
    is_active = v_active
  where task_id = p_task_id;

  return v_inserted;
end;
$$ language plpgsql;

-- After-Insert Trigger on unique_tasks: Routes One Time -> delegation, Recurring/Event -> 1st due row ONLY
create or replace function public.fn_route_unique_task()
returns trigger as $$
declare
  norm_freq text;
  v_today date := public.fn_ist_today();
  v_max_cal date;
  v_start date;
  v_end date;
  v_dow integer;
  v_dow_names text[] := array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  v_resolved date;
begin
  perform public.fn_rebuild_task_calendar()
  where not exists (select 1 from public.task_calendar);

  select max(calendar_date) into v_max_cal from public.task_calendar;
  norm_freq := public.fn_normalize_task_frequency(NEW.frequency);
  v_start := coalesce(NEW.start_date, v_today);
  v_end := coalesce(NEW.end_date, NEW.start_date, v_today);
  if v_end < v_start then v_end := v_start; end if;

  if v_max_cal is not null and (v_start > v_max_cal or (norm_freq <> 'Event Based' and v_end > v_max_cal)) then
    raise exception 'WORKING_DATE_MISSING: Planned range (% to %) exceeds Task Calendar limit (%). Extend calendar manually first.', v_start, v_end, v_max_cal;
  end if;

  -- A. ONE TIME -> DELEGATION (1 row immediately)
  if norm_freq = 'One Time' then
    v_resolved := public.fn_resolve_task_planned_date(v_end, 'One Time');
    if v_resolved is not null then
      insert into public.delegation (
        task_id, unique_id, given_by, name, department, priority, description,
        start_date, frequency, reminder_required, attachment_enable, planned_date, status
      ) values (
        NEW.task_id, NEW.unique_id, NEW.given_by, NEW.name, NEW.department,
        coalesce(NEW.priority, 'Medium'), NEW.description, v_start, 'One Time',
        coalesce(NEW.reminder_required, false), coalesce(NEW.attachment_enable, false),
        v_resolved, 'Pending'
      );
    end if;

    update public.unique_tasks
    set
      frequency = 'One Time',
      generated_count = 1,
      last_triggered_date = v_resolved,
      next_nominal_date = null,
      next_trigger_date = null,
      is_active = false
    where task_id = NEW.task_id;

    return NEW;
  end if;

  -- B. RECURRING / EVENT BASED -> Set normalized cadence metadata & process ONLY if due today
  if norm_freq = 'Weekly' then
    v_dow := public.fn_weekday_to_dow(NEW.weekly_day, v_start);
    update public.unique_tasks
    set
      frequency = norm_freq,
      weekly_day_index = v_dow,
      weekly_day = coalesce(nullif(trim(NEW.weekly_day), ''), v_dow_names[v_dow + 1]),
      next_nominal_date = public.fn_first_weekday_on_or_after(v_start, v_dow),
      is_active = true
    where task_id = NEW.task_id;
  else
    update public.unique_tasks
    set
      frequency = norm_freq,
      next_nominal_date = v_start,
      is_active = true
    where task_id = NEW.task_id;
  end if;

  perform public.fn_process_unique_task_due(NEW.task_id);
  return NEW;
end;
$$ language plpgsql;

create trigger trg_route_unique_task
after insert on public.unique_tasks
for each row
execute function public.fn_route_unique_task();

-- Night 12:00 AM IST Scheduler Function (also callable anytime via supabase.rpc)
create or replace function public.fn_run_daily_checklist_scheduler()
returns jsonb as $$
declare
  rec record;
  v_today date := public.fn_ist_today();
  v_total_generated integer := 0;
  v_tasks_checked integer := 0;
begin
  perform public.fn_rebuild_task_calendar()
  where not exists (select 1 from public.task_calendar);

  for rec in
    select task_id
    from public.unique_tasks
    where is_active = true
      and next_trigger_date is not null
      and next_trigger_date <= v_today
      and public.fn_normalize_task_frequency(frequency) <> 'One Time'
    order by next_trigger_date asc, task_id asc
  loop
    v_tasks_checked := v_tasks_checked + 1;
    v_total_generated := v_total_generated + public.fn_process_unique_task_due(rec.task_id);
  end loop;

  return jsonb_build_object(
    'checked_ist_date', v_today,
    'tasks_checked', v_tasks_checked,
    'triggered_rows', v_total_generated
  );
end;
$$ language plpgsql security definer;

-- Schedule Automatic 12:00 AM IST Cron (18:30 UTC) if pg_cron extension is enabled
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('daily_midnight_checklist_ist')
    where exists (select 1 from cron.job where jobname = 'daily_midnight_checklist_ist');

    perform cron.schedule(
      'daily_midnight_checklist_ist',
      '30 18 * * *',
      'select public.fn_run_daily_checklist_scheduler();'
    );
  end if;
exception when others then
  null;
end $$;

-- ------------------------------------------------------------------------------
-- 12. ADMIN DONE APPROVAL TRIGGERS
-- ------------------------------------------------------------------------------
create or replace function public.fn_push_to_admin_done()
returns trigger as $$
declare
  diff_days int;
  calc_delay text;
begin
  if NEW.actual_date is not null and (OLD.actual_date is null or OLD.actual_date <> NEW.actual_date or OLD.status is distinct from NEW.status) then
    if NEW.planned_date is not null and NEW.actual_date is not null then
      diff_days := (NEW.actual_date - NEW.planned_date);
      if diff_days = 0 then
        calc_delay := 'On Time';
      elsif diff_days < 0 then
        calc_delay := abs(diff_days) || ' Days Early';
      else
        calc_delay := diff_days || ' Days Late';
      end if;
    else
      calc_delay := coalesce(NEW.time_delay, 'On Time');
    end if;

    if not exists (
      select 1 from public.admin_done
      where task_id = NEW.task_id
        and planned_date is not distinct from NEW.planned_date
        and actual_date is not distinct from NEW.actual_date
    ) then
      insert into public.admin_done (
        task_id, unique_id, given_by, name, department, priority, description,
        start_date, frequency, reminder_required, attachment_enable,
        planned_date, actual_date, time_delay, status, remarks, attachment,
        admin_status, admin_approved_date
      ) values (
        NEW.task_id, NEW.unique_id, NEW.given_by, NEW.name, NEW.department,
        coalesce(NEW.priority, 'Medium'), NEW.description,
        NEW.start_date, coalesce(NEW.frequency, 'Daily'),
        coalesce(NEW.reminder_required, false), coalesce(NEW.attachment_enable, false),
        NEW.planned_date, NEW.actual_date, calc_delay,
        coalesce(NEW.status, 'Completed'), NEW.remarks, NEW.attachment,
        'Pending Approval', null
      );
    end if;
  end if;

  return NEW;
end;
$$ language plpgsql;

create trigger trg_delegation_to_admin_done
after update on public.delegation
for each row
execute function public.fn_push_to_admin_done();

create trigger trg_checklist_to_admin_done
after update on public.checklist
for each row
execute function public.fn_push_to_admin_done();

-- ------------------------------------------------------------------------------
-- 13. ROW LEVEL SECURITY (RLS) & REALTIME SETUP
-- ------------------------------------------------------------------------------
do $$
declare
  tbl text;
  all_tables text[] := array[
    'working_calendar_config',
    'holidays',
    'task_calendar',
    'unique_tasks',
    'delegation',
    'checklist',
    'admin_done',
    'departments',
    'checklists',
    'checklist_items',
    'tasks',
    'task_history',
    'task_comments',
    'task_extension_requests'
  ];
begin
  foreach tbl in array all_tables loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('drop policy if exists %I on public.%I;', 'Allow all operations on ' || tbl, tbl);
    begin
      execute format(
        'create policy %I on public.%I for all using (true) with check (true);',
        'Allow all operations on ' || tbl,
        tbl
      );
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

do $$ begin alter publication supabase_realtime add table public.unique_tasks; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.checklist; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.delegation; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.admin_done; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.task_calendar; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.holidays; exception when duplicate_object then null; end $$;
