# Evaluación de integración — Openship.io × FlowTracker

| Campo | Valor |
| --- | --- |
| Fecha de corte | 2026-07-20 |
| Openship evaluado | **Openship.io**, plataforma de despliegue de `oblien/openship`; no Openship.org de e-commerce |
| Versión observada | `0.1.11`; `main` en `4bcfb7e56de1807dca935e8650a6f1da8751173e` |
| FlowTracker evaluado | React 19 + Vite 8 + TypeScript 7, PWA local-first, Electron y relay E2E Cloudflare Worker + D1 |
| Estado | **Evaluación técnica; no autoriza despliegue, gasto, DNS ni migración de datos** |
| Decisión propuesta | Piloto no productivo condicionado; mantener Cloudflare como plataforma productiva y relay canónico durante el piloto |

## 1. Resultado ejecutivo

La integración es **técnicamente viable para el frontend web de FlowTracker** y puede aportar previews,
despliegues desde Git, dominios, TLS, rollback de código, logs y una interfaz operativa unificada. Openship
detecta Vite, construye `dist`, sirve la SPA con nginx y aplica fallback a `index.html`; no se necesita cambiar
la arquitectura de la interfaz para una prueba.

No es, sin embargo, un reemplazo directo del despliegue completo vigente:

1. El relay de sincronización usa APIs específicas de Cloudflare: Worker `fetch`, binding `D1` y `env.ASSETS`.
2. El cliente web exige que app y relay compartan origen HTTPS. `safeRelayUrl()` rechaza un relay remoto de
   otro origen, y la CSP actual limita `connect-src` a `'self'` y loopback.
3. FlowTracker también tiene una distribución Electron. Openship despliega servicios web; no sustituye
   Electron Forge, firma, notarización ni un futuro canal de actualizaciones de escritorio.
4. Openship es un proyecto joven (`0.1.x`). Su README declara un núcleo listo para producción, pero su propia
   documentación reconoce trabajo pendiente en multi-nodo, red privada, observabilidad avanzada y rollback.
5. Openship todavía no declara certificaciones formales: su página de confianza indica que trabaja hacia ellas.

### Veredicto por alcance

| Alcance | Veredicto | Motivo |
| --- | --- | --- |
| Ejecutar Openship localmente para conocer el producto | **GO** | Reversible; no toca producción ni datos reales. |
| Desplegar un preview desechable de FlowTracker | **GO condicionado** | Compatible con Vite; usar datos sintéticos y build explícito. |
| Usar Openship para CI/previews y conservar producción en Cloudflare | **GO recomendado** | Obtiene aprendizaje con radio de impacto bajo. |
| Servir la SPA productiva desde Openship y conservar D1 | **GO futuro, híbrido** | Requiere Cloudflare delante del origen y una ruta Worker para `/api/sync/v1/**`. |
| Poner frontend en Openship y relay en otro dominio sin cambios | **NO-GO** | El cliente y la CSP exigen mismo origen. |
| Migrar el relay actual sin modificarlo a Openship | **NO-GO** | D1 y el runtime Worker no existen dentro de un contenedor Linux normal. |
| Reescribir el relay para Postgres/SQLite y desplegarlo en Openship | **Viable, no aprobado** | Es un proyecto de arquitectura y seguridad separado, no configuración de hosting. |
| Sustituir Cloudflare ahora | **NO-GO** | Aumenta superficie operativa y riesgo sin resolver una necesidad vigente. |

### Recomendación

Adoptar una secuencia de **prueba local → preview aislado → decisión humana**. No mover el dominio productivo,
no crear recursos pagados y no migrar el relay en esta fase. Si el piloto es satisfactorio, la primera
arquitectura productiva candidata debe ser híbrida:

```mermaid
flowchart LR
  U["Navegador / PWA"] --> CF["Cloudflare · DNS, TLS y ruta"]
  CF -->|"/api/sync/v1/**"| W["Worker FlowTracker"]
  W --> D1["D1 · envelopes cifrados"]
  CF -->|"resto de rutas"| OS["Origen FlowTracker en Openship"]
  OS --> SPA["Vite dist · SPA estática"]
```

Esta forma conserva el contrato de mismo origen y el relay E2E ya aprobado. Openship sería el origen de la
SPA, no el custodio de datos financieros ni el reemplazo de D1.

## 2. Qué significa “integrar Openship”

Openship puede intervenir en capas diferentes. Conviene no tratarlas como una sola decisión:

| Capa | Posible función de Openship | Decisión independiente requerida |
| --- | --- | --- |
| Build web | Instalar dependencias y ejecutar el build de Vite | Sí: comandos, versión Node y gates de QA. |
| Hosting estático | Servir `dist` con fallback SPA | Sí: dominio, caché, headers y rollback. |
| CI/CD | Desplegar al hacer push y crear previews | Sí: permisos GitHub y política de ramas. |
| Edge | Dominios, OpenResty, Let's Encrypt, request logs | Sí: DNS, TLS, retención y privacidad de metadatos. |
| Relay de sync | Ejecutar `/api/sync/v1/**` | Requiere portar el store D1 o conservar Cloudflare. |
| Persistencia de sync | Postgres/SQLite/servicio administrado | Requiere ADR, migración, backups y recuperación. |
| Operación | Logs, métricas, rollback, backups, secretos | Requiere threat model y runbooks. |
| Automatización | CLI, REST y MCP | Requiere tokens mínimos, consentimiento y auditoría. |
| Desktop FlowTracker | Ninguna función de empaquetado nativa | Electron Forge continúa siendo dueño. |

La evaluación no cubre Openship.org, que es un sistema de enrutamiento de pedidos de comercio electrónico y
no tiene encaje funcional con FlowTracker.

## 3. Método y niveles de evidencia

Se revisaron:

- arquitectura, scripts, CSP, service worker, cliente de sincronización, Worker y ADR de FlowTracker;
- sitio, precios, página de confianza, documentación y repositorio oficial de Openship;
- código de detección de Vite, generación del contenedor estático, runtimes, routing, backups, auth y MCP;
- notas internas de trabajo pendiente que están versionadas en el repositorio de Openship;
- límites y precios oficiales vigentes de Cloudflare Workers y D1.

Las etiquetas de evidencia usadas en este documento son:

| Etiqueta | Significado |
| --- | --- |
| **CÓDIGO** | Existe implementación observable en el commit revisado. No equivale por sí sola a prueba productiva. |
| **DOC** | La documentación oficial describe el flujo y su contrato. |
| **COMERCIAL** | La web o matriz de precios lo anuncia; puede depender de Cloud o de un plan. |
| **ROADMAP** | El propio proyecto lo presenta como futuro, parcial o pendiente. |
| **FT** | Verificado directamente en el repositorio actual de FlowTracker. |

