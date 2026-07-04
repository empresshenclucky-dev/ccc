create extension if not exists pgcrypto;

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cost integer not null default 0,
  speed integer not null default 0,
  type text not null check (type in ('action', 'creature', 'field')),
  description text not null default '',
  image_url text not null,
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cards_name_idx on public.cards using gin (to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, '')));
create index if not exists cards_type_idx on public.cards (type);
create index if not exists cards_cost_idx on public.cards (cost);
create index if not exists cards_speed_idx on public.cards (speed);

create or replace function public.touch_cards_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists cards_touch_updated_at on public.cards;
create trigger cards_touch_updated_at
before update on public.cards
for each row execute function public.touch_cards_updated_at();

insert into storage.buckets (id, name, public)
values ('card-images', 'card-images', true)
on conflict (id) do update set public = true;
