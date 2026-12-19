-- Contingut editable de la web de Toc a la Terra.
-- Tothom pot LLEGIR el contingut; només els administradors el poden CANVIAR.

-- 1. Administradors (només per correu). Ningú hi pot accedir des de l'API.
create table public.admins (
  email text primary key check (email = lower(email))
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

insert into public.admins (email) values ('tocalaterra@gmail.com');

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- 2. Contingut de la web: carta, horaris, contacte, textos, colors i fotos.
create table public.site_content (
  key text primary key check (key in ('menu', 'hours', 'contact', 'texts', 'theme', 'photos')),
  value jsonb not null check (octet_length(value::text) < 300000),
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.site_content enable row level security;

grant select on public.site_content to anon, authenticated;
grant insert, update, delete on public.site_content to authenticated;

create policy "Tothom pot llegir el contingut"
  on public.site_content for select
  to anon, authenticated
  using (true);

create policy "Només els admins creen contingut"
  on public.site_content for insert
  to authenticated
  with check (public.is_admin());

create policy "Només els admins canvien contingut"
  on public.site_content for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Només els admins esborren contingut"
  on public.site_content for delete
  to authenticated
  using (public.is_admin());

-- Qui i quan ha canviat cada fila
create function public.site_content_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := lower(coalesce(auth.jwt() ->> 'email', ''));
  return new;
end;
$$;
create trigger site_content_stamp
  before insert or update on public.site_content
  for each row execute function public.site_content_stamp();

-- 3. Historial: cada canvi guarda la versió anterior, per poder-la recuperar.
create table public.site_content_history (
  id bigserial primary key,
  key text not null,
  value jsonb not null,
  saved_at timestamptz not null default now(),
  saved_by text
);
alter table public.site_content_history enable row level security;
revoke all on public.site_content_history from anon, authenticated;
grant select on public.site_content_history to authenticated;
create policy "Només els admins veuen l'historial"
  on public.site_content_history for select
  to authenticated
  using (public.is_admin());

create function public.site_content_archive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.site_content_history (key, value, saved_by)
  values (old.key, old.value, old.updated_by);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke all on function public.site_content_archive() from public;
create trigger site_content_archive
  before update or delete on public.site_content
  for each row execute function public.site_content_archive();

-- 4. Fotos: es veuen públicament, però només els admins les pugen o les esborren.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Els admins pugen fotos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'fotos' and public.is_admin());

create policy "Els admins canvien fotos"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'fotos' and public.is_admin())
  with check (bucket_id = 'fotos' and public.is_admin());

create policy "Els admins esborren fotos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'fotos' and public.is_admin());
