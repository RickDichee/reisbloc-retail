-- ==============================================================================
-- MIGRACIÓN: PROVISIONAR ADMINS COMBOS + CAFÉ & SOPORTE OAUTH EN CALLBACK
-- Correos admin:
--   - karmenvela30@gmail.com
--   - fsantana.pimienta@gmail.com
-- Org: Combos + Café (c0b05caf-e000-4a11-9000-202612050001)
-- Compatible con login Email/Password y Google OAuth (handle_auth_callback_sync).
-- ==============================================================================

-- 1. Garantizar configuración de organización Combos + Café (plan pro + ticket 80mm)
INSERT INTO public.organizations (
  id, name, slug, logo_url, plan, status, active, settings
) VALUES (
  'c0b05caf-e000-4a11-9000-202612050001'::uuid,
  'Combos + Café',
  'combos-cafe',
  '/images/combos-cafe/logo.jpeg',
  'pro',
  'active',
  true,
  jsonb_build_object(
    'businessName', 'Combos + Café',
    'tagline', 'Buen Café + Combos Accesibles · Pizzas, Baguettes y Antojos',
    'ticketBusinessName', 'COMBOS + CAFÉ',
    'ticketAddress', 'PLAZA TEXTICUITZEO (FRENTE AL PASILLO 7) · LOCAL #26',
    'ticketPhone', '+52 1 445 195 1630',
    'ticketLogoUrl', '/images/combos-cafe/logo.jpeg',
    'ticketPrinterWidth', 80,
    'ticketShowLogo', true,
    'ticketFooterMsg', '¡Gracias por tu preferencia! · Buen Café + Combos Accesibles',
    'brand', 'comboscafe'
  )
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slug = EXCLUDED.slug,
  logo_url = EXCLUDED.logo_url,
  plan = 'pro',
  status = 'active',
  active = true,
  settings = COALESCE(public.organizations.settings, '{}'::jsonb) || EXCLUDED.settings;

-- 2. Provisionar/enlazar perfiles admin en public.users (idempotente)
DO $$
DECLARE
  v_org_id uuid := 'c0b05caf-e000-4a11-9000-202612050001';
  v_admin record;
  v_auth_uid uuid;
  v_existing_id uuid;
BEGIN
  FOR v_admin IN
    SELECT * FROM (VALUES
      ('karmenvela30@gmail.com', 'Karmen Vela'),
      ('fsantana.pimienta@gmail.com', 'F. Santana Pimienta')
    ) AS t(email, full_name)
  LOOP
    SELECT id INTO v_auth_uid
    FROM auth.users
    WHERE lower(email) = lower(v_admin.email)
    LIMIT 1;

    SELECT id INTO v_existing_id
    FROM public.users
    WHERE lower(email) = lower(v_admin.email)
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.users
      SET role = 'admin',
          organization_id = v_org_id,
          auth_uid = COALESCE(v_auth_uid, auth_uid),
          active = true,
          is_primary_admin = true,
          is_primary_user = true,
          updated_at = now()
      WHERE id = v_existing_id;
    ELSE
      INSERT INTO public.users (
        id, auth_uid, email, name, role, organization_id, active, is_primary_admin, is_primary_user
      ) VALUES (
        COALESCE(v_auth_uid, gen_random_uuid()),
        v_auth_uid,
        v_admin.email,
        v_admin.full_name,
        'admin',
        v_org_id,
        true,
        true,
        true
      );
    END IF;
  END LOOP;
END $$;

-- 3. Actualizar handle_auth_callback_sync para incluir Combos + Café
CREATE OR REPLACE FUNCTION public.handle_auth_callback_sync(
  p_auth_uid uuid,
  p_email text,
  p_name text DEFAULT NULL::text,
  p_hostname text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user record;
  v_org record;
  v_org_id uuid;
  v_is_modamiel boolean;
  v_is_sanjudas boolean;
  v_is_chunches boolean;
  v_is_comboscafe boolean;
  v_is_admin boolean;
  v_user_name text;
  v_role text;
  v_mm_org_id uuid := '1b498fa6-aca5-428c-9bdd-01e6fea30316'::uuid;
  v_jg_org_id uuid := '324fd41f-b8af-4aef-9ea6-2f954350775a'::uuid;
  v_lc_org_id uuid := 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'::uuid;
  v_cc_org_id uuid := 'c0b05caf-e000-4a11-9000-202612050001'::uuid;
  v_clean_email text;
  v_slug text;
BEGIN
  v_clean_email := lower(trim(COALESCE(p_email, '')));
  v_user_name := COALESCE(NULLIF(trim(p_name), ''), split_part(v_clean_email, '@', 1), 'Usuario');

  v_is_sanjudas := (
    v_clean_email = 'americahernandez9076@gmail.com' OR
    v_clean_email = 'sanjudastadeojuguetesynovedade@gmail.com' OR
    v_clean_email = 'ramendanielle@gmail.com' OR
    v_clean_email = 'evelin601h2@gmail.com' OR
    v_clean_email LIKE '%sanjudas%' OR
    v_clean_email LIKE '%judastadeo%' OR
    v_clean_email LIKE '%juguetes%' OR
    lower(p_hostname) LIKE '%sanjudas%' OR
    lower(p_hostname) LIKE '%juguetes%'
  );

  v_is_modamiel := (
    lower(p_hostname) LIKE '%modamiel%' OR
    v_clean_email LIKE '%lu.velazquez%' OR
    v_clean_email = 'rick.playacar@gmail.com' OR
    v_clean_email = 'airproject360@gmail.com'
  );

  v_is_chunches := (
    lower(p_hostname) LIKE '%chunches%' OR
    v_clean_email LIKE '%loschunchesdecons%' OR
    v_clean_email LIKE '%chunches%'
  );

  v_is_comboscafe := (
    lower(p_hostname) LIKE '%comboscafe%' OR
    lower(p_hostname) LIKE '%combos-cafe%' OR
    v_clean_email = 'karmenvela30@gmail.com' OR
    v_clean_email = 'fsantana.pimienta@gmail.com' OR
    v_clean_email = 'manuel.gonzalez250725@gmail.com' OR
    v_clean_email LIKE '%comboscafe%' OR
    v_clean_email LIKE '%combos-cafe%'
  );

  -- 1. Buscar si el usuario ya existe en public.users por auth_uid, id o email
  SELECT * INTO v_user
  FROM public.users u
  WHERE u.auth_uid = p_auth_uid
     OR u.id = p_auth_uid
     OR (v_clean_email <> '' AND lower(u.email) = v_clean_email)
  ORDER BY (CASE WHEN u.auth_uid = p_auth_uid THEN 1 WHEN u.id = p_auth_uid THEN 2 ELSE 3 END)
  LIMIT 1;

  -- 2. Si el usuario existe
  IF v_user.id IS NOT NULL THEN
    IF v_user.auth_uid IS DISTINCT FROM p_auth_uid THEN
      UPDATE public.users
      SET auth_uid = p_auth_uid,
          email = COALESCE(email, v_clean_email),
          updated_at = now()
      WHERE id = v_user.id;
    END IF;

    IF v_is_sanjudas AND (v_user.organization_id IS NULL OR v_user.organization_id IS DISTINCT FROM v_jg_org_id) THEN
      v_role := CASE WHEN (
        v_clean_email = 'sanjudastadeojuguetesynovedade@gmail.com' OR
        v_clean_email = 'americahernandez9076@gmail.com' OR
        v_clean_email = 'ramendanielle@gmail.com'
      ) THEN 'admin' ELSE COALESCE(v_user.role, 'cashier') END;

      UPDATE public.users
      SET organization_id = v_jg_org_id,
          role = v_role,
          active = true,
          updated_at = now()
      WHERE id = v_user.id;
      v_user.organization_id := v_jg_org_id;
      v_user.role := v_role;
    END IF;

    IF v_user.organization_id IS NULL AND v_is_modamiel THEN
      UPDATE public.users
      SET organization_id = v_mm_org_id,
          role = 'admin',
          updated_at = now()
      WHERE id = v_user.id;
      v_user.organization_id := v_mm_org_id;
      v_user.role := 'admin';
    END IF;

    IF v_user.organization_id IS NULL AND v_is_chunches THEN
      UPDATE public.users
      SET organization_id = v_lc_org_id,
          role = COALESCE(v_user.role, 'cashier'),
          updated_at = now()
      WHERE id = v_user.id;
      v_user.organization_id := v_lc_org_id;
    END IF;

    IF v_is_comboscafe AND (v_user.organization_id IS NULL OR v_user.organization_id IS DISTINCT FROM v_cc_org_id) THEN
      v_role := CASE WHEN (
        v_clean_email = 'karmenvela30@gmail.com' OR
        v_clean_email = 'fsantana.pimienta@gmail.com'
      ) THEN 'admin'
      WHEN v_clean_email = 'manuel.gonzalez250725@gmail.com' THEN 'superadmin'
      ELSE COALESCE(v_user.role, 'cashier') END;

      UPDATE public.users
      SET organization_id = v_cc_org_id,
          role = v_role,
          active = true,
          updated_at = now()
      WHERE id = v_user.id;
      v_user.organization_id := v_cc_org_id;
      v_user.role := v_role;
    END IF;

    SELECT id, name, slug, logo_url, settings, plan INTO v_org
    FROM public.organizations
    WHERE id = v_user.organization_id;

    RETURN jsonb_build_object(
      'success', true,
      'user', jsonb_build_object(
        'id', v_user.id,
        'auth_uid', p_auth_uid,
        'name', v_user.name,
        'username', v_user.name,
        'email', v_user.email,
        'role', v_user.role,
        'organization_id', v_user.organization_id,
        'organizationId', v_user.organization_id,
        'active', v_user.active
      ),
      'organization', row_to_json(v_org)
    );
  END IF;

  -- 3. Si NO existe usuario en public.users
  IF v_is_sanjudas THEN
    v_org_id := v_jg_org_id;
    v_role := CASE WHEN (
      v_clean_email = 'sanjudastadeojuguetesynovedade@gmail.com' OR
      v_clean_email = 'americahernandez9076@gmail.com' OR
      v_clean_email = 'ramendanielle@gmail.com'
    ) THEN 'admin' ELSE 'cashier' END;
    v_is_admin := (v_role = 'admin');

    INSERT INTO public.users (
      id, auth_uid, email, name, role, organization_id, active, is_primary_admin, is_primary_user
    ) VALUES (
      p_auth_uid, p_auth_uid, v_clean_email, v_user_name, v_role, v_org_id, true, v_is_admin, v_is_admin
    )
    ON CONFLICT (id) DO UPDATE
      SET auth_uid = p_auth_uid, email = v_clean_email, organization_id = v_org_id, active = true
    RETURNING * INTO v_user;

  ELSIF v_is_modamiel THEN
    v_org_id := v_mm_org_id;
    v_role := CASE WHEN (
      v_clean_email LIKE '%lu.velazquez%' OR
      v_clean_email = 'rick.playacar@gmail.com' OR
      v_clean_email = 'airproject360@gmail.com'
    ) THEN 'admin' ELSE 'cashier' END;
    v_is_admin := (v_role = 'admin');

    INSERT INTO public.users (
      id, auth_uid, email, name, role, organization_id, active, is_primary_admin, is_primary_user
    ) VALUES (
      p_auth_uid, p_auth_uid, v_clean_email, v_user_name, v_role, v_org_id, true, v_is_admin, v_is_admin
    )
    ON CONFLICT (id) DO UPDATE
      SET auth_uid = p_auth_uid, email = v_clean_email, active = true
    RETURNING * INTO v_user;

  ELSIF v_is_chunches THEN
    v_org_id := v_lc_org_id;
    v_role := CASE WHEN v_clean_email LIKE 'admin%' THEN 'admin' ELSE 'cashier' END;
    v_is_admin := (v_role = 'admin');

    INSERT INTO public.users (
      id, auth_uid, email, name, role, organization_id, active, is_primary_admin, is_primary_user
    ) VALUES (
      p_auth_uid, p_auth_uid, v_clean_email, v_user_name, v_role, v_org_id, true, v_is_admin, v_is_admin
    )
    ON CONFLICT (id) DO UPDATE
      SET auth_uid = p_auth_uid, email = v_clean_email, active = true
    RETURNING * INTO v_user;

  ELSIF v_is_comboscafe THEN
    v_org_id := v_cc_org_id;
    v_role := CASE WHEN (
      v_clean_email = 'karmenvela30@gmail.com' OR
      v_clean_email = 'fsantana.pimienta@gmail.com'
    ) THEN 'admin'
    WHEN v_clean_email = 'manuel.gonzalez250725@gmail.com' THEN 'superadmin'
    ELSE 'cashier' END;
    v_is_admin := (v_role IN ('admin', 'superadmin'));

    INSERT INTO public.users (
      id, auth_uid, email, name, role, organization_id, active, is_primary_admin, is_primary_user
    ) VALUES (
      p_auth_uid, p_auth_uid, v_clean_email, v_user_name, v_role, v_org_id, true, v_is_admin, v_is_admin
    )
    ON CONFLICT (id) DO UPDATE
      SET auth_uid = p_auth_uid, email = v_clean_email, organization_id = v_org_id, role = v_role, active = true
    RETURNING * INTO v_user;

  ELSE
    -- Nuevo tenant SaaS: Crear organización y usuario admin
    v_slug := regexp_replace(lower(v_user_name), '[^a-z0-9]+', '-', 'g');
    v_slug := trim(both '-' from v_slug);
    IF v_slug = '' THEN v_slug := 'tienda'; END IF;
    v_slug := v_slug || '-' || substr(md5(random()::text), 1, 6);

    INSERT INTO public.organizations (name, slug, plan, active)
    VALUES ('Negocio de ' || v_user_name, v_slug, 'free', true)
    RETURNING id, name, slug, logo_url, settings, plan INTO v_org;

    INSERT INTO public.users (
      id, auth_uid, email, name, role, organization_id, active, is_primary_admin, is_primary_user
    ) VALUES (
      p_auth_uid, p_auth_uid, v_clean_email, v_user_name, 'admin', v_org.id, true, true, true
    )
    ON CONFLICT (id) DO UPDATE
      SET auth_uid = p_auth_uid, organization_id = v_org.id, role = 'admin', active = true
    RETURNING * INTO v_user;

    RETURN jsonb_build_object(
      'success', true,
      'user', jsonb_build_object(
        'id', v_user.id,
        'auth_uid', p_auth_uid,
        'name', v_user.name,
        'username', v_user.name,
        'email', v_user.email,
        'role', v_user.role,
        'organization_id', v_user.organization_id,
        'organizationId', v_user.organization_id,
        'active', v_user.active
      ),
      'organization', row_to_json(v_org)
    );
  END IF;

  SELECT id, name, slug, logo_url, settings, plan INTO v_org
  FROM public.organizations
  WHERE id = v_org_id;

  RETURN jsonb_build_object(
    'success', true,
    'user', jsonb_build_object(
      'id', v_user.id,
      'auth_uid', p_auth_uid,
      'name', v_user.name,
      'username', v_user.name,
      'email', v_user.email,
      'role', v_user.role,
      'organization_id', v_user.organization_id,
      'organizationId', v_user.organization_id,
      'active', v_user.active
    ),
    'organization', row_to_json(v_org)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.handle_auth_callback_sync(uuid, text, text, text) TO anon, authenticated, service_role;
