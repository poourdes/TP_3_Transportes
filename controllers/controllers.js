const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const pool     = require('../db');

// ═══════════════════════════════════════════
//  AUTH
// ═══════════════════════════════════════════

/**
 * POST /api/auth/register
 * Body: { nombre, email, password, rol? }
 */
async function register(req, res) {
  const { nombre, email, password, rol = 'pasajero' } = req.body;

  if (!nombre || !email || !password) {
    return res.status(400).json({ error: 'Nombre, email y password son obligatorios' });
  }

  if (!['admin', 'conductor', 'pasajero'].includes(rol)) {
    return res.status(400).json({ error: 'Rol inválido' });
  }

  try {
    // Verificar email duplicado
    const existe = await pool.query('SELECT id FROM usuarios WHERE email = $1', [email]);
    if (existe.rows.length > 0) {
      return res.status(409).json({ error: 'El email ya está registrado' });
    }

    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nombre, email, rol, fecha_registro`,
      [nombre, email, hash, rol]
    );

    res.status(201).json({ mensaje: 'Usuario registrado', usuario: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}

/**
 * POST /api/auth/login
 * Body: { email, password }
 * Devuelve: { token, usuario }
 */
async function login(req, res) {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email y password son obligatorios' });
  }

  try {
    const result = await pool.query(
      'SELECT * FROM usuarios WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    const usuario = result.rows[0];
    const coincide = await bcrypt.compare(password, usuario.password_hash);

    if (!coincide) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    const token = jwt.sign(
      { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    res.json({
      token,
      usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// ═══════════════════════════════════════════
//  VIAJES
// ═══════════════════════════════════════════

async function listarViajes(req, res) {
  try {
    const result = await pool.query(`
      SELECT v.id, v.fecha_salida, v.fecha_llegada, v.asientos_disp, v.estado,
             r.nombre AS ruta, r.origen, r.destino, r.distancia_km, r.precio_base,
             vh.patente, vh.modelo,
             u.nombre AS conductor
      FROM   viajes v
      JOIN   rutas    r  ON r.id  = v.id_ruta
      JOIN   vehiculos vh ON vh.id = v.id_vehiculo
      JOIN   usuarios  u  ON u.id  = v.id_conductor
      ORDER  BY v.fecha_salida
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar viajes' });
  }
}

async function obtenerViaje(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });

  try {
    const result = await pool.query(`
      SELECT v.*, r.nombre AS ruta, r.origen, r.destino, r.precio_base,
             vh.patente, vh.modelo, u.nombre AS conductor
      FROM   viajes v
      JOIN   rutas    r  ON r.id  = v.id_ruta
      JOIN   vehiculos vh ON vh.id = v.id_vehiculo
      JOIN   usuarios  u  ON u.id  = v.id_conductor
      WHERE  v.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Viaje no encontrado' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener viaje' });
  }
}

async function crearViaje(req, res) {
  const { id_ruta, id_vehiculo, id_conductor, fecha_salida } = req.body;

  if (!id_ruta || !id_vehiculo || !id_conductor || !fecha_salida) {
    return res.status(400).json({ error: 'Faltan campos obligatorios' });
  }

  // ─── TRANSACCIÓN con BEGIN / COMMIT / ROLLBACK ───────────────────────────
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verificar que el vehículo esté disponible
    const veh = await client.query(
      'SELECT capacidad, estado FROM vehiculos WHERE id = $1 FOR UPDATE',
      [id_vehiculo]
    );
    if (veh.rows.length === 0) throw new Error('Vehículo no encontrado');
    if (veh.rows[0].estado !== 'disponible')
      throw new Error(`El vehículo no está disponible (estado: ${veh.rows[0].estado})`);

    // Verificar que el conductor exista y tenga el rol correcto
    const cond = await client.query(
      "SELECT id FROM usuarios WHERE id = $1 AND rol = 'conductor'",
      [id_conductor]
    );
    if (cond.rows.length === 0) throw new Error('Conductor no válido');

    // Verificar que la ruta exista y esté activa
    const ruta = await client.query(
      'SELECT id FROM rutas WHERE id = $1 AND activa = TRUE',
      [id_ruta]
    );
    if (ruta.rows.length === 0) throw new Error('Ruta no encontrada o inactiva');

    // Insertar el viaje
    const nuevo = await client.query(`
      INSERT INTO viajes (id_ruta, id_vehiculo, id_conductor, fecha_salida, asientos_disp)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [id_ruta, id_vehiculo, id_conductor, fecha_salida, veh.rows[0].capacidad]);

    await client.query('COMMIT');
    res.status(201).json({ mensaje: 'Viaje creado', viaje: nuevo.rows[0] });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ROLLBACK ejecutado:', err.message);
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
  // ─────────────────────────────────────────────────────────────────────────
}

