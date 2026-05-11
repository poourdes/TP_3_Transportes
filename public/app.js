// ═══════════════════════════════════════════════════════════
//  TransNOA – Frontend JS
//  Comunicación con API via fetch(), JWT en localStorage
// ═══════════════════════════════════════════════════════════

const API = '';   // mismo origen que el servidor Express

// ──────────────────────────────────────────────
//  ESTADO GLOBAL
// ──────────────────────────────────────────────
let usuarioActual = null;

// ──────────────────────────────────────────────
//  HELPERS
// ──────────────────────────────────────────────

/** Devuelve el token guardado en localStorage */
function getToken() {
  return localStorage.getItem('token');
}

/** Headers comunes para rutas protegidas */
function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${getToken()}`
  };
}

/** Fetch con manejo centralizado de errores */
async function apiFetch(url, options = {}) {
  const res = await fetch(API + url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/** Toast de notificación */
function toast(msg, tipo = 'ok') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast toast-${tipo}`;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
}

/** Formatear fecha legible */
function fmtFecha(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

/** Formatear moneda */
function fmtMonto(n) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n);
}

/** Badge de estado HTML */
function badge(estado) {
  return `<span class="badge badge-${estado}">${estado.replace('_', ' ')}</span>`;
}

// ──────────────────────────────────────────────
//  INIT
// ──────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  const token = getToken();
  if (token) {
    try {
      // Decodificar payload (sin verificar firma — eso lo hace el servidor)
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.exp * 1000 > Date.now()) {
        usuarioActual = payload;
        mostrarApp();
      } else {
        logout();
      }
    } catch {
      logout();
    }
  }
});

// ──────────────────────────────────────────────
//  AUTH
// ──────────────────────────────────────────────

function mostrarTab(tab) {
  document.querySelectorAll('.tab-btn').forEach((b, i) => {
    b.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'registro'));
  });
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-registro').classList.toggle('active', tab === 'registro');
}

async function handleLogin() {
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl    = document.getElementById('login-error');

  errEl.classList.add('hidden');
  if (!email || !password) { errEl.textContent = 'Completá todos los campos'; errEl.classList.remove('hidden'); return; }

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    localStorage.setItem('token', data.token);
    usuarioActual = data.usuario;
    mostrarApp();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

async function handleRegistro() {
  const nombre   = document.getElementById('reg-nombre').value.trim();
  const email    = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const rol      = document.getElementById('reg-rol').value;
  const errEl    = document.getElementById('reg-error');
  const okEl     = document.getElementById('reg-ok');

  errEl.classList.add('hidden');
  okEl.classList.add('hidden');

  if (!nombre || !email || !password) {
    errEl.textContent = 'Completá todos los campos';
    errEl.classList.remove('hidden');
    return;
  }
  if (password.length < 6) {
    errEl.textContent = 'La contraseña debe tener al menos 6 caracteres';
    errEl.classList.remove('hidden');
    return;
  }

  try {
    await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, email, password, rol })
    });
    okEl.textContent = '¡Cuenta creada! Podés iniciar sesión.';
    okEl.classList.remove('hidden');
    setTimeout(() => mostrarTab('login'), 1500);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

function logout() {
  localStorage.removeItem('token');
  usuarioActual = null;
  document.getElementById('app-screen').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

// ──────────────────────────────────────────────
//  APP
// ──────────────────────────────────────────────

function mostrarApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');

  // Datos de usuario en sidebar
  document.getElementById('user-nombre').textContent = usuarioActual.nombre;
  document.getElementById('user-rol').textContent    = usuarioActual.rol;
  document.getElementById('user-avatar').textContent = usuarioActual.nombre[0].toUpperCase();

  // Mostrar/ocultar elementos de admin
  const esAdmin = ['admin', 'conductor'].includes(usuarioActual.rol);
  document.querySelectorAll('.admin-only').forEach(el => {
    el.style.display = esAdmin ? '' : 'none';
  });

  // Ocultar nav de vehículos a pasajeros
  if (usuarioActual.rol === 'pasajero') {
    document.getElementById('nav-vehiculos').style.display = 'none';
  }

  mostrarSeccion('viajes');
}