No se instaló Openship globalmente, no se inició su daemon, no se conectó GitHub, no se creó una cuenta, no
se tocó DNS y no se desplegó infraestructura externa. Esas acciones pertenecen al piloto propuesto.

## 4. Arquitectura vigente de FlowTracker relevante para la decisión

### 4.1 Superficies

| Superficie | Estado actual | Implicación para Openship |
| --- | --- | --- |
| Web React/Vite | SPA compilada a `dist` | Compatible como sitio estático. |
| PWA | Manifest, service worker y shell offline | Necesita HTTPS y cache headers correctos; compatible en principio. |
| Datos principales | `localStorage` + espejo Dexie/IndexedDB | El hosting no recibe el libro financiero por el uso normal local. |
| Captura móvil | Cliente web cifrado, cola local y pairing | Depende de un relay HTTPS del mismo origen. |
| Relay | Cloudflare Worker + D1 | No es portable a Openship sin adaptación. |
| Electron | `flowtracker://app`, renderer sandboxed | Independiente del hosting web. |
| Build canónico | `tsc -b && vite build` | Debe configurarse como `npm run build`, no aceptar solo `vite build`. |
| Build Cloudflare | `npm run build:site` añade módulos del Worker bajo `dist/server` | No usar para un despliegue estático genérico en Openship. |

### 4.2 Invariantes que Openship no puede debilitar

1. Los datos financieros permanecen locales por defecto.
2. Todo dato sincronizado sale cifrado E2E; el relay no recibe claves de contenido ni plaintext.
3. El usuario debe poder seguir usando y respaldando su libro sin disponibilidad de red.
4. No se introducen secretos de aprovisionamiento en el bundle web, el repositorio o los logs de build.
5. Un rollback de código nunca se presenta como rollback de datos.
6. El build de release mantiene TypeScript, pruebas y QA definidos por FlowTracker.
7. La distribución Electron conserva aislamiento, firma y notarización como ciclo separado.

### 4.3 Restricción de mismo origen

La versión web actual impone dos controles coherentes:

- `safeRelayUrl()` permite HTTPS y rechaza un origen distinto a `window.location.origin`, salvo localhost;
- `index.html` usa `connect-src 'self'` más loopback para desarrollo.

Por eso esta topología no funciona sin cambios:

```text
https://app.flowtracker.example      → Openship
https://relay.flowtracker.example    → Cloudflare Worker
```

El usuario puede escribir la segunda URL en la UI, pero el cliente la rechazará antes de hacer requests. La
solución preferida no es relajar la CSP inmediatamente; es conservar una sola URL pública y enrutar por path.

## 5. Inventario de capacidades de Openship y utilidad para FlowTracker

La siguiente matriz cubre las capacidades observadas en la versión y documentación revisadas. “Aplicación”
indica el valor específico para FlowTracker, no la calidad general del producto.

### 5.1 Fuentes, detección y build

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Repositorio GitHub | CÓDIGO + DOC | Clona repos, ramas y commits; soporta webhooks. | Útil para preview y producción. Exige revisar permisos de GitHub App/token. |
| Carpeta local | CÓDIGO + DOC | Empaqueta y despliega el checkout local. | Útil para el primer piloto sin publicar el repo. |
| URL/template | CÓDIGO + DOC | Crea proyectos desde fuentes predefinidas o remotas. | No necesario. |
| Detección de stack | CÓDIGO | Inspecciona manifest, dependencias y marcadores. | Detecta `vite.config.ts`, Vite, npm y `dist`. |
| Vite estático | CÓDIGO | Build a `dist`, sin start command. | Encaje directo. |
| SPA fallback | CÓDIGO | nginx usa `try_files $uri $uri/ /index.html`. | Conserva navegación/hash y recarga. |
| Instalación automática | CÓDIGO + DOC | Selecciona npm/pnpm/yarn/bun y toolchain. | Detectará npm por `package-lock.json`. |
| Build local o remoto | DOC + CÓDIGO | Separa máquina de build de target. | Permite no compilar en VPS pequeño. |
| Build inmutable/versionado | DOC + CÓDIGO | Cada deploy produce historial y artefacto. | Mejora trazabilidad si se conserva commit y QA. |
| Monorepos | CÓDIGO + DOC | Detecta workspaces y servicios. | No necesario hoy; útil si relay migra a servidor Node. |
| Dockerfile | CÓDIGO + DOC | Compila y ejecuta imágenes personalizadas. | Ruta futura para controlar Node/nginx/headers. |
| Docker Compose | CÓDIGO + DOC | Importa servicios, variables, volúmenes y healthchecks modelados. | Posible para `web + relay + Postgres`, no necesario para SPA sola. |
| Reconciliación Compose | CÓDIGO + DOC | Compara base, repo y cambios de dashboard; marca drift. | Útil si se adopta infraestructura versionada. |
| Smart fixes | COMERCIAL | Diagnóstico/parches automáticos de fallos comunes. | No autorizar parches automáticos en producción sin revisión. |

Configuración requerida para el frontend:

```text
Install command: npm ci
Build command:   npm run build
Output directory: dist
Project type:    static / Vite
Node version:    fijar explícitamente después del piloto
```

No usar `vite build` como gate final porque omite `tsc -b`. No usar `npm run build:site` para el sitio estático
de Openship: ese script copia implementación del Worker a `dist/server`, material que no debe publicarse como
asset del sitio.

### 5.2 Targets y runtimes

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Local | CÓDIGO + DOC | Ejecuta en la máquina que corre Openship. | Mejor primer paso. |
| Servidor propio por SSH | CÓDIGO + DOC | Configura y opera VPS Linux. | Opción soberana; aumenta mantenimiento. |
| Openship Cloud | DOC + COMERCIAL | Build, compute y edge administrados. | Conveniente, pero introduce proveedor joven y coste. |
| Docker sandboxed | CÓDIGO + DOC | Contenedor por deploy; red y recursos separados. | Preferido frente a modo bare. |
| Proceso bare | CÓDIGO + DOC | systemd/nohup, sin aislamiento fuerte ni límites. | No recomendado para datos o sync. |
| Cambio de target | DOC | Local, server y cloud son elección por deploy/proyecto. | Facilita piloto y salida, pero debe probarse con FlowTracker. |
| Autoescalado Cloud | COMERCIAL + CÓDIGO parcial | Escala compute administrado. | Innecesario para el volumen previsto. |
| Multi-nodo self-hosted | README + ROADMAP | Se anuncia “ready”, pero clusters/UI siguen pendientes. | No basar disponibilidad en esta promesa. |
| Red privada avanzada | ROADMAP | Declarada como trabajo siguiente. | Bloquea asumir una plataforma madura de microservicios privados. |

