---
description: Instructions building apps with MCP
globs: *
alwaysApply: true
---

# Supabase Stack - Overview

## What is Supabase?

Backend-as-a-service (BaaS) platform providing:

- **Database**: PostgreSQL with PostgREST API
- **Authentication**: Email/password via Supabase Auth
- **Storage**: File upload/download
- **Realtime**: PostgreSQL change data capture (`postgres_changes`)

## Setup

### Step 1: Install the SDK (pinned)

```bash
npm install @supabase/supabase-js@2.120.0
```

Package manager: **npm** — do not introduce pnpm/yarn lockfiles.

### Step 2: Environment variables (`.env.local`)

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
# Server-only (route handlers / proxy) — never prefix with NEXT_PUBLIC_
SUPABASE_SERVICE_ROLE_KEY=...
```

Required project setting: Auth → Confirm email OFF (no SMTP configured); if ON, admin-created users cannot sign in until confirmed.

### Step 3: Client and facade

- `lib/client.ts` — the single shared `createClient` instance; auth session, queries and realtime all share its auth state (never create a second client).
- `lib/supabase.ts` — app facade: `auth` (signUp / signInWithPassword / signOut / getCurrentUser), `database.from(...)`, session helpers (`getSessionToken`, `setSessionToken`, `setAuthCookie`), silent re-auth (`storeCredentials` / `clearCredentials` / `hasStoredCredentials` / `reauthenticate`) and the re-exported `realtime`.
- `lib/realtime.ts` — realtime layer on `postgres_changes` channels (`${table}_changes`). Emits `${TYPE}_${singular}` events for every table plus bare `INSERT`/`UPDATE`/`DELETE` only for `blocked_slots`.
- `proxy.ts` — Next.js proxy: reads the `supabase-token` cookie (`{ access }`) and validates it with `client.auth.getUser(token)`.
- `app/api/delete-auth-user/route.ts` — admin-only route that deletes an auth user (bearer token + `profiles.role = 'ADMIN'`, then `admin.deleteUser` with the service role key).

## Documentation

Before writing or changing Supabase code, fetch current docs (docs pages accept a `.md` suffix) and check the changelog for breaking changes — see the `supabase` skill.

## Current Project State

### Project: Krear (Peluquería)

**Backend**: Supabase — URL and anon key in `.env.local`

### Features Implemented:

1. ✅ **Mobile Touch Support**
   - Drag & Drop works on mobile (touch events + elementFromPoint)
   - Resize works on mobile (touch events + touch-action: none)
   - Data attributes for hit testing: data-time-slot, data-staff-id, data-appointment-id

2. ✅ **Blocked Slots (New)**
   - Table: `blocked_slots` (staff_id, start_time, end_time, reason)
   - Right-click on grid cell opens context menu
   - Options: 30 min, 1 hour, resto del día (intervalo cambió a 30 min)
   - Blocked slots render as gray boxes with striped pattern (45°)
   - Resize handles to extend blocked range
   - Delete button to remove blocks
   - `blocked_slots`: RLS disabled for internal app

3. ✅ **Mobile Optimizations**
   - Header: smaller logo (28x24), "Peluquería Krear" title
   - Staff select: fixed position at top
   - Tables hide non-essential columns (phone/address/email)
   - Modals zIndex: 1100 (above context menu 1000)

4. ✅ **Usuarios (Profiles)**
   - Table: `profiles` (id, email, full_name, phone, role)
   - Role values: ADMIN, USER (constraint in DB)
   - Create user flow: auth.signUp() → creates Auth user → inserts profile
   - Page: `/dashboard/users`
   - Uses SegmentedControl for role selection (Usuario/Administrador)

5. ✅ **Ticket Modal**
   - Modal que se abre desde "Generar ticket" en edit turno
   - Table dinámica con servicios del cliente activo
   - Puede agregar items extra o gastos adicionales
   - RadioGroup para seleccionar: Efectivo | Tarjeta/Transferencia
   - Cálculo automático de subtotales y total
   - Tabla `tickets` relacionada a `clients`
   - Tabla `ticket_items` para items individuales

6. ✅ **Time Slots Intervalo 30 min**
   - TIME_SLOTS: 09:00 a 21:00 cada 30 minutos
   - Grid height: 1000px (25 slots × 40px)
   - Divisor de posicionamiento: 750 (match con altura del contenedor)
   - 1 slot de 30 min = 40px (1.333px/min × 30min = 40px ✓)

7. ✅ **Sidebar Hover Effects**
   - Las opciones del sidebar tienen hover con transición suave de 150ms
   - Usa estado local `hoveredHref` para tracking
   - Color de hover: `oklch(71.5% 0.143 215.221 / 0.08)`

8. ✅ **Ticket Button Visibility Fix**
   - "Generar ticket" se oculta si el cliente ya tiene un ticket en esa fecha
   - `fetchTickets()` agregado al AppointmentGrid useEffect (antes solo se llamaba en tickets page)
   - Check inline: `tickets.some(t => t.client_id === clientId && dayjs(t.created_at).format('YYYY-MM-DD') === dayjs(selectedDate).format('YYYY-MM-DD'))`

9. ✅ **Proveedores y Pedidos**
   - Tabla `suppliers` (id, name, phone, address, balance)
   - Tabla `orders` (id, supplier_id, description, amount, payment_method, status, pay)
   - Página `/dashboard/suppliers` con CRUD completo
   - Modal de pedidos por proveedor (agregar/eliminar pedidos, actualizar balance)
   - Página `/dashboard/orders` con tabla de pedidos
   - Filtros por estado y proveedor (al activar filtros = toda la DB, más reciente primero)
   - Sin filtros = solo fecha activa

### Database Changes:

```sql
-- Services: renamed columns to English
ALTER TABLE services RENAME COLUMN precio_efectivo TO cash;
ALTER TABLE services RENAME COLUMN precio_tarjeta TO card;
ALTER TABLE services DROP COLUMN IF EXISTS price;