async function actualizarViaje(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });

  const { estado, fecha_llegada } = req.body;
  const estadosValidos = ['programado', 'en_curso', 'finalizado', 'cancelado'];

  if (estado && !estadosValidos.includes(estado)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }

  try {
    const result = await pool.query(`
      UPDATE viajes
      SET    estado        = COALESCE($1, estado),
             fecha_llegada = COALESCE($2, fecha_llegada)
      WHERE  id = $3
      RETURNING *
    `, [estado || null, fecha_llegada || null, id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Viaje no encontrado' });
    }
    res.json({ mensaje: 'Viaje actualizado', viaje: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar viaje' });
  }
}

async function eliminarViaje(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });

  try {
    // Solo se puede eliminar si está en estado 'programado'
    const result = await pool.query(
      "DELETE FROM viajes WHERE id = $1 AND estado = 'programado' RETURNING id",
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'Solo se pueden eliminar viajes programados sin reservas activas' });
    }
    res.json({ mensaje: 'Viaje eliminado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar viaje' });
  }
}

// ═══════════════════════════════════════════
//  RESERVAS (llama al Stored Procedure)
// ═══════════════════════════════════════════

async function listarReservas(req, res) {
  try {
    // Pasajero solo ve sus reservas; admin/conductor ven todas
    let query, params;
    if (req.user.rol === 'pasajero') {
      query = `
        SELECT re.id, re.fecha_reserva, re.monto, re.estado,
               v.fecha_salida, r.nombre AS ruta, r.origen, r.destino
        FROM   reservas re
        JOIN   viajes v ON v.id = re.id_viaje
        JOIN   rutas  r ON r.id = v.id_ruta
        WHERE  re.id_pasajero = $1
        ORDER  BY re.fecha_reserva DESC
      `;
      params = [req.user.id];
    } else {
      query = `
        SELECT re.id, re.fecha_reserva, re.monto, re.estado,
               u.nombre AS pasajero, u.email,
               v.fecha_salida, r.nombre AS ruta, r.origen, r.destino
        FROM   reservas re
        JOIN   usuarios u ON u.id = re.id_pasajero
        JOIN   viajes   v ON v.id = re.id_viaje
        JOIN   rutas    r ON r.id = v.id_ruta
        ORDER  BY re.fecha_reserva DESC
      `;
      params = [];
    }
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar reservas' });
  }
}

async function obtenerReserva(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });

  try {
    const result = await pool.query(`
      SELECT re.*, u.nombre AS pasajero, r.nombre AS ruta
      FROM   reservas re
      JOIN   usuarios u ON u.id = re.id_pasajero
      JOIN   viajes   v ON v.id = re.id_viaje
      JOIN   rutas    r ON r.id = v.id_ruta
      WHERE  re.id = $1
    `, [id]);

    if (result.rows.length === 0) return res.status(404).json({ error: 'Reserva no encontrada' });

    const reserva = result.rows[0];
    // Pasajero solo puede ver su propia reserva
    if (req.user.rol === 'pasajero' && reserva.id_pasajero !== req.user.id) {
      return res.status(403).json({ error: 'Acceso denegado' });
    }
    res.json(reserva);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener reserva' });
  }
}

/**
 * POST /api/reservas
 * Llama al STORED PROCEDURE registrar_reserva
 */
async function crearReserva(req, res) {
  const { id_viaje } = req.body;

  if (!id_viaje) return res.status(400).json({ error: 'id_viaje es obligatorio' });
  if (isNaN(id_viaje)) return res.status(400).json({ error: 'id_viaje inválido' });

  try {
    // El stored procedure maneja toda la lógica y lanza excepciones en caso de error
    await pool.query('CALL registrar_reserva($1, $2)', [id_viaje, req.user.id]);

    // Recuperar la reserva recién creada para devolverla en la respuesta
    const result = await pool.query(
      'SELECT * FROM reservas WHERE id_viaje = $1 AND id_pasajero = $2 ORDER BY id DESC LIMIT 1',
      [id_viaje, req.user.id]
    );
    res.status(201).json({ mensaje: 'Reserva creada', reserva: result.rows[0] });
  } catch (err) {
    console.error(err);
    // Los errores del stored procedure llegan como err.message
    res.status(400).json({ error: err.message });
  }
}