### 5.3 Ciclo de despliegue y entornos

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Deploy manual | CÓDIGO + DOC | Dashboard, CLI o API. | Útil para pilotos controlados. |
| Push-to-deploy | CÓDIGO + DOC | Webhook de GitHub dispara build. | Activar solo tras gates de rama. |
| Ramas de despliegue | CÓDIGO + DOC | Ignora pushes fuera de la rama configurada. | Permite producción desde rama protegida. |
| Entorno production | CÓDIGO + DOC | Variables, dominio e historial propios. | Útil. |
| Entorno preview | CÓDIGO + DOC | Copia por rama con URL/variables propias. | Principal valor del piloto. |
| Entorno development | DOC | Entorno manual sin rama. | Útil solo para pruebas internas. |
| Preview por PR automático | COMERCIAL; docs describen preview por rama | Marketing promete URL por PR y teardown al merge. | Debe demostrarse en el piloto; no asumir parity con Vercel. |
| Build logs en vivo | CÓDIGO + DOC | SSE/stream de fases y terminal. | Útil para diagnóstico. |
| Cancelación/reinicio | CÓDIGO | Control de deployment y contenedor. | Útil. |
| Zero downtime | CÓDIGO + DOC | Superpone contenedores/Cloud; bare tiene corte. | Relevante si la SPA se sirve en contenedor. Validar con carga. |
| Auto-revert en fallo de despliegue | DOC + CÓDIGO | No cambia tráfico si el nuevo contenedor falla antes del corte. | Valioso, pero healthcheck debe ser específico. |
| Rollback de código | CÓDIGO + DOC | Activa artefacto retenido; no toca DB/volúmenes. | Útil para frontend. Nunca confundir con recuperación de sync. |
| Pin de releases | CÓDIGO + DOC | Hasta 10 despliegues no podables. | Pin de última versión conocida como buena. |
| Retención | CÓDIGO + DOC | Ventana por proyecto, default 5, máximo 20. | Definir política explícita. |
| Redeploy de commit | CÓDIGO + DOC | Reconstruye un commit cuyo artefacto fue podado. | Útil como fallback. |
| Health gate de rollback | ROADMAP/PENDING | La nota de rollback dice que aún no prueba HTTP antes de activar. | Riesgo alto; prueba manual posterior al rollback obligatoria. |
| Atomicidad de rollback | PENDING | Compensación best-effort, no transacción de dos fases. | No usar rollback como única estrategia de continuidad. |
| Rollback Compose | PENDING | Puede conservar lista de servicios obsoleta. | Riesgo si se migra a stack multi-servicio. |

### 5.4 Dominios, red y edge

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Subdominio gratuito | DOC + COMERCIAL | URL inicial en Cloud. | Útil para preview, no para datos reales. |
| Dominio personalizado | CÓDIGO + DOC | Verificación DNS y dominio primario. | Necesario para PWA productiva. |
| A/CNAME sugeridos | DOC | Ajusta registro según self-host/Cloud. | Compatible. |
| Challenge TXT | CÓDIGO + DOC | Prueba propiedad del dominio. | Compatible. |
| Let's Encrypt | CÓDIGO + DOC | Certificado y renovación con Certbot/OpenResty. | Necesario si no hay Cloudflare delante. |
| TLS externo | CÓDIGO + DOC | Permite que Cloudflare/load balancer termine TLS. | **Clave para la arquitectura híbrida recomendada.** |
| OpenResty | CÓDIGO + DOC | Reverse proxy por dominio/ruta. | Sirve la SPA y el contenedor. |
| Routing por path | CÓDIGO | Modela rutas estáticas y backends. | Investigar si se porta relay; para D1 se prefiere Worker route de Cloudflare. |
| WebSockets | CÓDIGO + COMERCIAL | Proxy y sticky routing. | FlowTracker no los necesita; ADR descarta WebSockets para sync. |
| Rate limit | CÓDIGO + DOC | Límite por servidor con burst/allowlist. | Complementario; el relay debe conservar límites propios. |
| Firewall/DDoS/headers | COMERCIAL, con implementación parcial observable | Defaults de plataforma/edge. | No sustituye threat model ni verificación de headers efectivos. |
| CDN/HTTP3/Brotli | COMERCIAL + componentes edge | Aceleración y compresión. | Beneficio menor para una SPA pequeña; medir. |

### 5.5 Servicios y datos

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Postgres | CÓDIGO + DOC | Servicio administrado/self-run según target. | Candidato si se porta D1, no reemplazo automático. |
| MySQL/MongoDB/Redis | CÓDIGO + DOC | Catálogo y contenedores/servicios. | No necesarios para el relay actual. |
| Servicio desde imagen | CÓDIGO + DOC | Añade imagen, ports, env y healthcheck. | Podría alojar relay Node futuro. |
| Servicios internos | CÓDIGO + DOC | Red privada por proyecto en Docker. | Mantendría DB no pública. |
| Volúmenes por proyecto | CÓDIGO + DOC | Prefijos evitan mezcla de nombres. | Útil para Postgres self-hosted. |
| Límites CPU/memoria | CÓDIGO + DOC | Hard cap de memoria y peso CPU en Docker. | Definir para relay; no críticos para SPA estática. |
| Disco | DOC | Presupuesto declarado; enforcement depende del runtime. | Validar antes de confiar en cuota. |
| Healthcheck de servicio | CÓDIGO + DOC | Campo Compose/servicio. | Exigir `/api/sync/v1/health` si se porta relay. |
| Start/stop/restart individual | CÓDIGO + DOC | Ciclo por servicio. | Útil operativamente. |
| Terminal dentro del contenedor | CÓDIGO + DOC | Shell interactivo. | Poderoso y sensible; limitar a operadores. |
| Object storage S3 | COMERCIAL + catálogo/adaptadores | Buckets/servicios y destinos de backup. | No necesario para fase inicial. |

### 5.6 Variables y secretos

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Env por proyecto/servicio | CÓDIGO + DOC | Se inyecta en build y runtime. | Útil para configuración no sensible. |
| Env por entorno | CÓDIGO + DOC | Production/preview separados. | Evita usar endpoints productivos en preview. |
| Cifrado en reposo | CÓDIGO + DOC | Todos los valores cifrados en DB de Openship. | Positivo; aun así el proceso de build puede leerlos. |
| Masking de secretos | CÓDIGO + DOC | No se vuelven a revelar en UI/CLI. | Positivo. |
| Refresh sin rebuild | CÓDIGO + DOC | Reinicia imagen con env nueva. | Para un sitio Vite, las variables públicas suelen quedar baked y pueden requerir rebuild. |
| Vault/rotación | COMERCIAL + componentes de tokens/env | Gestión central. | No usar para guardar claves E2E de usuarios. |

