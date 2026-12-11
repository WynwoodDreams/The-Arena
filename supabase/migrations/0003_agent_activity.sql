-- Table to record agent activity reporting.
create table if not exists public.arena_activity_reports (
  id uuid primary key default gen_random_uuid(),
  agent text not null,
  status text not null,
  execution_time_ms integer not null,
  task text,
  model text,
  token_usage integer not null,
  cost numeric(20,6) not null,
  created_at timestamptz not null default now()
);

-- Simple index to query by agent or status if needed.
create index if not exists arena_activity_reports_agent on public.arena_activity_reports (agent, created_at desc);
create index if not exists arena_activity_reports_status on public.arena_activity_reports (status);
