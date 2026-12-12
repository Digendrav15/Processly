-- ==============================================================================
-- Supabase SQL Migration: Unique Tasks, Routing Triggers & Admin Approval Engine
-- Tables: unique_tasks, delegation, checklist, admin_done
-- ==============================================================================

-- 1. Unique Tasks Table
create table if not exists public.unique_tasks (
  task_id bigserial not null,
  unique_id text not null,
  given_by text null,
  name text not null,
  department text null,
  description text null,
  start_date date null,
  end_date date null,
  frequency text null,
  reminder_required boolean null default false,
  attachment_enable boolean null default false,
  created_at timestamp with time zone not null default timezone ('utc'::text, now()),
  constraint unique_tasks_pkey primary key (task_id),
  constraint unique_tasks_unique_id_key unique (unique_id)
) TABLESPACE pg_default;

-- 2. Delegation Table (One Time tasks)
create table if not exists public.delegation (
  id bigserial not null,
  task_id bigint null,
  unique_id text null,
  given_by text null,
  name text not null,
  department text null,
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
  created_at timestamp with time zone not null default timezone ('utc'::text, now()),
  constraint delegation_pkey primary key (id),
  constraint delegation_task_id_fkey foreign KEY (task_id) references unique_tasks (task_id) on delete CASCADE,
  constraint delegation_unique_id_fkey foreign KEY (unique_id) references unique_tasks (unique_id) on delete CASCADE
) TABLESPACE pg_default;

-- 3. Checklist Table (Recurring / Scheduled checklist tasks)
create table if not exists public.checklist (
  id bigserial not null,
  task_id bigint null,
  unique_id text null,
  given_by text null,
  name text not null,
  department text null,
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
  created_at timestamp with time zone not null default timezone ('utc'::text, now()),
  constraint checklist_pkey primary key (id),
  constraint checklist_task_id_fkey foreign KEY (task_id) references unique_tasks (task_id) on delete CASCADE,
  constraint checklist_unique_id_fkey foreign KEY (unique_id) references unique_tasks (unique_id) on delete CASCADE
) TABLESPACE pg_default;

-- 4. Admin Done / Admin Approval Table
create table if not exists public.admin_done (
  id bigserial not null,
  task_id bigint null,
  unique_id text null,
  given_by text null,
  name text not null,
  department text null,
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
  created_at timestamp with time zone not null default timezone ('utc'::text, now()),
  constraint admin_done_pkey primary key (id),
  constraint admin_done_task_id_fkey foreign KEY (task_id) references unique_tasks (task_id) on delete CASCADE,
  constraint admin_done_unique_id_fkey foreign KEY (unique_id) references unique_tasks (unique_id) on delete CASCADE
) TABLESPACE pg_default;

-- ==============================================================================
-- TRIGGERS & FUNCTIONS
-- ==============================================================================

-- Function 1: Route Unique Task to Delegation or Checklist based on Frequency
create or replace function public.fn_route_unique_task()
returns trigger as $$
declare
  curr_date date;
  target_end date;
  freq_lower text;
