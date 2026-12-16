-- Leonapp: database, photo bucket and access rules. Only e-mails listed in "membros" see anything.

create table public.membros (email text primary key);
alter table public.membros enable row level security;
create policy "ver a si mesmo" on public.membros for select to authenticated using (email = auth.jwt()->>'email');

create or replace function public.membro() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros where email = auth.jwt()->>'email') $$;

-- every record of the app: col = ficha | lembretes | historico | refeicoes | comeu | fotos | pesos
create table public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}',
  atualizado timestamptz not null default now(),
  primary key (col, id)
);
alter table public.docs enable row level security;
create policy "membros" on public.docs for all to authenticated using (public.membro()) with check (public.membro());
alter publication supabase_realtime add table public.docs;

-- one row per phone or browser that turned notices on
create table public.push_subs (
  endpoint text primary key,
  sub jsonb not null,
  email text not null,
  refeicoes boolean not null default true,
  cuidados boolean not null default true,
  criado timestamptz not null default now()
);
alter table public.push_subs enable row level security;
create policy "os seus" on public.push_subs for all to authenticated
  using (public.membro() and email = auth.jwt()->>'email') with check (public.membro() and email = auth.jwt()->>'email');

-- server only (no policies): notices already sent, and keys
create table public.enviados (k text primary key, em timestamptz not null default now());
alter table public.enviados enable row level security;
create table public.config (k text primary key, v text not null);
alter table public.config enable row level security;

-- photos: private bucket
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false);
create policy "fotos ler" on storage.objects for select to authenticated using (bucket_id = 'fotos' and public.membro());
create policy "fotos enviar" on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.membro());
create policy "fotos apagar" on storage.objects for delete to authenticated using (bucket_id = 'fotos' and public.membro());
-- the two people who can open the app: insert into public.membros (email) values ('...'), ('...');  (kept out of the public repo)
