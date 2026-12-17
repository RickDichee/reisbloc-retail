# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Personas, negocios e instituciones en México que buscan tecnología hecha a la medida humana, sin moldes rígidos ni desperdicio:
- **Comercios independientes, cadenas multi-sucursal y negocios híbridos (F&B / Retail / Mayoreo)** que necesitan operar mostrador, inventario en vivo, tienda en línea o cocina KDS con ciberseguridad y protección total de sus datos.
- **Negocios con atención y ventas por mensajería (WhatsApp / Meta API y otros canales)** que requieren agentes conversacionales con memoria persistente, *discovery* consultivo y seguimiento humano sin hacer repetir su historia al cliente.
- **Editoriales, colegios y estudiantes** (como **Editorial Asertiva** en `asertivaeducation.com` y plataformas **Moodle**) que usan libros digitalizados e IA de práctica asistida en el salón, la escuela, el transporte o en casa.
- **Personas y aliados interesados en reparación y aprovechamiento de hardware** (centro de reciclaje electrónico en desarrollo bajo filosofía *Kintsugi*).

## Product Purpose

**Reisbloc** es un estudio y ecosistema de soluciones tecnológicas humanas que abarca **cuatro frentes**: comercio a la medida, agentes conversacionales con memoria y metodología de ventas, educación asistida con IA donde sea que esté el alumno, y reparación/aprovechamiento electrónico, uniendo perspectivas distintas para construir un ecosistema más vasto.

## Positioning

En lugar de vender licencias rígidas o desechar lo que sirve, **Reisbloc** trabaja bajo cuatro principios:
- **Integración humana y perspectivas diversas (*Flatland*):** Nos adaptamos al modelo, identidad y presupuesto real de cada proyecto. Todos vemos desde ángulos distintos, y sumar esas perspectivas crea un ecosistema más rico.
- **Agentes con criterio, *soft skills* y memoria real:** Construidos sobre API de Meta (WhatsApp) o cualquier mensajería, orquestados con **n8n** y **Supabase Edge Functions** para conservar el historial completo del cliente y guiar el *discovery* y seguimiento con técnicas basadas en el *Straight Line System*.
- **Ciberseguridad sin fricción:** Cuidamos y aislamos los datos privados de cada negocio sin abrumar al cliente en portada con trámites fiscales complejos.
- **Filosofía *Kintsugi* y honestidad radical:** Reparar y mejorar lo que ya existe vale más que tirar; y cuando un reto nos rebasa, sumamos al especialista indicado.

## Operating Context

- **Comercio (En producción):** Mostrador, bodega, cocina o ruta (PC, laptop, tablet Android, códigos de barras, impresoras térmicas ESC/POS, offline-first y terminales Clip/MercadoPago).
- **Agentes Conversacionales (En operación):** Atención, calificación de leads, seguimiento y soporte vía API de Meta (WhatsApp) u otros canales, con persistencia en Supabase + flujos n8n.
- **Educación (Editorial Asertiva · `asertivaeducation.com`):** Libros de inglés de preparatoria digitalizados fielmente, integrados con Moodle y con práctica conversacional asistida por IA en la escuela, el transporte o en casa.
- **Taller y Reciclaje Electrónico (En desarrollo):** Diagnóstico, rescate de componentes y segunda vida de hardware.

## Capabilities and Constraints

- **Base única multi-tenant con aislamiento estricto (`tenantFeatures.ts`):** Cada cliente opera con su propia marca, dominio, tema CSS dinámico y datos privados protegidos bajo *deny-by-default*.
- **Comunicación en portada:** Evitar mencionar temas tributarios/SAT/CFDI en la página principal para no generar rechazo inicial (se aborda en negociación); destacar en su lugar **ciberseguridad, privacidad y resguardo de datos**.
- **Restricción crítica de diseño:** La portada (`/`) mantiene su arquitectura brutalista *Puente Digital* (`0px` corners, escala amplia estilo 125%, teseracto 4D interactivo) sin afectar las vistas operativas multi-tenant (`/pos`, `/inventory`, `/kitchen`, `/modamiel`, `/comboscafe`).

## Brand Commitments

- **Isotipo del hipercubo (teseracto) permanente:** Inspirado en *Flatland* (ver más allá de lo plano y valorar que cada perspectiva distinta enriquece el ecosistema). Trazo isométrico limpio y legible a cualquier escala con acento *Kintsugi*.
- **Espíritu *Kintsugi*:** Reparar y reconstruir con oficio para que lo que ya existe funcione aún mejor.
- **Voz:** Cercana, directa, mexicana, honesta y con oficio real.

## Evidence on Hand

- **Moda Miel MX** (`/modamiel` — Pasillo 3 Local 230, mayoreo por paquete y tienda pública).
- **Editorial Asertiva** (`https://asertivaeducation.com` — libros digitales de inglés, Moodle e IA de estudio asistido).
- **Combos + Café** (`/comboscafe` — menú digital, KDS en tiempo real y agente de pedidos).
- **Los Chunches de Cons** y **Juguetes San Judas Tadeo** (comercios en operación con aislamiento multi-tenant).
- **Agente Conversacional Reisbloc** (Meta WhatsApp API + n8n + Supabase Edge Functions con historial persistente y *discovery* Straight Line).
- **Activos locales:** `/icon.svg` y `/demo_video.mp4`.

## Product Principles

1. **Perspectivas que expanden el plano (*Flatland*):** Ver lo que la rutina esconde y sumar miradas distintas para crear un ecosistema más vasto.
2. **Reparar y aprovechar (*Kintsugi*):** Construir y mejorar sobre lo que ya existe, sin desperdicio.
3. **Memoria y trato humano en cada herramienta:** Ni un alumno estudia desacompañado ni un cliente repite su historia desde cero.
4. **Ciberseguridad y confianza:** Los datos y costos de cada proyecto se cuidan con aislamiento estricto.

## Accessibility & Inclusion

- Escala tipográfica generosa y cercana (proporción amplia de lectura cómoda sin forzar la vista), contraste WCAG AA, navegación móvil completa y zoom libre.
