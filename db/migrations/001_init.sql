-- RLA lead generation: users, the four data tables, and the functions that must be atomic.
-- Only the server connects to this database. The browser never does.

create table public.users (
  email text primary key check (email = lower(email)),
  password_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table public.icp_settings (
  id boolean primary key default true check (id), -- single row
  industry text not null default 'Construction Technology',
  keywords text[] not null default array[
    'construction software',
    'construction management software',
    'construction technology',
    'contech',
    'BIM software',
    'building information modeling',
    'preconstruction software',
    'construction robotics',
    'jobsite technology'
  ],
  employees_min integer check (employees_min >= 0),
  employees_max integer check (employees_max >= 0),
  revenue_min bigint check (revenue_min >= 0),
  revenue_max bigint check (revenue_max >= 0),
  locations text[] not null default '{}',
  monthly_target integer not null default 50 check (monthly_target between 1 and 500),
  monthly_spend_limit_usd numeric(8, 2) not null default 10 check (monthly_spend_limit_usd > 0),
  auto_collect boolean not null default true,
  -- Null until someone saves the form. Scheduled runs wait for that.
  confirmed_at timestamptz,
  check (employees_min is null or employees_max is null or employees_min <= employees_max),
  check (revenue_min is null or revenue_max is null or revenue_min <= revenue_max)
);
insert into public.icp_settings default values;

create table public.collection_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('manual', 'scheduled')),
  schedule_month text unique, -- 'YYYY-MM' for scheduled runs: at most one a month
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'partial', 'failed')),
  settings jsonb not null, -- the ICP as it was when the run started
  requested_companies integer not null check (requested_companies between 1 and 500),
  collected_companies integer not null default 0,
  collected_contacts integer not null default 0,
  progress jsonb not null default '{}', -- page cursor and candidate counts, for resuming
  usage jsonb not null default '{}', -- calls and cost per provider endpoint
  cost_micro bigint not null default 0, -- millionths of a US dollar
  error text,
  lease_token uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
-- Only one run can be active, whoever or whatever started it.
create unique index one_active_run on public.collection_runs ((true))
  where status in ('queued', 'running');
create index collection_runs_created_at on public.collection_runs (created_at desc);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.collection_runs (id) on delete set null,
  name text not null,
  website text not null,
  domain text not null unique,
  provider_id text unique,
  linkedin_url text,
  industry text,
  employee_count integer,
  employee_range text,
  revenue_usd bigint,
  revenue_range text,
  location text,
  source text not null,
  collected_at timestamptz not null default now()
);
create index companies_collected_at on public.companies (collected_at desc);
create index companies_run_id on public.companies (run_id);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  category text not null check (category in ('executive', 'marketing')),
  full_name text not null,
  title text not null,
  email text,
  email_status text not null
    check (email_status in ('verified', 'catch_all', 'unverified', 'unavailable')),
  linkedin_url text,
  source text not null,
  collected_at timestamptz not null default now(),
  unique (company_id, category),
  check ((email is null) = (email_status = 'unavailable')),
  check (email is not null or linkedin_url is not null)
);
create unique index contacts_email on public.contacts (lower(email));
create unique index contacts_linkedin on public.contacts (lower(linkedin_url));

-- Take the active run if no live worker holds it.
create function public.claim_run(p_lease_seconds integer)
returns setof public.collection_runs
language sql set search_path = '' as $$
  update public.collection_runs
  set status = 'running',
      attempts = attempts + 1,
      lease_token = gen_random_uuid(),
      lease_until = now() + make_interval(secs => p_lease_seconds)
  where status in ('queued', 'running')
    and (lease_until is null or lease_until < now())
  returning *;
$$;

create function public.renew_lease(p_run uuid, p_token uuid, p_lease_seconds integer)
returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.collection_runs
  set lease_until = now() + make_interval(secs => p_lease_seconds)
  where id = p_run and lease_token = p_token and status = 'running';
  return found;
end $$;

-- Not fenced by the lease: money spent is recorded even by a worker that lost it.
create function public.add_usage(p_run uuid, p_endpoint text, p_cost_micro bigint)
returns void
language sql set search_path = '' as $$
  update public.collection_runs
  set cost_micro = cost_micro + p_cost_micro,
      usage = jsonb_set(usage, array[p_endpoint], jsonb_build_object(
        'calls', coalesce((usage -> p_endpoint ->> 'calls')::bigint, 0) + 1,
        'cost_micro', coalesce((usage -> p_endpoint ->> 'cost_micro')::bigint, 0) + p_cost_micro
      ))
  where id = p_run;
$$;

-- Save one company with its contacts, or nothing at all.
create function public.save_lead(p_run uuid, p_token uuid, p_company jsonb, p_contacts jsonb)
returns text
language plpgsql set search_path = '' as $$
declare
  v_run public.collection_runs;
  v_company uuid;
  v_added integer;
begin
  select * into v_run from public.collection_runs where id = p_run for update;
  if v_run.status is distinct from 'running' or v_run.lease_token is distinct from p_token then
    return 'lost_lease';
  end if;
  if v_run.collected_companies >= v_run.requested_companies then
    return 'target_reached';
  end if;

  begin
    insert into public.companies (
      run_id, name, website, domain, provider_id, linkedin_url, industry,
      employee_count, employee_range, revenue_usd, revenue_range, location, source
    )
    select p_run, c.name, c.website, c.domain, c.provider_id, c.linkedin_url, c.industry,
      c.employee_count, c.employee_range, c.revenue_usd, c.revenue_range, c.location, c.source
    from jsonb_populate_record(null::public.companies, p_company) c
    on conflict do nothing
    returning id into v_company;
    if v_company is null then
      return 'duplicate';
    end if;

    -- A person already stored for another company is skipped.
    insert into public.contacts (
      company_id, category, full_name, title, email, email_status, linkedin_url, source
    )
    select v_company, c.category, c.full_name, c.title, c.email, c.email_status,
      c.linkedin_url, c.source
    from jsonb_populate_recordset(null::public.contacts, p_contacts) c
    on conflict do nothing;
    get diagnostics v_added = row_count;
    if v_added = 0 then
      raise exception using errcode = 'RL001'; -- roll the company back
    end if;
  exception when sqlstate 'RL001' then
    return 'no_contacts';
  end;

  update public.collection_runs
  set collected_companies = collected_companies + 1,
      collected_contacts = collected_contacts + v_added
  where id = p_run;
  return 'saved';
end $$;
