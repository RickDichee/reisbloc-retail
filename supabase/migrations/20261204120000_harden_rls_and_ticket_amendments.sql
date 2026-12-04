-- ==============================================================================
-- MIGRACIÓN: HARDENING SOC2 DE RLS MULTI-TENANT + EDICIÓN/ANULACIÓN ATÓMICA DE TICKETS
-- Fecha: 2026-12-04
-- Propósito:
--   1. Reforzar RLS en TODAS las tablas críticas y Storage buckets (sin políticas
--      permisivas USING(true), sin fugas cross-tenant, sin acceso anon a datos privados,
--      prevención de escalación de privilegios en public.users, y audit_logs append-only).
--   2. Persistir pack_quantity, unit_mode y parent_product_id exactos en retail_sale_items
--      para que paquetes de 6, 10, 12, 15 o N piezas se descuenten y reviertan con precisión.
--   3. Añadir metadatos de revisión/cancelación a retail_sales.
--   4. Actualizar process_retail_sale_transaction y crear los RPCs atómicos:
--      - public.amend_retail_sale_transaction(...)  (solo Admin y Gerencia)
--      - public.void_retail_sale_transaction(...)   (solo Admin y Gerencia)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. FUNCIONES DE CONTEXTO DE SEGURIDAD (STABLE, SECURITY DEFINER, SEARCH_PATH FIJO)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_org_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT organization_id INTO v_org_id
  FROM public.users
  WHERE (id = auth.uid() OR auth_uid = auth.uid())
    AND active = true
  LIMIT 1;

  IF v_org_id IS NULL THEN
    BEGIN
      v_org_id := (auth.jwt() ->> 'organization_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_org_id := NULL;
    END;
  END IF;

  RETURN v_org_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'anon';
  END IF;

  SELECT lower(trim(role)) INTO v_role
  FROM public.users
  WHERE (id = auth.uid() OR auth_uid = auth.uid())
    AND active = true
  LIMIT 1;

  RETURN COALESCE(v_role, 'cashier');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_user_id
  FROM public.users
  WHERE (id = auth.uid() OR auth_uid = auth.uid())
    AND active = true
  LIMIT 1;

  RETURN v_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin_or_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.get_my_role() IN ('admin', 'manager', 'gerente', 'owner', 'superadmin');
$$;

REVOKE ALL ON FUNCTION public.get_my_org_id() FROM public, anon;
REVOKE ALL ON FUNCTION public.get_my_role() FROM public, anon;
REVOKE ALL ON FUNCTION public.get_my_user_id() FROM public, anon;
REVOKE ALL ON FUNCTION public.is_org_admin_or_manager() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_org_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_user_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_admin_or_manager() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. LIMPIEZA Y HARDENING INTEGRAL DE RLS EN TABLAS DEL REPOSITORIO
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  target_table text;
  target_policy text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'products', 'retail_products', 'retail_sales', 'retail_sale_items',
    'retail_sale_payments', 'sales', 'clients', 'orders', 'shifts',
    'closings', 'devices', 'audit_logs', 'users',
    'inventory_movements', 'suppliers', 'notifications'
  ]
  LOOP
    IF to_regclass(format('public.%I', target_table)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target_table);
      FOR target_policy IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = target_table
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', target_policy, target_table);
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- 2.1 Productos (solo lectura a miembros de la org; escritura solo Admin/Gerencia; cero anon directo)
REVOKE ALL ON public.products, public.retail_products FROM anon;

CREATE POLICY products_org_select ON public.products
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());

CREATE POLICY products_org_write ON public.products
  FOR ALL TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
  WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

CREATE POLICY retail_products_org_select ON public.retail_products
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());

CREATE POLICY retail_products_org_write ON public.retail_products
  FOR ALL TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
  WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

-- 2.2 Ventas Retail (RPC-only para escrituras; SELECT estricto por organización)
REVOKE ALL ON public.retail_sales, public.retail_sale_items, public.retail_sale_payments FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.retail_sales, public.retail_sale_items, public.retail_sale_payments FROM authenticated;
GRANT SELECT ON public.retail_sales, public.retail_sale_items, public.retail_sale_payments TO authenticated;

CREATE POLICY retail_sales_org_select ON public.retail_sales
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());

CREATE POLICY retail_sale_items_org_select ON public.retail_sale_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.retail_sales s
    WHERE s.id = retail_sale_items.sale_id
      AND s.organization_id = public.get_my_org_id()
  ));

CREATE POLICY retail_sale_payments_org_select ON public.retail_sale_payments
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());

-- 2.3 Ventas legacy (sales)
REVOKE ALL ON public.sales FROM anon;
CREATE POLICY sales_org_select ON public.sales
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());
CREATE POLICY sales_org_insert ON public.sales
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.get_my_org_id());
CREATE POLICY sales_org_update ON public.sales
  FOR UPDATE TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
  WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());
CREATE POLICY sales_org_delete ON public.sales
  FOR DELETE TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

-- 2.4 Clientes CRM (clients)
REVOKE ALL ON public.clients FROM anon;
CREATE POLICY clients_org_select ON public.clients
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());
CREATE POLICY clients_org_insert ON public.clients
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.get_my_org_id());
CREATE POLICY clients_org_update ON public.clients
  FOR UPDATE TO authenticated
  USING (organization_id = public.get_my_org_id())
  WITH CHECK (organization_id = public.get_my_org_id());
CREATE POLICY clients_org_delete ON public.clients
  FOR DELETE TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

