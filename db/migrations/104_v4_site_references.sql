create table if not exists promo_v4_site_captures (
  id uuid primary key,
  owner_subject text not null,
  report jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists promo_v4_design_elements (
  id uuid primary key,
  capture_id uuid not null references promo_v4_site_captures(id),
  element jsonb not null,
  saved_at timestamptz not null default now()
);

create index if not exists promo_v4_captures_owner_idx
  on promo_v4_site_captures (owner_subject, created_at desc);
