# Scope lock — onboarding de sincronización personal

Fecha: 2026-07-23

## Objetivo

Hacer que una persona sin conocimientos de bases de datos o infraestructura pueda conectar su teléfono desde FlowTracker sin instrucciones externas: una acción en la laptop, un QR privado y una confirmación inequívoca cuando el teléfono queda enlazado.

## Evidencia de línea base

- `identity.json` aprobado, versión `2.3.1`, hash `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.
- Suite base: 24 archivos y 219 pruebas aprobadas.
- Captura inspeccionada: `/var/folders/qm/yjcjrk2x4mv26l2br2ljnlh80000gn/T/flowtracker-personal-sync-ui-qa/desktop-sync-reset-complete.png`.
- Divergencia visual: el estado inicial muestra un párrafo largo, una URL de relay y un secreto de aprovisionamiento; la acción queda desanclada y la conexión móvil comparte jerarquía con exportar, restaurar y restablecer.
- El primer intento de QA Electron se detuvo porque una instancia real de FlowTracker ya estaba abierta. No se cerró ni se modificó esa instancia o su directorio de datos.

## Archivos y responsabilidades autorizadas

- `src/components/PersonalSyncSettings.tsx`: recorrido guiado y estados de conexión.
- `src/components/PersonalSyncQr.tsx`: QR generado localmente para el enlace privado.
- `src/sync/personal/controller.ts`: aprovisionamiento mediante el puente seguro de escritorio y compatibilidad web de desarrollo.
- `src/vite-env.d.ts`: contrato tipado del puente.
- `electron/main.cjs` y `electron/preload.cjs`: IPC estrecho, validado, y credencial de aprovisionamiento en el llavero de macOS.
- `src/styles.css`: composición, jerarquía, estados y adaptación responsive del recorrido.
- `src/App.tsx` y `src/components/SettingsPrimitives.tsx`: agrupación semántica de “Conexión móvil” y “Respaldo local”, solo si es necesaria para corregir la jerarquía.
- `src/navigation.ts` y referencias de copy a esa ruta: hacer descubrible “Teléfono y respaldo” sin cambiar su URL estable.
- `src/lib/icons.ts`, `src/visual-kit/icons.ts`: únicamente roles semánticos que el recorrido requiera.
- `scripts/electron-personal-sync-e2e.mjs`, `scripts/personal-sync-e2e.mjs` y pruebas directamente relacionadas: validar el nuevo contrato y usar un perfil Electron aislado.
- `package.json` y `package-lock.json`: una dependencia de QR solo si la generación local accesible no puede resolverse con el runtime existente.
- Documentación operativa de sincronización: reflejar que el usuario no administra D1, queries ni secretos desde la interfaz.

## Exclusiones

- No cambiar `identity.json`, tokens compilados, activos de marca o tipografías.
- No cambiar el modelo financiero, las reglas de cuentas, categorías, presupuestos o perfiles compartidos.
- No cambiar el esquema D1 ni el protocolo cifrado de eventos salvo que una prueba revele una incompatibilidad causal. La QA remota reveló lecturas iniciales atrasadas entre regiones; se autoriza únicamente seleccionar una sesión D1 `first-primary` por request, sin alterar esquema o payloads.
- No rediseñar otras rutas de Ajustes.
- No tocar la instancia de usuario abierta ni `/Users/gonzaloalmendariz/Library/Application Support/FlowTracker`.
- No usar Sites ni migrar el hosting fuera de Cloudflare en esta iteración.

## Riesgos que deben permanecer bloqueados

- El secreto de aprovisionamiento no puede aparecer en el DOM, renderer, URL, logs o QR.
- El QR contiene capacidades privadas: debe generarse localmente, presentarse como privado y retirarse después del primer enlace confirmado.
- El proceso principal no puede convertir el IPC en un proxy de red genérico; origen, remitente y cuerpo deben validarse.
- La revocación remota no puede borrar movimientos locales.
- Un fallo offline no puede retirar claves locales antes de confirmar el borrado remoto.
- La QA no puede reutilizar el perfil real de Electron.

## Criterios de terminación y validación

1. Estado vacío: una explicación breve, tres pasos visibles y una sola acción primaria.
2. Estado de preparación: progreso perceptible y sin campos técnicos.
3. Estado de enlace: QR escaneable, instrucciones concretas y alternativa de copiar enlace.
4. Estado enlazado: confirmación, última sincronización, pendientes y acciones de gestión subordinadas.
5. Estados de error y revocación: lenguaje accionable, foco seguro y conservación local comprobada.
6. Pruebas unitarias completas, build, Electron local con perfil aislado, teléfono 390×844 y escritorio 1440×932/1280×800.
7. Inspección visual de capturas reales, teclado, roles accesibles y texto ampliado.
8. E2E remoto contra Cloudflare: convergencia al reabrir la app, D1 sin texto financiero legible y limpieza de espacios de prueba.
9. Paquete instalado firmado ad hoc y smoke test sin tocar datos reales.

## Regla de parada

Detenerse antes de publicar si una solución exige exponer la credencial al renderer, debilitar CSP/CORS/cifrado, modificar datos reales o ampliar el alcance fuera de los archivos declarados.