begin
  freq_lower := lower(trim(coalesce(NEW.frequency, 'one time')));

  -- If Frequency is 'One Time' or 'on time' -> Insert into delegation
  if freq_lower = 'one time' or freq_lower = 'one-time' or freq_lower = 'onetime' or freq_lower = 'on time' or freq_lower = 'on-time' or freq_lower = 'once' then
    insert into public.delegation (
      task_id,
      unique_id,
      given_by,
      name,
      department,
      description,
      start_date,
      frequency,
      reminder_required,
      attachment_enable,
      planned_date,
      status
    ) values (
      NEW.task_id,
      NEW.unique_id,
      NEW.given_by,
      NEW.name,
      NEW.department,
      NEW.description,
      NEW.start_date,
      'One Time',
      coalesce(NEW.reminder_required, false),
      coalesce(NEW.attachment_enable, false),
      coalesce(NEW.end_date, NEW.start_date, current_date),
      'Pending'
    );
  else
    -- Checklist Recurring Frequency: generate checklist tasks between start_date and end_date
    curr_date := coalesce(NEW.start_date, current_date);
    target_end := coalesce(NEW.end_date, NEW.start_date, current_date);

    if freq_lower = 'daily' then
      while curr_date <= target_end loop
        insert into public.checklist (
          task_id,
          unique_id,
          given_by,
          name,
          department,
          description,
          start_date,
          frequency,
          reminder_required,
          attachment_enable,
          planned_date,
          status
        ) values (
          NEW.task_id,
          NEW.unique_id,
          NEW.given_by,
          NEW.name,
          NEW.department,
          NEW.description,
          NEW.start_date,
          NEW.frequency,
          coalesce(NEW.reminder_required, false),
          coalesce(NEW.attachment_enable, false),
          curr_date,
          'Pending'
        );
        curr_date := curr_date + interval '1 day';
      end loop;
    elsif freq_lower = 'weekly' then
      while curr_date <= target_end loop
        insert into public.checklist (
          task_id,
          unique_id,
          given_by,
          name,
          department,
          description,
          start_date,
          frequency,
          reminder_required,
          attachment_enable,
          planned_date,
          status
        ) values (
          NEW.task_id,
          NEW.unique_id,
          NEW.given_by,
          NEW.name,
          NEW.department,
          NEW.description,
          NEW.start_date,
          NEW.frequency,
          coalesce(NEW.reminder_required, false),
          coalesce(NEW.attachment_enable, false),
          curr_date,
          'Pending'
        );
        curr_date := curr_date + interval '7 days';
      end loop;
    elsif freq_lower = 'monthly' then
      while curr_date <= target_end loop
        insert into public.checklist (
          task_id,
          unique_id,
          given_by,
          name,
          department,
          description,
          start_date,
          frequency,
          reminder_required,
          attachment_enable,
          planned_date,
          status
        ) values (
          NEW.task_id,
          NEW.unique_id,
          NEW.given_by,
          NEW.name,
          NEW.department,
          NEW.description,
          NEW.start_date,
          NEW.frequency,
          coalesce(NEW.reminder_required, false),
          coalesce(NEW.attachment_enable, false),
          curr_date,
          'Pending'
        );
        curr_date := curr_date + interval '1 month';
      end loop;
    else
      -- Other recurring frequencies (Quarterly, Yearly, Alternate Days, etc.)
      insert into public.checklist (
        task_id,
        unique_id,
        given_by,
        name,
        department,
        description,
        start_date,
        frequency,
        reminder_required,
        attachment_enable,
        planned_date,
        status
      ) values (
        NEW.task_id,
        NEW.unique_id,
        NEW.given_by,
        NEW.name,
        NEW.department,
        NEW.description,
        NEW.start_date,
        NEW.frequency,
        coalesce(NEW.reminder_required, false),
        coalesce(NEW.attachment_enable, false),
        coalesce(NEW.end_date, NEW.start_date, current_date),
        'Pending'
      );
    end if;
  end if;

  return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_route_unique_task on public.unique_tasks;
create trigger trg_route_unique_task
after insert on public.unique_tasks
for each row
execute function public.fn_route_unique_task();

-- Function alias matching user requirement: trg_fn_create_first_checklist_entry
create or replace function public.trg_fn_create_first_checklist_entry()
returns trigger as $$
begin
  return public.fn_route_unique_task();
end;
$$ language plpgsql;

drop trigger if exists trg_unique_tasks_after_insert on public.unique_tasks;
create trigger trg_unique_tasks_after_insert
after insert on public.unique_tasks
for each row
execute function public.trg_fn_create_first_checklist_entry();

-- Function 2: When Delegation task is submitted, calculate delay & push to admin_done
create or replace function public.fn_delegation_to_admin_done()
returns trigger as $$
declare
  diff_days int;
  calc_delay text;
