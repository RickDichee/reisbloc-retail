-- ==============================================================================
-- MIGRACIÓN: ASIGNAR PLAN ENTERPRISE A COMBOS + CAFÉ
-- Org: Combos + Café (c0b05caf-e000-4a11-9000-202612050001)
-- ==============================================================================

UPDATE public.organizations
SET plan = 'enterprise',
    status = 'active',
    active = true
WHERE id = 'c0b05caf-e000-4a11-9000-202612050001'::uuid;
