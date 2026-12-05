-- ==============================================================================
-- MIGRACIÓN: INSUMOS Y RECETAS PARA F&B / DARK KITCHEN (COMBOS + CAFÉ)
-- Fecha: 2026-12-05
-- Propósito:
--   1. Tablas public.ingredients y public.recipe_items con RLS SOC2 multi-tenant.
--   2. Trigger atómico en retail_sale_items para descontar insumos según receta
--      al registrar una venta (costo cero para tenants retail sin recetas).
--   3. Seed inicial de insumos y recetas base para Combos + Café.
-- ==============================================================================

-- 1. Tabla de Insumos (Materia Prima)
CREATE TABLE IF NOT EXISTS public.ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  unit text NOT NULL DEFAULT 'pz', -- 'pz', 'g', 'ml', 'kg', 'l'
  current_stock numeric NOT NULL DEFAULT 0,
  minimum_stock numeric NOT NULL DEFAULT 0,
  unit_cost numeric NOT NULL DEFAULT 0,
  supplier text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ingredients_org ON public.ingredients(organization_id);

-- 2. Tabla de Recetas (Relación Producto/Combo <-> Insumo)
CREATE TABLE IF NOT EXISTS public.recipe_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.retail_products(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  quantity numeric NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_recipe_items_org ON public.recipe_items(organization_id);
CREATE INDEX IF NOT EXISTS idx_recipe_items_product ON public.recipe_items(product_id);
CREATE INDEX IF NOT EXISTS idx_recipe_items_ingredient ON public.recipe_items(ingredient_id);

-- 3. Hardening RLS SOC2 Multi-Tenant
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ingredients, public.recipe_items FROM anon;

DROP POLICY IF EXISTS ingredients_org_select ON public.ingredients;
DROP POLICY IF EXISTS ingredients_org_write ON public.ingredients;
CREATE POLICY ingredients_org_select ON public.ingredients
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());
CREATE POLICY ingredients_org_write ON public.ingredients
  FOR ALL TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
  WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

DROP POLICY IF EXISTS recipe_items_org_select ON public.recipe_items;
DROP POLICY IF EXISTS recipe_items_org_write ON public.recipe_items;
CREATE POLICY recipe_items_org_select ON public.recipe_items
  FOR SELECT TO authenticated
  USING (organization_id = public.get_my_org_id());
CREATE POLICY recipe_items_org_write ON public.recipe_items
  FOR ALL TO authenticated
  USING (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager())
  WITH CHECK (organization_id = public.get_my_org_id() AND public.is_org_admin_or_manager());

-- 4. Descuento automático de insumos por receta al insertar partida de venta
CREATE OR REPLACE FUNCTION public.trg_deduct_recipe_ingredients()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_product uuid := COALESCE(NEW.parent_product_id, NEW.product_id);
  v_units_sold numeric := COALESCE(NEW.quantity, 1) * COALESCE(NEW.pack_quantity, 1);
BEGIN
  IF v_target_product IS NULL OR v_units_sold <= 0 THEN
    RETURN NEW;
  END IF;

  UPDATE public.ingredients ing
  SET current_stock = GREATEST(0, ing.current_stock - (ri.quantity * v_units_sold)),
      updated_at = now()
  FROM public.recipe_items ri
  WHERE ri.product_id = v_target_product
    AND ri.ingredient_id = ing.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS after_retail_sale_item_deduct_ingredients ON public.retail_sale_items;
CREATE TRIGGER after_retail_sale_item_deduct_ingredients
  AFTER INSERT ON public.retail_sale_items
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_deduct_recipe_ingredients();