Reglas FlowTracker:

- `SYNC_PROVISIONING_SECRET` es secreto del **relay**, nunca variable `VITE_*` ni input de build del frontend.
- Las capabilities de workspace se generan en cliente y no se configuran en Openship.
- Una preview no debe apuntar al relay productivo salvo prueba aprobada con workspace desechable.
- Ningún log de build, runtime o request debe imprimir bodies, tokens, pairing links o envelopes completos.

### 5.7 Backups y recuperación

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Destino S3-compatible | CÓDIGO + DOC | AWS, R2, B2, Wasabi, MinIO. | Relevante si Postgres migra a Openship. |
| SFTP | CÓDIGO + DOC | Copias a servidor remoto. | Alternativa self-hosted. |
| Servidor existente | CÓDIGO + DOC | Reutiliza SSH. | Evitar mismo dominio de fallo si es el mismo VPS. |
| Disco local | CÓDIGO + DOC | Destino en host self-hosted. | Solo copia secundaria; no protege pérdida del host. |
| Schedule/cron | CÓDIGO + DOC | Hourly/daily/weekly/custom/manual. | Definir RPO si se porta relay. |
| Retain count/days | CÓDIGO + DOC | Poda automática. | Definir y probar. |
| Pre-deploy backup | CÓDIGO + DOC | Ejecuta antes de despliegue. | Útil para migraciones, pero no garantiza consistencia sin hook DB. |
| Hooks | CÓDIGO + DOC | Pre/post shell, por ejemplo `pg_dump`. | Requiere scripts revisados y timeouts. |
| Backup manual/webhook | CÓDIGO + DOC | Ejecución inmediata o externa. | Útil. |
| Protección contra poda | CÓDIGO + DOC | Bloquea una copia. | Mantener último recovery drill aprobado. |
| Restore preparado + confirmación | CÓDIGO + DOC | Verifica, luego aplica con segundo paso. | Positivo. |
| Restore no crea backup previo | DOC | Sobrescribe sin snapshot automático del estado vivo. | **Riesgo alto:** hacer backup manual antes de restaurar. |
| Export completo de instancia | CÓDIGO + DOC | JSON; secretos opcionalmente sellados con scrypt + AES-GCM. | Útil para recuperar el control plane, no el libro local del usuario. |
| Cloud PITR | COMERCIAL | Incluido según plan Cloud. | Exigir demostración de restore y retención contractual. |

Un backup de Openship no reemplaza el respaldo exportable de FlowTracker. Son objetos distintos:

- respaldo de FlowTracker: libro financiero del usuario;
- backup del relay: envelopes cifrados y cursores;
- backup de Openship: control plane, configuración, despliegues y secretos operativos;
- snapshot/rollback de código: artefacto de aplicación, sin datos.

### 5.8 Observabilidad y operación

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Logs de build | CÓDIGO + DOC | Stream por deployment. | Obligatorio para diagnosticar gates. |
| Logs runtime | CÓDIGO + DOC | stdout/stderr por proyecto/servicio. | Solo relay futuro; SPA estática no tiene proceso. |
| Request logs | CÓDIGO + DOC | Método, path, status, latencia, IP, país, bytes y UA. | Aporta soporte, pero añade metadatos personales que deben tener retención mínima. |
| Analytics | CÓDIGO + DOC | Requests, IPs únicas, latencia, bandwidth, top paths. | Opcional; no necesario para una app financiera privada. |
| Métricas servidor | CÓDIGO + DOC | CPU, memoria, disco, uptime y load. | Útil en self-host. |
| Alertas | COMERCIAL | Plan Cloud anuncia monitoring/alerts. | Confirmar canales, umbrales y SLA en piloto. |
| Audit log | CÓDIGO + COMERCIAL | Eventos de control plane; retención depende de plan. | Útil si hay más de un operador. |
| Advanced monitoring | ROADMAP | Declarado como futuro en README. | No asumir APM/tracing/SLO maduros. |

Privacidad: aunque el contenido financiero permanezca en IndexedDB y el relay guarde ciphertext, Openship o
su edge pueden observar IP, User-Agent, horarios, paths y volumen. Para FlowTracker se recomienda desactivar
analytics no esenciales, fijar retención corta, evitar query strings sensibles y documentar quién accede.

### 5.9 Interfaces de control y automatización

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Dashboard web | CÓDIGO + DOC | Proyectos, deploys, dominios, logs, servicios. | Principal interfaz de operación. |
| CLI | CÓDIGO + DOC | Deploy, logs, dominios, backups, servicios, tokens. | Adecuada para scripts y runbooks. |
| App desktop Openship | CÓDIGO + DOC | Control plane local con PGlite. | Útil para piloto; no confundir con Electron de FlowTracker. |
| REST API | CÓDIGO + DOC | Superficie programática extensa. | No necesaria en fase 1. |
| MCP | CÓDIGO + DOC | Expone subset curado de rutas como tools. | Posible operación asistida, con aprobación y scope mínimo. |
| OAuth 2.1 + PKCE para MCP | CÓDIGO + DOC | Consentimiento y grants por recurso. | Preferible a token estático si se activa. |
| PAT read-only/scoped | CÓDIGO + DOC | Token con hash, expiración y grants. | Usar uno dedicado, expirable y limitado. |
| Hints destructivos MCP | CÓDIGO + DOC | Marca tools destructivas para clientes. | Ayuda UX; no sustituye confirmación humana. |
| Auth/tokens excluidos de MCP | CÓDIGO + DOC | Un agente no puede auto-mintar credenciales. | Control positivo. |

No habilitar MCP en la primera prueba. Si se evalúa después:

1. instancia de pruebas;
2. token read-only o grant exclusivo al proyecto preview;
3. sin acceso a servidor/terminal/backups/DNS;
4. logging de cada acción;
5. aprobación humana para deploy, rollback y borrado;
6. revocación inmediata al terminar la prueba.

### 5.10 Seguridad, identidad y propiedad

