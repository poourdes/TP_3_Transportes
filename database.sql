-- =============================================================
--  TP3 – Sistema de Gestión de Transporte
--  Programación III | Tecnicatura Superior en Programación
--  Base de datos: PostgreSQL
-- =============================================================

-- ─────────────────────────────────────────────
--  1. TABLAS
-- ─────────────────────────────────────────────

-- Tabla: usuarios (conductores, admins, pasajeros)
CREATE TABLE IF NOT EXISTS usuarios (
    id             SERIAL PRIMARY KEY,
    nombre         VARCHAR(100)        NOT NULL,
    email          VARCHAR(150) UNIQUE NOT NULL,
    password_hash  VARCHAR(255)        NOT NULL,
    rol            VARCHAR(20)         NOT NULL DEFAULT 'pasajero'
                       CHECK (rol IN ('admin', 'conductor', 'pasajero')),
    fecha_registro TIMESTAMP           NOT NULL DEFAULT NOW()
);

-- Tabla: vehiculos
CREATE TABLE IF NOT EXISTS vehiculos (
    id           SERIAL PRIMARY KEY,
    patente      VARCHAR(10) UNIQUE NOT NULL,
    modelo       VARCHAR(100)       NOT NULL,
    capacidad    INT                NOT NULL CHECK (capacidad > 0),
    estado       VARCHAR(20)        NOT NULL DEFAULT 'disponible'
                     CHECK (estado IN ('disponible', 'en_ruta', 'mantenimiento')),
    id_conductor INT                REFERENCES usuarios(id) ON DELETE SET NULL
);

-- Tabla: rutas
CREATE TABLE IF NOT EXISTS rutas (
    id          SERIAL PRIMARY KEY,
    nombre      VARCHAR(150)   NOT NULL,
    origen      VARCHAR(150)   NOT NULL,
    destino     VARCHAR(150)   NOT NULL,
    distancia_km NUMERIC(8,2)  NOT NULL CHECK (distancia_km > 0),
    precio_base NUMERIC(10,2)  NOT NULL CHECK (precio_base >= 0),
    activa      BOOLEAN        NOT NULL DEFAULT TRUE
);

-- Tabla: viajes
CREATE TABLE IF NOT EXISTS viajes (
    id              SERIAL PRIMARY KEY,
    id_ruta         INT            NOT NULL REFERENCES rutas(id)    ON DELETE RESTRICT,
    id_vehiculo     INT            NOT NULL REFERENCES vehiculos(id) ON DELETE RESTRICT,
    id_conductor    INT            NOT NULL REFERENCES usuarios(id)  ON DELETE RESTRICT,
    fecha_salida    TIMESTAMP      NOT NULL,
    fecha_llegada   TIMESTAMP,
    asientos_disp   INT            NOT NULL CHECK (asientos_disp >= 0),
    estado          VARCHAR(20)    NOT NULL DEFAULT 'programado'
                        CHECK (estado IN ('programado', 'en_curso', 'finalizado', 'cancelado')),
    CONSTRAINT viaje_fechas CHECK (fecha_llegada IS NULL OR fecha_llegada > fecha_salida)
);

-- Tabla: reservas
CREATE TABLE IF NOT EXISTS reservas (
    id              SERIAL PRIMARY KEY,
    id_viaje        INT            NOT NULL REFERENCES viajes(id)   ON DELETE RESTRICT,
    id_pasajero     INT            NOT NULL REFERENCES usuarios(id)  ON DELETE RESTRICT,
    fecha_reserva   TIMESTAMP      NOT NULL DEFAULT NOW(),
    monto           NUMERIC(10,2)  NOT NULL CHECK (monto >= 0),
    estado          VARCHAR(20)    NOT NULL DEFAULT 'activa'
                        CHECK (estado IN ('activa', 'cancelada', 'completada')),
    UNIQUE (id_viaje, id_pasajero)          -- un pasajero no puede reservar dos veces el mismo viaje
);

-- ─────────────────────────────────────────────
--  2. TABLA DE AUDITORÍA (usada por el trigger)
-- ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS auditoria_viajes (
    id          SERIAL PRIMARY KEY,
    id_viaje    INT         NOT NULL,
    evento      VARCHAR(50) NOT NULL,
    estado_ant  VARCHAR(20),
    estado_nuevo VARCHAR(20),
    fecha       TIMESTAMP   NOT NULL DEFAULT NOW(),
    usuario_db  TEXT        NOT NULL DEFAULT current_user
);

-- ─────────────────────────────────────────────
--  3. PROCEDIMIENTO ALMACENADO
--     registrar_reserva(id_viaje, id_pasajero)
--     · Verifica asientos disponibles
--     · Calcula el monto desde la ruta
--     · Inserta la reserva y descuenta asientos
-- ─────────────────────────────────────────────

