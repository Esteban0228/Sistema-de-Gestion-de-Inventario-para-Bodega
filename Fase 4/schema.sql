-- ============================================================================
-- SGIB - Sistema de Gestión de Inventario para Bodega (Cadena de Sucursales)
-- Fase 4: Script DDL y Datos Semilla (MySQL 8.0+)
-- Actualizado con soporte para:
--   - Múltiples sucursales (RF-003)
--   - Flujo dual de usuarios: ACTIVO / INACTIVO / PENDIENTE + Hard Delete (H5)
--   - Valuación PEPS / FIFO mediante lotes de inventario (H7, H8, H12)
--   - Movimiento de apertura INVENTARIO_INICIAL (H8)
--   - Salidas y ventas multiproducto con trazabilidad de lotes consumidos (H12)
--   - Alertas de stock mínimo/nulo y configuración paramétrica de digest (H6)
-- ============================================================================

DROP DATABASE IF EXISTS sgib_bodega_db;
CREATE DATABASE sgib_bodega_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sgib_bodega_db;

-- 1. Roles del sistema (RN-004, RN-008)
CREATE TABLE roles (
    role_id INT AUTO_INCREMENT PRIMARY KEY,
    role_name ENUM('ADMINISTRADOR', 'ENCARGADO_BODEGA', 'VENDEDOR') NOT NULL UNIQUE,
    description VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

-- 2. Sucursales (RF-003, RN-006)
CREATE TABLE sucursales (
    sucursal_id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL UNIQUE,
    direccion VARCHAR(200) NOT NULL,
    ciudad VARCHAR(100) NOT NULL,
    telefono VARCHAR(30) NOT NULL,
    estado ENUM('ACTIVA', 'INACTIVA') NOT NULL DEFAULT 'ACTIVA',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Usuarios y máquina de estados de onboarding (RF-001, RF-002, H5, RN-009)
-- Nota H5: Los pre-registros rechazados se eliminan físicamente (HARD DELETE)
-- para mantener limpia la base de datos.
CREATE TABLE usuarios (
    usuario_id INT AUTO_INCREMENT PRIMARY KEY,
    documento VARCHAR(30) NOT NULL UNIQUE,
    nombre_completo VARCHAR(120) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    username VARCHAR(60) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role_id INT NOT NULL,
    sucursal_id INT NULL,
    estado ENUM('PENDIENTE', 'ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'PENDIENTE',
    origen_registro ENUM('ADMIN_DIRECTO', 'PRE_REGISTRO_PUBLICO') NOT NULL DEFAULT 'ADMIN_DIRECTO',
    tema_preferido ENUM('light', 'dark') NOT NULL DEFAULT 'light',
    intentos_fallidos TINYINT NOT NULL DEFAULT 0,
    bloqueado_hasta DATETIME NULL,
    ultimo_acceso DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_usuarios_roles
        FOREIGN KEY (role_id) REFERENCES roles(role_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_usuarios_sucursales
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 4. Tokens de recuperación de contraseña (RF-002 A1, H4)
CREATE TABLE password_reset_tokens (
    token_id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    token_code VARCHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    usado BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_reset_usuario
        FOREIGN KEY (usuario_id) REFERENCES usuarios(usuario_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Categorías por sucursal (RF-004, RN-006, RN-010)
CREATE TABLE categorias (
    categoria_id INT AUTO_INCREMENT PRIMARY KEY,
    sucursal_id INT NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    descripcion TEXT,
    estado ENUM('ACTIVA', 'INACTIVA') NOT NULL DEFAULT 'ACTIVA',
    UNIQUE KEY uq_categoria_sucursal (sucursal_id, nombre),
    CONSTRAINT fk_categorias_sucursales
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 6. Proveedores (RF-005)
CREATE TABLE proveedores (
    proveedor_id INT AUTO_INCREMENT PRIMARY KEY,
    nit VARCHAR(30) NOT NULL UNIQUE,
    razon_social VARCHAR(150) NOT NULL,
    telefono VARCHAR(30) NOT NULL,
    email VARCHAR(120) NOT NULL,
    direccion VARCHAR(200) NOT NULL,
    estado ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO'
) ENGINE=InnoDB;

-- 7. Catálogo maestro de productos (RF-006, RN-007, RN-011)
CREATE TABLE productos (
    producto_id INT AUTO_INCREMENT PRIMARY KEY,
    sku VARCHAR(50) NOT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    categoria_id INT NOT NULL,
    proveedor_id INT NOT NULL,
    precio_compra_ref DECIMAL(12,2) NOT NULL,
    precio_venta DECIMAL(12,2) NOT NULL,
    stock_minimo INT NOT NULL,
    ubicacion_pasillo VARCHAR(20) DEFAULT 'P-01',
    ubicacion_estante VARCHAR(20) DEFAULT 'E-01',
    ubicacion_nivel VARCHAR(20) DEFAULT 'N-01',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_precios_coherentes CHECK (precio_compra_ref > 0 AND precio_venta > precio_compra_ref),
    CONSTRAINT chk_stock_minimo_positivo CHECK (stock_minimo > 0),
    CONSTRAINT fk_productos_categorias
        FOREIGN KEY (categoria_id) REFERENCES categorias(categoria_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_productos_proveedores
        FOREIGN KEY (proveedor_id) REFERENCES proveedores(proveedor_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 8. Lotes de inventario para valuación PEPS / FIFO por sucursal (H7, H8, H12)
CREATE TABLE lotes_inventario (
    lote_id INT AUTO_INCREMENT PRIMARY KEY,
    codigo_lote VARCHAR(50) NOT NULL UNIQUE,
    producto_id INT NOT NULL,
    sucursal_id INT NOT NULL,
    fecha_ingreso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cantidad_inicial INT NOT NULL,
    cantidad_disponible INT NOT NULL,
    costo_unitario DECIMAL(12,2) NOT NULL,
    origen ENUM('INVENTARIO_INICIAL', 'COMPRA_ENTRADA', 'AJUSTE_POSITIVO') NOT NULL,
    CONSTRAINT chk_lote_cantidades CHECK (cantidad_inicial > 0 AND cantidad_disponible >= 0 AND cantidad_disponible <= cantidad_inicial),
    CONSTRAINT chk_lote_costo CHECK (costo_unitario > 0),
    CONSTRAINT fk_lotes_producto
        FOREIGN KEY (producto_id) REFERENCES productos(producto_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_lotes_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 9. Encabezado de movimientos de inventario / Kárdex (RF-007, RF-008, RF-009, H8, H12)
CREATE TABLE movimientos_inventario (
    movimiento_id INT AUTO_INCREMENT PRIMARY KEY,
    tipo_movimiento ENUM(
        'INVENTARIO_INICIAL',
        'ENTRADA_COMPRA',
        'SALIDA_VENTA',
        'SALIDA_DANO_PERDIDA',
        'SALIDA_DEVOLUCION',
        'SALIDA_AJUSTE'
    ) NOT NULL,
    fecha_movimiento DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sucursal_id INT NOT NULL,
    usuario_id INT NOT NULL,
    proveedor_id INT NULL,
    medio_pago ENUM('EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'CREDITO') NULL,
    numero_referencia VARCHAR(60) NOT NULL,
    total_venta DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    costo_total_peps DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    observaciones VARCHAR(255),
    CONSTRAINT fk_mov_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_mov_usuario
        FOREIGN KEY (usuario_id) REFERENCES usuarios(usuario_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_mov_proveedor
        FOREIGN KEY (proveedor_id) REFERENCES proveedores(proveedor_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

-- 10. Detalle multiproducto de movimientos (RF-007 A1, RF-009, H12)
CREATE TABLE movimiento_detalles (
    detalle_id INT AUTO_INCREMENT PRIMARY KEY,
    movimiento_id INT NOT NULL,
    producto_id INT NOT NULL,
    cantidad INT NOT NULL,
    precio_unitario DECIMAL(12,2) NOT NULL,
    costo_peps_calculado DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    CONSTRAINT chk_det_cantidad CHECK (cantidad > 0),
    CONSTRAINT chk_det_precio CHECK (precio_unitario >= 0),
    CONSTRAINT fk_det_movimiento
        FOREIGN KEY (movimiento_id) REFERENCES movimientos_inventario(movimiento_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_det_producto
        FOREIGN KEY (producto_id) REFERENCES productos(producto_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 11. Trazabilidad de consumo exacto de lotes PEPS por cada línea de salida (H7, H12)
CREATE TABLE consumo_lotes_peps (
    consumo_id INT AUTO_INCREMENT PRIMARY KEY,
    detalle_id INT NOT NULL,
    lote_id INT NOT NULL,
    cantidad_consumida INT NOT NULL,
    costo_unitario_lote DECIMAL(12,2) NOT NULL,
    CONSTRAINT chk_consumo_positivo CHECK (cantidad_consumida > 0),
    CONSTRAINT fk_consumo_detalle
        FOREIGN KEY (detalle_id) REFERENCES movimiento_detalles(detalle_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_consumo_lote
        FOREIGN KEY (lote_id) REFERENCES lotes_inventario(lote_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 12. Alertas de stock mínimo / agotado (RF-011, H6)
CREATE TABLE alertas_stock (
    alerta_id INT AUTO_INCREMENT PRIMARY KEY,
    producto_id INT NOT NULL,
    sucursal_id INT NOT NULL,
    tipo_alerta ENUM('STOCK_BAJO', 'STOCK_AGOTADO') NOT NULL,
    stock_actual INT NOT NULL,
    stock_minimo INT NOT NULL,
    estado ENUM('ACTIVA', 'GESTIONADA') NOT NULL DEFAULT 'ACTIVA',
    incluida_en_digest BOOLEAN NOT NULL DEFAULT FALSE,
    creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    gestionada_en DATETIME NULL,
    CONSTRAINT fk_alertas_producto
        FOREIGN KEY (producto_id) REFERENCES productos(producto_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_alertas_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

-- 13. Configuración paramétrica de notificaciones y digest por lotes (H6)
CREATE TABLE config_notificaciones (
    config_id INT AUTO_INCREMENT PRIMARY KEY,
    sucursal_id INT NULL,
    canal_in_app BOOLEAN NOT NULL DEFAULT TRUE,
    canal_email_digest BOOLEAN NOT NULL DEFAULT TRUE,
    frecuencia_digest ENUM('INMEDIATO_CONSOLIDADO', 'CADA_6_HORAS', 'DIARIO_8AM') NOT NULL DEFAULT 'CADA_6_HORAS',
    destinatarios_email VARCHAR(255) NOT NULL DEFAULT 'bodega@sgib.com,admin@sgib.com',
    incluir_stock_bajo BOOLEAN NOT NULL DEFAULT TRUE,
    incluir_stock_agotado BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cfg_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

-- Índices de rendimiento (RNF-001)
CREATE INDEX idx_productos_sku ON productos(sku);
CREATE INDEX idx_lotes_fifo ON lotes_inventario(producto_id, sucursal_id, fecha_ingreso);
CREATE INDEX idx_movimientos_fecha ON movimientos_inventario(fecha_movimiento);
CREATE INDEX idx_alertas_estado ON alertas_stock(estado, sucursal_id);

-- ============================================================================
-- DATOS SEMILLA DE REFERENCIA
-- ============================================================================

INSERT INTO roles (role_name, description) VALUES
('ADMINISTRADOR', 'Control global de usuarios, sucursales, auditoría y reportes comparativos'),
('ENCARGADO_BODEGA', 'Gestión operativa de catálogo, lotes PEPS, entradas, salidas y alertas de su sucursal'),
('VENDEDOR', 'Registro de ventas multiproducto en su sucursal con descuento automático PEPS');

INSERT INTO sucursales (nombre, direccion, ciudad, telefono, estado) VALUES
('Bodega Central Norte', 'Av. Industrial # 45-20', 'Bogotá', '+57 601 555 0101', 'ACTIVA'),
('Sucursal Occidente', 'Calle 13 # 82-15', 'Medellín', '+57 604 555 0202', 'ACTIVA'),
('Sucursal Sur', 'Cra. 5 # 28-40', 'Cali', '+57 602 555 0303', 'ACTIVA');

INSERT INTO usuarios (documento, nombre_completo, email, username, password_hash, role_id, sucursal_id, estado, origen_registro) VALUES
('1020304050', 'Cristian Camilo Bastidas', 'admin@sgib.com', 'admin', '$2a$12$e8y10z8fK9x1qO3vXyz0123456789abcdef', 1, NULL, 'ACTIVO', 'ADMIN_DIRECTO'),
('1030405060', 'Julián Camilo Losada', 'bodega@sgib.com', 'bodega', '$2a$12$9q10x3vL0z8fK7yXyz0123456789abcdef', 2, 1, 'ACTIVO', 'ADMIN_DIRECTO'),
('1040506070', 'Laura Gómez', 'ventas@sgib.com', 'ventas', '$2a$12$1a2b3c4d5e6f7g8hXyz0123456789abcdef', 3, 1, 'ACTIVO', 'ADMIN_DIRECTO'),
('1050607080', 'Daniel Esteban Espinosa', 'esteban.nuevo@sgib.com', 'despinosa', '$2a$12$7z6y5x4w3v2u1t0sXyz0123456789abcdef', 2, 2, 'PENDIENTE', 'PRE_REGISTRO_PUBLICO');

INSERT INTO categorias (sucursal_id, nombre, descripcion) VALUES
(1, 'Herramientas Manuales', 'Martillos, llaves, destornilladores y alicates'),
(1, 'Fijación y Tornillería', 'Tornillos industriales, chazos, pernos y tuercas'),
(1, 'Seguridad Industrial (EPP)', 'Guantes, gafas, cascos y arneses'),
(2, 'Herramientas Manuales', 'Herramientas de uso pesado para sucursal Occidente');

INSERT INTO proveedores (nit, razon_social, telefono, email, direccion) VALUES
('900123456-1', 'Suministros Industriales S.A.S.', '+57 310 123 4567', 'ventas@suministrosind.com', 'Parque Industrial Km 4'),
('890987654-2', 'Distribuidora Andina Ltda.', '+57 315 789 1234', 'contacto@andinadist.com', 'Av. 5ta # 12-40');

INSERT INTO productos (sku, nombre, descripcion, categoria_id, proveedor_id, precio_compra_ref, precio_venta, stock_minimo, ubicacion_pasillo, ubicacion_estante, ubicacion_nivel) VALUES
('HT-MAR-01', 'Martillo de Uña 16oz Fibra', 'Mango ergonómico en fibra de vidrio', 1, 1, 18000.00, 28000.00, 10, 'P-01', 'E-02', 'N-01'),
('FS-TOR-02', 'Tornillo Drywall 6x1 Caja x1000', 'Cabeza trompeta fosfatado negro', 2, 2, 22000.00, 34000.00, 8, 'P-02', 'E-01', 'N-03'),
('SE-GUA-03', 'Guantes de Nitrilo Talla L', 'Resistentes a abrasión y aceites', 3, 1, 7500.00, 13500.00, 15, 'P-03', 'E-04', 'N-02');

-- Lotes iniciales PEPS (diferentes costos por lote para validar valuación FIFO real)
INSERT INTO lotes_inventario (codigo_lote, producto_id, sucursal_id, fecha_ingreso, cantidad_inicial, cantidad_disponible, costo_unitario, origen) VALUES
('LOT-2026-001', 1, 1, '2026-10-01 08:30:00', 20, 15, 17500.00, 'INVENTARIO_INICIAL'),
('LOT-2026-002', 1, 1, '2026-10-20 10:15:00', 25, 25, 19200.00, 'COMPRA_ENTRADA'),
('LOT-2026-003', 2, 1, '2026-10-05 09:00:00', 12, 12, 22000.00, 'INVENTARIO_INICIAL'),
('LOT-2026-004', 3, 1, '2026-10-10 14:00:00', 10, 4, 7500.00, 'INVENTARIO_INICIAL');

INSERT INTO config_notificaciones (sucursal_id, canal_in_app, canal_email_digest, frecuencia_digest, destinatarios_email) VALUES
(NULL, TRUE, TRUE, 'CADA_6_HORAS', 'bodega@sgib.com,admin@sgib.com');