| Capacidad | Evidencia | Qué hace | Aplicación a FlowTracker |
| --- | --- | --- | --- |
| Self-host soberano | CÓDIGO + DOC | Proyectos locales no se envían a Cloud si no se conecta. | Alineado con local-first en el plano operativo. |
| PGlite embebido | CÓDIGO + DOC | Control plane local sin Postgres externo. | Conveniente para piloto, no elegir aún para producción. |
| Postgres control plane | CÓDIGO + DOC | Configurable mediante `DATABASE_URL`. | Preferible para self-host productivo con backups. |
| Export/import de instancia | CÓDIGO + DOC | Portabilidad y re-cifrado de secretos. | Probar antes de adopción. |
| Sesiones httpOnly | CÓDIGO + DOC | Dashboard con cookie firmada. | Positivo. |
| PAT hasheados | CÓDIGO + DOC | 256 bits; plaintext una vez. | Positivo. |
| Secrets cifrados | CÓDIGO + DOC | AES-GCM/clave de instalación según docs/código. | Positivo; revisar custodia de key. |
| Roles y grants | CÓDIGO + DOC | Owner/admin/member y acceso por recurso. | Útil para operación futura. |
| Aislamiento por contenedor | CÓDIGO + DOC | Filesystem/procesos/red y labels por proyecto/deploy. | Preferido. |
| Red y volúmenes por proyecto | CÓDIGO + DOC | Evita colisiones entre stacks. | Necesario si hay relay+DB. |
| Zero-auth loopback | CÓDIGO + DOC | Solo desktop/local y doble opt-in. | Aceptable en piloto local; nunca exponer. |
| Responsible disclosure | DOC | Canal privado y soporte solo de última versión. | Positivo; obliga a actualizar rápido. |
| Certificaciones | Trust page | “Trabajando hacia” certificaciones formales. | No existe evidencia de certificación actual. |
| SLA | COMERCIAL | Cloud best-effort; Business 99.9 % contractual. | Hobby/Cloud no equivalen a SLA productivo. |

### 5.11 Capacidades laterales de plataforma

Estas funciones no son necesarias para integrar FlowTracker, pero forman parte de lo que Openship declara o
implementa y deben conocerse para no convertirlas accidentalmente en alcance:

| Capacidad | Evidencia | Qué permite | Decisión para FlowTracker |
| --- | --- | --- | --- |
| Servidor de correo | CÓDIGO + DOC + COMERCIAL | Instalar y operar Postfix, Dovecot, anti-spam y TLS. | Fuera de alcance; no operar correo para el piloto. |
| Dominios de envío | CÓDIGO + DOC | Configurar DKIM, SPF, DMARC, reverse DNS y certificados. | Fuera de alcance. |
| SMTP/API transaccional | CÓDIGO + COMERCIAL | Enviar correos y procesar estados/webhooks. | FlowTracker no envía correo hoy. |
| Mailboxes y webmail | CÓDIGO + DOC | Crear buzones y usar un cliente web incluido. | Fuera de producto. |
| Organizaciones | CÓDIGO + DOC | Agrupar proyectos, servidores, dominios y miembros. | Un workspace operacional basta si se adopta. |
| Invitaciones y grants | CÓDIGO + DOC | Dar acceso por rol o recurso. | Solo después de definir operadores. |
| SSO/SCIM | COMERCIAL, plan Business | Aprovisionamiento empresarial. | No necesario. |
| Facturación/cuotas | CÓDIGO + COMERCIAL | Asientos, compute, bandwidth, hard caps y packs. | Solo relevante si se elige Cloud. |
| Túneles | CÓDIGO | Proveedores Cloudflare, ngrok y Oblien para reachability. | Útil en pruebas, pero no como ingress productivo implícito. |
| Port forwarding | CÓDIGO + DOC | Túnel de un port remoto a localhost desde la app desktop. | Útil para diagnóstico; restringir a loopback. |
| Terminal de servidor | CÓDIGO + DOC | Hasta tres shells SSH desde dashboard según documentación. | Acceso privilegiado; no conceder a viewers/agentes. |
| Migración local ↔ Cloud | CÓDIGO + DOC | Promote/bring-home de un proyecto como fuente única. | Demostrar exportación antes de confiar en “sin lock-in”. |
| Transferencia de instancia | CÓDIGO + DOC | Export/import completo, merge o wipe. | Útil para control plane; wipe es destructivo. |
| Notificaciones | CÓDIGO | Canales y workers de eventos operativos. | Evaluar solo si se necesita alerting. |
| Jobs programados | COMERCIAL + componentes cron | Tareas cron con logs/reintentos; backups tienen cron implementado. | No necesarios para el frontend; posibles para mantenimiento futuro. |
| Templates/catálogo | CÓDIGO + DOC | Desplegar imágenes y servicios comunes. | No añadir servicios “por conveniencia” sin ADR. |

## 6. Escenarios de integración

### Escenario A — Openship local, sin publicar

```text
checkout FlowTracker → Openship local → contenedor nginx local → navegador de prueba
```

- Cambios de producto: ninguno.
- Datos: exclusivamente sintéticos.
- Objetivo: verificar detección, build, fallback SPA, service worker, logs y rollback.
- Ventaja: radio de impacto mínimo.
- Límite: no valida DNS, TLS, Cloud, webhooks ni disponibilidad.
- Recomendación: **primera prueba**.

### Escenario B — Preview en Openship, producción intacta

```text
rama preview → Openship → URL temporal
main/productivo → Cloudflare actual
```

- Cambios de producto: ninguno si la sync permanece desactivada en preview.
- Datos: dataset sintético y perfil de navegador desechable.
- Objetivo: evaluar CI/CD, preview, headers, PWA, rollback y experiencia operativa.
- Riesgo: una preview podría exponer una aplicación financiera aunque no tenga datos; proteger acceso o usar
  hostname no indexado no es suficiente por sí solo.
- Recomendación: **opción preferida del piloto**.

### Escenario C — SPA en Openship + relay Cloudflare por otro origen

```text
app.example → Openship
relay.example → Worker + D1
```

- Bloqueo: `safeRelayUrl()` y CSP.
- Solución posible: relajar mismo origen, ampliar CSP y CORS.
- Consecuencia: eleva superficie de exfiltración y complejidad de pairing.
- Recomendación: **descartar mientras exista una alternativa same-origin**.

### Escenario D — Híbrido same-origin: Cloudflare edge + Openship origin

```text
app.example/api/sync/v1/** → Worker + D1
app.example/**             → Openship origin
```

- Compatibilidad: conserva cliente, pairing, CSP y URL del relay.
- Implementación: Cloudflare proxied DNS; Worker Route solo para `/api/sync/v1/*`; origen del resto en
  Openship; modo external ingress/TLS si Cloudflare termina HTTPS.
- El Worker actual ya separa `isSyncPath()`. Al ejecutarlo únicamente bajo la ruta API, no necesita servir
  assets para requests normales.