-- 5. Seed idempotente de Insumos y Recetas base para Combos + Café
DO $$
DECLARE
  v_org_id uuid := 'c0b05caf-e000-4a11-9000-202612050001';
  v_ing jsonb := '[
    {"name": "Refresco Zero 355ml", "unit": "pz", "stock": 60, "min": 15, "cost": 11.5},
    {"name": "Base Pizza Personal", "unit": "pz", "stock": 30, "min": 8, "cost": 16},
    {"name": "Queso Mozzarella", "unit": "g", "stock": 2000, "min": 400, "cost": 0.18},
    {"name": "Pepperoni", "unit": "g", "stock": 1000, "min": 200, "cost": 0.28},
    {"name": "Pan Baguette", "unit": "pz", "stock": 25, "min": 6, "cost": 12},
    {"name": "Croissant Base", "unit": "pz", "stock": 25, "min": 6, "cost": 14},
    {"name": "Bolillo / Pan Mollete", "unit": "pz", "stock": 30, "min": 8, "cost": 6},
    {"name": "Jamón de Pavo", "unit": "g", "stock": 2000, "min": 400, "cost": 0.16},
    {"name": "Queso Cheddar Rebanada", "unit": "pz", "stock": 60, "min": 15, "cost": 4.5},
    {"name": "Frijol con Chorizo", "unit": "g", "stock": 2500, "min": 500, "cost": 0.08},
    {"name": "Sopa Instantánea Maruchan", "unit": "pz", "stock": 40, "min": 10, "cost": 16},
    {"name": "Galleta Salada Paquete", "unit": "pz", "stock": 50, "min": 12, "cost": 3.5},
    {"name": "Café Americano en Grano", "unit": "g", "stock": 1500, "min": 300, "cost": 0.35},
    {"name": "Vaso Térmico 12oz + Tapa", "unit": "pz", "stock": 100, "min": 25, "cost": 3.0},
    {"name": "Pan Dulce del Día", "unit": "pz", "stock": 30, "min": 8, "cost": 10}
  ]'::jsonb;
  v_row jsonb;
  v_rec record;
  v_prod_id uuid;
  v_ing_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = v_org_id) THEN
    RETURN;
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(v_ing)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.ingredients
      WHERE organization_id = v_org_id AND lower(name) = lower(v_row->>'name')
    ) THEN
      INSERT INTO public.ingredients (organization_id, name, unit, current_stock, minimum_stock, unit_cost)
      VALUES (
        v_org_id,
        v_row->>'name',
        v_row->>'unit',
        (v_row->>'stock')::numeric,
        (v_row->>'min')::numeric,
        (v_row->>'cost')::numeric
      );
    END IF;
  END LOOP;

  -- Vincular recetas base de los 6 combos
  FOR v_rec IN
    SELECT * FROM (VALUES
      ('COMBO-1', 'Base Pizza Personal', 1::numeric),
      ('COMBO-1', 'Queso Mozzarella', 80::numeric),
      ('COMBO-1', 'Pepperoni', 35::numeric),
      ('COMBO-1', 'Refresco Zero 355ml', 1::numeric),
      ('COMBO-2', 'Pan Baguette', 1::numeric),
      ('COMBO-2', 'Jamón de Pavo', 70::numeric),
      ('COMBO-2', 'Queso Cheddar Rebanada', 2::numeric),
      ('COMBO-2', 'Refresco Zero 355ml', 1::numeric),
      ('COMBO-3', 'Croissant Base', 1::numeric),
      ('COMBO-3', 'Jamón de Pavo', 60::numeric),
      ('COMBO-3', 'Queso Cheddar Rebanada', 2::numeric),
      ('COMBO-3', 'Refresco Zero 355ml', 1::numeric),
      ('COMBO-4', 'Bolillo / Pan Mollete', 1::numeric),
      ('COMBO-4', 'Frijol con Chorizo', 120::numeric),
      ('COMBO-4', 'Queso Mozzarella', 50::numeric),
      ('COMBO-4', 'Refresco Zero 355ml', 1::numeric),
      ('COMBO-5', 'Sopa Instantánea Maruchan', 1::numeric),
      ('COMBO-5', 'Galleta Salada Paquete', 1::numeric),
      ('COMBO-5', 'Refresco Zero 355ml', 1::numeric),
      ('COMBO-7', 'Café Americano en Grano', 18::numeric),
      ('COMBO-7', 'Vaso Térmico 12oz + Tapa', 1::numeric),
      ('COMBO-7', 'Pan Dulce del Día', 1::numeric)
    ) AS t(sku, ing_name, qty)
  LOOP
    SELECT id INTO v_prod_id FROM public.retail_products
    WHERE organization_id = v_org_id AND sku = v_rec.sku LIMIT 1;

    SELECT id INTO v_ing_id FROM public.ingredients
    WHERE organization_id = v_org_id AND lower(name) = lower(v_rec.ing_name) LIMIT 1;

    IF v_prod_id IS NOT NULL AND v_ing_id IS NOT NULL THEN
      INSERT INTO public.recipe_items (organization_id, product_id, ingredient_id, quantity)
      VALUES (v_org_id, v_prod_id, v_ing_id, v_rec.qty)
      ON CONFLICT (product_id, ingredient_id) DO NOTHING;
    END IF;
  END LOOP;
END $$;
