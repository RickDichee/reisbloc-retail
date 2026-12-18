# REISBLOC-STATUS.md — Estado Operativo del Sistema

**Versión:** 4.3.0  
**Fecha de actualización:** 5 de Diciembre de 2026  
**Ambiente Activo en Desarrollo:** Supabase DEV (`jnyyaclrelqcqzjummwe`)  
**Ambiente de Producción Protegido:** Supabase PROD (`nmovxyaibnixvxtepbod`)

---

## 🚨 RECORDATORIO DE PRIORIDAD MÁXIMA: HARDENING DE SEGURIDAD (SOC 2, ISO 27001, ISO 27701)

> 📅 **PROGRAMADO PARA:** Miércoles 4 o Jueves 5 de Noviembre de 2026 (por la tarde).  
> 🎯 **OBJETIVO:** Iniciar formalmente el proceso de hardening en rama dedicada `feat/security-hardening-soc2-iso` cubriendo:
> 1. **Fase 1 (App & Frontend Hygiene):** Sanitización de logs en producción, protección de estado en `localStorage` / IndexedDB, bloqueo de terminal POS por PIN por inactividad.
> 2. **Fase 2 (Protección de PII / ISO 27701):** Enmascaramiento de datos personales en `/clients` y `/pos`, flujo de derecho al olvido / anonimización contable.
> 3. **Fase 3 (Integridad de Procesamiento / SOC 2):** Trazabilidad inmutable en `auditService.ts` de arqueos, cancelaciones y descuentos.
> 4. **Fase 4 (Cabeceras de Red & CSP):** Endurecimiento de Content-Security-Policy y Permissions-Policy en `vercel.json`.
>
> ⚠️ **REGLA DE ORO:** Todas las validaciones y pruebas se ejecutan exclusivamente en Supabase DEV (`jnyyaclrelqcqzjummwe`). PROD (`nmovxyaibnixvxtepbod`) permanece intocado.

---

## 📌 RECORDATORIOS PROGRAMADOS `[IMPORTANTE]`

### 1. `[IMPORTANTE]` Viernes 18 de Diciembre de 2026 (Madrugada) — Nuevo Security Hardening
> 🌙 **VENTANA DE BAJO TRÁFICO:** Crear rama limpia desde `main` (`feat/security-hardening-soc2-iso`) para ejecutar el hardening sin afectar usuarios activos en producción:
> - Validar primero en **Supabase DEV** (`jnyyaclrelqcqzjummwe`) y luego en **Staging** antes de abrir PR a `main`.
> - Nota: la rama anterior `feat/security-hardening-deps` fue eliminada el 14 Dic 2026 (quedó respaldo local en `git stash` como `backup-pre-friday-hardening-dec14` por si se necesita consultar algo).