-- 2.5 Pedidos / Apartados (orders)
REVOKE ALL ON public.orders FROM anon;
CREATE POLICY orders_org_select ON public.orders
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());
CREATE POLICY orders_org_insert ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.get_my_org_id());
CREATE POLICY orders_org_update ON public.orders
  FOR UPDATE TO authenticated
  USING (organization_id = public.get_my_org_id())
  WITH CHECK (organization_id = public.get_my_org_id());
CREATE POLICY orders_org_delete ON public.orders
  FOR DELETE TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

-- 2.6 Turnos (shifts), Cierres (closings) y Dispositivos (devices)
DO $$
BEGIN
  IF to_regclass('public.shifts') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.shifts FROM anon';
    EXECUTE 'CREATE POLICY shifts_org_select ON public.shifts FOR SELECT TO authenticated USING (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY shifts_org_insert ON public.shifts FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY shifts_org_update ON public.shifts FOR UPDATE TO authenticated USING (organization_id = public.get_my_org_id()) WITH CHECK (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY shifts_org_delete ON public.shifts FOR DELETE TO authenticated USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())';
  END IF;

  IF to_regclass('public.closings') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.closings FROM anon';
    EXECUTE 'CREATE POLICY closings_org_select ON public.closings FOR SELECT TO authenticated USING (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY closings_org_insert ON public.closings FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY closings_org_update ON public.closings FOR UPDATE TO authenticated USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager()) WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())';
  END IF;

  IF to_regclass('public.devices') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.devices FROM anon';
    EXECUTE 'CREATE POLICY devices_org_select ON public.devices FOR SELECT TO authenticated USING (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY devices_org_insert ON public.devices FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY devices_org_update ON public.devices FOR UPDATE TO authenticated USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager()) WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())';
    EXECUTE 'CREATE POLICY devices_org_delete ON public.devices FOR DELETE TO authenticated USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())';
  END IF;

  IF to_regclass('public.inventory_movements') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.inventory_movements FROM anon';
    EXECUTE 'CREATE POLICY inv_mov_org_select ON public.inventory_movements FOR SELECT TO authenticated USING (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY inv_mov_org_insert ON public.inventory_movements FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_my_org_id())';
  END IF;

  IF to_regclass('public.suppliers') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.suppliers FROM anon';
    EXECUTE 'CREATE POLICY suppliers_org_select ON public.suppliers FOR SELECT TO authenticated USING (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY suppliers_org_write ON public.suppliers FOR ALL TO authenticated USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager()) WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())';
  END IF;

  IF to_regclass('public.notifications') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.notifications FROM anon';
    EXECUTE 'CREATE POLICY notifications_org_select ON public.notifications FOR SELECT TO authenticated USING (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY notifications_org_insert ON public.notifications FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY notifications_org_update ON public.notifications FOR UPDATE TO authenticated USING (organization_id = public.get_my_org_id()) WITH CHECK (organization_id = public.get_my_org_id())';
    EXECUTE 'CREATE POLICY notifications_org_delete ON public.notifications FOR DELETE TO authenticated USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())';
  END IF;
END $$;

-- 2.7 Audit Logs (SOC2 Append-Only: inmutable para authenticated/anon)
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS details text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS changes jsonb;

REVOKE ALL ON public.audit_logs FROM anon;
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;

CREATE POLICY audit_logs_org_insert ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.get_my_org_id());

CREATE POLICY audit_logs_org_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    organization_id = public.get_my_org_id()
    AND (public.is_org_admin_or_manager() OR public.get_my_role() = 'supervisor')
  );

-- 2.8 Usuarios (public.users): aislamiento por org y bloqueo de auto-escalación de rol/org
REVOKE ALL ON public.users FROM anon;

CREATE POLICY users_org_select ON public.users
  FOR SELECT TO authenticated
  USING (
    organization_id = public.get_my_org_id()
    OR id = auth.uid()
    OR auth_uid = auth.uid()
  );

CREATE POLICY users_org_insert ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.get_my_org_id()
    AND public.is_org_admin_or_manager()
  );

CREATE POLICY users_org_update ON public.users
  FOR UPDATE TO authenticated
  USING (
    (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
    OR (id = auth.uid() OR auth_uid = auth.uid())
  )
  WITH CHECK (
    -- Admin/Gerencia puede editar usuarios dentro de su misma org (nunca mover a otra org)
    (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
    OR (
      -- Self-update permitido SOLO si NO intenta escalar su propio role ni cambiar de org
      (id = auth.uid() OR auth_uid = auth.uid())
      AND organization_id = public.get_my_org_id()
      AND lower(trim(role)) = public.get_my_role()
    )
  );

CREATE POLICY users_org_delete ON public.users
  FOR DELETE TO authenticated
  USING (
    organization_id = public.get_my_org_id()
    AND public.get_my_role() IN ('admin', 'owner', 'superadmin')
    AND id <> auth.uid()
    AND COALESCE(auth_uid, '00000000-0000-0000-0000-000000000000'::uuid) <> auth.uid()
  );

-- 2.9 Storage Buckets: lectura pública (storefront/tickets), escritura SOLO autenticados de una org
DROP POLICY IF EXISTS "Public Products Read" ON storage.objects;
DROP POLICY IF EXISTS "POS Products Insert" ON storage.objects;
DROP POLICY IF EXISTS "POS Products Update" ON storage.objects;
DROP POLICY IF EXISTS "POS Products Delete" ON storage.objects;

CREATE POLICY "Public Products Read" ON storage.objects
  FOR SELECT
  USING (bucket_id IN ('products', 'tickets', 'avatars'));

CREATE POLICY "POS Products Insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('products', 'tickets', 'avatars')
    AND public.get_my_org_id() IS NOT NULL
  );

CREATE POLICY "POS Products Update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('products', 'tickets', 'avatars')
    AND public.get_my_org_id() IS NOT NULL
  )
  WITH CHECK (
    bucket_id IN ('products', 'tickets', 'avatars')
    AND public.get_my_org_id() IS NOT NULL
  );

