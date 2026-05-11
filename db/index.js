const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'transporte_db',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || '4396',
});

// Verificar conexión al iniciar
pool.connect((err, client, release) => {
  if (err) {
    console.error('❌  Error conectando a PostgreSQL:', err.message);
    process.exit(1);
  }
  console.log('✅  Conectado a PostgreSQL');
  release();
});

module.exports = pool;