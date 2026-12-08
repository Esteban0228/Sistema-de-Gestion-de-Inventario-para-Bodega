import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { env } from './env.js';

export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  database: env.db.database,
  user: env.db.user,
  password: env.db.password,
  waitForConnections: true,
  connectionLimit: 10,
  namedPlaceholders: false
});

export async function verifyDatabaseConnection() {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
    // Asegura hash bcrypt real en cuentas semilla iniciales si contienen marcador
    const [rows] = await conn.query(
      "SELECT usuario_id FROM usuarios WHERE password_hash = '__SEED_BCRYPT__'"
    );
    if (rows.length > 0) {
      const hash = await bcrypt.hash('Sgib2026*', 10);
      await conn.query(
        "UPDATE usuarios SET password_hash = ? WHERE password_hash = '__SEED_BCRYPT__'",
        [hash]
      );
    }
  } finally {
    conn.release();
  }
}