function mostrarSeccion(nombre) {
  // Nav activo
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  const navBtn = document.getElementById(`nav-${nombre}`);
  if (navBtn) navBtn.classList.add('active');

  // Secciones
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.getElementById(`sec-${nombre}`).classList.add('active');

  // Cargar datos
  const cargadores = {
    viajes:    cargarViajes,
    reservas:  cargarReservas,
    rutas:     cargarRutas,
    vehiculos: cargarVehiculos
  };
  cargadores[nombre]?.();
}

// ──────────────────────────────────────────────
//  MODAL
// ──────────────────────────────────────────────

function abrirModal(titulo, bodyHTML) {
  document.getElementById('modal-titulo').textContent = titulo;
  document.getElementById('modal-body').innerHTML = bodyHTML;
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function cerrarModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

// ══════════════════════════════════════════════
//  VIAJES
// ══════════════════════════════════════════════

async function cargarViajes() {
  const el = document.getElementById('lista-viajes');
  el.innerHTML = '<div class="loading">Cargando viajes…</div>';
  try {
    const viajes = await apiFetch('/api/viajes', { headers: authHeaders() });
    if (!viajes.length) { el.innerHTML = '<div class="loading">No hay viajes disponibles.</div>'; return; }

    el.innerHTML = viajes.map(v => `
      <div class="card-viaje">
        <div class="card-ruta">
          <span>${v.origen}</span>
          <span class="ruta-arrow">→</span>
          <span>${v.destino}</span>
        </div>
        <div class="card-meta">
          <span>📅 ${fmtFecha(v.fecha_salida)}</span>
          <span>🚐 ${v.modelo} · ${v.patente}</span>
          <span>👤 ${v.conductor}</span>
          <span>💺 ${v.asientos_disp} asiento${v.asientos_disp !== 1 ? 's' : ''} disponible${v.asientos_disp !== 1 ? 's' : ''}</span>
        </div>
        <div class="card-footer">
          <div class="card-precio">${fmtMonto(v.precio_base)}<small> / asiento</small></div>
          <div style="display:flex;gap:.5rem;align-items:center">
            ${badge(v.estado)}
            ${v.estado === 'programado' && v.asientos_disp > 0 && usuarioActual.rol === 'pasajero'
              ? `<button class="btn-ok" onclick="reservarViaje(${v.id})">Reservar</button>` : ''}
            ${['admin','conductor'].includes(usuarioActual.rol)
              ? `<button class="btn-secondary" onclick="abrirModalCambiarEstado(${v.id},'${v.estado}')">Estado</button>` : ''}
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    el.innerHTML = `<div class="loading" style="color:var(--err)">${err.message}</div>`;
  }
}

async function reservarViaje(id_viaje) {
  if (!confirm('¿Confirmar reserva para este viaje?')) return;
  try {
    const data = await apiFetch('/api/reservas', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ id_viaje })
    });
    toast(`✅ Reserva confirmada · ${fmtMonto(data.reserva.monto)}`);
    cargarViajes();
  } catch (err) {
    toast(`❌ ${err.message}`, 'err');
  }
}

// Modal para crear viaje (admin)
async function abrirModalViaje() {
  let rutas = [], vehiculos = [];
  try {
    [rutas, vehiculos] = await Promise.all([
      apiFetch('/api/rutas',    { headers: authHeaders() }),
      apiFetch('/api/vehiculos',{ headers: authHeaders() })
    ]);
  } catch { toast('Error cargando datos', 'err'); return; }

  const optRutas = rutas.map(r => `<option value="${r.id}">${r.nombre} · $${r.precio_base}</option>`).join('');
  const optVehs  = vehiculos.filter(v => v.estado === 'disponible')
                            .map(v => `<option value="${v.id}">${v.patente} – ${v.modelo}</option>`).join('');

  abrirModal('Nuevo Viaje', `
    <div class="form-group">
      <label>Ruta</label>
      <select id="nv-ruta">${optRutas}</select>
    </div>
    <div class="form-group">
      <label>Vehículo</label>
      <select id="nv-vehiculo">${optVehs || '<option>Sin vehículos disponibles</option>'}</select>
    </div>
    <div class="form-group">
      <label>ID Conductor</label>
      <input type="number" id="nv-conductor" placeholder="ID del conductor" />
    </div>
    <div class="form-group">
      <label>Fecha de salida</label>
      <input type="datetime-local" id="nv-fecha" />
    </div>
    <button class="btn-primary w-full" onclick="crearViaje()">Crear Viaje</button>
  `);
}

async function crearViaje() {
  const payload = {
    id_ruta:      parseInt(document.getElementById('nv-ruta').value),
    id_vehiculo:  parseInt(document.getElementById('nv-vehiculo').value),
    id_conductor: parseInt(document.getElementById('nv-conductor').value),
    fecha_salida: document.getElementById('nv-fecha').value
  };
  try {
    await apiFetch('/api/viajes', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) });
    toast('✅ Viaje creado');
    cerrarModal();
    cargarViajes();
  } catch (err) {
    toast(`❌ ${err.message}`, 'err');
  }
}

function abrirModalCambiarEstado(id, estadoActual) {
  const estados = ['programado','en_curso','finalizado','cancelado']
    .filter(e => e !== estadoActual)
    .map(e => `<option value="${e}">${e}</option>`).join('');

  abrirModal('Cambiar Estado del Viaje', `
    <p style="color:var(--text-secondary);margin-bottom:1rem">Estado actual: ${badge(estadoActual)}</p>
    <div class="form-group">
      <label>Nuevo estado</label>
      <select id="nuevo-estado">${estados}</select>
    </div>
    <button class="btn-primary w-full" onclick="cambiarEstadoViaje(${id})">Confirmar</button>
  `);
}

async function cambiarEstadoViaje(id) {
  const estado = document.getElementById('nuevo-estado').value;
  try {
    await apiFetch(`/api/viajes/${id}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ estado }) });
    toast('✅ Estado actualizado (trigger ejecutado en BD)');
    cerrarModal();
    cargarViajes();
  } catch (err) {
    toast(`❌ ${err.message}`, 'err');
  }
}

