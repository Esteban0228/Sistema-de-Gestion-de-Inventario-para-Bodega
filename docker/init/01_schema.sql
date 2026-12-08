-- ============================================================================
-- SGIB - Inicialización automática de Base de Datos (Docker MySQL 8.0)
-- Se ejecuta automáticamente al crear el contenedor mediante docker/init/
-- ============================================================================

CREATE DATABASE IF NOT EXISTS sgib_bodega_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sgib_bodega_db;

CREATE TABLE IF NOT EXISTS roles (
    role_id INT AUTO_INCREMENT PRIMARY KEY,
    role_name ENUM('ADMINISTRADOR', 'ENCARGADO_BODEGA', 'VENDEDOR') NOT NULL UNIQUE,
    description VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sucursales (
    sucursal_id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL UNIQUE,
    direccion VARCHAR(200) NOT NULL,
    ciudad VARCHAR(100) NOT NULL,
    telefono VARCHAR(30) NOT NULL,
    estado ENUM('ACTIVA', 'INACTIVA') NOT NULL DEFAULT 'ACTIVA',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS usuarios (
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

CREATE TABLE IF NOT EXISTS password_reset_tokens (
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

CREATE TABLE IF NOT EXISTS categorias (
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

CREATE TABLE IF NOT EXISTS proveedores (
    proveedor_id INT AUTO_INCREMENT PRIMARY KEY,
    nit VARCHAR(30) NOT NULL UNIQUE,
    razon_social VARCHAR(150) NOT NULL,
    telefono VARCHAR(30) NOT NULL,
    email VARCHAR(120) NOT NULL,
    direccion VARCHAR(200) NOT NULL,
    estado ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO'
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS productos (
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

CREATE TABLE IF NOT EXISTS lotes_inventario (
    lote_id INT AUTO_INCREMENT PRIMARY KEY,
    codigo_lote VARCHAR(50) NOT NULL UNIQUE,
    producto_id INT NOT NULL,
    sucursal_id INT NOT NULL,
    fecha_ingreso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cantidad_inicial INT NOT NULL,
    cantidad_disponible INT NOT NULL,
    costo_unitario DECIMAL(12,2) NOT NULL,
    origen ENUM('INVENTARIO_INICIAL', 'ENTRADA_COMPRA', 'AJUSTE_POSITIVO') NOT NULL,
    CONSTRAINT chk_lote_cantidades CHECK (cantidad_inicial > 0 AND cantidad_disponible >= 0 AND cantidad_disponible <= cantidad_inicial),
    CONSTRAINT chk_lote_costo CHECK (costo_unitario > 0),
    CONSTRAINT fk_lotes_producto
        FOREIGN KEY (producto_id) REFERENCES productos(producto_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_lotes_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS movimientos_inventario (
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

CREATE TABLE IF NOT EXISTS movimiento_detalles (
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

CREATE TABLE IF NOT EXISTS consumo_lotes_peps (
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

CREATE TABLE IF NOT EXISTS alertas_stock (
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
    UNIQUE KEY uq_alerta_prod_suc (producto_id, sucursal_id),
    CONSTRAINT fk_alertas_producto
        FOREIGN KEY (producto_id) REFERENCES productos(producto_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_alertas_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS config_notificaciones (
    config_id INT AUTO_INCREMENT PRIMARY KEY,
    sucursal_id INT NULL,
    canal_in_app BOOLEAN NOT NULL DEFAULT TRUE,
    canal_email_digest BOOLEAN NOT NULL DEFAULT TRUE,
    frecuencia_digest ENUM('INMEDIATO_CONSOLIDADO', 'CADA_6_HORAS', 'DIARIO_8AM') NOT NULL DEFAULT 'CADA_6_HORAS',
    destinatarios_email VARCHAR(255) NOT NULL DEFAULT 'bodega@sgib.com,admin@sgib.com',
    incluir_stock_bajo BOOLEAN NOT NULL DEFAULT TRUE,
    incluir_stock_agotado BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_digest_enviado DATETIME NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cfg_sucursal
        FOREIGN KEY (sucursal_id) REFERENCES sucursales(sucursal_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

-- Datos semilla iniciales
INSERT IGNORE INTO roles (role_id, role_name, description) VALUES
(1, 'ADMINISTRADOR', 'Control global de usuarios, sucursales, auditoría y reportes comparativos'),
(2, 'ENCARGADO_BODEGA', 'Gestión operativa de catálogo, lotes PEPS, entradas, salidas y alertas de su sucursal'),
(3, 'VENDEDOR', 'Registro de ventas multiproducto en su sucursal con descuento automático PEPS');

INSERT IGNORE INTO sucursales (sucursal_id, nombre, direccion, ciudad, telefono, estado) VALUES
(1, 'Bodega Central Norte', 'Av. Industrial # 45-20', 'Bogotá', '+57 601 555 0101', 'ACTIVA'),
(2, 'Sucursal Occidente', 'Calle 13 # 82-15', 'Medellín', '+57 604 555 0202', 'ACTIVA'),
(3, 'Sucursal Sur', 'Cra. 5 # 28-40', 'Cali', '+57 602 555 0303', 'ACTIVA');

-- Nota: Contraseña inicial de cuentas semilla = Sgib2026* (actualizada/validada con bcrypt)
INSERT IGNORE INTO usuarios (usuario_id, documento, nombre_completo, email, username, password_hash, role_id, sucursal_id, estado, origen_registro) VALUES
(1, '1020304050', 'Cristian Camilo Bastidas', 'admin@sgib.com', 'admin', '__SEED_BCRYPT__', 1, NULL, 'ACTIVO', 'ADMIN_DIRECTO'),
(2, '1030405060', 'Julián Camilo Losada', 'bodega@sgib.com', 'bodega', '__SEED_BCRYPT__', 2, 1, 'ACTIVO', 'ADMIN_DIRECTO'),
(3, '1040506070', 'Laura Gómez', 'ventas@sgib.com', 'ventas', '__SEED_BCRYPT__', 3, 1, 'ACTIVO', 'ADMIN_DIRECTO'),
(4, '1050607080', 'Daniel Esteban Espinosa', 'esteban.nuevo@sgib.com', 'despinosa', '__SEED_BCRYPT__', 2, 2, 'PENDIENTE', 'PRE_REGISTRO_PUBLICO');

INSERT IGNORE INTO categorias (categoria_id, sucursal_id, nombre, descripcion) VALUES
(1, 1, 'Herramientas Manuales', 'Martillos, llaves, destornilladores y alicates'),
(2, 1, 'Fijación y Tornillería', 'Tornillos industriales, chazos, pernos y tuercas'),
(3, 1, 'Seguridad Industrial (EPP)', 'Guantes, gafas, cascos y arneses'),
(4, 2, 'Herramientas Manuales', 'Herramientas de uso pesado para sucursal Occidente');

INSERT IGNORE INTO proveedores (proveedor_id, nit, razon_social, telefono, email, direccion) VALUES
(1, '900123456-1', 'Suministros Industriales S.A.S.', '+57 310 123 4567', 'ventas@suministrosind.com', 'Parque Industrial Km 4'),
(2, '890987654-2', 'Distribuidora Andina Ltda.', '+57 315 789 1234', 'contacto@andinadist.com', 'Av. 5ta # 12-40');

INSERT IGNORE INTO productos (producto_id, sku, nombre, descripcion, categoria_id, proveedor_id, precio_compra_ref, precio_venta, stock_minimo, ubicacion_pasillo, ubicacion_estante, ubicacion_nivel) VALUES
(1, 'HT-MAR-01', 'Martillo de Uña 16oz Fibra', 'Mango ergonómico en fibra de vidrio', 1, 1, 19200.00, 28000.00, 10, 'P-01', 'E-02', 'N-01'),
(2, 'FS-TOR-02', 'Tornillo Drywall 6x1 Caja x1000', 'Cabeza trompeta fosfatado negro', 2, 2, 22000.00, 34000.00, 8, 'P-02', 'E-01', 'N-03'),
(3, 'SE-GUA-03', 'Guantes de Nitrilo Talla L', 'Resistentes a abrasión y aceites', 3, 1, 7500.00, 13500.00, 15, 'P-03', 'E-04', 'N-02');

INSERT IGNORE INTO lotes_inventario (lote_id, codigo_lote, producto_id, sucursal_id, fecha_ingreso, cantidad_inicial, cantidad_disponible, costo_unitario, origen) VALUES
(1, 'LOT-2026-001', 1, 1, '2026-10-01 08:30:00', 20, 12, 17500.00, 'INVENTARIO_INICIAL'),
(2, 'LOT-2026-002', 1, 1, '2026-10-20 10:15:00', 25, 25, 19200.00, 'ENTRADA_COMPRA'),
(3, 'LOT-2026-003', 2, 1, '2026-10-05 09:00:00', 14, 14, 22000.00, 'INVENTARIO_INICIAL'),
(4, 'LOT-2026-004', 3, 1, '2026-10-10 14:00:00', 10, 4, 7500.00, 'INVENTARIO_INICIAL'),
(5, 'LOT-2026-005', 1, 2, '2026-10-15 09:30:00', 18, 15, 18000.00, 'INVENTARIO_INICIAL');

INSERT IGNORE INTO config_notificaciones (config_id, sucursal_id, canal_in_app, canal_email_digest, frecuencia_digest, destinatarios_email) VALUES
(1, NULL, TRUE, TRUE, 'CADA_6_HORAS', 'bodega@sgib.com,admin@sgib.com');
