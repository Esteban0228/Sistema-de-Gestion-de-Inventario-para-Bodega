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

---

## Evidencias Gráficas del Prototipo (Capturas en Alta Resolución)

Todas las pantallas clave que evidencian el levantamiento de los hallazgos **H1–H13** se encuentran alojadas en `Fase 5/screenshots/`:

### 1. Acceso, Autenticación y Temas (H2, H3, H4, H10)
- **Landing pública (sin selector de tema anónimo — H2):**  
  ![Landing pública SGIB](screenshots/01_landing.png)
- **Inicio de sesión con aviso temporal de botones demo (H3) y recuperación (H4):**  
  ![Login SGIB](screenshots/02_login_roles_demo.png)
- **Modal interactivo «¿Olvidó su contraseña?» con token y backdrop sutil 2px (H4, H10):**  
  ![Recuperación de contraseña](screenshots/03_recuperar_contrasena.png)
- **Dashboard operativo en modo claro con valorización real PEPS (H7):**  
  ![Dashboard modo claro](screenshots/04_dashboard_claro.png)
- **Dashboard en modo oscuro habilitado únicamente tras iniciar sesión (H2):**  
  ![Dashboard modo oscuro](screenshots/05_dashboard_oscuro.png)

### 2. Operación PEPS/FIFO, Validación Reactiva y Kárdex (H7, H8, H9, H11, H12)
- **Catálogo de inventario y tabla de desglose por lotes PEPS/FIFO (H7):**  
  ![Inventario y lotes PEPS](screenshots/06_inventario_lotes_peps.png)
- **Modal de producto con validación inline en tiempo real, máscara COP e inputs limpios (H8, H9, H11):**  
  ![Validación reactiva de producto](screenshots/07_modal_producto_validacion_h9.png)
- **Registro de entradas multiproducto creador de lotes PEPS (RF-007):**  
  ![Entradas de inventario](screenshots/08_entradas_inventario.png)
- **Salidas y ventas multiproducto maestro-detalle con consumo y liquidación PEPS (H12):**  
  ![Salidas multiproducto PEPS](screenshots/09_salidas_multiproducto_peps.png)
- **Kárdex transaccional con filtros avanzados y movimiento `INVENTARIO_INICIAL` (H8, RF-012):**  
  ![Kárdex transaccional](screenshots/10_kardex_consultas.png)

### 3. Alertas Consolidadas, Administración y RBAC 403 (H5, H6, H13)
- **Centro de alertas, configuración paramétrica y vista previa de correo consolidado (H6):**  
  ![Alertas y digest email](screenshots/11_alertas_digest_email.png)
- **Panel Administrador — Gestión de usuarios, switch Activo/Inactivo y bandeja de pre-registros (`HARD DELETE`, H5, H13):**  
  ![Usuarios y pre-registros](screenshots/12_admin_usuarios_preregistros.png)
- **Panel Administrador — Gestión de sucursales con protección RN-006 (RF-003, H13):**  
  ![Gestión de sucursales](screenshots/13_admin_sucursales.png)
- **Panel Administrador — Reportes comparativos multi-sucursal (RF-013, H13):**  
  ![Reportes comparativos](screenshots/14_admin_reportes_comparativos.png)
- **Control de acceso RBAC — Pantalla 403 Acceso Restringido para rol operativo (H13):**  
  ![Protección RBAC 403](screenshots/15_rbac_403_restringido.png)
