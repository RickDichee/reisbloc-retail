# AGENTS.md — Protocolo para Agentes de IA

Antes de realizar cualquier modificación en este repositorio, lee y obedece estrictamente:
1. **`SKILL.md`**: Protocolo operativo completo (aislamiento multi-tenant, ambientes DEV vs PROD, reglas de despliegue en Vercel, API rules y checklist pre-merge).
2. **`GEMINI.md`**: Referencia técnica del stack, arquitectura, rutas, estructura de carpetas y comandos del proyecto.

### Reglas Esenciales en Breve:
- **Base de código única para múltiples tenants:** Toda funcionalidad específica de un cliente debe registrarse en `src/config/tenantFeatures.ts` bajo la política *deny-by-default*.
- **Ambientes aislados:** Todas las pruebas, migraciones y registros se realizan exclusivamente en **DEV** (`jnyyaclrelqcqzjummwe`). El Supabase de **PROD** (`nmovxyaibnixvxtepbod`) está protegido y nunca se toca directamente.
- **Flujo de Git:** Trabajar en ramas feature (`feat/*`). Jamás hacer push ni merge a `main` sin autorización expresa del propietario, ya que `main` dispara automáticamente despliegues a producción para todos los clientes en Vercel.
- **Temas de Marca:** Estilos dinámicos centralizados en `src/config/branding.ts`, `src/hooks/useTenantTheme.ts` y `src/styles/globals.css`. No hardcodear colores específicos fuera de estos módulos.
- **`[IMPORTANTE]` Recordatorio Miércoles 16 Dic 2026 (Deuda Técnica):** Si `@solana/web3.js` sigue en `^1.x` (PR #20), recordar al propietario migrar `src/services/cryptoPaymentService.ts` paso a paso (`feat/solana-v3` → DEV → Staging → PR a `main`). Ver `REISBLOC-STATUS.md`.
- **`[IMPORTANTE]` Recordatorio Viernes 18 Dic 2026 (Madrugada):** Crear rama limpia `feat/security-hardening-soc2-iso` desde `main` para ejecutar el Security Hardening en ventana de bajo tráfico (DEV → Staging → PR a `main`). Ver `REISBLOC-STATUS.md`.
- **`[IMPORTANTE]` Recordatorio Domingo 20 Dic 2026 (Deuda Técnica · Los Chunches POS):** Continuar el rediseño de `loschunchesdecons.reisbloc.com/pos` (paleta mate `#FAF6F3` / `#B4506C` / `#2B2126`, contraste real en mostrador, tarjetas en `ProductGrid.tsx`, auditoría visual de ajuste de precios en `POS.tsx` y verificación con Playwright en tablet/laptop). Ver `REISBLOC-STATUS.md`.
