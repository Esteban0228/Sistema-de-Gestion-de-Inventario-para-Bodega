# Fase 5 — Prototipo Navegable Refactorizado (SGIB)

## Información del Proyecto
- **Proyecto:** Sistema de Gestión de Inventario para Bodega (Cadena de Sucursales — SGIB)
- **Ficha y Grupo:** Ficha 3239188 — ADSO · Grupo 10
- **Fase:** 5 — Mockup / Prototipo Navegable Refactorizado (levantamiento de hallazgos H1–H13)

---

## Ejecución Local (Sin Servidor)
El código fuente completo (HTML/CSS/JS) está alojado directamente en este repositorio:
- [Index.html](Index.html)
- [css/styles.css](css/styles.css)
- [js/app.js](js/app.js)

Para abrir el prototipo, simplemente haz doble clic sobre `Fase 5/Index.html` en cualquier navegador moderno (Chrome, Edge o Firefox). No requiere servidor ni dependencias externas.

---

## Matriz de Levantamiento de Hallazgos (Evaluación Fase 5)

| Ref. | Hallazgo del Evaluador | Solución Implementada |
| :---: | :--- | :--- |
| **H1** | Código fuente HTML/CSS/JS ausente en el repositorio | Código fuente completo alojado en `Fase 5/Index.html`, `Fase 5/css/styles.css` y `Fase 5/js/app.js`. |
| **H2** | Cambio de tema no debe operar de forma anónima | El selector de tema Claro/Oscuro se oculta en Landing/Login y solo aparece tras iniciar sesión, guardándose por perfil (`sgib_theme_user_<id>`). |
| **H3** | Botones rápidos de rol son temporales para demo | Etiquetados explícitamente como **Temporal · Retirar en Fase 6**, junto con formulario completo de autenticación y bloqueo por 5 intentos fallidos (RN-009). |
| **H4** | Falta flujo de «¿Olvidó su contraseña?» | Modal interactivo de recuperación por correo registrado con generación y verificación de código temporal de 6 dígitos. |
| **H5** | Flujo dual de onboarding + depuración `HARD DELETE` | Pre-registro público en estado `PENDIENTE`, alta directa administrativa en `ACTIVO`, bandeja de autorización con **Aprobar** y **Rechazar (`HARD DELETE`)**, más soporte DDL en `Fase 4/schema.sql`. |
| **H6** | Alertas automatizadas y digest multiproducto | Campana in-app con badge reactivo, panel paramétrico (canales In-App / Email, frecuencia) y vista previa de correo consolidado multiproducto anti-fatiga. |
| **H7** | Valuación por último precio en lugar de PEPS/FIFO | Motor **PEPS/FIFO** real que suma `cantidadDisponible × costoUnitario` de cada lote activo, con tabla desglosada de lotes en Inventario y Ficha de Producto. |
| **H8** | Stock inicial sin movimiento de apertura en Kárdex | Al crear un producto con `stockInicial > 0`, se genera automáticamente el movimiento `INVENTARIO_INICIAL` en el Kárdex y el lote de apertura PEPS. |
| **H9** | Validaciones reactivas en formularios | Validación en tiempo real con clases `.is-valid` / `.is-invalid`, mensajes contextuales bajo el campo, máscara COP, SKU en mayúsculas y bloqueo del botón submit. |
| **H10** | Modales con blur excesivo y uso de `window.alert()` | Backdrop sutil (`backdrop-filter: blur(2px)`), erradicación total de `window.alert()` y `confirm()`, reemplazados por inline feedback, toasts y modales propios. |
| **H11** | Inputs activos con relleno grisáceo confuso | Inputs activos con fondo blanco limpio (claro) o fondo contrastado con borde azul nítido (oscuro); relleno gris reservado exclusivamente para `disabled` / `readonly`. |
| **H12** | Salidas producto a producto y liquidación errónea | Formulario maestro-detalle para salidas y ventas **multiproducto** en una sola pantalla con vista previa y liquidación de factura por consumo real de lotes PEPS. |
| **H13** | Ausencia de vistas Administrador y RBAC real | Módulos completos de **Gestión de Usuarios** (switch Activo/Inactivo y pre-registros), **Gestión de Sucursales** (RF-003, protección RN-006) y **Reportes Comparativos Multi-Sucursal** (RF-013), con vista **403 Acceso Restringido** para roles no autorizados. |

---

## Credenciales de Prueba (Prototipo Fase 5)
> **Nota (H3):** Los botones de acceso rápido del login son temporales para sustentación de Fase 5 y deben retirarse en el paso a producción (Fase 6).

| Rol | Correo | Usuario | Contraseña | Alcance |
| :--- | :--- | :--- | :--- | :--- |
| **Administrador** | `admin@sgib.com` | `admin` | `Sgib2026*` | Global: Usuarios, pre-registros, sucursales, reportes comparativos y operación. |
| **Encargado de Bodega** | `bodega@sgib.com` | `bodega` | `Sgib2026*` | Sucursal asignada: Inventario, lotes PEPS, entradas, salidas, Kárdex, catálogos y alertas. |
| **Vendedor** | `ventas@sgib.com` | `ventas` | `Sgib2026*` | Sucursal asignada: Consulta de existencias y registro de ventas multiproducto. |