begin
  -- Trigger when actual_date is set or task is completed
  if NEW.actual_date is not null and (OLD.actual_date is null or OLD.actual_date <> NEW.actual_date or OLD.status <> NEW.status) then
    
    -- Calculate delay
    if NEW.planned_date is not null and NEW.actual_date is not null then
      diff_days := (NEW.actual_date - NEW.planned_date);
      if diff_days <= 0 then
        if diff_days = 0 then
          calc_delay := 'On Time';
        else
          calc_delay := abs(diff_days) || ' Days Early';
        end if;
      else
        calc_delay := diff_days || ' Days Late';
      end if;
    else
      calc_delay := coalesce(NEW.time_delay, 'On Time');
    end if;

    -- Insert into admin_done
    insert into public.admin_done (
      task_id,
      unique_id,
      given_by,
      name,
      department,
      description,
      start_date,
      frequency,
      reminder_required,
      attachment_enable,
      planned_date,
      actual_date,
      time_delay,
      status,
      remarks,
      attachment,
      admin_status,
      admin_approved_date
    ) values (
      NEW.task_id,
      NEW.unique_id,
      NEW.given_by,
      NEW.name,
      NEW.department,
      NEW.description,
      NEW.start_date,
      coalesce(NEW.frequency, 'One Time'),
      coalesce(NEW.reminder_required, false),
      coalesce(NEW.attachment_enable, false),
      NEW.planned_date,
      NEW.actual_date,
      calc_delay,
      coalesce(NEW.status, 'Completed'),
      NEW.remarks,
      NEW.attachment,
      'Pending Approval',
      null
    );
  end if;

  return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_delegation_to_admin_done on public.delegation;
create trigger trg_delegation_to_admin_done
after update on public.delegation
for each row
execute function public.fn_delegation_to_admin_done();

-- Function 3: When Checklist task is submitted, calculate delay & push to admin_done
create or replace function public.fn_checklist_to_admin_done()
returns trigger as $$
declare
  diff_days int;
  calc_delay text;
begin
  if NEW.actual_date is not null and (OLD.actual_date is null or OLD.actual_date <> NEW.actual_date or OLD.status <> NEW.status) then
    
    if NEW.planned_date is not null and NEW.actual_date is not null then
      diff_days := (NEW.actual_date - NEW.planned_date);
      if diff_days <= 0 then
        if diff_days = 0 then
          calc_delay := 'On Time';
        else
          calc_delay := abs(diff_days) || ' Days Early';
        end if;
      else
        calc_delay := diff_days || ' Days Late';
      end if;
    else
      calc_delay := coalesce(NEW.time_delay, 'On Time');
    end if;

    insert into public.admin_done (
      task_id,
      unique_id,
      given_by,
      name,
      department,
      description,
      start_date,
      frequency,
      reminder_required,
      attachment_enable,
      planned_date,
      actual_date,
      time_delay,
      status,
      remarks,
      attachment,
      admin_status,
      admin_approved_date
    ) values (
      NEW.task_id,
      NEW.unique_id,
      NEW.given_by,
      NEW.name,
      NEW.department,
      NEW.description,
      NEW.start_date,
      coalesce(NEW.frequency, 'Daily'),
      coalesce(NEW.reminder_required, false),
      coalesce(NEW.attachment_enable, false),
      NEW.planned_date,
      NEW.actual_date,
      calc_delay,
      coalesce(NEW.status, 'Completed'),
      NEW.remarks,
      NEW.attachment,
      'Pending Approval',
      null
    );
  end if;

  return NEW;
end;
$$ language plpgsql;

drop trigger if exists trg_checklist_to_admin_done on public.checklist;
create trigger trg_checklist_to_admin_done
after update on public.checklist
for each row
execute function public.fn_checklist_to_admin_done();

-- ==============================================================================
-- RLS POLICIES (Enable read/write for application users)
-- ==============================================================================
alter table public.unique_tasks enable row level security;
alter table public.delegation enable row level security;
alter table public.checklist enable row level security;
alter table public.admin_done enable row level security;

create policy "Allow all operations on unique_tasks" on public.unique_tasks for all using (true) with check (true);
create policy "Allow all operations on delegation" on public.delegation for all using (true) with check (true);
create policy "Allow all operations on checklist" on public.checklist for all using (true) with check (true);
create policy "Allow all operations on admin_done" on public.admin_done for all using (true) with check (true);