- Riesgos: doble proveedor, configuración de edge, caché accidental, fallo de ruta y origen bypassable.
- Controles: `Cache-Control: no-store` en API; origen restringido; health checks; impedir acceso directo al
  origin si el threat model lo exige; prueba de CORS y headers.
- Recomendación: **candidato productivo inicial si el piloto justifica Openship**.

### Escenario E — Full stack self-hosted en Openship

```mermaid
flowchart LR
  B["Navegador / Electron renderer"] --> R["OpenResty / TLS"]
  R --> S["SPA Vite"]
  R --> A["Relay HTTP portable"]
  A --> P["Postgres"]
  BK["Backup externo S3/SFTP"] --> P
```

Requiere crear, como mínimo:

1. un store portable que implemente el contrato de `D1RelayStore` sobre Postgres o SQLite;
2. un servidor HTTP compatible con el `fetch` del Worker o una adaptación Hono/Node;
3. migraciones transaccionales y constraints equivalentes;
4. locks o transacciones que preserven idempotencia y heads por dispositivo;
5. límites de body/evento y CORS idénticos;
6. health endpoint, graceful shutdown y logs sin payload;
7. backup/restore probado con envelopes reales cifrados;
8. export/import entre D1 y el nuevo store;
9. ADR de trust model y rollback;
10. pruebas adversariales equivalentes en ambos backends.

Ventaja: reduce dependencia de D1 y puede mantener todo en infraestructura propia. Desventaja: FlowTracker
pasa de un relay serverless de bajo mantenimiento a operar aplicación, DB, TLS, backups, parches y monitoreo.
Recomendación: **no iniciar sin una necesidad concreta y una decisión humana separada**.

### Escenario F — Openship Cloud como plataforma completa

- Frontend: viable.
- Relay: sigue requiriendo portabilidad a Postgres/servicio compatible.
- Coste publicado: USD 20 por asiento/mes, más compute/bandwidth según uso; 100 GB de egress por proyecto
  anunciados, overage publicado a USD 0.05/GB.
- Disponibilidad publicada: plan Cloud “best effort”; 99.9 % contractual solo Business custom.
- Compliance: “compliance-ready” no equivale a SOC 2/ISO certificado; la página de confianza dice que las
  certificaciones formales están en progreso.
- Recomendación: **no usar para datos reales antes de due diligence contractual y recovery drill**.

## 7. Matriz comparativa de decisión

Escala: 1 desfavorable, 5 favorable. Las puntuaciones son de esta evaluación y deben revisarse después del
piloto.

| Opción | Encaje actual | Privacidad | Operación | Madurez | Reversibilidad | Total / 25 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cloudflare actual, sin Openship | 5 | 4 | 5 | 4 | 4 | **22** |
| Openship solo para preview | 5 | 4 | 4 | 3 | 5 | **21** |
| Híbrido Cloudflare edge + Openship origin | 4 | 4 | 3 | 3 | 4 | **18** |
| Full stack Openship self-hosted | 2 | 5 | 2 | 3 | 3 | **15** |
| Full stack Openship Cloud | 2 | 3 | 4 | 2 | 3 | **14** |
| SPA Openship + relay cross-origin | 1 | 2 | 3 | 3 | 3 | **12** |

Conclusión: Openship no supera hoy la arquitectura aprobada como destino productivo total. Sí puede añadir
valor como entorno de preview y como opción de portabilidad futura.

## 8. Seguridad y privacidad: threat model diferencial

### 8.1 Activos

- libro financiero local y respaldos de FlowTracker;
- claves E2E y claves privadas de firma por dispositivo;
- read/write/admin capabilities del relay;
- código/enlace de pairing;
- secreto temporal de aprovisionamiento;
- repositorio y credenciales GitHub;
- credenciales SSH del target;
- secretos de Openship y su clave de cifrado;
- DB del relay y backups de ciphertext;
- dominio, DNS y certificados;
- logs y metadatos operativos.

### 8.2 Nuevas fronteras de confianza

| Frontera | Riesgo nuevo | Control mínimo |
| --- | --- | --- |
| GitHub → Openship | Token amplio o webhook falsificado | GitHub App/repo único, secret de webhook, rama protegida. |
| Openship → VPS | Credencial SSH permite control del host | Usuario dedicado, key separada, sudo mínimo, rotación y firewall. |
| Openship build → repo | Código de PR puede leer secretos de build | Previews sin secretos productivos; aprobación antes de build privilegiado. |
| Dashboard/API | Sesión o PAT comprometido | MFA si está disponible, PAT scoped/expirable, origin guard, audit. |
| MCP | Agente ejecuta acción destructiva | No habilitar inicialmente; read-only y consentimiento por recurso. |
| Request logs | IP/UA/horarios retenidos | Retención mínima, acceso restringido, no bodies. |
| Backup externo | Copia de control plane/relay expuesta | Cifrado, credencial mínima, restore drill, destino separado. |
| Hybrid edge | Bypass directo del origin o cache de API | Firewall/origin auth, route tests, `no-store`, TLS end-to-end. |

### 8.3 Controles obligatorios antes de cualquier dato real

- Pin de versión de Openship y mecanismo de actualización/rollback del propio control plane.
- Revisión de advisories y `SECURITY.md`; solo la última versión recibe soporte.
- VPS parcheado, SSH por key, root login deshabilitado si es compatible y firewall default-deny.
- Docker, no modo bare.
- Dominio y TLS verificados; HSTS solo tras comprobar subdominios y recuperación.
- Headers reales inspeccionados, no inferidos de la web comercial.
- No secretos de producción en preview ni variables `VITE_*` sensibles.
- Request/body logs auditados para confirmar que no almacenan tokens o ciphertext completo.
- Backup fuera del host y restore drill en un entorno limpio.
- Recovery de FlowTracker probado por separado desde exportación local.
- Runbook de rotación de capabilities y revocación de dispositivo.
- Prueba de caída de Openship/relay que confirme que el libro local sigue operativo.
- Prueba de rollback fallido, porque Openship documenta que el health gate de rollback está pendiente.

## 9. Coste y carga operativa

### 9.1 Openship

| Modalidad | Precio publicado | Costes no incluidos |
| --- | --- | --- |
| Self-hosted Hobby | USD 0 por Openship | VPS, dominio, backups, correo, horas de operación, incidentes. |
| Cloud | USD 20/asiento/mes; compute y bandwidth según uso | Due diligence, posibles overages y dependencia de proveedor. |
| Business híbrido | Custom | SLA, SSO/SCIM, soporte y retención extendida sujetos a contrato. |