CREATE POLICY "POS Products Delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('products', 'tickets', 'avatars')
    AND public.is_org_admin_or_manager()
  );

-- ------------------------------------------------------------------------------
-- 3. EXTENSIÓN DE ESQUEMA PARA CORRECCIÓN / ANULACIÓN DE TICKETS Y PACK EXACTOS
-- ------------------------------------------------------------------------------
ALTER TABLE public.retail_sales
  ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS edited_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edit_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancel_reason text;

ALTER TABLE public.retail_sale_items
  ADD COLUMN IF NOT EXISTS pack_quantity numeric NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS unit_mode text NOT NULL DEFAULT 'piece',
  ADD COLUMN IF NOT EXISTS parent_product_id uuid;

-- ------------------------------------------------------------------------------
-- 4. ACTUALIZAR process_retail_sale_transaction:
--    - Limpia sufijos '-pack' / '-half'
--    - Persiste pack_quantity, unit_mode y parent_product_id exactos
--    - Resuelve vendedor por id O auth_uid
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_retail_sale_transaction(
  p_sale jsonb,
  p_items jsonb,
  p_options jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role text := COALESCE(auth.role(), '');
  v_caller_org uuid;
  v_caller_user_id uuid;
  v_org_id uuid;
  v_sale_by uuid;
  v_sale_id uuid;
  v_existing_id uuid;
  v_client_id uuid;
  v_mutation_id text;
  v_total numeric;
  v_subtotal numeric;
  v_discounts numeric;
  v_tax numeric;
  v_tip numeric;
  v_payment_method text;
  v_status text;
  v_skip_stock boolean;
  v_reserved_order_ids jsonb;
  v_reserved_order jsonb;
  v_reserved_order_id uuid;
  v_item jsonb;
  v_raw_prod text;
  v_clean_prod text;
  v_raw_parent text;
  v_product_id uuid;
  v_parent_id uuid;
  v_target_id uuid;
  v_item_qty numeric;
  v_pack_qty numeric;
  v_unit_mode text;
  v_deduct_qty numeric;
  v_stock numeric;
  v_has_inventory boolean;
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
BEGIN
  IF jsonb_typeof(p_sale) <> 'object' OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'sale must be an object with at least one item';
  END IF;

  IF v_caller_role = 'anon' OR v_caller_role = '' THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  IF v_caller_role <> 'service_role' THEN
    v_caller_org := public.get_my_org_id();
    v_caller_user_id := public.get_my_user_id();
    IF auth.uid() IS NULL OR v_caller_org IS NULL THEN
      RAISE EXCEPTION 'organization context is required';
    END IF;
  END IF;

  IF COALESCE(p_sale->>'organization_id', p_sale->>'organizationId', '') ~* v_uuid_pattern THEN
    v_org_id := COALESCE(p_sale->>'organization_id', p_sale->>'organizationId')::uuid;
  ELSE
    v_org_id := v_caller_org;
  END IF;
  IF v_org_id IS NULL OR (v_caller_role <> 'service_role' AND v_org_id IS DISTINCT FROM v_caller_org) THEN
    RAISE EXCEPTION 'cross-tenant sale execution denied';
  END IF;

  v_mutation_id := NULLIF(trim(COALESCE(p_sale->>'client_mutation_id', p_sale->>'clientMutationId', p_options->>'client_mutation_id', '')), '');
  IF v_mutation_id IS NULL THEN
    RAISE EXCEPTION 'client_mutation_id is required for confirmed sales';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.retail_sales
  WHERE organization_id = v_org_id AND client_mutation_id = v_mutation_id
  LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'sale_id', v_existing_id, 'is_duplicate', true);
  END IF;

  v_total := COALESCE((p_sale->>'total')::numeric, 0);
  v_subtotal := COALESCE((p_sale->>'subtotal')::numeric, v_total);
  v_discounts := COALESCE((p_sale->>'discounts')::numeric, 0);
  v_tax := COALESCE((p_sale->>'tax')::numeric, 0);
  v_tip := COALESCE((p_sale->>'tip')::numeric, 0);
  IF v_total <= 0 OR v_subtotal < 0 OR v_total < 0 THEN
    RAISE EXCEPTION 'sale totals must be positive';
  END IF;

  v_payment_method := COALESCE(p_sale->>'payment_method', p_sale->>'paymentMethod', 'cash');
  v_status := COALESCE(p_sale->>'status', 'completed');
  IF v_status <> 'completed' THEN
    RAISE EXCEPTION 'this RPC only records confirmed sales';
  END IF;

  v_skip_stock := COALESCE((p_options->>'skip_stock_deduction')::boolean, (p_options->>'skipStockDeduction')::boolean, false);
  v_reserved_order_ids := COALESCE(p_options->'reserved_order_ids', p_options->'reservedOrderIds', '[]'::jsonb);
  IF v_skip_stock THEN
    IF jsonb_typeof(v_reserved_order_ids) <> 'array' OR jsonb_array_length(v_reserved_order_ids) = 0 THEN
      RAISE EXCEPTION 'reserved order ids are required when skipping stock deduction';
    END IF;
    FOR v_reserved_order IN SELECT * FROM jsonb_array_elements(v_reserved_order_ids)
    LOOP
      IF trim(both '"' from v_reserved_order::text) !~* v_uuid_pattern THEN
        RAISE EXCEPTION 'invalid reserved order id';
      END IF;
      v_reserved_order_id := trim(both '"' from v_reserved_order::text)::uuid;
      PERFORM 1 FROM public.orders
      WHERE id = v_reserved_order_id
        AND organization_id = v_org_id
        AND status IN ('pending', 'apartado', 'pending_surtir', 'listo_entrega', 'pendiente_entrega')
      FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'reserved order is not available for checkout'; END IF;
    END LOOP;
  END IF;

  IF COALESCE(p_sale->>'sale_by', p_sale->>'saleBy', '') ~* v_uuid_pattern THEN
    v_sale_by := COALESCE(p_sale->>'sale_by', p_sale->>'saleBy')::uuid;
  ELSE
    v_sale_by := COALESCE(v_caller_user_id, auth.uid());
  END IF;

  IF v_sale_by IS NULL THEN
    RAISE EXCEPTION 'seller identity is invalid';
  END IF;

  IF v_caller_role <> 'service_role' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = v_sale_by
        AND u.organization_id = v_org_id
        AND u.active = true
        AND (u.id = auth.uid() OR u.auth_uid = auth.uid())
    ) THEN
      RAISE EXCEPTION 'seller identity does not match authenticated user';
    END IF;
  END IF;

  IF COALESCE(p_sale->>'client_id', p_sale->>'clientId', '') ~* v_uuid_pattern THEN
    v_client_id := COALESCE(p_sale->>'client_id', p_sale->>'clientId')::uuid;
    PERFORM 1 FROM public.clients WHERE id = v_client_id AND organization_id = v_org_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'client does not belong to organization'; END IF;
  END IF;

  INSERT INTO public.retail_sales (
    organization_id, table_number, subtotal, discounts, tax, total, payment_method,
    tip, tip_source, sale_by, notes, client_id, branch_id, status, paid_amount,
    client_mutation_id, revision, created_at
  ) VALUES (
    v_org_id, COALESCE((p_sale->>'table_number')::int, (p_sale->>'tableNumber')::int, 1),
    v_subtotal, v_discounts, v_tax, v_total, v_payment_method, v_tip,
    COALESCE(p_sale->>'tip_source', p_sale->>'tipSource', 'none'), v_sale_by,
    p_sale->>'notes', v_client_id,
    CASE WHEN COALESCE(p_sale->>'branch_id', p_sale->>'branchId', '') ~* v_uuid_pattern
      THEN COALESCE(p_sale->>'branch_id', p_sale->>'branchId')::uuid ELSE NULL END,
    v_status, v_total, v_mutation_id, 1, now()
  ) RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_qty := COALESCE((v_item->>'quantity')::numeric, 0);
    v_pack_qty := COALESCE((v_item->>'packQuantity')::numeric, (v_item->>'pack_quantity')::numeric, 1);
    IF v_item_qty <= 0 OR v_pack_qty <= 0 THEN
      RAISE EXCEPTION 'item quantities must be positive';
    END IF;

    v_raw_prod := COALESCE(v_item->>'productId', v_item->>'product_id', v_item->>'id', '');
    v_clean_prod := regexp_replace(v_raw_prod, '-(pack|half)$', '', 'i');
    v_product_id := CASE WHEN v_clean_prod ~* v_uuid_pattern THEN v_clean_prod::uuid ELSE NULL END;

    v_raw_parent := regexp_replace(COALESCE(v_item->>'parentId', v_item->>'parent_id', v_item->>'parent_product_id', ''), '-(pack|half)$', '', 'i');
    v_parent_id := CASE WHEN v_raw_parent ~* v_uuid_pattern THEN v_raw_parent::uuid ELSE NULL END;

    v_unit_mode := lower(COALESCE(
      NULLIF(trim(COALESCE(v_item->>'unitMode', v_item->>'unit_mode', '')), ''),
      CASE
        WHEN v_raw_prod ~* '-half$' THEN 'half'
        WHEN v_raw_prod ~* '-pack$' THEN 'pack'
        ELSE 'piece'
      END
    ));

    INSERT INTO public.retail_sale_items (
      sale_id, product_id, parent_product_id, product_name,
      quantity, pack_quantity, unit_mode, unit_price, total_price
    ) VALUES (
      v_sale_id,
      v_product_id,
      v_parent_id,
      COALESCE(v_item->>'productName', v_item->>'product_name', v_item->>'name', 'Artículo manual'),
      v_item_qty,
      v_pack_qty,
      v_unit_mode,
      COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'unit_price')::numeric, 0),
      COALESCE((v_item->>'totalPrice')::numeric, (v_item->>'total_price')::numeric,
        v_item_qty * COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'unit_price')::numeric, 0))
    );

    IF v_skip_stock THEN CONTINUE; END IF;

    v_target_id := COALESCE(v_parent_id, v_product_id);
    IF v_target_id IS NULL THEN CONTINUE; END IF;

    v_deduct_qty := v_item_qty * v_pack_qty;

    SELECT current_stock, has_inventory INTO v_stock, v_has_inventory
    FROM public.retail_products
    WHERE id = v_target_id AND organization_id = v_org_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'product % not found in organization', v_target_id;
    END IF;
    IF COALESCE(v_has_inventory, true) THEN
      IF COALESCE(v_stock, 0) < v_deduct_qty THEN
        RAISE EXCEPTION 'insufficient stock for product %', v_target_id;
      END IF;
      UPDATE public.retail_products
      SET current_stock = current_stock - v_deduct_qty, updated_at = now()
      WHERE id = v_target_id AND organization_id = v_org_id;

      UPDATE public.products
      SET current_stock = GREATEST(0, current_stock - v_deduct_qty), updated_at = now()
      WHERE id = v_target_id AND organization_id = v_org_id;
    END IF;
  END LOOP;

  INSERT INTO public.retail_sale_payments (sale_id, organization_id, payment_method, amount, reference_id, created_at)
  VALUES (v_sale_id, v_org_id, v_payment_method, v_total, p_sale->>'reference_id', now());

  IF v_client_id IS NOT NULL THEN
    UPDATE public.clients
    SET total_spent = COALESCE(total_spent, 0) + v_total, updated_at = now()
    WHERE id = v_client_id AND organization_id = v_org_id;
  END IF;

  IF v_skip_stock THEN
    FOR v_reserved_order IN SELECT * FROM jsonb_array_elements(v_reserved_order_ids)
    LOOP
      v_reserved_order_id := trim(both '"' from v_reserved_order::text)::uuid;
      UPDATE public.orders
      SET status = 'completed', is_paid = true, payment_status = 'paid',
          pending_balance = 0, paid_amount = total, updated_at = now()
      WHERE id = v_reserved_order_id AND organization_id = v_org_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'reserved order could not be closed'; END IF;
    END LOOP;
  END IF;

  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details, created_at)
  VALUES (v_org_id, 'CREATE_RETAIL_SALE', 'retail_sales', v_sale_id, v_sale_by,
    'Venta confirmada procesada atómicamente por total: $' || v_total::text, now());

  RETURN jsonb_build_object('success', true, 'sale_id', v_sale_id, 'is_duplicate', false, 'total', v_total);