// ══════════════════════════════════════════════
//  RESERVAS
// ══════════════════════════════════════════════

async function cargarReservas() {
  const el = document.getElementById('lista-reservas');
  el.innerHTML = '<div class="loading">Cargando reservas…</div>';
  try {
    const reservas = await apiFetch('/api/reservas', { headers: authHeaders() });
    if (!reservas.length) { el.innerHTML = '<div class="loading">No tenés reservas todavía.</div>'; return; }

    el.innerHTML = reservas.map(r => `
      <div class="card-reserva">
        <div class="reserva-ruta">🗺️ ${r.ruta}</div>
        <div class="reserva-info">
          ${r.origen && r.destino ? `📍 ${r.origen} → ${r.destino}<br>` : ''}
          📅 Salida: ${fmtFecha(r.fecha_salida)}<br>
          🕐 Reservado: ${fmtFecha(r.fecha_reserva)}<br>
          ${r.pasajero ? `👤 ${r.pasajero}<br>` : ''}
        </div>
        <div class="reserva-footer">
          <strong>${fmtMonto(r.monto)}</strong>
          <div style="display:flex;gap:.5rem;align-items:center">
            ${badge(r.estado)}
            ${r.estado === 'activa'
              ? `<button class="btn-danger" onclick="cancelarReserva(${r.id})">Cancelar</button>` : ''}
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    el.innerHTML = `<div class="loading" style="color:var(--err)">${err.message}</div>`;
  }
}

async function cancelarReserva(id) {
  if (!confirm('¿Cancelar esta reserva?')) return;
  try {
    await apiFetch(`/api/reservas/${id}`, { method: 'PUT', headers: authHeaders() });
    toast('✅ Reserva cancelada · asiento devuelto al viaje');
    cargarReservas();
  } catch (err) {
    toast(`❌ ${err.message}`, 'err');
  }
}

// ══════════════════════════════════════════════
//  RUTAS
// ══════════════════════════════════════════════

async function cargarRutas() {
  const el = document.getElementById('lista-rutas');
  el.innerHTML = '<div class="loading">Cargando rutas…</div>';
  try {
    const rutas = await apiFetch('/api/rutas', { headers: authHeaders() });
    const esAdmin = usuarioActual.rol === 'admin';

    el.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Origen</th>
            <th>Destino</th>
            <th>Km</th>
            <th>Precio base</th>
            ${esAdmin ? '<th>Acciones</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${rutas.map(r => `
            <tr>
              <td><strong>${r.nombre}</strong></td>
              <td>${r.origen}</td>
              <td>${r.destino}</td>
              <td>${r.distancia_km} km</td>
              <td>${fmtMonto(r.precio_base)}</td>
              ${esAdmin ? `
                <td class="td-actions">
                  <button class="btn-secondary" onclick="abrirModalEditarRuta(${r.id},'${r.nombre}','${r.origen}','${r.destino}',${r.distancia_km},${r.precio_base})">Editar</button>
                  <button class="btn-danger"    onclick="eliminarRuta(${r.id})">Eliminar</button>
                </td>` : ''}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } catch (err) {
    el.innerHTML = `<div class="loading" style="color:var(--err)">${err.message}</div>`;
  }
}

function abrirModalRuta() {
  abrirModal('Nueva Ruta', `
    <div class="form-group"><label>Nombre</label><input type="text" id="nr-nombre" placeholder="Tucumán → Salta" /></div>
    <div class="form-group"><label>Origen</label><input type="text" id="nr-origen" /></div>
    <div class="form-group"><label>Destino</label><input type="text" id="nr-destino" /></div>
    <div class="form-group"><label>Distancia (km)</label><input type="number" id="nr-dist" min="1" /></div>
    <div class="form-group"><label>Precio base ($)</label><input type="number" id="nr-precio" min="0" /></div>
    <button class="btn-primary w-full" onclick="crearRuta()">Crear Ruta</button>
  `);
}

async function crearRuta() {
  const payload = {
    nombre:       document.getElementById('nr-nombre').value.trim(),
    origen:       document.getElementById('nr-origen').value.trim(),
    destino:      document.getElementById('nr-destino').value.trim(),
    distancia_km: parseFloat(document.getElementById('nr-dist').value),
    precio_base:  parseFloat(document.getElementById('nr-precio').value)
  };
  if (!payload.nombre || !payload.origen || !payload.destino) {
    toast('Completá todos los campos', 'err'); return;
  }
  try {
    await apiFetch('/api/rutas', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) });
    toast('✅ Ruta creada'); cerrarModal(); cargarRutas();
  } catch (err) {
    toast(`❌ ${err.message}`, 'err');
  }
}