### 2. `[IMPORTANTE]` Miércoles 16 de Diciembre de 2026 — Deuda Técnica `@solana/web3.js` v3 (PR #20) y Catálogo/Inventario Moda Miel
> 🗓️ **REGLA ACTIVA PARA AGENTES:** A partir del **miércoles 16 de diciembre de 2026**, recordar al propietario atender estas dos deudas técnicas **paso a paso** (siempre probando primero en **DEV** `jnyyaclrelqcqzjummwe` → **Staging** → PR a `main`):
> 1. **Solana v3 (`@solana/web3.js` PR #20):** Si `package.json` sigue en `^1.x`, crear rama `feat/solana-v3`, migrar `src/services/cryptoPaymentService.ts` (`Connection`, `PublicKey`, `getSignaturesForAddress`) a v3 / `@solana/kit` (`createSolanaRpc`, `address`, `.send()`), y validar con Node `>=22` (`npm run build`, `npm run lint`).
> 2. **Productos activos en `modamielmx.reisbloc.com` (`retail_products` / RPC `SECURITY DEFINER`):** Revisar con extremo cuidado en **DEV** por qué `anon` / usuarios de Moda Miel no ven productos tras el `REVOKE ALL ... FROM anon` (`20261204120000`), verificar `auth_uid` en `public.users` y diseñar sin regresiones el RPC seguro de solo lectura (sin exponer `unit_cost`).

---

## 🏢 Estatus de Tenants en Producción y Desarrollo

| Tenant | Dominio Oficial | Org ID | Estado | Branding / Tema | Features Activas |
|---|---|---|---|---|---|
| **Moda Miel MX** | `modamielmx.reisbloc.com` | `1b498fa6-aca5-428c-9bdd-01e6fea30316` | Activo / En Producción | `#D4386C` (Rose Berry) | Venta por paquete (`packLabel`), Tienda Web (`onlineStoreModule`), Catálogo Mayorista (`wholesaleModule`) |
| **Los Chunches de Cons** | `loschunchesdecons.com`<br>`www.loschunchesdecons.com` | `a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d` | Listo para Producción (DEV verificado) | `#C83E74` (Berry Rose) | Costo unitario privado (`unitCost`), Referencia web ML (`webReference`), Tienda Web (`onlineStoreModule`), Terminal Bancaria BBVA/Clip (`cardTerminal`) |
| **Juguetes San Judas Tadeo** | `sanjudastadeo.reisbloc.com` | `324fd41f-b8af-4aef-9ea6-2f954350775a` | Activo / En Producción | `#C8323E` (San Judas Red) | POS Básico / Retail Estándar Aislado |
| **Combos + Café** | `comboscafe.reisbloc.com`<br>`/comboscafe` | `c0b05caf-e000-4a11-9000-202612050001` | Activo / En Producción | `#4A2511` (Espresso) | KDS (`/kitchen`), Agente IA (`fnb-order-agent` con Gemini), Menú Digital, Tianguis Texticuitzeo + Dark Kitchen |
| **Reisbloc Store Base** | `store.reisbloc.com` | *Global* | Activo / SaaS Core | `#0D9488` (Teal) | Ecosistema B2B Mayorista + Minorista |

---

## 🗺️ Mapa de Rutas del Frontend

| Ruta | Nombre del Módulo | Descripción | Roles con Acceso |
|---|---|---|---|
| `/pos` | Punto de Venta | Cobro ágil, apartados, tickets, corrección último ticket | admin, manager, supervisor, cashier, employee |
| `/kitchen` | Cocina (KDS) | Monitor de comandas en tiempo real (F&B / Dark Kitchen) | admin, manager, supervisor, cashier, employee (con `kdsModule`) |
| `/comboscafe` | Menú Combos + Café | Tienda y auto-pedido público directo a cocina / WhatsApp | Público |
| `/inventory` | Inventario Central | Stock central, códigos de barra, costos e importación | admin, manager, supervisor, cashier |
| `/clients` | Clientes & Crédito | Historial de clientes, saldos pendientes y apartados | admin, manager, supervisor, cashier |
| `/closing` | Cierre de Caja | Arqueo de caja, corte de turno y balances | admin, manager, supervisor, cashier |
| `/reports` | Reportes Financieros | Métricas de ventas, flujo y rendimiento de productos | admin, manager, supervisor |
| `/analytics` | Métricas Predictivas | Proyección de ventas 7d/30d y alertas de reabasto | admin, manager |
| `/purchases` | Compras | Registro de entradas de mercancía y proveedores | admin, manager |
| `/ecommerce` | Tienda en Línea | Gestión de catálogo digital y pedidos web | admin, manager |
| `/wholesale` | Catálogo Mayorista | Precios por volumen y bulto para distribuidores | admin, manager |
| `/wholesale-dashboard` | Portal B2B Mayorista | Pedidos y adopciones de tiendas afiliadas | admin, manager, wholesaler |
| `/admin` | Administración | Gestión de usuarios, roles, accesos y sucursales | admin |
| `/settings` | Configuración | Ajustes de ticket, preferencias y personalización | admin, manager |

---

## 🔄 Infraestructura y Despliegues

### Vercel Projects
1. **`reisbloc-retail`**: Proyecto base para `store.reisbloc.com` y tenants estándar.
2. **`loschunches`**: Proyecto exclusivo para Los Chunches de Cons.
   - Dominios configurados con SSL automático: `loschunchesdecons.com` y `www.loschunchesdecons.com`.
   - DNS gestionado en Cloudflare (modo DNS Only / nube gris).
   - Enrutamiento de correos corporativos activo vía Cloudflare Email Routing.

### Supabase DEV (`jnyyaclrelqcqzjummwe`)
- **Autenticación:**
  - Proveedor Email habilitado.
  - Cuentas activas verificadas para Los Chunches: `admin@loschunchesdecons.com` y `ventas@loschunchesdecons.com`.
  - Allow-list de redirección configurada con wildcard para dominios personalizados.
- **Base de Datos:**
  - Tablas operativas: `retail_products`, `products`, `orders`, `order_items`, `customers`, `users`, `organizations`.
  - Columnas añadidas: `retail_products.unit_cost` para costos privados de administración.
  - Catálogo de Los Chunches: 8 productos cargados con fotos locales optimizadas.

---

## 🛠️ Mejoras Recientes de Experiencia de Usuario (UX)

1. **POS Móvil sin Obstrucciones:** La barra fija de navegación inferior de pantallas móviles se oculta de forma inteligente en `/pos` para garantizar el acceso libre a los botones de cobro y ticket, eliminando scrolls anidados para operación táctil fluida.
2. **Encabezado de Inventario Homologado:** Estructura oscura moderna (`bg-slate-900 border-slate-800 text-white`) con badge `Stock Central` y uso de variables de marca (`bg-[var(--primary)]`).
3. **Búsqueda Google en Inventario:** Búsqueda directa con un clic en Google para productos de catálogo, sanitizando el término de búsqueda.
4. **Impresión Modular de Etiquetas con Calibración:** Motor interactivo de etiquetas individuales y por paquete con offset milimétrico ajustable (Nimbot 50x30, Térmica 58mm y 80mm).
5. **Módulo Analytics Universal:** Proyecciones estadísticas predictivas integradas al sidebar en la sección "Analítica & Proyecciones", accesibles para administradores de todos los tenants.
6. **Armonía de Color en Moda Miel:** Corrección del token `--primary` a `#D4386C` (Rose Berry) con hover `#B52656`, manteniendo el alto contraste sobre el fondo oscuro fintech.
7. **Blindaje Defensivo en Gestión de Personal:** Recuperación transparente ante inconsistencias de esquema (`pin` ausente en tabla `users`) permitiendo guardar perfiles de empleados sin error 400.


---

## Deuda Técnica · Los Chunches de Cons (POS & Operación)

> **Recordatorio programado:** **Domingo 20 de diciembre de 2026**
> **Rama sugerida:** `feat/chunches-pos-redesign` (desde `main`, pruebas primero en DEV `jnyyaclrelqcqzjummwe`).

La tienda pública (`src/pages/LosChunchesBrandPage.tsx`) quedó rediseñada con estética de campaña moderna y paleta mate (`#FAF6F3`, `#2B2126`, `#6B5A60`, `#B4506C`, `#A64862`, `#2F7D5B`). Queda pendiente alinear el **POS de mostrador** (`https://loschunchesdecons.reisbloc.com/pos`) como deuda técnica prioritaria:

1. **Alineación de tokens de tema (`src/config/branding.ts`, `src/hooks/useTenantTheme.ts`, `src/styles/globals.css`):**
   - Actualizar `LOS_CHUNCHES_THEME` de rosa chillón (`#C83E74`) y canvas `#FDF8FA` a la paleta mate (`--primary: #B4506C`, `--primary-hover: #A64862`, `--bg-canvas: #FAF6F3`, `--border-light: #E8DCE0`) sin afectar a otros tenants (`Moda Miel`, `Juguetes`, `Combos + Café`).
2. **Escaneo rápido en mostrador (`src/components/pos/ProductGrid.tsx`):**
   - Verificar con captura real (tablet y laptop vía `playwright-cli`) que `isBrandedTenant` no herede tarjetas pesadas ni bajo contraste bajo luz de tienda.
   - Asegurar precio grande en `tabular-nums`, objetivos táctiles ≥ 44px y jerarquía clara para cobro rápido.
3. **Auditoría de ajuste de precios y ticket (`src/pages/POS.tsx`, `src/components/pos/ReceiptTicket.tsx`):**
   - Hacer visible y auditable cualquier ajuste manual de precio en el ticket (`ticketPriceAdjustment` en `tenantFeatures.ts`).
   - Verificar estado offline/sincronización visible en barra superior para la cajera.
4. **Limpieza de datos en catálogo (Admin / Supabase DEV → PROD):**
   - Normalizar categorías duplicadas en BD (`Herramienta` vs `Herramientas`, `Cocina` vs `Cocina electrodomestico`) y subir fotos reales de productos faltantes.
5. **Documentación del sistema:**
   - Ejecutar `/impeccable document` tras cerrar el POS para consolidar `DESIGN.md` del tenant.