CREATE OR REPLACE PROCEDURE registrar_reserva(
    p_id_viaje    INT,
    p_id_pasajero INT
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_asientos   INT;
    v_precio     NUMERIC(10,2);
    v_estado_v   VARCHAR(20);
BEGIN
    -- Bloquear la fila del viaje para evitar condiciones de carrera
    SELECT asientos_disp, estado, r.precio_base
    INTO   v_asientos, v_estado_v, v_precio
    FROM   viajes  v
    JOIN   rutas   r ON r.id = v.id_ruta
    WHERE  v.id = p_id_viaje
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Viaje % no encontrado', p_id_viaje;
    END IF;

    IF v_estado_v <> 'programado' THEN
        RAISE EXCEPTION 'El viaje % no acepta reservas (estado: %)', p_id_viaje, v_estado_v;
    END IF;

    IF v_asientos <= 0 THEN
        RAISE EXCEPTION 'Sin asientos disponibles en el viaje %', p_id_viaje;
    END IF;

    -- Insertar reserva
    INSERT INTO reservas (id_viaje, id_pasajero, monto)
    VALUES (p_id_viaje, p_id_pasajero, v_precio);

    -- Decrementar asientos
    UPDATE viajes
    SET    asientos_disp = asientos_disp - 1
    WHERE  id = p_id_viaje;
END;
$$;

-- ─────────────────────────────────────────────
--  4. TRIGGER
--     Al cambiar el estado de un viaje, registra
--     el evento en auditoria_viajes y actualiza
--     el estado del vehículo si corresponde.
-- ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION fn_auditoria_viaje()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Registrar en auditoría siempre que cambie el estado
    IF NEW.estado <> OLD.estado THEN
        INSERT INTO auditoria_viajes (id_viaje, evento, estado_ant, estado_nuevo)
        VALUES (NEW.id, 'CAMBIO_ESTADO', OLD.estado, NEW.estado);

        -- Sincronizar estado del vehículo
        IF NEW.estado = 'en_curso' THEN
            UPDATE vehiculos SET estado = 'en_ruta'     WHERE id = NEW.id_vehiculo;
        ELSIF NEW.estado IN ('finalizado', 'cancelado') THEN
            UPDATE vehiculos SET estado = 'disponible'  WHERE id = NEW.id_vehiculo;
        END IF;

        -- Al cancelar el viaje, devolver asientos marcando reservas como canceladas
        IF NEW.estado = 'cancelado' THEN
            UPDATE reservas SET estado = 'cancelada'
            WHERE  id_viaje = NEW.id AND estado = 'activa';
        END IF;

        -- Al finalizar, marcar reservas como completadas
        IF NEW.estado = 'finalizado' THEN
            UPDATE reservas SET estado = 'completada'
            WHERE  id_viaje = NEW.id AND estado = 'activa';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_auditoria_viaje
AFTER UPDATE ON viajes
FOR EACH ROW
EXECUTE FUNCTION fn_auditoria_viaje();

-- ─────────────────────────────────────────────
--  5. DATOS DE EJEMPLO
-- ─────────────────────────────────────────────

-- Contraseña de todos los usuarios de prueba: "password123"
-- Hash generado con bcrypt (rounds=10)
INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES
('Admin Sistema',   'admin@transporte.com',    '$2b$10$KIXNnLs0F.7Ro.PV1w7hKujHV.9Hrd4Z.7mCM8SJg.q3GK6HqEQqm', 'admin'),
('Carlos Gomez',    'carlos@transporte.com',   '$2b$10$KIXNnLs0F.7Ro.PV1w7hKujHV.9Hrd4Z.7mCM8SJg.q3GK6HqEQqm', 'conductor'),
('Maria Lopez',     'maria@transporte.com',    '$2b$10$KIXNnLs0F.7Ro.PV1w7hKujHV.9Hrd4Z.7mCM8SJg.q3GK6HqEQqm', 'conductor'),
('Juan Pasajero',   'juan@ejemplo.com',        '$2b$10$KIXNnLs0F.7Ro.PV1w7hKujHV.9Hrd4Z.7mCM8SJg.q3GK6HqEQqm', 'pasajero'),
('Ana Pasajera',    'ana@ejemplo.com',         '$2b$10$KIXNnLs0F.7Ro.PV1w7hKujHV.9Hrd4Z.7mCM8SJg.q3GK6HqEQqm', 'pasajero');

INSERT INTO vehiculos (patente, modelo, capacidad, estado, id_conductor) VALUES
('AB123CD', 'Mercedes Sprinter 2022', 18, 'disponible', 2),
('EF456GH', 'Ford Transit 2021',      15, 'disponible', 3),
('IJ789KL', 'Iveco Daily 2023',       20, 'mantenimiento', NULL);

INSERT INTO rutas (nombre, origen, destino, distancia_km, precio_base) VALUES
('Tucumán → Salta',         'San Miguel de Tucumán', 'Salta',     310.00, 4500.00),
('Tucumán → Santiago',      'San Miguel de Tucumán', 'Santiago del Estero', 150.00, 2800.00),
('Tucumán → Catamarca',     'San Miguel de Tucumán', 'Catamarca', 250.00, 3900.00),
('Salta → Jujuy',           'Salta',                 'San Salvador de Jujuy', 95.00, 1800.00);

INSERT INTO viajes (id_ruta, id_vehiculo, id_conductor, fecha_salida, asientos_disp, estado) VALUES
(1, 1, 2, NOW() + INTERVAL '2 days',  18, 'programado'),
(2, 2, 3, NOW() + INTERVAL '3 days',  15, 'programado'),
(3, 1, 2, NOW() + INTERVAL '5 days',  18, 'programado'),
(4, 2, 3, NOW() - INTERVAL '1 day',    0, 'finalizado');