function abrirModalEditarRuta(id, nombre, origen, destino, dist, precio) {
  abrirModal('Editar Ruta', `
    <div class="form-group"><label>Nombre</label><input type="text" id="er-nombre" value="${nombre}" /></div>
    <div class="form-group"><label>Origen</label><input type="text" id="er-origen" value="${origen}" /></div>
    <div class="form-group"><label>Destino</label><input type="text" id="er-destino" value="${destino}" /></div>
    <div class="form-group"><label>Distancia (km)</label><input type="number" id="er-dist" value="${dist}" /></div>
    <div class="form-group"><label>Precio base ($)</label><input type="number" id="er-precio" value="${precio}" /></div>
    <button class="btn-primary w-full" onclick="editarRuta(${id})">Guardar cambios</button>
  `);
}

async function editarRuta(id) {
  const payload = {
    nombre:       document.getElementById('er-nombre').value.trim(),
    origen:       document.getElementById('er-origen').value.trim(),
    destino:      document.getElementById('er-destino').value.trim(),
    distancia_km: parseFloat(document.getElementById('er-dist').value),
    precio_base:  parseFloat(document.getElementById('er-precio').value)
  };
  try {
    await apiFetch(`/api/rutas/${id}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
    toast('✅ Ruta actualizada'); cerrarModal(); cargarRutas();
  } catch (err) { toast(`❌ ${err.message}`, 'err'); }
}

async function eliminarRuta(id) {
  if (!confirm('¿Desactivar esta ruta?')) return;
  try {
    await apiFetch(`/api/rutas/${id}`, { method: 'DELETE', headers: authHeaders() });
    toast('✅ Ruta desactivada'); cargarRutas();
  } catch (err) { toast(`❌ ${err.message}`, 'err'); }
}

// ══════════════════════════════════════════════
//  VEHÍCULOS
// ══════════════════════════════════════════════

async function cargarVehiculos() {
  const el = document.getElementById('lista-vehiculos');
  el.innerHTML = '<div class="loading">Cargando vehículos…</div>';
  try {
    const veh = await apiFetch('/api/vehiculos', { headers: authHeaders() });
    if (!veh.length) { el.innerHTML = '<div class="loading">No hay vehículos registrados.</div>'; return; }

    el.innerHTML = veh.map(v => `
      <div class="card-vehiculo">
        <div class="vehiculo-patente">${v.patente}</div>
        <div class="vehiculo-modelo">${v.modelo}</div>
        <div class="vehiculo-info">
          💺 Capacidad: ${v.capacidad} pasajeros<br>
          👤 Conductor: ${v.conductor_nombre || '—'}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center">
          ${badge(v.estado)}
          <div style="display:flex;gap:.5rem">
            <button class="btn-secondary" onclick="abrirModalEditarVehiculo(${v.id},'${v.modelo}',${v.capacidad},'${v.estado}')">Editar</button>
            <button class="btn-danger"    onclick="eliminarVehiculo(${v.id})">Eliminar</button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    el.innerHTML = `<div class="loading" style="color:var(--err)">${err.message}</div>`;
  }
}

function abrirModalVehiculo() {
  abrirModal('Nuevo Vehículo', `
    <div class="form-group"><label>Patente</label><input type="text" id="nv2-patente" placeholder="AB123CD" /></div>
    <div class="form-group"><label>Modelo</label><input type="text" id="nv2-modelo"  placeholder="Mercedes Sprinter 2024" /></div>
    <div class="form-group"><label>Capacidad (pasajeros)</label><input type="number" id="nv2-cap" min="1" /></div>
    <div class="form-group"><label>ID Conductor (opcional)</label><input type="number" id="nv2-cond" /></div>
    <button class="btn-primary w-full" onclick="crearVehiculo()">Agregar Vehículo</button>
  `);
}

async function crearVehiculo() {
  const payload = {
    patente:      document.getElementById('nv2-patente').value.trim().toUpperCase(),
    modelo:       document.getElementById('nv2-modelo').value.trim(),
    capacidad:    parseInt(document.getElementById('nv2-cap').value),
    id_conductor: parseInt(document.getElementById('nv2-cond').value) || null
  };
  if (!payload.patente || !payload.modelo || !payload.capacidad) {
    toast('Completá los campos obligatorios', 'err'); return;
  }
  try {
    await apiFetch('/api/vehiculos', { method: 'POST', headers: authHeaders(), body: JSON.stringify(payload) });
    toast('✅ Vehículo agregado'); cerrarModal(); cargarVehiculos();
  } catch (err) { toast(`❌ ${err.message}`, 'err'); }
}

function abrirModalEditarVehiculo(id, modelo, capacidad, estado) {
  const opts = ['disponible','en_ruta','mantenimiento']
    .map(e => `<option value="${e}" ${e === estado ? 'selected' : ''}>${e}</option>`).join('');
  abrirModal('Editar Vehículo', `
    <div class="form-group"><label>Modelo</label><input type="text" id="ev-modelo" value="${modelo}" /></div>
    <div class="form-group"><label>Capacidad</label><input type="number" id="ev-cap" value="${capacidad}" /></div>
    <div class="form-group"><label>Estado</label><select id="ev-estado">${opts}</select></div>
    <button class="btn-primary w-full" onclick="editarVehiculo(${id})">Guardar</button>
  `);
}

async function editarVehiculo(id) {
  const payload = {
    modelo:   document.getElementById('ev-modelo').value.trim(),
    capacidad: parseInt(document.getElementById('ev-cap').value),
    estado:   document.getElementById('ev-estado').value
  };
  try {
    await apiFetch(`/api/vehiculos/${id}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(payload) });
    toast('✅ Vehículo actualizado'); cerrarModal(); cargarVehiculos();
  } catch (err) { toast(`❌ ${err.message}`, 'err'); }
}

async function eliminarVehiculo(id) {
  if (!confirm('¿Eliminar este vehículo?')) return;
  try {
    await apiFetch(`/api/vehiculos/${id}`, { method: 'DELETE', headers: authHeaders() });
    toast('✅ Vehículo eliminado'); cargarVehiculos();
  } catch (err) { toast(`❌ ${err.message}`, 'err'); }
}