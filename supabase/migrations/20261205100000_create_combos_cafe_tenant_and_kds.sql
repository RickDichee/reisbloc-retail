-- ==============================================================================
-- MIGRACIÓN: ALTA DEL TENANT "COMBOS + CAFÉ" + COLUMNAS KDS/AGENTE EN ORDERS
-- Fecha: 2026-12-05
-- ==============================================================================

-- 1. Asegurar columnas de canal y entrega en orders para KDS y Agente IA
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS channel text DEFAULT 'pos',
  ADD COLUMN IF NOT EXISTS delivery_mode text DEFAULT 'counter',
  ADD COLUMN IF NOT EXISTS delivery_address text;

-- 2. Crear organización "Combos + Café" (idempotente)
INSERT INTO public.organizations (
  id,
  name,
  slug,
  active
)
VALUES (
  'c0b05caf-e000-4a11-9000-202612050001',
  'Combos + Café',
  'combos-cafe',
  true
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slug = EXCLUDED.slug,
  active = true;

-- 3. Seed idempotente del menú oficial (6 Combos + 12 Extras y Adicionales)
DO $$
DECLARE
  v_org_id uuid := 'c0b05caf-e000-4a11-9000-202612050001';
  v_items jsonb := '[
    {
      "sku": "COMBO-1",
      "name": "1. COMBO PIZZA",
      "price": 85,
      "category": "Combos",
      "description": "Mozzarella y Pepperoni. Incluye Refresco Zero de 355ml.",
      "image": "/images/combos-cafe/combo-1-pizza.jpeg"
    },
    {
      "sku": "COMBO-2",
      "name": "2. COMBO BAGUETTE",
      "price": 85,
      "category": "Combos",
      "description": "Jamón de Pavo y Cheddar. Acompañado con Lechuga, Zanahoria, Jitomate y Pepino. Incluye Refresco Zero de 355ml.",
      "image": "/images/combos-cafe/combo-2-baguette.jpeg"
    },
    {
      "sku": "COMBO-3",
      "name": "3. COMBO CROISSANT",
      "price": 85,
      "category": "Combos",
      "description": "Jamón de Pavo y Cheddar. Acompañado con Lechuga, Zanahoria, Jitomate y Pepino. Incluye Refresco Zero de 355ml.",
      "image": "/images/combos-cafe/combo-3-croissant.jpeg"
    },
    {
      "sku": "COMBO-4",
      "name": "4. COMBO MOLLETES",
      "price": 85,
      "category": "Combos",
      "description": "Base de Frijol con Chorizo. Acompañado con Pico de Gallo y Queso. Incluye Refresco Zero de 355ml.",
      "image": "/images/combos-cafe/combo-4-molletes.jpeg"
    },
    {
      "sku": "COMBO-5",
      "name": "5. COMBO SOPA",
      "price": 55,
      "category": "Combos",
      "description": "Camarón o Pollo. Incluye Refresco Zero de 355ml y Galleta Salada.",
      "image": "/images/combos-cafe/combo-5-sopa.jpeg"
    },
    {
      "sku": "COMBO-7",
      "name": "7. COMBO CAFÉ",
      "price": 45,
      "category": "Combos",
      "description": "Café Americano de Grano. Incluye Pan Dulce.",
      "image": "/images/combos-cafe/combo-7-cafe.jpeg"
    },
    {
      "sku": "EXT-TE",
      "name": "Té",
      "price": 20,
      "category": "Bebidas",
      "description": "Bebida caliente",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-NESCAFE",
      "name": "Nescafé",
      "price": 25,
      "category": "Bebidas",
      "description": "Café soluble caliente",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-MOKA",
      "name": "Moka Capuchino",
      "price": 30,
      "category": "Bebidas",
      "description": "Capuchino moka caliente",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-AMER",
      "name": "Café Americano",
      "price": 35,
      "category": "Bebidas",
      "description": "Americano de grano",
      "image": "/images/combos-cafe/combo-7-cafe.jpeg"
    },
    {
      "sku": "EXT-OLLA",
      "name": "Café de Olla",
      "price": 35,
      "category": "Bebidas",
      "description": "Tradicional café de olla",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-JUGO",
      "name": "Jugo de Naranja Natural",
      "price": 45,
      "category": "Bebidas",
      "description": "Recién exprimido",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-REFRESCO",
      "name": "Refresco",
      "price": 28,
      "category": "Bebidas",
      "description": "355ml frío",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-AGUA",
      "name": "Agua Natural",
      "price": 20,
      "category": "Bebidas",
      "description": "Botella de agua natural",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-GALLETA",
      "name": "Galleta Choco Chips",
      "price": 15,
      "category": "Panadería y Antojos",
      "description": "Recién horneada",
      "image": "/images/combos-cafe/logo.jpeg"
    },
    {
      "sku": "EXT-PAN",
      "name": "Pan Dulce",
      "price": 25,
      "category": "Panadería y Antojos",
      "description": "Pieza de pan dulce del día",
      "image": "/images/combos-cafe/combo-7-cafe.jpeg"
    },
    {
      "sku": "EXT-CROISSANT",
      "name": "Croissant Individual",
      "price": 35,
      "category": "Panadería y Antojos",
      "description": "Croissant de jamón y queso",
      "image": "/images/combos-cafe/combo-3-croissant.jpeg"
    },
    {
      "sku": "EXT-MARUCHAN",
      "name": "Maruchan",
      "price": 35,
      "category": "Panadería y Antojos",
      "description": "Camarón o Pollo",
      "image": "/images/combos-cafe/combo-5-sopa.jpeg"
    }
  ]'::jsonb;
  v_item jsonb;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.retail_products
      WHERE organization_id = v_org_id
        AND sku = v_item->>'sku'
    ) THEN
      INSERT INTO public.retail_products (
        organization_id,
        sku,
        name,
        price,
        category,
        description,
        image,
        has_inventory,
        current_stock,
        minimum_stock,
        pack_quantity,
        active
      ) VALUES (
        v_org_id,
        v_item->>'sku',
        v_item->>'name',
        (v_item->>'price')::numeric,
        v_item->>'category',
        v_item->>'description',
        v_item->>'image',
        false,
        999,
        0,
        1,
        true
      );
    END IF;
  END LOOP;
END $$;
