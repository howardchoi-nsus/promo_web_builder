create table if not exists promo_v4_capture_hosts (
  owner_subject text not null,
  host text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (owner_subject, host)
);
