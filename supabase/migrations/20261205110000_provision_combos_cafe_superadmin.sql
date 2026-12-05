-- ==============================================================================
-- MIGRACIÓN: PROVISIONAR PERFIL SUPERADMIN PARA COMBOS + CAFÉ
-- Email: manuel.gonzalez250725@gmail.com
-- Org: Combos + Café (c0b05caf-e000-4a11-9000-202612050001)
-- Nota: Compatible con Google OAuth (handle_auth_callback_sync enlaza por email).
--       Para login inicial con contraseña en Auth, ejecutar el bloque SQL de
--       provisión de auth.users en el SQL Editor (sin guardar contraseñas en Git).
-- ==============================================================================

DO $$
DECLARE
  v_org_id uuid := 'c0b05caf-e000-4a11-9000-202612050001';
  v_email text := 'manuel.gonzalez250725@gmail.com';
  v_existing_id uuid;
  v_auth_uid uuid;
BEGIN
  -- Buscar si ya existe en auth.users (por si ya entró con Google OAuth antes)
  SELECT id INTO v_auth_uid
  FROM auth.users
  WHERE lower(email) = lower(v_email)
  LIMIT 1;

  SELECT id INTO v_existing_id
  FROM public.users
  WHERE lower(email) = lower(v_email)
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.users
    SET role = 'superadmin',
        organization_id = v_org_id,
        auth_uid = COALESCE(v_auth_uid, auth_uid),
        active = true,
        is_primary_admin = true,
        is_primary_user = true,
        updated_at = now()
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.users (
      id,
      auth_uid,
      email,
      name,
      role,
      organization_id,
      active,
      is_primary_admin,
      is_primary_user
    ) VALUES (
      COALESCE(v_auth_uid, gen_random_uuid()),
      v_auth_uid,
      v_email,
      'Manuel González',
      'superadmin',
      v_org_id,
      true,
      true,
      true
    );
  END IF;
END $$;