-- Blocked slots table
CREATE TABLE blocked_slots (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  staff_id UUID NOT NULL REFERENCES staff(id),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Tickets table (related to clients)
CREATE TABLE tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES clients(id),
  appointment_id UUID REFERENCES appointments(id),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'card')),
  total_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Ticket items (individual line items)
CREATE TABLE ticket_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  service_id UUID REFERENCES services(id),
  unit_price NUMERIC(10, 2) NOT NULL,
  subtotal NUMERIC(10, 2) NOT NULL,
  is_extra BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Suppliers table
CREATE TABLE suppliers (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  balance NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Orders table (related to suppliers)
CREATE TABLE orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  description TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_method TEXT CHECK (payment_method IN ('cash', 'card', 'transfer')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  pay BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- RLS disabled for internal app (suppliers, orders)
ALTER TABLE suppliers DISABLE ROW LEVEL SECURITY;
ALTER TABLE orders DISABLE ROW LEVEL SECURITY;

-- Profiles table
CREATE TABLE profiles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'USER')),
  created_at TIMESTAMPTZ DEFAULT now()
);
```

```sql
-- Profiles RLS hardening (applied 2026-12-08)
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
```

### Files Reference:

- `lib/supabase.ts` - Auth/database/realtime facade + session helpers
- `lib/client.ts` - Shared Supabase client (single instance)
- `lib/realtime.ts` - postgres_changes realtime layer
- `proxy.ts` - Auth middleware (cookie validation)
- `app/api/delete-auth-user/route.ts` - Admin-only auth user deletion
- `app/providers.tsx` - Auth + Realtime setup
- `store/appointmentStore.ts` - State management (appointments, services, staff, clients, blockedSlots, tickets)
- `store/dateUtils.ts` - Date helpers
- `components/AppointmentGrid.tsx` - Calendar with drag/drop/resize/blocked slots + ticket button
- `components/TicketModal.tsx` - Modal para generar tickets con datatable dinámica
- `components/ServicesTable.tsx` - Service CRUD (cash/card columns)
- `components/StaffTable.tsx` - Staff CRUD
- `components/ClientsTable.tsx` - Client CRUD
- `components/UsuariosTable.tsx` - Users/Profiles CRUD
- `components/SuppliersTable.tsx` - Suppliers + Orders CRUD
- `components/OrdersTable.tsx` - Orders listing page with filters
- `components/Sidebar.tsx` - Navigation with hover effects

### RLS Policies:

```sql
-- appointments: public SELECT, open UPDATE
-- services: RLS disabled
-- staff: RLS disabled
-- clients: RLS disabled
-- blocked_slots: RLS disabled
-- profiles: RLS enabled — select/insert/update/delete policies TO authenticated (own-row or ADMIN) + protect_profile_role trigger (BEFORE UPDATE OF ROLE)
-- tickets: RLS disabled
-- ticket_items: RLS disabled
-- suppliers: RLS disabled
-- orders: RLS disabled
```

### Realtime Channels:
- One `${table}_changes` channel per table: appointments, clients, services, staff, blocked_slots
- Events: `INSERT_appointment` / `UPDATE_client` / ... for every table; bare `INSERT` / `UPDATE` / `DELETE` only for blocked_slots

## Important Notes

4. **Resize handles modal opening**:
   - Problem: After resize, click event opens edit modal
   - Fix: Use pointerDownOnResizeHandle flag with setTimeout(50ms) delay to block click

5. **Grid positioning misalignment**:
   - Problem: Turnos se posicionaban fuera de las celdas con intervalo de 30 min
   - Root cause: ConTAINER height (1250px), CELLS height (25px) y DIVISOR (720) no coincidían
   - Fix: Contenedor 750px, celdas 30px, divisor 750 → todo alineado para 25 slots de 30 min (09:00-21:00)

6. Deleted auth users keep valid JWTs until expiry (~1h); refresh tokens die immediately.