END;
$$;

REVOKE ALL ON FUNCTION public.process_retail_sale_transaction(jsonb, jsonb, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.process_retail_sale_transaction(jsonb, jsonb, jsonb) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. NUEVO RPC ATÓMICO: amend_retail_sale_transaction (SOLO ADMIN Y GERENCIA)
--    Corrige un ticket ya impreso aplicando únicamente el DELTA exacto de stock
--    (piezas reales = quantity * pack_quantity), actualizando pagos/cliente y
--    dejando snapshot completo ANTES/DESPUÉS en audit_logs.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.amend_retail_sale_transaction(
  p_sale_id uuid,
  p_updates jsonb,
  p_items jsonb,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role text := COALESCE(auth.role(), '');
  v_caller_org uuid;
  v_actor_user_id uuid;
  v_sale public.retail_sales%ROWTYPE;
  v_before_items jsonb;
  v_after_items jsonb;
  v_reason text := trim(COALESCE(p_reason, ''));
  v_new_payment_method text;
  v_new_notes text;
  v_new_discounts numeric;
  v_new_tax numeric;
  v_new_subtotal numeric := 0;
  v_new_total numeric := 0;
  v_new_revision integer;
  v_delta_rec record;
  v_stock numeric;
  v_has_inventory boolean;
  v_stock_deltas jsonb := '[]'::jsonb;
  v_item jsonb;
  v_raw_prod text;
  v_clean_prod text;
  v_raw_parent text;
  v_product_id uuid;
  v_parent_id uuid;
  v_item_qty numeric;
  v_pack_qty numeric;
  v_unit_price numeric;
  v_line_total numeric;
  v_unit_mode text;
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
BEGIN
  IF p_sale_id IS NULL THEN
    RAISE EXCEPTION 'sale_id is required';
  END IF;
  IF v_reason = '' THEN
    RAISE EXCEPTION 'edit reason is required for audit compliance';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'amended ticket must have at least one item (use void to cancel entire ticket)';
  END IF;

  IF v_caller_role = 'anon' OR v_caller_role = '' THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  IF v_caller_role <> 'service_role' THEN
    v_caller_org := public.get_my_org_id();
    v_actor_user_id := public.get_my_user_id();
    IF auth.uid() IS NULL OR v_caller_org IS NULL THEN
      RAISE EXCEPTION 'organization context is required';
    END IF;
    IF NOT public.is_org_admin_or_manager() THEN
      RAISE EXCEPTION 'permission denied: solo Administración y Gerencia pueden modificar tickets impresos';
    END IF;
  END IF;

  -- Bloquear cabecera de venta
  SELECT * INTO v_sale
  FROM public.retail_sales
  WHERE id = p_sale_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'sale not found';
  END IF;

  IF v_caller_role <> 'service_role' AND v_sale.organization_id IS DISTINCT FROM v_caller_org THEN
    RAISE EXCEPTION 'cross-tenant ticket amendment denied';
  END IF;

  IF v_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'cannot amend a cancelled ticket';
  END IF;

  -- Snapshot ANTES para auditoría
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_id', product_id,
    'parent_product_id', parent_product_id,
    'product_name', product_name,
    'quantity', quantity,
    'pack_quantity', COALESCE(pack_quantity, 1),
    'unit_mode', COALESCE(unit_mode, 'piece'),
    'unit_price', unit_price,
    'total_price', total_price
  )), '[]'::jsonb)
  INTO v_before_items
  FROM public.retail_sale_items
  WHERE sale_id = p_sale_id;

  -- Calcular subtotal desde las partidas nuevas y validar cantidades/precios
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_qty := COALESCE((v_item->>'quantity')::numeric, 0);
    v_pack_qty := COALESCE((v_item->>'packQuantity')::numeric, (v_item->>'pack_quantity')::numeric, 1);
    v_unit_price := COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'unit_price')::numeric, 0);
    IF v_item_qty <= 0 OR v_pack_qty <= 0 OR v_unit_price < 0 THEN
      RAISE EXCEPTION 'invalid item quantity, pack_quantity, or unit_price';
    END IF;
    v_line_total := COALESCE((v_item->>'totalPrice')::numeric, (v_item->>'total_price')::numeric, v_item_qty * v_unit_price);
    v_new_subtotal := v_new_subtotal + v_line_total;
  END LOOP;

  v_new_discounts := COALESCE((p_updates->>'discounts')::numeric, v_sale.discounts, 0);
  v_new_tax := COALESCE((p_updates->>'tax')::numeric, v_sale.tax, 0);
  v_new_total := GREATEST(0, ROUND((v_new_subtotal - v_new_discounts + v_new_tax)::numeric, 2));
  IF v_new_total <= 0 THEN
    RAISE EXCEPTION 'amended ticket total must be greater than 0 (use void to cancel)';
  END IF;

  v_new_payment_method := COALESCE(
    NULLIF(trim(COALESCE(p_updates->>'payment_method', p_updates->>'paymentMethod', '')), ''),
    v_sale.payment_method
  );
  v_new_notes := CASE
    WHEN p_updates ? 'notes' THEN p_updates->>'notes'
    ELSE v_sale.notes
  END;

  -- Calcular DELTA EXACTO de inventario por producto padre (ordenado por UUID para evitar deadlocks)
  FOR v_delta_rec IN
    WITH old_agg AS (
      SELECT
        COALESCE(parent_product_id, product_id) AS target_id,
        SUM(quantity * COALESCE(pack_quantity, 1)) AS old_pieces
      FROM public.retail_sale_items
      WHERE sale_id = p_sale_id
        AND COALESCE(parent_product_id, product_id) IS NOT NULL
      GROUP BY 1
    ),
    new_raw AS (
      SELECT
        regexp_replace(COALESCE(el->>'productId', el->>'product_id', el->>'id', ''), '-(pack|half)$', '', 'i') AS clean_prod,
        regexp_replace(COALESCE(el->>'parentId', el->>'parent_id', el->>'parent_product_id', ''), '-(pack|half)$', '', 'i') AS clean_parent,
        COALESCE((el->>'quantity')::numeric, 0) AS qty,
        COALESCE((el->>'packQuantity')::numeric, (el->>'pack_quantity')::numeric, 1) AS pqty
      FROM jsonb_array_elements(p_items) el
    ),
    new_agg AS (
      SELECT
        CASE
          WHEN clean_parent ~* v_uuid_pattern THEN clean_parent::uuid
          WHEN clean_prod ~* v_uuid_pattern THEN clean_prod::uuid
          ELSE NULL
        END AS target_id,
        SUM(qty * pqty) AS new_pieces
      FROM new_raw
      WHERE (clean_parent ~* v_uuid_pattern OR clean_prod ~* v_uuid_pattern)
      GROUP BY 1
    )
    SELECT
      COALESCE(o.target_id, n.target_id) AS target_id,
      COALESCE(o.old_pieces, 0) AS old_pieces,
      COALESCE(n.new_pieces, 0) AS new_pieces,
      (COALESCE(n.new_pieces, 0) - COALESCE(o.old_pieces, 0)) AS delta_pieces
    FROM old_agg o
    FULL OUTER JOIN new_agg n ON o.target_id = n.target_id
    WHERE (COALESCE(n.new_pieces, 0) - COALESCE(o.old_pieces, 0)) <> 0
    ORDER BY COALESCE(o.target_id, n.target_id)
  LOOP
    SELECT current_stock, has_inventory INTO v_stock, v_has_inventory
    FROM public.retail_products
    WHERE id = v_delta_rec.target_id
      AND organization_id = v_sale.organization_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'product % not found in organization', v_delta_rec.target_id;
    END IF;

    IF COALESCE(v_has_inventory, true) THEN
      IF v_delta_rec.delta_pieces > 0 THEN
        -- Se están vendiendo MÁS piezas que en el ticket original: validar y descontar delta
        IF COALESCE(v_stock, 0) < v_delta_rec.delta_pieces THEN
          RAISE EXCEPTION 'stock insuficiente para producto % (disponible: %, adicional requerido: %)',
            v_delta_rec.target_id, COALESCE(v_stock, 0), v_delta_rec.delta_pieces;
        END IF;
        UPDATE public.retail_products
        SET current_stock = current_stock - v_delta_rec.delta_pieces, updated_at = now()
        WHERE id = v_delta_rec.target_id AND organization_id = v_sale.organization_id;

        UPDATE public.products
        SET current_stock = GREATEST(0, current_stock - v_delta_rec.delta_pieces), updated_at = now()
        WHERE id = v_delta_rec.target_id AND organization_id = v_sale.organization_id;
      ELSE
        -- Se están vendiendo MENOS piezas (o se eliminó artículo): devolver ABS(delta) al inventario
        UPDATE public.retail_products
        SET current_stock = current_stock + ABS(v_delta_rec.delta_pieces), updated_at = now()
        WHERE id = v_delta_rec.target_id AND organization_id = v_sale.organization_id;

        UPDATE public.products
        SET current_stock = current_stock + ABS(v_delta_rec.delta_pieces), updated_at = now()
        WHERE id = v_delta_rec.target_id AND organization_id = v_sale.organization_id;
      END IF;
    END IF;

    v_stock_deltas := v_stock_deltas || jsonb_build_object(
      'product_id', v_delta_rec.target_id,
      'old_pieces', v_delta_rec.old_pieces,
      'new_pieces', v_delta_rec.new_pieces,
      'stock_change', -v_delta_rec.delta_pieces
    );
  END LOOP;

  -- Reemplazar partidas del ticket
  DELETE FROM public.retail_sale_items WHERE sale_id = p_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_qty := COALESCE((v_item->>'quantity')::numeric, 1);
    v_pack_qty := COALESCE((v_item->>'packQuantity')::numeric, (v_item->>'pack_quantity')::numeric, 1);
    v_unit_price := COALESCE((v_item->>'unitPrice')::numeric, (v_item->>'unit_price')::numeric, 0);
    v_line_total := COALESCE((v_item->>'totalPrice')::numeric, (v_item->>'total_price')::numeric, v_item_qty * v_unit_price);

    v_raw_prod := COALESCE(v_item->>'productId', v_item->>'product_id', v_item->>'id', '');
    v_clean_prod := regexp_replace(v_raw_prod, '-(pack|half)$', '', 'i');
    v_product_id := CASE WHEN v_clean_prod ~* v_uuid_pattern THEN v_clean_prod::uuid ELSE NULL END;

    v_raw_parent := regexp_replace(COALESCE(v_item->>'parentId', v_item->>'parent_id', v_item->>'parent_product_id', ''), '-(pack|half)$', '', 'i');
    v_parent_id := CASE WHEN v_raw_parent ~* v_uuid_pattern THEN v_raw_parent::uuid ELSE NULL END;

    v_unit_mode := lower(COALESCE(
      NULLIF(trim(COALESCE(v_item->>'unitMode', v_item->>'unit_mode', '')), ''),
      'piece'
    ));

    INSERT INTO public.retail_sale_items (
      sale_id, product_id, parent_product_id, product_name,
      quantity, pack_quantity, unit_mode, unit_price, total_price
    ) VALUES (
      p_sale_id,
      v_product_id,
      v_parent_id,
      COALESCE(v_item->>'productName', v_item->>'product_name', v_item->>'name', 'Artículo manual'),
      v_item_qty,
      v_pack_qty,
      v_unit_mode,
      v_unit_price,
      v_line_total
    );
  END LOOP;

  -- Actualizar cabecera de la venta
  v_new_revision := COALESCE(v_sale.revision, 1) + 1;

  UPDATE public.retail_sales
  SET subtotal = v_new_subtotal,
      discounts = v_new_discounts,
      tax = v_new_tax,
      total = v_new_total,
      paid_amount = v_new_total,
      payment_method = v_new_payment_method,
      notes = v_new_notes,
      revision = v_new_revision,
      edited_by = COALESCE(v_actor_user_id, v_sale.sale_by),
      edit_reason = v_reason,
      updated_at = now()
  WHERE id = p_sale_id;

  -- Sincronizar tabla de pagos
  DELETE FROM public.retail_sale_payments WHERE sale_id = p_sale_id;
  INSERT INTO public.retail_sale_payments (
    sale_id, organization_id, payment_method, amount, reference_id, created_at
  ) VALUES (
    p_sale_id, v_sale.organization_id, v_new_payment_method, v_new_total,
    p_updates->>'reference_id', now()
  );

  -- Ajustar total acumulado del cliente por delta de total
  IF v_sale.client_id IS NOT NULL AND (v_new_total - v_sale.total) <> 0 THEN
    UPDATE public.clients
    SET total_spent = GREATEST(0, COALESCE(total_spent, 0) + (v_new_total - v_sale.total)),
        updated_at = now()
    WHERE id = v_sale.client_id AND organization_id = v_sale.organization_id;
  END IF;

  -- Snapshot DESPUÉS
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_id', product_id,
    'parent_product_id', parent_product_id,
    'product_name', product_name,
    'quantity', quantity,
    'pack_quantity', pack_quantity,
    'unit_mode', unit_mode,
    'unit_price', unit_price,
    'total_price', total_price
  )), '[]'::jsonb)
  INTO v_after_items
  FROM public.retail_sale_items
  WHERE sale_id = p_sale_id;

  -- Auditoría inmutable ANTES/DESPUÉS
  INSERT INTO public.audit_logs (
    organization_id, action, entity_type, entity_id, user_id, details, changes, created_at
  ) VALUES (
    v_sale.organization_id,
    'AMEND_RETAIL_SALE',
    'retail_sales',
    p_sale_id,
    COALESCE(v_actor_user_id, v_sale.sale_by),
    format('Ticket corregido (Rev. %s) | Total: $%s → $%s | Motivo: %s',
      v_new_revision, v_sale.total, v_new_total, v_reason),
    jsonb_build_object(
      'revision', v_new_revision,
      'reason', v_reason,
      'before', jsonb_build_object(
        'total', v_sale.total,
        'subtotal', v_sale.subtotal,
        'discounts', v_sale.discounts,
        'payment_method', v_sale.payment_method,
        'notes', v_sale.notes,
        'items', v_before_items
      ),
      'after', jsonb_build_object(
        'total', v_new_total,
        'subtotal', v_new_subtotal,
        'discounts', v_new_discounts,
        'payment_method', v_new_payment_method,
        'notes', v_new_notes,
        'items', v_after_items
      ),
      'stock_deltas', v_stock_deltas
    ),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'sale_id', p_sale_id,
    'revision', v_new_revision,
    'previous_total', v_sale.total,
    'total', v_new_total,
    'stock_deltas', v_stock_deltas
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amend_retail_sale_transaction(uuid, jsonb, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.amend_retail_sale_transaction(uuid, jsonb, jsonb, text) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. NUEVO RPC ATÓMICO: void_retail_sale_transaction (SOLO ADMIN Y GERENCIA)
--    Anula un ticket completo, reintegra 100% de las piezas exactas al inventario,
--    revierte el pago y deja auditoría inmutable.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.void_retail_sale_transaction(
  p_sale_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role text := COALESCE(auth.role(), '');
  v_caller_org uuid;
  v_actor_user_id uuid;
  v_sale public.retail_sales%ROWTYPE;
  v_before_items jsonb;
  v_reason text := trim(COALESCE(p_reason, ''));
  v_restore_rec record;
  v_restored jsonb := '[]'::jsonb;
BEGIN
  IF p_sale_id IS NULL THEN
    RAISE EXCEPTION 'sale_id is required';
  END IF;
  IF v_reason = '' THEN
    RAISE EXCEPTION 'void reason is required for audit compliance';
  END IF;

  IF v_caller_role = 'anon' OR v_caller_role = '' THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  IF v_caller_role <> 'service_role' THEN
    v_caller_org := public.get_my_org_id();
    v_actor_user_id := public.get_my_user_id();
    IF auth.uid() IS NULL OR v_caller_org IS NULL THEN
      RAISE EXCEPTION 'organization context is required';
    END IF;
    IF NOT public.is_org_admin_or_manager() THEN
      RAISE EXCEPTION 'permission denied: solo Administración y Gerencia pueden anular tickets';
    END IF;
  END IF;

  SELECT * INTO v_sale
  FROM public.retail_sales
  WHERE id = p_sale_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'sale not found';
  END IF;

  IF v_caller_role <> 'service_role' AND v_sale.organization_id IS DISTINCT FROM v_caller_org THEN
    RAISE EXCEPTION 'cross-tenant ticket void denied';
  END IF;

  IF v_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'ticket is already cancelled';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_id', product_id,
    'parent_product_id', parent_product_id,
    'product_name', product_name,
    'quantity', quantity,
    'pack_quantity', COALESCE(pack_quantity, 1),
    'unit_mode', COALESCE(unit_mode, 'piece'),
    'unit_price', unit_price,
    'total_price', total_price
  )), '[]'::jsonb)
  INTO v_before_items
  FROM public.retail_sale_items
  WHERE sale_id = p_sale_id;

  -- Reintegrar 100% de piezas exactas al inventario (ordenado por UUID para evitar deadlocks)
  FOR v_restore_rec IN
    SELECT
      COALESCE(parent_product_id, product_id) AS target_id,
      SUM(quantity * COALESCE(pack_quantity, 1)) AS pieces_to_restore
    FROM public.retail_sale_items
    WHERE sale_id = p_sale_id
      AND COALESCE(parent_product_id, product_id) IS NOT NULL
    GROUP BY 1
    ORDER BY 1
  LOOP
    PERFORM 1 FROM public.retail_products
    WHERE id = v_restore_rec.target_id
      AND organization_id = v_sale.organization_id
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.retail_products
      SET current_stock = current_stock + v_restore_rec.pieces_to_restore,
          updated_at = now()
      WHERE id = v_restore_rec.target_id
        AND organization_id = v_sale.organization_id
        AND COALESCE(has_inventory, true) = true;

      UPDATE public.products
      SET current_stock = current_stock + v_restore_rec.pieces_to_restore,
          updated_at = now()
      WHERE id = v_restore_rec.target_id
        AND organization_id = v_sale.organization_id
        AND COALESCE(has_inventory, true) = true;

      v_restored := v_restored || jsonb_build_object(
        'product_id', v_restore_rec.target_id,
        'pieces_restored', v_restore_rec.pieces_to_restore
      );
    END IF;
  END LOOP;

  -- Marcar venta como cancelada y limpiar pagos
  UPDATE public.retail_sales
  SET status = 'cancelled',
      paid_amount = 0,
      cancelled_at = now(),
      cancelled_by = COALESCE(v_actor_user_id, v_sale.sale_by),
      cancel_reason = v_reason,
      updated_at = now()
  WHERE id = p_sale_id;

  DELETE FROM public.retail_sale_payments WHERE sale_id = p_sale_id;

  -- Revertir acumulado del cliente
  IF v_sale.client_id IS NOT NULL AND COALESCE(v_sale.total, 0) > 0 THEN
    UPDATE public.clients
    SET total_spent = GREATEST(0, COALESCE(total_spent, 0) - v_sale.total),
        updated_at = now()
    WHERE id = v_sale.client_id AND organization_id = v_sale.organization_id;
  END IF;

  INSERT INTO public.audit_logs (
    organization_id, action, entity_type, entity_id, user_id, details, changes, created_at
  ) VALUES (
    v_sale.organization_id,
    'VOID_RETAIL_SALE',
    'retail_sales',
    p_sale_id,
    COALESCE(v_actor_user_id, v_sale.sale_by),
    format('Ticket anulado | Total revertido: $%s | Motivo: %s', v_sale.total, v_reason),
    jsonb_build_object(
      'reason', v_reason,
      'before', jsonb_build_object(
        'total', v_sale.total,
        'payment_method', v_sale.payment_method,
        'notes', v_sale.notes,
        'items', v_before_items
      ),
      'restored_stock', v_restored
    ),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'sale_id', p_sale_id,
    'status', 'cancelled',
    'restored_stock', v_restored
  );
END;
$$;

REVOKE ALL ON FUNCTION public.void_retail_sale_transaction(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.void_retail_sale_transaction(uuid, text) TO authenticated, service_role;