La licencia canónica observada en el repositorio y página de precios es **Apache-2.0**. Permite uso,
modificación y distribución comercial bajo sus condiciones. No se propone modificar o redistribuir Openship
en esta evaluación.

### 9.2 Cloudflare vigente

El diseño aprobado estima unas 300 requests/día. A fecha de corte, la documentación oficial publica para
Workers Free 100 000 requests/día y para D1 Free 5 millones de filas leídas/día, 100 000 escritas/día, 5 GB
totales y 500 MB por base. La escala prevista está varios órdenes por debajo, aunque deben monitorizarse filas,
no solo requests.

Migrar a Openship no se justifica por ahorro directo en este volumen. El argumento tendría que ser experiencia
operativa, soberanía, previews o portabilidad, no capacidad ni coste de sync.

## 10. Plan de adopción por fases

### Fase 0 — Decisión y scope lock

- Aprobar explícitamente que se evaluará Openship.io `0.1.11` o una versión posterior fijada.
- Elegir local-only o preview remoto.
- Determinar si se permite una cuenta Openship Cloud o solo self-host.
- Prohibir datos reales, DNS productivo y secretos productivos.
- Registrar owner, fecha de caducidad y criterio de limpieza del piloto.

**Salida:** scope lock y checklist aprobados.

### Fase 1 — Prueba local

1. Ejecutar Openship en modo local reversible.
2. Desplegar el checkout mediante carpeta local.
3. Forzar `npm ci`, `npm run build` y `dist`.
4. Verificar rutas/hash, recarga, assets, fuentes, manifest y service worker.
5. Ejecutar dataset sintético, cerrar y reabrir, confirmar persistencia local.
6. Confirmar que no existe acceso a sync productivo.
7. Desplegar una segunda versión y probar rollback de código.
8. Documentar consumo de CPU/RAM/disco y tiempos de build.

**Gate:** build reproducible, SPA/PWA funcional, cero secretos/datos reales y limpieza verificada.

### Fase 2 — Preview remoto aislado

1. Crear proyecto/branch de preview.
2. Usar hostname temporal y acceso restringido si Openship lo permite; si no, añadir protección externa.
3. Probar push-to-deploy y entorno preview.
4. Ejecutar tests/QA antes del deploy; no confiar solo en el build Vite.
5. Inspeccionar headers, CSP, caching, service worker y fallback.
6. Probar fallo de build, fallo de healthcheck, rollback y redeploy exacto.
7. Revisar logs para IP, UA, paths, tokens y cuerpos.
8. Eliminar entorno y verificar que dominio, contenedor y artefactos se limpian.

**Gate:** preview útil, aislado y eliminable; ningún hallazgo alto abierto.

### Fase 3 — Decisión productiva

Elegir una de tres salidas:

- **No adoptar:** conservar Cloudflare; registrar aprendizaje.
- **Adoptar solo previews:** producción continúa en Cloudflare.
- **Adoptar origen web híbrido:** diseñar Cloudflare Worker Route + Openship origin en un ADR y realizar
  canary sin sync real antes de mover DNS.

**Gate:** decisión humana; no automática por resultado técnico.

### Fase 4 — Portabilidad del relay, solo si se justifica

- ADR nuevo para store portable.
- Implementación paralela D1/Postgres detrás de una interfaz común.
- Suite contractual idéntica.
- Export/import y doble escritura solo si el threat model lo admite.
- Migración reversible con checkpoint, backup y ventana.
- Recovery drill con dos navegadores y un dispositivo limpio.

**Gate:** auditoría de seguridad y recuperación aprobada. No forma parte de la integración inicial.

## 11. Plan de configuración candidata para el piloto

No ejecutar estos valores como receta productiva. Son el contrato esperado que debe confirmar la UI/CLI de
la versión fijada.

| Campo | Valor candidato |
| --- | --- |
| Source | Carpeta local primero; GitHub solo en fase 2 |
| Package manager | npm |
| Install | `npm ci` |
| Build | `npm run build` |
| Output | `dist` |
| Runtime | static/Vite; Docker sandboxed si crea contenedor |
| Environment | preview |
| Datos | sintéticos |
| Sync | desactivada o workspace/relay desechable local |
| Auto-deploy | off en fase 1; branch preview en fase 2 |
| Dominio | temporal, nunca el productivo |
| MCP/API tokens | desactivados, salvo CLI local |
| Analytics | mínimo/desactivado si es configurable |
| Retención | mínima; documentar artefactos y logs |

### Gates de build que Openship debe ejecutar o respetar

Mínimo antes de un preview compartido:

```bash
npm ci
npm test
npm run build
npm run qa:behavior
npm run qa:a11y
```

Los QA visuales/deep/house pueden ser obligatorios según el tipo de cambio. Si Openship no permite un pipeline
de múltiples comandos confiable, ejecutarlos en CI antes de llamar a su deploy API/CLI; no concatenar un
deploy a un build que ignoró los gates.

## 12. Criterios de aceptación

### Frontend y PWA

- `/` devuelve el `index.html` actual por HTTPS.
- Una ruta inexistente destinada a SPA cae en `index.html`, no en 404 del edge.
- Hashes canónicos y aliases sobreviven recarga/atrás/adelante.
- Assets fingerprinted tienen caché larga; `index.html` y `sw.js` no quedan congelados incorrectamente.
- El service worker instala, actualiza y elimina la caché anterior.
- Offline permite abrir el shell y los datos locales ya existentes.
- IndexedDB/localStorage persisten entre redeploys del servidor.
- Ningún asset bajo `dist/server` queda publicado en el build Openship.

### Seguridad

- CSP efectiva es al menos tan restrictiva como la actual.
- No hay secretos en JS, source maps públicos, logs o variables `VITE_*`.
- HTTPS y renovación funcionan; origen HTTP redirige de manera segura.
- Preview no puede contactar al relay productivo.
- Request logs no capturan headers Authorization ni cuerpos.
- El control plane no está en zero-auth fuera de loopback.
- PAT/SSH usados por el piloto pueden revocarse y se revocan al cierre.

### Operación

- Un deploy fallido no mueve tráfico.
- Un rollback vuelve al commit esperado y pasa smoke test manual.
- Se conoce la retención de artefactos y logs.
- El proyecto puede exportarse o recrearse desde documentación.
- La eliminación del preview borra dominio/ruta/contenedor sin tocar producción.
- Hay propietario y contacto de incidente.

### Sincronización para una futura fase productiva

- `/api/sync/v1/health` responde protocolo `1`, `no-store` y sin contenido sensible.
- Mismo origen funciona desde web/PWA y pairing móvil.
- Push repetido es idempotente.
- Fork/gap/hash inválido se rechazan.
- Capabilities antiguas fallan tras rotación.
- Worker/relay no ve plaintext, claves de workspace o recovery code.
- Caída del relay deja la cola local recuperable.
- Restore del store no hace retroceder silenciosamente cursores/heads.

