# Fase 4 — Diseño de Base de Datos: Sistema de Gestión de Inventario para Bodega (SGIB)

## 1. Identificación de Entidades
Con base en los requerimientos de la Fase 2 (multibodega / cadena de sucursales) y las recomendaciones técnicas de la evaluación de Fase 5 (PEPS/FIFO, flujo dual de onboarding y notificaciones consolidadas), el modelo relacional se compone de **13 entidades** normalizadas hasta 3FN:

1. **roles:** Perfiles de acceso (`ADMINISTRADOR`, `ENCARGADO_BODEGA`, `VENDEDOR`).
2. **sucursales:** Puntos físicos de operación con inventario independiente y estado (`ACTIVA` / `INACTIVA`, cumpliendo RN-006).
3. **usuarios:** Personal del sistema con máquina de estados (`PENDIENTE`, `ACTIVO`, `INACTIVO`), control de origen (`ADMIN_DIRECTO` vs. `PRE_REGISTRO_PUBLICO`), bloqueo por intentos fallidos (RN-009) y preferencia de tema vinculada a la sesión (H2). Los pre-registros rechazados se eliminan físicamente (`HARD DELETE`, H5).
4. **password_reset_tokens:** Tokens temporales para recuperación segura de credenciales (RF-002 A1, H4).
5. **categorias:** Clasificación de productos independiente por sucursal (`UNIQUE(sucursal_id, nombre)`, RN-010).
6. **proveedores:** Proveedores externos con validación de NIT único (RF-005).
7. **productos:** Catálogo maestro con validación de precios coherentes (`precio_venta > precio_compra_ref`, RN-007), stock mínimo obligatorio > 0 (RN-011) y ubicación física (pasillo, estante, nivel).
8. **lotes_inventario:** Base del método de costeo **PEPS / FIFO** (H7, H8). Cada entrada o `INVENTARIO_INICIAL` genera un lote con fecha, costo unitario y saldo disponible por sucursal.
9. **movimientos_inventario:** Encabezado del Kárdex (`INVENTARIO_INICIAL`, `ENTRADA_COMPRA`, `SALIDA_VENTA`, `SALIDA_DANO_PERDIDA`, `SALIDA_DEVOLUCION`, `SALIDA_AJUSTE`).
10. **movimiento_detalles:** Líneas multiproducto por cada operación maestro-detalle (H12).
11. **consumo_lotes_peps:** Tabla puente de trazabilidad contable que registra exactamente cuántas unidades y a qué costo se descontaron de cada lote PEPS en cada salida/venta.
12. **alertas_stock:** Registro de alertas automáticas (`STOCK_BAJO`, `STOCK_AGOTADO`) con estado (`ACTIVA` / `GESTIONADA`) y bandera `incluida_en_digest` (RF-011, H6).
13. **config_notificaciones:** Parámetros de canales (In-App / Email) y frecuencia del correo consolidado multiproducto (digest anti-fatiga, H6).

---

## 2. Reglas de Integridad y Normalización (1FN a 3FN)
- **1FN:** Todos los atributos son atómicos; los detalles multiproducto y el consumo por lotes están separados en `movimiento_detalles` y `consumo_lotes_peps`.
- **2FN:** Todos los atributos no clave dependen completamente de su llave primaria.
- **3FN:** No existen dependencias transitivas; la valorización real del inventario se obtiene de `lotes_inventario` (`SUM(cantidad_disponible * costo_unitario)`) en lugar de depender de un último precio almacenado en `productos`.
- **Restricciones CHECK y FK:** Validación de `precio_venta > precio_compra_ref`, `stock_minimo > 0`, `cantidad_disponible BETWEEN 0 AND cantidad_inicial` e integridad referencial `ON DELETE RESTRICT` en sucursales, categorías y productos con historial.

---

## 3. Ejecución del Script DDL
El script ejecutable para MySQL 8.0+ con tablas, restricciones, índices y datos semilla se encuentra en [schema.sql](schema.sql).