async function cancelarReserva(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const reserva = await client.query(
      "SELECT * FROM reservas WHERE id = $1 AND estado = 'activa' FOR UPDATE",
      [id]
    );
    if (reserva.rows.length === 0) {
      throw new Error('Reserva no encontrada o ya no está activa');
    }

    const r = reserva.rows[0];
    // Solo el propio pasajero o un admin puede cancelar
    if (req.user.rol === 'pasajero' && r.id_pasajero !== req.user.id) {
      throw new Error('No podés cancelar reservas de otro pasajero');
    }

    await client.query("UPDATE reservas SET estado = 'cancelada' WHERE id = $1", [id]);

    // Devolver el asiento al viaje
    await client.query('UPDATE viajes SET asientos_disp = asientos_disp + 1 WHERE id = $1', [r.id_viaje]);

    await client.query('COMMIT');
    res.json({ mensaje: 'Reserva cancelada y asiento devuelto' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ROLLBACK:', err.message);
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
}

// ═══════════════════════════════════════════
//  RUTAS
// ═══════════════════════════════════════════

async function listarRutas(req, res) {
  try {
    const result = await pool.query('SELECT * FROM rutas WHERE activa = TRUE ORDER BY nombre');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al listar rutas' });
  }
}

async function obtenerRuta(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    const result = await pool.query('SELECT * FROM rutas WHERE id = $1', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Ruta no encontrada' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener ruta' });
  }
}

async function crearRuta(req, res) {
  const { nombre, origen, destino, distancia_km, precio_base } = req.body;
  if (!nombre || !origen || !destino || !distancia_km || !precio_base) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO rutas (nombre, origen, destino, distancia_km, precio_base) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [nombre, origen, destino, distancia_km, precio_base]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al crear ruta' });
  }
}

async function actualizarRuta(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });
  const { nombre, origen, destino, distancia_km, precio_base, activa } = req.body;
  try {
    const result = await pool.query(`
      UPDATE rutas SET
        nombre       = COALESCE($1, nombre),
        origen       = COALESCE($2, origen),
        destino      = COALESCE($3, destino),
        distancia_km = COALESCE($4, distancia_km),
        precio_base  = COALESCE($5, precio_base),
        activa       = COALESCE($6, activa)
      WHERE id = $7 RETURNING *
    `, [nombre, origen, destino, distancia_km, precio_base, activa, id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Ruta no encontrada' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar ruta' });
  }
}

async function eliminarRuta(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    await pool.query('UPDATE rutas SET activa = FALSE WHERE id = $1', [id]);
    res.json({ mensaje: 'Ruta desactivada' });
  } catch (err) {
    res.status(500).json({ error: 'Error al eliminar ruta' });
  }
}

// ═══════════════════════════════════════════
//  VEHÍCULOS
// ═══════════════════════════════════════════

async function listarVehiculos(req, res) {
  try {
    const result = await pool.query(`
      SELECT v.*, u.nombre AS conductor_nombre
      FROM   vehiculos v
      LEFT JOIN usuarios u ON u.id = v.id_conductor
      ORDER  BY v.id
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al listar vehículos' });
  }
}

async function obtenerVehiculo(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    const result = await pool.query(
      'SELECT v.*, u.nombre AS conductor_nombre FROM vehiculos v LEFT JOIN usuarios u ON u.id = v.id_conductor WHERE v.id = $1',
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vehículo no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener vehículo' });
  }
}

async function crearVehiculo(req, res) {
  const { patente, modelo, capacidad, id_conductor } = req.body;
  if (!patente || !modelo || !capacidad) {
    return res.status(400).json({ error: 'Patente, modelo y capacidad son obligatorios' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO vehiculos (patente, modelo, capacidad, id_conductor) VALUES ($1,$2,$3,$4) RETURNING *',
      [patente, modelo, capacidad, id_conductor || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'La patente ya existe' });
    res.status(500).json({ error: 'Error al crear vehículo' });
  }
}

async function actualizarVehiculo(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });
  const { modelo, capacidad, estado, id_conductor } = req.body;
  try {
    const result = await pool.query(`
      UPDATE vehiculos SET
        modelo       = COALESCE($1, modelo),
        capacidad    = COALESCE($2, capacidad),
        estado       = COALESCE($3, estado),
        id_conductor = COALESCE($4, id_conductor)
      WHERE id = $5 RETURNING *
    `, [modelo, capacidad, estado, id_conductor, id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vehículo no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar vehículo' });
  }
}

async function eliminarVehiculo(req, res) {
  const { id } = req.params;
  if (isNaN(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    const result = await pool.query('DELETE FROM vehiculos WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vehículo no encontrado' });
    res.json({ mensaje: 'Vehículo eliminado' });
  } catch (err) {
    if (err.code === '23503') return res.status(409).json({ error: 'No se puede eliminar: el vehículo tiene viajes asignados' });
    res.status(500).json({ error: 'Error al eliminar vehículo' });
  }
}

module.exports = {
  register, login,
  listarViajes, obtenerViaje, crearViaje, actualizarViaje, eliminarViaje,
  listarReservas, obtenerReserva, crearReserva, cancelarReserva,
  listarRutas, obtenerRuta, crearRuta, actualizarRuta, eliminarRuta,
  listarVehiculos, obtenerVehiculo, crearVehiculo, actualizarVehiculo, eliminarVehiculo,
};