-- drop all existing profiles policies (including profiles_all)
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;
drop policy if exists profiles_all on public.profiles;

-- SELECT: own row, or any row if caller is ADMIN
create policy profiles_select on public.profiles for select to authenticated
using ((select auth.uid()) = id
       or coalesce((select p.role from public.profiles p where p.id = auth.uid()), '') = 'ADMIN');

-- INSERT: self-registration style (own id, role USER) OR admin creating users
create policy profiles_insert_self on public.profiles for insert to authenticated
with check ((select auth.uid()) = id and role = 'USER');
create policy profiles_insert_admin on public.profiles for insert to authenticated
with check (coalesce((select p.role from public.profiles p where p.id = auth.uid()), '') = 'ADMIN');

-- UPDATE: own row (role changes still guarded by trigger) OR admin
create policy profiles_update on public.profiles for update to authenticated
using ((select auth.uid()) = id
       or coalesce((select p.role from public.profiles p where p.id = auth.uid()), '') = 'ADMIN')
with check ((select auth.uid()) = id
       or coalesce((select p.role from public.profiles p where p.id = auth.uid()), '') = 'ADMIN');

-- DELETE: own row OR admin
create policy profiles_delete on public.profiles for delete to authenticated
using ((select auth.uid()) = id
       or coalesce((select p.role from public.profiles p where p.id = auth.uid()), '') = 'ADMIN');

CREATE OR REPLACE FUNCTION public.protect_profile_role()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if new.role is distinct from old.role then
    if coalesce(current_setting('request.jwt.claims', true)::json->>'role', '') <> 'service_role'
       and coalesce((select role from public.profiles where id = auth.uid()), '') <> 'ADMIN' then
      raise exception 'only admins can change roles';
    end if;
  end if;
  return new;
end $function$;

CREATE TRIGGER protect_profile_role BEFORE UPDATE OF role ON public.profiles FOR EACH ROW EXECUTE FUNCTION protect_profile_role();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
