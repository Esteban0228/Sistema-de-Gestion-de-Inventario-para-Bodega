# SGIB — Sistema de Gestión de Inventario para Bodega (Cadena de Sucursales)

Proyecto formativo **ADSO — SENA (Ficha 3239188 · Grupo 10)**.  
Aplicación web full-stack para el control de inventario multi-sucursal con valuación **PEPS / FIFO**, salidas y ventas multiproducto, trazabilidad de lotes en Kárdex, onboarding dual con autorización administrativa (`HARD DELETE`), alertas consolidadas (digest) y control de acceso por roles (RBAC).

---

## 1. Estructura del Repositorio

```text
Sistema-de-Gestion-de-Inventario-para-Bodega/
├── backend/                  # API REST (Node.js + Express + MySQL2 + JWT + bcrypt)
│   ├── src/
│   │   ├── config/           # Carga del único .env de la raíz y pool MySQL
│   │   ├── middleware/       # Autenticación JWT y autorización RBAC (403)
│   │   ├── routes/           # auth, users, branches, catalogs, products, movements, alerts, reports
│   │   ├── services/         # Motor transaccional PEPS/FIFO y alertas de stock
│   │   └── server.js
│   └── package.json
├── frontend/                 # Frontend modular (Vite + ES Modules)
│   ├── src/
│   │   ├── api/              # Cliente HTTP usando SOLO VITE_API_URL del .env raíz
│   │   ├── components/       # Modales (blur 2px), toasts, temas
│   │   ├── pages/            # dashboard, inventario, operaciones, alertas, admin
│   │   ├── styles/           # Design System WCAG AA, RWD, inputs limpios
│   │   ├── utils/            # Máscaras COP, validaciones inline, CSV
│   │   └── main.js
│   ├── index.html
│   ├── vite.config.js        # envDir: '..' y envPrefix: 'VITE_' (no expone secretos)
│   └── package.json
├── docker/
│   ├── docker-compose.yml    # Contenedor MySQL 8 leyendo ../.env
│   └── init/
│       └── 01_schema.sql     # DDL completo (13 tablas) + datos semilla automáticos
├── .env                      # Archivo local único de entorno (IGNORADO en Git)
├── .env.example              # Plantilla versionada sin credenciales reales
├── .gitignore                # Excluye .env, node_modules y artefactos compilados
├── README.md                 # Documentación principal de configuración y ejecución
├── Fase 4/                   # Documentación de diseño de base de datos
├── Fase 5/                   # Prototipo navegable y capturas en alta resolución
└── docs/                     # Documentación Fases 1, 2 y 3 (HU, IEEE 830, UML)
```

---

## 2. Requisitos Previos

- **Docker Desktop** (con `docker compose`)
- **Node.js 20+** y **npm**

---

## 3. Configuración de Variables de Entorno (`.env` Único en Raíz)

Todo el proyecto utiliza **un único archivo `.env` en la raíz**, evitando archivos duplicados o credenciales escritas en el código fuente:

1. Copia la plantilla `.env.example` como `.env` en la raíz del repositorio:
   ```bash
   # Windows PowerShell
   Copy-Item .env.example .env

   # Linux / macOS / Git Bash
   cp .env.example .env
   ```
2. Abre `.env` y define tus contraseñas locales y el secreto `JWT_SECRET`.
3. **Seguridad:**
   - El archivo `.env` está excluido en `.gitignore` y nunca se sube a GitHub.
   - El **frontend** (configurado en `frontend/vite.config.js` con `envDir: '..'` y `envPrefix: 'VITE_'`) **únicamente** tiene acceso a variables públicas (`VITE_API_URL`, `VITE_APP_NAME`), sin exponer jamás credenciales de MySQL ni `JWT_SECRET`.

---

## 4. Procedimiento de Ejecución Paso a Paso

### Paso 1: Levantar la Base de Datos MySQL en Docker
Desde la **raíz del proyecto**, ejecuta:
```bash
docker compose --env-file .env -f docker/docker-compose.yml up -d
```
- Esto levanta el contenedor MySQL 8 usando las variables de `.env` y ejecuta automáticamente `docker/init/01_schema.sql`, creando las 13 tablas y los datos semilla iniciales.
- Para verificar que el contenedor está saludable:
  ```bash
  docker compose --env-file .env -f docker/docker-compose.yml ps
  ```

### Paso 2: Instalar Dependencias e Iniciar el Backend
Abre una terminal en la raíz del proyecto:
```bash
cd backend
npm install
npm run dev
```
- El backend lee automáticamente `../.env` y queda escuchando en `http://localhost:4000`.
- Puedes verificar la conexión a MySQL abriendo en el navegador:
  `http://localhost:4000/api/health` → debe responder `{"status":"ok","service":"sgib-backend","database":"connected"}`.

### Paso 3: Instalar Dependencias y Ejecutar el Frontend
Abre una **segunda terminal** en la raíz del proyecto:
```bash
cd frontend
npm install
npm run dev
```
- Abre la URL indicada por Vite (por defecto `http://localhost:5173`).

---

## 5. Credenciales Iniciales de Prueba (Semilla en MySQL)

> Los botones de acceso rápido de la Fase 5 fueron retirados conforme a **H3**; la autenticación se realiza formalmente contra MySQL con contraseñas cifradas (`bcrypt`) y tokens `JWT`.

| Rol | Correo | Usuario | Contraseña |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin@sgib.com` | `admin` | `Sgib2026*` |
| **Encargado de Bodega** | `bodega@sgib.com` | `bodega` | `Sgib2026*` |
| **Vendedor** | `ventas@sgib.com` | `ventas` | `Sgib2026*` |

*(Además existe un pre-registro pendiente `esteban.nuevo@sgib.com` listo en la bandeja del Administrador para probar la aprobación o el rechazo con `HARD DELETE`.)*

---

## 6. Comandos Útiles de Mantenimiento

```bash
# Detener el contenedor de base de datos (conservando los datos)
docker compose --env-file .env -f docker/docker-compose.yml down

# Reiniciar base de datos desde cero (elimina el volumen y vuelve a ejecutar 01_schema.sql)
docker compose --env-file .env -f docker/docker-compose.yml down -v
docker compose --env-file .env -f docker/docker-compose.yml up -d

# Compilar el frontend para producción
cd frontend && npm run build
```
