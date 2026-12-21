create table if not exists calculated_health_results (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  client_id text not null,
  tenant_id uuid references tenants(id) on delete restrict,
  metric_type text not null,
  health_day date not null,
  period_start_day date not null,
  period_end_day date not null,
  value numeric,
  unit text not null,
  aggregation_method text not null,
  methodology_version text not null,
  aggregate_version text not null,
  availability_status text not null check (availability_status in ('AVAILABLE','UNAVAILABLE')),
  input_coverage jsonb not null default '{}'::jsonb,
  provenance jsonb not null default '{}'::jsonb,
  source_provider text,
  result_revision integer not null check (result_revision >= 1),
  calculated_at timestamptz not null,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id,user_id) references fiteatsy_clients(id,account_user_id) on delete cascade,
  unique (client_id,health_day,metric_type,methodology_version),
  unique (client_id,idempotency_key)
);

create index if not exists calculated_health_results_client_day_idx
  on calculated_health_results (client_id,health_day desc,metric_type);

create index if not exists calculated_health_results_client_calculated_idx
  on calculated_health_results (client_id,calculated_at desc);