## 13. Riesgos abiertos y preguntas para el piloto

| ID | Pregunta o riesgo | Severidad | Cómo cerrarlo |
| --- | --- | --- | --- |
| O-01 | ¿La versión concreta respeta `npm run build` y no sustituye por `vite build`? | Alta | Capturar configuración y logs. |
| O-02 | ¿Qué versión Node usa y cómo se fija? | Alta | Pin y prueba reproducible. |
| O-03 | ¿Qué headers aplica al sitio estático y pueden sobrescribir CSP? | Alta | `curl`/browser inspection. |
| O-04 | ¿Cómo cachea `index.html`, `sw.js` y assets? | Alta | Prueba de actualización PWA. |
| O-05 | ¿Preview por PR se crea y elimina automáticamente o solo por rama? | Media | Prueba end-to-end. |
| O-06 | ¿Qué healthcheck usa antes de cutover/rollback? | Alta | Fallo intencional y evidencia. |
| O-07 | ¿Qué request data retiene y por cuánto tiempo cada plan? | Alta | Configuración/contrato y prueba. |
| O-08 | ¿Cloud cifra backups y cuál es el recovery SLA real? | Alta | Restore drill y términos. |
| O-09 | ¿Puede restringirse el origin para aceptar solo Cloudflare? | Alta | Firewall/origin authentication. |
| O-10 | ¿Cloudflare Worker Route convive con el dominio/origen Openship? | Alta | Canary con hostname temporal. |
| O-11 | ¿El control plane self-host exporta/importa secretos sin pérdida? | Media | Migración entre dos instancias de prueba. |
| O-12 | ¿Cómo se actualiza Openship sin interrumpir apps y cómo se revierte? | Alta | Runbook y prueba. |
| O-13 | ¿Qué soporte real existe para un incidente crítico? | Alta | Plan/contrato; no inferir de GitHub stars. |
| O-14 | ¿MCP puede limitarse de verdad a read-only y un proyecto? | Alta si se habilita | `tools/list` y llamadas negativas. |
| O-15 | ¿Existen auditorías externas de seguridad? | Alta | Evidencia del proveedor; hoy no encontrada. |

## 14. Decisiones explícitamente aplazadas

- Crear cuenta o suscripción Openship Cloud.
- Instalar Openship como servicio persistente en la máquina del propietario.
- Conectar GitHub o conceder acceso a repositorios privados.
- Comprar VPS, dominio o almacenamiento.
- Cambiar DNS o certificado productivo.
- Crear PAT/MCP para agentes.
- Publicar FlowTracker o su relay.
- Migrar D1 a Postgres/SQLite.
- Cambiar la restricción de mismo origen o la CSP.
- Modificar el modelo E2E, capabilities, pairing o recuperación.
- Cambiar el canal Electron.

## 15. Fuentes

### FlowTracker

- `CLAUDE.md` — arquitectura y reglas locales.
- `package.json`, `vite.config.ts`, `index.html`, `public/sw.js` y `scripts/prepare-site-output.mjs`.
- `src/sync/personal/controller.ts` y `src/collaboration/cloudflareTransport.ts`.
- `worker/index.js`, `worker/relay/**`, `worker/schema.sql` y `worker/wrangler.example.jsonc`.
- `docs/adr/0006-cloudflare-d1-sync-relay.md`, `docs/adr/0007-electron-desktop-shell.md` y
  `docs/sync-api-v1.md`.

### Openship, fuentes oficiales

- [Repositorio y README](https://github.com/oblien/openship).
- [README fijado al commit evaluado](https://github.com/oblien/openship/blob/4bcfb7e56de1807dca935e8650a6f1da8751173e/README.md).
- [Política de seguridad](https://github.com/oblien/openship/blob/4bcfb7e56de1807dca935e8650a6f1da8751173e/SECURITY.md).
- [Release `v0.1.11`](https://github.com/oblien/openship/releases/tag/v0.1.11).
- [Documentación](https://openship.io/docs).
- [Runtime model](https://openship.io/docs/architecture/runtime-model).
- [Data ownership](https://openship.io/docs/architecture/data-ownership).
- [MCP](https://openship.io/docs/mcp).
- [Trust & Security](https://openship.io/trust).
- [Precios y matriz de planes](https://openship.io/pricing).
- Código fijado: [detección Vite](https://github.com/oblien/openship/blob/4bcfb7e56de1807dca935e8650a6f1da8751173e/packages/core/src/stacks.ts) y
  [generación nginx para SPA](https://github.com/oblien/openship/blob/4bcfb7e56de1807dca935e8650a6f1da8751173e/packages/adapters/src/runtime/docker-build-plan.ts).
- Trabajo pendiente fijado: [rollback `PENDING.md`](https://github.com/oblien/openship/blob/4bcfb7e56de1807dca935e8650a6f1da8751173e/apps/api/src/modules/deployments/rollback/PENDING.md).

### Cloudflare, fuentes oficiales vigentes

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

## 16. Registro de validación de esta evaluación

La documentación se comprobó contra los archivos existentes y el estado ejecutable actual:

| Comprobación | Resultado 2026-07-20 |
| --- | --- |
| `git diff --check -- docs/historia/openship-integration-evaluation.md` | Aprobado |
| Referencias locales requeridas | Todas existen |
| Restricción same-origin/CSP | Confirmada en `controller.ts` e `index.html` |
| Scripts canónicos | Confirmados en `package.json` |
| `npm test` | **24 archivos, 213 pruebas aprobadas** |
| `npm run build` | Aprobado con Vite 8.1.4; `dist/index.html` y assets generados |
| Cambios de producto/infrastructura | Ninguno; solo este documento |

Estas pruebas demuestran que el baseline local usado para razonar compila y pasa su suite actual. No prueban
Openship en runtime; esa evidencia debe producirla la Fase 1.

## 17. Decisión propuesta para aprobación humana

> Aprobar únicamente un piloto de Openship.io sin datos reales, comenzando en local y, si pasa los gates,
> continuando con un preview remoto desechable. Mantener Cloudflare como producción y como relay D1 canónico.
> No mover DNS, no contratar Cloud y no portar el relay hasta revisar la evidencia del piloto y emitir una
> decisión independiente.

La integración deja de ser experimental solo cuando existen evidencia de build/QA, inspección de seguridad,
prueba de rollback, limpieza, runbook de incidentes y —si alguna vez aloja sync— backup/restore y recuperación
E2E aprobados.
