import { textoFecha, type BaseDatos, type Consultable } from './tipos';
import {
  desplazarPeriodo,
  diaSemanaISO,
  diferenciaDias,
  domingoDe,
  fechasDeSemana,
  hoyBogota,
  inicioMes,
  instanteBogota,
  lunesDe,
  periodoDe,
  sumarDias,
  sumarMeses,
} from '../lib/fechas';
import { generarTokenBaja, hashPassword } from '../lib/seguridad';
import { auditar } from '../services/auditoria';
import { asegurarEntregasSemana, obtenerEntregasSemana } from '../services/b2b';
import { crearVenta, totalesSemana } from '../services/caja';
import { generarCobrosPeriodo } from '../services/cobro';
import { mapaCostos } from '../services/costos';
import type { ContextoAuditor } from '../lib/contexto';

/**
 * Instante de Bogotá para datos de ejemplo. Si es de hoy y quedaría en el futuro
 * (la semilla usa horas fijas), lo ubica justo antes de la hora actual para que
 * no existan ventas, gastos ni campañas "de más tarde".
 */
function instanteBogotaSeed(fecha: string, hora: string): Date {
  const ahora = new Date();
  const instante = instanteBogota(fecha, hora);
  if (fecha === hoyBogota(ahora) && instante.getTime() > ahora.getTime()) {
    const inicioDia = instanteBogota(fecha, '00:00').getTime();
    return new Date(Math.max(inicioDia, ahora.getTime() - 1000));
  }
  return instante;
}

interface InsumoSeed {
  nombre: string;
  unidad: 'g' | 'ml' | 'unidad';
  precioNatural: number; // por kilo, por litro o por unidad
}

interface ProductoSeed {
  nombre: string;
  categoria: string;
  precio: number;
  rendimiento: number;
  gas: number;
  receta: Array<[string, number]>;
}

interface MapaProducto {
  id: string;
  nombre: string;
  precio: number;
  costo: number;
}

function actor(usuarioId: string, cuentaId: string, nombre: string, rol: string): ContextoAuditor {
  return { usuarioId, cuentaId, nombre, rol };
}

async function crearUsuario(
  q: Consultable,
  datos: { cuentaId: string | null; nombre: string; email: string; rol: 'superadmin' | 'dueno' | 'ayudante'; password: string },
): Promise<string> {
  const [u] = await q.query(
    `INSERT INTO usuarios (cuenta_id, email, nombre, rol, activo) VALUES ($1, $2, $3, $4, true) RETURNING id`,
    [datos.cuentaId, datos.email.toLowerCase(), datos.nombre, datos.rol],
  );
  await q.query(`INSERT INTO credenciales_locales (usuario_id, password_hash) VALUES ($1, $2)`, [
    u.id,
    hashPassword(datos.password),
  ]);
  return u.id as string;
}

async function insertarInsumos(
  q: Consultable,
  cuentaId: string,
  lista: InsumoSeed[],
): Promise<Map<string, { id: string; unidad_base: string; precio_base: number }>> {
  const mapa = new Map<string, { id: string; unidad_base: string; precio_base: number }>();
  for (const i of lista) {
    const precioBase = i.unidad === 'unidad' ? i.precioNatural : i.precioNatural / 1000;
    const [fila] = await q.query(
      `INSERT INTO insumos (cuenta_id, nombre, unidad_base, precio_base) VALUES ($1, $2, $3, $4) RETURNING id`,
      [cuentaId, i.nombre, i.unidad, precioBase],
    );
    mapa.set(i.nombre, { id: fila.id, unidad_base: i.unidad, precio_base: precioBase });
  }
  return mapa;
}

async function insertarProductos(
  q: Consultable,
  cuentaId: string,
  insumos: Map<string, { id: string; unidad_base: string; precio_base: number }>,
  lista: ProductoSeed[],
): Promise<Map<string, MapaProducto>> {
  const mapa = new Map<string, MapaProducto>();
  for (const p of lista) {
    const [prod] = await q.query(
      `INSERT INTO productos (cuenta_id, nombre, categoria, precio_venta, rendimiento, costo_gas_estimado)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [cuentaId, p.nombre, p.categoria, p.precio, p.rendimiento, p.gas],
    );
    let costoReceta = 0;
    for (const [nombreInsumo, cantidad] of p.receta) {
      const insumo = insumos.get(nombreInsumo);
      if (!insumo) throw new Error(`Insumo de semilla no encontrado: ${nombreInsumo}`);
      costoReceta += cantidad * insumo.precio_base;
      await q.query(
        `INSERT INTO receta_items (cuenta_id, producto_id, insumo_id, cantidad) VALUES ($1, $2, $3, $4)`,
        [cuentaId, prod.id, insumo.id, cantidad],
      );
    }
    mapa.set(p.nombre, {
      id: prod.id,
      nombre: p.nombre,
      precio: p.precio,
      costo: (costoReceta + p.gas) / p.rendimiento,
    });
  }
  return mapa;
}

async function ventaSemilla(
  q: Consultable,
  actorVenta: ContextoAuditor,
  productos: Map<string, MapaProducto>,
  datos: {
    fecha: string;
    hora: string;
    medio: 'efectivo' | 'nequi' | 'daviplata' | 'transferencia';
    items: Array<[string, number]>;
    origen?: 'caja';
    usuarioId: string;
  },
) {
  const items = datos.items.map(([nombre, cantidad]) => {
    const p = productos.get(nombre);
    if (!p) throw new Error(`Producto de semilla no encontrado: ${nombre}`);
    return { producto_id: p.id, cantidad };
  });
  const venta = await crearVenta(q, {
    cuentaId: actorVenta.cuentaId!,
    usuarioId: datos.usuarioId,
    fecha: datos.fecha,
    medioPago: datos.medio,
    origen: 'caja',
    items,
    creadoEn: instanteBogotaSeed(datos.fecha, datos.hora),
  });
  await auditar(q, actorVenta, {
    categoria: 'ventas',
    accion: 'venta.registrada',
    entidad: 'venta',
    entidadId: venta.id,
    descripcion: `Registró una venta de $${Math.round(venta.total).toLocaleString('es-CO')} (${datos.medio}).`,
    datos: { origen: 'caja', medio_pago: datos.medio, total: venta.total },
  });
  return venta;
}

async function crearGastoSeed(
  q: Consultable,
  actorGasto: ContextoAuditor,
  datos: {
    fecha: string;
    hora: string;
    categoria: 'insumos' | 'servicios' | 'arriendo' | 'sueldos' | 'otros';
    descripcion: string;
    monto: number;
    medio: 'efectivo' | 'nequi' | 'daviplata' | 'transferencia';
    usuarioId: string;
  },
) {
  const [gasto] = await q.query(
    `INSERT INTO gastos (cuenta_id, fecha, categoria, descripcion, monto, medio_pago, registrado_por, creado_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      actorGasto.cuentaId,
      datos.fecha,
      datos.categoria,
      datos.descripcion,
      datos.monto,
      datos.medio,
      datos.usuarioId,
      instanteBogotaSeed(datos.fecha, datos.hora),
    ],
  );
  await auditar(q, actorGasto, {
    categoria: 'gastos',
    accion: 'gasto.registrado',
    entidad: 'gasto',
    entidadId: gasto.id,
    descripcion: `Registró un gasto de $${datos.monto.toLocaleString('es-CO')} en ${datos.categoria}: ${datos.descripcion}.`,
    datos: { categoria: datos.categoria, monto: datos.monto },
  });
  return gasto;
}

async function crearClienteSeed(
  q: Consultable,
  cuentaId: string,
  datos: { nombre: string; whatsapp: string; diasConsentimiento: number; fechaBaja?: string | null },
): Promise<string> {
  const hoy = hoyBogota();
  const token = generarTokenBaja();
  const consentimiento = instanteBogotaSeed(sumarDias(hoy, -datos.diasConsentimiento), '11:00');
  const [cli] = await q.query(
    `INSERT INTO clientes (cuenta_id, nombre, whatsapp, acepta_promociones, fecha_consentimiento, fecha_baja, token_baja, creado_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      cuentaId,
      datos.nombre,
      datos.whatsapp,
      !datos.fechaBaja,
      consentimiento,
      datos.fechaBaja ? instanteBogotaSeed(datos.fechaBaja, '12:00') : null,
      token,
      consentimiento,
    ],
  );
  return cli.id as string;
}

async function crearPedidoSeed(
  q: Consultable,
  actorPedido: ContextoAuditor,
  productos: Map<string, MapaProducto>,
  datos: {
    codigo: string;
    clienteNombre: string;
    whatsapp: string;
    fechaRecogida: string;
    horaRecogida: string;
    pagoEstado: 'al_recoger' | 'pagado';
    medio: 'efectivo' | 'nequi' | 'daviplata' | 'transferencia';
    estado: 'por_confirmar' | 'pendiente' | 'listo' | 'entregado' | 'cancelado';
    origen: 'publico' | 'mostrador';
    items: Array<[string, number]>;
    creadoEn: Date;
    nota?: string;
    usuarioId: string | null;
  },
) {
  let total = 0;
  const lineas = datos.items.map(([nombre, cantidad]) => {
    const p = productos.get(nombre);
    if (!p) throw new Error(`Producto de semilla no encontrado: ${nombre}`);
    total += p.precio * cantidad;
    return { producto: p, cantidad };
  });
  const entregado = datos.estado === 'entregado';
  let ventaId: string | null = null;
  if (entregado) {
    const venta = await crearVenta(q, {
      cuentaId: actorPedido.cuentaId!,
      usuarioId: datos.usuarioId,
      fecha: datos.fechaRecogida,
      medioPago: datos.medio,
      origen: 'pedido',
      descripcion: `Pedido ${datos.codigo} · ${datos.clienteNombre}`,
      items: lineas.map((l) => ({ producto_id: l.producto.id, cantidad: l.cantidad })),
      creadoEn: instanteBogotaSeed(datos.fechaRecogida, '08:25'),
    });
    ventaId = venta.id;
    await auditar(q, actorPedido, {
      categoria: 'ventas',
      accion: 'venta.registrada',
      entidad: 'venta',
      entidadId: venta.id,
      descripcion: `Registró la venta del pedido ${datos.codigo} por $${Math.round(venta.total).toLocaleString('es-CO')}.`,
    });
  }
  const nota = datos.nota ?? null;
  const [pedido] = await q.query(
    `INSERT INTO pedidos (cuenta_id, codigo, cliente_nombre, cliente_whatsapp, fecha_recogida, hora_recogida, pago_estado, medio_pago,
                          estado, nota, total, origen, venta_id, creado_por, creado_en, actualizado_en, entregado_en)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15,$16) RETURNING id`,
    [
      actorPedido.cuentaId,
      datos.codigo,
      datos.clienteNombre,
      datos.whatsapp,
      datos.fechaRecogida,
      datos.horaRecogida,
      entregado ? 'pagado' : datos.pagoEstado,
      datos.medio,
      datos.estado,
      nota,
      total,
      datos.origen,
      ventaId,
      datos.usuarioId,
      datos.creadoEn,
      entregado ? instanteBogotaSeed(datos.fechaRecogida, '08:25') : null,
    ],
  );
  for (const l of lineas) {
    await q.query(
      `INSERT INTO pedido_items (cuenta_id, pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, costo_unitario)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [actorPedido.cuentaId, pedido.id, l.producto.id, l.producto.nombre, l.cantidad, l.producto.precio, l.producto.costo],
    );
  }
  await auditar(q, actorPedido, {
    categoria: 'pedidos',
    accion: entregado ? 'pedido.entregado' : 'pedido.creado',
    entidad: 'pedido',
    entidadId: pedido.id,
    descripcion: `Pedido ${datos.codigo} de ${datos.clienteNombre} (${datos.origen === 'publico' ? 'formulario público' : 'mostrador'}).`,
  });
  return pedido.id as string;
}

async function crearEncargoSeed(
  q: Consultable,
  actorEnc: ContextoAuditor,
  datos: {
    clienteNombre: string;
    whatsapp: string;
    descripcion: string;
    fechaEntrega: string;
    horaEntrega: string;
    valor: number;
    abono: number;
    costo: number;
    estado: 'pendiente' | 'listo' | 'entregado' | 'cancelado';
    fechaCreacion: string;
    medioAbono: 'efectivo' | 'nequi' | 'daviplata' | 'transferencia';
    medioSaldo: 'efectivo' | 'nequi' | 'daviplata' | 'transferencia';
    usuarioId: string;
  },
) {
  const [enc] = await q.query(
    `INSERT INTO encargos (cuenta_id, cliente_nombre, cliente_whatsapp, descripcion, fecha_entrega, hora_entrega, valor, abono,
                           costo_estimado, estado, registrado_por, creado_en, actualizado_en)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) RETURNING id`,
    [
      actorEnc.cuentaId,
      datos.clienteNombre,
      datos.whatsapp,
      datos.descripcion,
      datos.fechaEntrega,
      datos.horaEntrega,
      datos.valor,
      datos.abono,
      datos.costo,
      'pendiente',
      datos.usuarioId,
      instanteBogotaSeed(datos.fechaCreacion, '10:15'),
    ],
  );
  let ventaAbonoId: string | null = null;
  if (datos.abono > 0) {
    const venta = await crearVenta(q, {
      cuentaId: actorEnc.cuentaId!,
      usuarioId: datos.usuarioId,
      fecha: datos.fechaCreacion,
      medioPago: datos.medioAbono,
      origen: 'encargo_abono',
      referenciaId: enc.id,
      descripcion: `Abono de encargo: ${datos.descripcion}`,
      monto: datos.abono,
      creadoEn: instanteBogotaSeed(datos.fechaCreacion, '10:15'),
    });
    ventaAbonoId = venta.id;
  }
  let ventaSaldoId: string | null = null;
  let estado = datos.estado;
  let entregadoEn: Date | null = null;
  if (datos.estado === 'entregado') {
    const saldo = datos.valor - datos.abono;
    if (saldo > 0) {
      const venta = await crearVenta(q, {
        cuentaId: actorEnc.cuentaId!,
        usuarioId: datos.usuarioId,
        fecha: datos.fechaEntrega,
        medioPago: datos.medioSaldo,
        origen: 'encargo',
        referenciaId: enc.id,
        descripcion: `Saldo de encargo: ${datos.descripcion}`,
        monto: saldo,
        creadoEn: instanteBogotaSeed(datos.fechaEntrega, '13:50'),
      });
      ventaSaldoId = venta.id;
    }
    entregadoEn = instanteBogotaSeed(datos.fechaEntrega, '13:50');
    estado = 'entregado';
  }
  await q.query(
    `UPDATE encargos SET estado = $3, venta_abono_id = $4, venta_saldo_id = $5, entregado_en = $6, actualizado_en = now()
     WHERE cuenta_id = $1 AND id = $2`,
    [actorEnc.cuentaId, enc.id, estado, ventaAbonoId, ventaSaldoId, entregadoEn],
  );
  await auditar(q, actorEnc, {
    categoria: 'encargos',
    accion: estado === 'entregado' ? 'encargo.entregado' : 'encargo.creado',
    entidad: 'encargo',
    entidadId: enc.id,
    descripcion: `Encargo "${datos.descripcion}" para ${datos.clienteNombre}: $${datos.valor.toLocaleString('es-CO')}, abono $${datos.abono.toLocaleString('es-CO')}.`,
  });
  return enc.id as string;
}

async function crearPlanB2BSeed(
  q: Consultable,
  actorPlan: ContextoAuditor,
  productos: Map<string, MapaProducto>,
  datos: {
    clienteNombre: string;
    tipo: 'cafe' | 'fonda' | 'oficina' | 'iglesia' | 'otro';
    contacto: string;
    whatsapp: string;
    dias: number[];
    hora: string;
    items: Array<[string, number, number?]>; // nombre, cantidad, precio especial opcional
    usuarioId: string;
  },
): Promise<string> {
  const [plan] = await q.query(
    `INSERT INTO pedidos_b2b (cuenta_id, cliente_nombre, tipo, contacto, whatsapp, nota, dias_semana, hora_entrega, activo, creado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9) RETURNING id`,
    [
      actorPlan.cuentaId,
      datos.clienteNombre,
      datos.tipo,
      datos.contacto,
      datos.whatsapp,
      null,
      datos.dias,
      datos.hora,
      datos.usuarioId,
    ],
  );
  for (const [nombre, cantidad, precioEspecial] of datos.items) {
    const p = productos.get(nombre);
    if (!p) throw new Error(`Producto B2B de semilla no encontrado: ${nombre}`);
    await q.query(
      `INSERT INTO pedidos_b2b_items (cuenta_id, pedido_b2b_id, producto_id, cantidad, precio_unitario) VALUES ($1,$2,$3,$4,$5)`,
      [actorPlan.cuentaId, plan.id, p.id, cantidad, precioEspecial ?? p.precio],
    );
  }
  await auditar(q, actorPlan, {
    categoria: 'b2b',
    accion: 'b2b.plan_creado',
    entidad: 'pedido_b2b',
    entidadId: plan.id,
    descripcion: `Creó el cliente fijo ${datos.clienteNombre} (${datos.tipo}).`,
  });
  return plan.id as string;
}

async function crearCuentaYPropietario(
  q: Consultable,
  admin: ContextoAuditor,
  datos: {
    id: string;
    nombre: string;
    ciudad: string;
    creadaEn: Date;
    propietarioNombre: string;
    propietarioEmail: string;
    propietarioPassword: string;
  },
) {
  await q.query(
    `INSERT INTO cuentas (id, nombre, ciudad, estado, creada_en, actualizada_en) VALUES ($1,$2,$3,'activa',$4,$4)`,
    [datos.id, datos.nombre, datos.ciudad, datos.creadaEn],
  );
  await q.query(`INSERT INTO configuracion_cuenta (cuenta_id) VALUES ($1)`, [datos.id]);
  const ownerId = await crearUsuario(q, {
    cuentaId: datos.id,
    nombre: datos.propietarioNombre,
    email: datos.propietarioEmail,
    rol: 'dueno',
    password: datos.propietarioPassword,
  });
  await auditar(q, admin, {
    categoria: 'cuenta',
    accion: 'cuenta.creada',
    entidad: 'cuenta',
    entidadId: datos.id,
    descripcion: `Creó la panadería ${datos.nombre} (${datos.id}) con el usuario ${datos.propietarioEmail}.`,
  });
  return ownerId;
}

async function seedLaEspiga(db: BaseDatos, tx: Consultable, admin: ContextoAuditor) {
  const hoy = hoyBogota();
  const periodo = periodoDe(hoy);
  const lunes = lunesDe(hoy);
  const mesInicio = inicioMes(periodo);
  const cuentaId = 'c_01H';
  const creadaEn = instanteBogotaSeed(`${desplazarPeriodo(periodo, -4)}-05`, '10:00');

  const ownerId = await crearCuentaYPropietario(tx, admin, {
    id: cuentaId,
    nombre: 'Panadería La Espiga',
    ciudad: 'Bogotá · Barrio La Soledad',
    creadaEn,
    propietarioNombre: 'María Restrepo',
    propietarioEmail: 'maria@laespiga.co',
    propietarioPassword: 'Panaderia2026!',
  });
  const helperId = await crearUsuario(tx, {
    cuentaId,
    nombre: 'Juan Camilo Pérez',
    email: 'ayudante@laespiga.co',
    rol: 'ayudante',
    password: 'Ayudante2026!',
  });
  await auditar(tx, actor(helperId, cuentaId, 'Juan Camilo Pérez', 'ayudante'), {
    categoria: 'equipo',
    accion: 'equipo.usuario_creado',
    entidad: 'usuario',
    entidadId: helperId,
    descripcion: 'Se creó el usuario ayudante Juan Camilo Pérez.',
  });
  const actOwner = actor(ownerId, cuentaId, 'María Restrepo', 'dueno');
  const actHelper = actor(helperId, cuentaId, 'Juan Camilo Pérez', 'ayudante');

  // Pedidos por enlace público activos para la demo.
  await tx.query(
    `UPDATE configuracion_cuenta SET whatsapp_pedidos = $2, pedidos_remotos_activo = true WHERE cuenta_id = $1`,
    [cuentaId, '573001234567'],
  );

  const insumos = await insertarInsumos(tx, cuentaId, [
    { nombre: 'Almidón de yuca', unidad: 'g', precioNatural: 5200 },
    { nombre: 'Harina de trigo', unidad: 'g', precioNatural: 4800 },
    { nombre: 'Queso costeño', unidad: 'g', precioNatural: 17000 },
    { nombre: 'Queso fresco', unidad: 'g', precioNatural: 12000 },
    { nombre: 'Mantequilla', unidad: 'g', precioNatural: 22000 },
    { nombre: 'Azúcar', unidad: 'g', precioNatural: 4200 },
    { nombre: 'Huevo', unidad: 'unidad', precioNatural: 650 },
    { nombre: 'Levadura', unidad: 'g', precioNatural: 16000 },
    { nombre: 'Panela', unidad: 'g', precioNatural: 5000 },
    { nombre: 'Bocadillo', unidad: 'g', precioNatural: 14000 },
    { nombre: 'Arequipe', unidad: 'g', precioNatural: 13000 },
    { nombre: 'Pollo desmechado', unidad: 'g', precioNatural: 18000 },
    { nombre: 'Sal', unidad: 'g', precioNatural: 1500 },
    { nombre: 'Gaseosa personal', unidad: 'unidad', precioNatural: 1900 },
  ]);

  const productos = await insertarProductos(tx, cuentaId, insumos, [
    {
      nombre: 'Pandebono',
      categoria: 'panaderia',
      precio: 1600,
      rendimiento: 24,
      gas: 1200,
      receta: [
        ['Almidón de yuca', 600],
        ['Queso costeño', 600],
        ['Queso fresco', 250],
        ['Mantequilla', 120],
        ['Huevo', 2],
        ['Azúcar', 60],
        ['Sal', 10],
      ],
    },
    {
      nombre: 'Almojábana',
      categoria: 'panaderia',
      precio: 1800,
      rendimiento: 20,
      gas: 1000,
      receta: [
        ['Almidón de yuca', 500],
        ['Queso costeño', 500],
        ['Queso fresco', 300],
        ['Mantequilla', 100],
        ['Huevo', 2],
        ['Azúcar', 80],
        ['Sal', 8],
      ],
    },
    {
      nombre: 'Buñuelo',
      categoria: 'panaderia',
      precio: 1200,
      rendimiento: 30,
      gas: 1200,
      receta: [
        ['Almidón de yuca', 500],
        ['Queso costeño', 350],
        ['Queso fresco', 250],
        ['Huevo', 2],
        ['Mantequilla', 80],
        ['Azúcar', 100],
        ['Sal', 8],
      ],
    },
    {
      nombre: 'Pan aliñado',
      categoria: 'panaderia',
      precio: 1300,
      rendimiento: 20,
      gas: 1100,
      receta: [
        ['Harina de trigo', 1000],
        ['Azúcar', 150],
        ['Mantequilla', 120],
        ['Huevo', 2],
        ['Levadura', 20],
        ['Sal', 15],
      ],
    },
    {
      nombre: 'Mogolla',
      categoria: 'panaderia',
      precio: 1400,
      rendimiento: 18,
      gas: 1000,
      receta: [
        ['Harina de trigo', 900],
        ['Panela', 180],
        ['Mantequilla', 100],
        ['Huevo', 2],
        ['Levadura', 15],
        ['Sal', 12],
      ],
    },
    {
      nombre: 'Pastel de pollo',
      categoria: 'panaderia',
      precio: 3000,
      rendimiento: 12,
      gas: 1600,
      receta: [
        ['Harina de trigo', 700],
        ['Mantequilla', 200],
        ['Pollo desmechado', 500],
        ['Huevo', 2],
        ['Panela', 30],
        ['Sal', 10],
      ],
    },
    {
      nombre: 'Milhoja',
      categoria: 'reposteria',
      precio: 2500,
      rendimiento: 12,
      gas: 1400,
      receta: [
        ['Harina de trigo', 600],
        ['Mantequilla', 300],
        ['Arequipe', 350],
        ['Azúcar', 100],
        ['Huevo', 1],
        ['Sal', 8],
      ],
    },
    {
      nombre: 'Roscón',
      categoria: 'panaderia',
      precio: 1600,
      rendimiento: 10,
      gas: 1300,
      receta: [
        ['Harina de trigo', 600],
        ['Mantequilla', 150],
        ['Huevo', 3],
        ['Azúcar', 120],
        ['Bocadillo', 200],
        ['Levadura', 12],
        ['Sal', 8],
      ],
    },
    {
      nombre: 'Gaseosa personal',
      categoria: 'bebida',
      precio: 3000,
      rendimiento: 1,
      gas: 0,
      receta: [['Gaseosa personal', 1]],
    },
  ]);

  // ---------- Clientes del barrio ----------
  const nombresClientes: Array<[string, string, number, string | null]> = [
    ['Marta Gómez', '3001234567', 34, null],
    ['Luz Marina Díaz', '3002345678', 31, null],
    ['Carlos Pérez', '3003456789', 28, null],
    ['Sandra Milena Ruiz', '3004567890', 27, null],
    ['Jorge Enrique Silva', '3005678901', 25, null],
    ['Paola Andrea Torres', '3006789012', 22, null],
    ['Don Ramiro Castro', '3007890123', 20, null],
    ['Claudia Jiménez', '3008901234', 18, null],
    ['Yeison Herrera', '3009012345', 15, null],
    ['Nubia Sánchez', '3010123456', 12, null],
    ['Alejandra Moreno', '3011234567', 10, null],
    ['Camila Vargas', '3012345678', 7, null],
    ['Andrés Felipe Rojas', '3013456789', 29, sumarDias(hoy, -4)],
    ['Gloria Parra', '3014567890', 24, sumarDias(hoy, -9)],
  ];
  const clientesIds: string[] = [];
  for (const [nombre, tel, dias, baja] of nombresClientes) {
    const id = await crearClienteSeed(tx, cuentaId, {
      nombre,
      whatsapp: `57${tel}`,
      diasConsentimiento: dias,
      fechaBaja: baja,
    });
    clientesIds.push(id);
  }
  await auditar(tx, { usuarioId: null, cuentaId, nombre: 'Formulario público', rol: 'cliente' }, {
    categoria: 'clientes',
    accion: 'cliente.creado_publico',
    entidad: 'cliente',
    entidadId: clientesIds[0],
    descripcion: 'Se registraron clientes del barrio desde el formulario público con su consentimiento.',
  });

  // ---------- Ventas de la semana y de la semana anterior ----------
  const ventasPlantilla: Array<{ medio: 'efectivo' | 'nequi' | 'daviplata' | 'transferencia'; items: Array<[string, number]> }> = [
    {
      medio: 'efectivo',
      items: [
        ['Pandebono', 6],
        ['Buñuelo', 4],
        ['Pan aliñado', 2],
        ['Gaseosa personal', 2],
      ],
    },
    {
      medio: 'nequi',
      items: [
        ['Almojábana', 4],
        ['Pastel de pollo', 2],
        ['Milhoja', 1],
      ],
    },
    {
      medio: 'daviplata',
      items: [
        ['Pandebono', 12],
        ['Buñuelo', 6],
      ],
    },
    {
      medio: 'transferencia',
      items: [
        ['Mogolla', 6],
        ['Pan aliñado', 6],
        ['Gaseosa personal', 2],
      ],
    },
  ];
  const horas = ['07:45', '09:20', '11:10', '16:05'];
  const diasSemanaHastaHoy = fechasDeSemana(lunes).filter((f) => f <= hoy);
  let indiceVenta = 0;
  for (let d = 0; d < diasSemanaHastaHoy.length; d++) {
    const fecha = diasSemanaHastaHoy[d];
    const esHoy = fecha === hoy;
    // Dos ventas por día anterior; hoy tiene tres ventas base.
    const cantidadVentas = esHoy ? 3 : 2;
    for (let k = 0; k < cantidadVentas; k++) {
      const plantilla = ventasPlantilla[indiceVenta % ventasPlantilla.length];
      const actorVenta = indiceVenta % 3 === 2 ? actHelper : actOwner;
      await ventaSemilla(tx, actorVenta, productos, {
        fecha,
        hora: horas[(indiceVenta + k) % horas.length],
        medio: plantilla.medio,
        items: plantilla.items,
        usuarioId: actorVenta.usuarioId!,
      });
      indiceVenta++;
    }
  }
  // Semana anterior (historial para reportes).
  for (let k = 1; k <= 2; k++) {
    const plantilla = ventasPlantilla[k];
    await ventaSemilla(tx, actOwner, productos, {
      fecha: sumarDias(lunes, -7 - k),
      hora: '10:30',
      medio: plantilla.medio,
      items: plantilla.items,
      usuarioId: ownerId,
    });
  }

  // ---------- Cambio de precio del Roscón (corrección de margen) ----------
  const roscon = productos.get('Roscón')!;
  const fechaCambio = sumarDias(mesInicio, Math.max(0, Math.min(4, diferenciaDias(hoy, mesInicio))));
  const cambioEn = instanteBogotaSeed(fechaCambio, '06:00');
  const margenAnterior = 1200 - roscon.costo;
  const margenNuevo = 1600 - roscon.costo;
  const [cambio] = await tx.query(
    `INSERT INTO cambios_precio (cuenta_id, producto_id, precio_anterior, precio_nuevo, costo_momento, margen_anterior, margen_nuevo, motivo, usuario_id, creado_en)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'correccion_margen',$8,$9) RETURNING id`,
    [cuentaId, roscon.id, 1200, 1600, roscon.costo, margenAnterior, margenNuevo, ownerId, cambioEn],
  );
  await auditar(tx, actOwner, {
    categoria: 'precios',
    accion: 'producto.precio_cambiado',
    entidad: 'producto',
    entidadId: roscon.id,
    descripcion: 'Cambió el precio de Roscón de $1.200 a $1.600 para corregir el margen.',
    datos: { precio_anterior: 1200, precio_nuevo: 1600, motivo: 'correccion_margen', cambio_id: cambio.id },
  });
  // Ventas de Roscón después del cambio (para el rubro "margen corregido").
  const ventasRoscon = [
    { fecha: fechaCambio, hora: '11:30', cantidad: 4, medio: 'efectivo' as const },
    { fecha: sumarDias(fechaCambio, 2), hora: '10:15', cantidad: 4, medio: 'nequi' as const },
  ];
  for (const vr of ventasRoscon) {
    if (vr.fecha > hoy) continue;
    await ventaSemilla(tx, actOwner, productos, {
      fecha: vr.fecha,
      hora: vr.hora,
      medio: vr.medio,
      items: [['Roscón', vr.cantidad]],
      usuarioId: ownerId,
    });
  }

  // ---------- Gastos ----------
  await crearGastoSeed(tx, actOwner, {
    fecha: hoy,
    hora: '07:10',
    categoria: 'insumos',
    descripcion: 'Compra de queso costeño y almidón',
    monto: 48000,
    medio: 'efectivo',
    usuarioId: ownerId,
  });
  await crearGastoSeed(tx, actHelper, {
    fecha: hoy,
    hora: '08:05',
    categoria: 'servicios',
    descripcion: 'Recarga de gas para el horno',
    monto: 9000,
    medio: 'efectivo',
    usuarioId: helperId,
  });
  await crearGastoSeed(tx, actOwner, {
    fecha: hoy,
    hora: '09:05',
    categoria: 'otros',
    descripcion: 'Bolsas y servilletas',
    monto: 4500,
    medio: 'efectivo',
    usuarioId: ownerId,
  });
  if (lunes < hoy) {
    await crearGastoSeed(tx, actOwner, {
      fecha: lunes,
      hora: '08:00',
      categoria: 'insumos',
      descripcion: 'Compra de harina y huevos',
      monto: 22000,
      medio: 'efectivo',
      usuarioId: ownerId,
    });
  }
  await crearGastoSeed(tx, actOwner, {
    fecha: sumarDias(lunes, -5),
    hora: '09:00',
    categoria: 'servicios',
    descripcion: 'Gas de la semana anterior',
    monto: 12000,
    medio: 'efectivo',
    usuarioId: ownerId,
  });

  // ---------- Fiados ----------
  const [fiado1] = await tx.query(
    `INSERT INTO fiados (cuenta_id, cliente_nombre, whatsapp, monto, fecha, estado, nota, registrado_por, creado_en)
     VALUES ($1,'Doña Rosa Elvira','573105551234',12000,$2,'pendiente','Pandebonos y buñuelos para la tienda',$3,$4) RETURNING id`,
    [cuentaId, sumarDias(hoy, -3), helperId, instanteBogotaSeed(sumarDias(hoy, -3), '11:30')],
  );
  const [fiado2] = await tx.query(
    `INSERT INTO fiados (cuenta_id, cliente_nombre, whatsapp, monto, fecha, estado, nota, registrado_por, creado_en)
     VALUES ($1,'Tienda La Esperanza','573204445566',25000,$2,'pendiente','Encargo de mogollas',$3,$4) RETURNING id`,
    [cuentaId, sumarDias(hoy, -5), ownerId, instanteBogotaSeed(sumarDias(hoy, -5), '10:00')],
  );
  const fechaAbono2 = sumarDias(hoy, -2);
  const [abono2] = await tx.query(
    `INSERT INTO fiado_abonos (cuenta_id, fiado_id, monto, medio_pago, fecha, registrado_por, creado_en)
     VALUES ($1,$2,10000,'efectivo',$3,$4,$5) RETURNING id`,
    [cuentaId, fiado2.id, fechaAbono2, helperId, instanteBogotaSeed(fechaAbono2, '17:20')],
  );
  const ventaAbono2 = await crearVenta(tx, {
    cuentaId,
    usuarioId: helperId,
    fecha: fechaAbono2,
    medioPago: 'efectivo',
    origen: 'fiado_pago',
    referenciaId: abono2.id,
    descripcion: 'Abono de fiado: Tienda La Esperanza',
    monto: 10000,
    creadoEn: instanteBogotaSeed(fechaAbono2, '17:20'),
  });
  await tx.query('UPDATE fiado_abonos SET venta_id = $3 WHERE cuenta_id = $1 AND id = $2', [cuentaId, abono2.id, ventaAbono2.id]);
  const fechaFiado3 = sumarDias(lunes, -7);
  const [fiado3] = await tx.query(
    `INSERT INTO fiados (cuenta_id, cliente_nombre, whatsapp, monto, fecha, estado, nota, registrado_por, creado_en)
     VALUES ($1,'Marta Gómez','573001234567',18000,$2,'pagado','Pedido para reunión familiar',$3,$4) RETURNING id`,
    [cuentaId, fechaFiado3, ownerId, instanteBogotaSeed(fechaFiado3, '09:30')],
  );
  const fechaAbono3 = sumarDias(lunes, -3);
  const [abono3] = await tx.query(
    `INSERT INTO fiado_abonos (cuenta_id, fiado_id, monto, medio_pago, fecha, registrado_por, creado_en)
     VALUES ($1,$2,18000,'nequi',$3,$4,$5) RETURNING id`,
    [cuentaId, fiado3.id, fechaAbono3, ownerId, instanteBogotaSeed(fechaAbono3, '12:10')],
  );
  const ventaAbono3 = await crearVenta(tx, {
    cuentaId,
    usuarioId: ownerId,
    fecha: fechaAbono3,
    medioPago: 'nequi',
    origen: 'fiado_pago',
    referenciaId: abono3.id,
    descripcion: 'Pago completo de fiado: Marta Gómez',
    monto: 18000,
    creadoEn: instanteBogotaSeed(fechaAbono3, '12:10'),
  });
  await tx.query('UPDATE fiado_abonos SET venta_id = $3 WHERE cuenta_id = $1 AND id = $2', [cuentaId, abono3.id, ventaAbono3.id]);
  await auditar(tx, actHelper, {
    categoria: 'fiados',
    accion: 'fiado.creado',
    entidad: 'fiado',
    entidadId: fiado1.id,
    descripcion: 'Registró un fiado de $12.000 a Doña Rosa Elvira.',
  });

  // ---------- Campaña de sobrantes (en el mes) ----------
  const fechaCampana = hoy > mesInicio ? sumarDias(hoy, -1) : hoy;
  const campanaEn = instanteBogotaSeed(fechaCampana, '16:30');
  const precioPromoUnidad = 5500 / 5; // 5 pandebonos por $5.500
  const [campana] = await tx.query(
    `INSERT INTO campanas (cuenta_id, producto_id, texto, unidades_ofrecidas, cupos, cantidad_por_paquete, precio_paquete,
                           precio_promocional_unidad, unidades_vendidas, creado_por, creado_en, actualizado_en)
     VALUES ($1,$2,$3,20,3,5,5500,$4,10,$5,$6,$6) RETURNING id`,
    [
      cuentaId,
      productos.get('Pandebono')!.id,
      'Hola {nombre}, quedan 20 pandebonos. A las primeras 3 personas: 5 por $5.500. Te los aparto en la panadería hasta las 7:00 p. m.',
      precioPromoUnidad,
      ownerId,
      campanaEn,
    ],
  );
  const destinatariosCampana = clientesIds.slice(0, 6);
  for (let i = 0; i < destinatariosCampana.length; i++) {
    const enviado = i < 4;
    await tx.query(
      `INSERT INTO campana_destinatarios (cuenta_id, campana_id, cliente_id, ya_enviado, enviado_en)
       VALUES ($1,$2,$3,$4,$5)`,
      [cuentaId, campana.id, destinatariosCampana[i], enviado, enviado ? instanteBogotaSeed(fechaCampana, '16:45') : null],
    );
  }
  await auditar(tx, actOwner, {
    categoria: 'campanas',
    accion: 'campana.generada',
    entidad: 'campana',
    entidadId: campana.id,
    descripcion: 'Generó una campaña de sobrante de pandebonos para 6 clientes (5 por $5.500).',
  });

  // ---------- Pedidos para recoger ----------
  const entregado1En = instanteBogotaSeed(hoy, '08:05');
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1041',
    clienteNombre: 'Andrés Gómez',
    whatsapp: '573115550101',
    fechaRecogida: hoy,
    horaRecogida: '08:30',
    pagoEstado: 'pagado',
    medio: 'daviplata',
    estado: 'entregado',
    origen: 'mostrador',
    items: [
      ['Pandebono', 8],
      ['Buñuelo', 3],
      ['Gaseosa personal', 2],
    ],
    creadoEn: instanteBogotaSeed(hoy, '07:50'),
    usuarioId: ownerId,
  });
  void entregado1En;
  const fechaPedidoEntregado2 = hoy > sumarDias(mesInicio, 1) ? sumarDias(hoy, -2) : hoy;
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1031',
    clienteNombre: 'Marta Gómez',
    whatsapp: '573001234567',
    fechaRecogida: fechaPedidoEntregado2,
    horaRecogida: '09:00',
    pagoEstado: 'al_recoger',
    medio: 'efectivo',
    estado: 'entregado',
    origen: 'mostrador',
    items: [
      ['Pandebono', 12],
      ['Almojábana', 4],
    ],
    creadoEn: instanteBogotaSeed(fechaPedidoEntregado2, '08:40'),
    usuarioId: helperId,
  });
  const hoyHora = new Date();
  void hoyHora;
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1042',
    clienteNombre: 'Laura Méndez',
    whatsapp: '573125550202',
    fechaRecogida: hoy,
    horaRecogida: '10:30',
    pagoEstado: 'pagado',
    medio: 'nequi',
    estado: 'listo',
    origen: 'mostrador',
    items: [
      ['Pandebono', 6],
      ['Almojábana', 2],
      ['Gaseosa personal', 1],
    ],
    creadoEn: instanteBogotaSeed(hoy, '08:15'),
    nota: 'El cliente dice que ya pagó por Nequi; verificar al entregar.',
    usuarioId: ownerId,
  });
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1043',
    clienteNombre: 'Diego Ramírez',
    whatsapp: '573135550303',
    fechaRecogida: hoy,
    horaRecogida: '11:00',
    pagoEstado: 'al_recoger',
    medio: 'efectivo',
    estado: 'pendiente',
    origen: 'mostrador',
    items: [
      ['Buñuelo', 4],
      ['Pastel de pollo', 2],
      ['Gaseosa personal', 2],
    ],
    creadoEn: instanteBogotaSeed(hoy, '08:40'),
    usuarioId: ownerId,
  });
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1044',
    clienteNombre: 'Sofía Cárdenas',
    whatsapp: '573145550404',
    fechaRecogida: hoy,
    horaRecogida: '15:30',
    pagoEstado: 'al_recoger',
    medio: 'nequi',
    estado: 'pendiente',
    origen: 'mostrador',
    items: [
      ['Milhoja', 6],
      ['Roscón', 3],
    ],
    creadoEn: instanteBogotaSeed(hoy, '09:05'),
    usuarioId: helperId,
  });
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1045',
    clienteNombre: 'Camila Vargas',
    whatsapp: '573012345678',
    fechaRecogida: sumarDias(hoy, 1),
    horaRecogida: '09:30',
    pagoEstado: 'al_recoger',
    medio: 'daviplata',
    estado: 'pendiente',
    origen: 'mostrador',
    items: [
      ['Almojábana', 10],
      ['Pandebono', 10],
    ],
    creadoEn: instanteBogotaSeed(hoy, '09:20'),
    usuarioId: ownerId,
  });
  // Pedido hecho desde el enlace público: entra como "Por confirmar".
  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-1046',
    clienteNombre: 'Natalia Ríos',
    whatsapp: '573155550606',
    fechaRecogida: hoy,
    horaRecogida: '16:30',
    pagoEstado: 'al_recoger',
    medio: 'efectivo',
    estado: 'por_confirmar',
    origen: 'publico',
    items: [
      ['Pandebono', 6],
      ['Almojábana', 2],
      ['Gaseosa personal', 1],
    ],
    creadoEn: instanteBogotaSeed(hoy, '10:10'),
    nota: 'Por favor confirmar si todavía tienen gaseosa personal.',
    usuarioId: null,
  });

  // ---------- Clientes fijos B2B ----------
  await crearPlanB2BSeed(tx, actOwner, productos, {
    clienteNombre: 'Café La Esquina',
    tipo: 'cafe',
    contacto: 'Don Álvaro',
    whatsapp: '573205550501',
    dias: [1, 2, 3, 4, 5, 6],
    hora: '06:30',
    items: [
      ['Pan aliñado', 15, 1200],
      ['Buñuelo', 10, 1100],
    ],
    usuarioId: ownerId,
  });
  await crearPlanB2BSeed(tx, actOwner, productos, {
    clienteNombre: 'Fonda Doña Bertha',
    tipo: 'fonda',
    contacto: 'Bertha Gómez',
    whatsapp: '573215550502',
    dias: [2, 4, 6],
    hora: '07:00',
    items: [
      ['Pandebono', 20, 1500],
      ['Almojábana', 12, 1700],
    ],
    usuarioId: ownerId,
  });
  await crearPlanB2BSeed(tx, actOwner, productos, {
    clienteNombre: 'Oficina Contable Andina',
    tipo: 'oficina',
    contacto: 'Catalina Ruiz',
    whatsapp: '573225550503',
    dias: [1, 3, 5],
    hora: '09:00',
    items: [
      ['Mogolla', 10, 1300],
      ['Pan aliñado', 10, 1200],
    ],
    usuarioId: ownerId,
  });
  await crearPlanB2BSeed(tx, actOwner, productos, {
    clienteNombre: 'Iglesia San Rafael',
    tipo: 'iglesia',
    contacto: 'Hermana Lucía',
    whatsapp: '573235550504',
    dias: [7],
    hora: '08:00',
    items: [
      ['Buñuelo', 30, 1100],
      ['Pandebono', 30, 1500],
    ],
    usuarioId: ownerId,
  });
  // Garantiza entregas de esta semana y de la anterior, y marca como entregadas las de hoy o antes.
  await asegurarEntregasSemana(tx, cuentaId, lunes);
  await asegurarEntregasSemana(tx, cuentaId, sumarDias(lunes, -7));
  const filasEntregas = await tx.query(
    `SELECT e.id, e.fecha, e.total, e.estado, e.entregado_en, p.cliente_nombre, p.tipo, p.hora_entrega
     FROM entregas_b2b e JOIN pedidos_b2b p ON p.cuenta_id = e.cuenta_id AND p.id = e.pedido_b2b_id
     WHERE e.cuenta_id = $1 AND e.fecha BETWEEN $2 AND $3 ORDER BY e.fecha ASC, e.id ASC`,
    [cuentaId, sumarDias(lunes, -7), sumarDias(lunes, 6)],
  );
  for (const e of filasEntregas) {
    const fecha = textoFecha(e.fecha);
    if (fecha > hoy) continue;
    const items = await tx.query('SELECT * FROM entrega_b2b_items WHERE cuenta_id = $1 AND entrega_b2b_id = $2', [cuentaId, e.id]);
    const venta = await crearVenta(tx, {
      cuentaId,
      usuarioId: ownerId,
      fecha,
      medioPago: 'efectivo',
      origen: 'b2b',
      referenciaId: e.id,
      descripcion: `Entrega fija · ${e.cliente_nombre}`,
      items: items.map((i) => ({ producto_id: i.producto_id, cantidad: Number(i.cantidad) })),
      creadoEn: instanteBogotaSeed(fecha, '06:15'),
    });
    await tx.query(
      `UPDATE entregas_b2b SET estado = 'entregada', pago_estado = 'pagada', venta_id = $3, entregado_en = $4, actualizado_en = now()
       WHERE cuenta_id = $1 AND id = $2`,
      [cuentaId, e.id, venta.id, instanteBogotaSeed(fecha, '06:15')],
    );
    await auditar(tx, actOwner, {
      categoria: 'b2b',
      accion: 'b2b.entrega_entregada',
      entidad: 'entrega_b2b',
      entidadId: e.id,
      descripcion: `Entregó el pedido fijo de ${e.cliente_nombre} por $${Math.round(Number(e.total)).toLocaleString('es-CO')}.`,
    });
  }
  void obtenerEntregasSemana;

  // ---------- Encargos ----------
  const fCreacionEntregado = sumarDias(hoy, -4) >= mesInicio ? sumarDias(hoy, -4) : mesInicio;
  await crearEncargoSeed(tx, actOwner, {
    clienteNombre: 'Familia Rodríguez',
    whatsapp: '573156660101',
    descripcion: 'Torta de vainilla y arequipe para cumpleaños',
    fechaEntrega: hoy,
    horaEntrega: '14:00',
    valor: 85000,
    abono: 40000,
    costo: 38000,
    estado: 'entregado',
    fechaCreacion: fCreacionEntregado,
    medioAbono: 'nequi',
    medioSaldo: 'efectivo',
    usuarioId: ownerId,
  });
  await crearEncargoSeed(tx, actOwner, {
    clienteNombre: 'Sra. Lucía Pardo',
    whatsapp: '573166660102',
    descripcion: 'Roscón grande relleno de arequipe',
    fechaEntrega: hoy,
    horaEntrega: '17:00',
    valor: 42000,
    abono: 15000,
    costo: 16000,
    estado: 'listo',
    fechaCreacion: sumarDias(hoy, -2),
    medioAbono: 'efectivo',
    medioSaldo: 'efectivo',
    usuarioId: helperId,
  });
  await crearEncargoSeed(tx, actOwner, {
    clienteNombre: 'Julián Ortiz',
    whatsapp: '573176660103',
    descripcion: '20 milhojas para reunión familiar',
    fechaEntrega: sumarDias(hoy, 2),
    horaEntrega: '11:00',
    valor: 60000,
    abono: 20000,
    costo: 24000,
    estado: 'pendiente',
    fechaCreacion: hoy,
    medioAbono: 'daviplata',
    medioSaldo: 'efectivo',
    usuarioId: ownerId,
  });
  await crearEncargoSeed(tx, actOwner, {
    clienteNombre: 'Mónica Salazar',
    whatsapp: '573186660104',
    descripcion: 'Torta de chocolate sin azúcar',
    fechaEntrega: sumarDias(hoy, 5),
    horaEntrega: '16:00',
    valor: 95000,
    abono: 30000,
    costo: 42000,
    estado: 'pendiente',
    fechaCreacion: hoy,
    medioAbono: 'nequi',
    medioSaldo: 'efectivo',
    usuarioId: ownerId,
  });
  await crearEncargoSeed(tx, actOwner, {
    clienteNombre: 'Colegio San Bartolomé',
    whatsapp: '573196660105',
    descripcion: 'Canasta de pandebonos y almojábanas',
    fechaEntrega: sumarDias(hoy, -1),
    horaEntrega: '07:00',
    valor: 48000,
    abono: 20000,
    costo: 21000,
    estado: 'pendiente',
    fechaCreacion: sumarDias(hoy, -4),
    medioAbono: 'transferencia',
    medioSaldo: 'efectivo',
    usuarioId: ownerId,
  });

  // ---------- Meta semanal ----------
  const totales = await totalesSemana(tx, cuentaId, lunes);
  const metaMonto = Math.max(200000, Math.ceil((totales.ventas_total * 1.35) / 10000) * 10000);
  await tx.query(
    `INSERT INTO metas_semanales (cuenta_id, semana_inicio, tipo, monto, actualizado_por) VALUES ($1,$2,'ventas',$3,$4)`,
    [cuentaId, lunes, metaMonto, ownerId],
  );
  await auditar(tx, actOwner, {
    categoria: 'meta',
    accion: 'meta.actualizada',
    entidad: 'meta_semanal',
    descripcion: `Definió la meta de ventas de la semana en $${metaMonto.toLocaleString('es-CO')}.`,
  });
}

async function seedElTrigal(tx: Consultable, admin: ContextoAuditor) {
  const hoy = hoyBogota();
  const periodo = periodoDe(hoy);
  const lunes = lunesDe(hoy);
  const cuentaId = 'c_02H';
  const creadaEn = instanteBogotaSeed(`${desplazarPeriodo(periodo, -2)}-10`, '09:00');

  const ownerId = await crearCuentaYPropietario(tx, admin, {
    id: cuentaId,
    nombre: 'Panadería El Trigal',
    ciudad: 'Medellín · Manrique',
    creadaEn,
    propietarioNombre: 'Carlos Muñoz',
    propietarioEmail: 'carlos@eltrigal.co',
    propietarioPassword: 'Panaderia2026!',
  });
  const actOwner = actor(ownerId, cuentaId, 'Carlos Muñoz', 'dueno');

  await tx.query(
    `UPDATE configuracion_cuenta SET whatsapp_pedidos = $2, pedidos_remotos_activo = true WHERE cuenta_id = $1`,
    [cuentaId, '573101234567'],
  );

  const insumos = await insertarInsumos(tx, cuentaId, [
    { nombre: 'Harina de trigo', unidad: 'g', precioNatural: 4600 },
    { nombre: 'Queso costeño', unidad: 'g', precioNatural: 16500 },
    { nombre: 'Mantequilla', unidad: 'g', precioNatural: 21000 },
    { nombre: 'Azúcar', unidad: 'g', precioNatural: 4000 },
    { nombre: 'Huevo', unidad: 'unidad', precioNatural: 600 },
    { nombre: 'Levadura', unidad: 'g', precioNatural: 15000 },
    { nombre: 'Bocadillo', unidad: 'g', precioNatural: 13500 },
    { nombre: 'Sal', unidad: 'g', precioNatural: 1500 },
  ]);
  const productos = await insertarProductos(tx, cuentaId, insumos, [
    {
      nombre: 'Pan aliñado',
      categoria: 'panaderia',
      precio: 1300,
      rendimiento: 20,
      gas: 1100,
      receta: [
        ['Harina de trigo', 1000],
        ['Azúcar', 120],
        ['Mantequilla', 100],
        ['Huevo', 2],
        ['Levadura', 18],
        ['Sal', 12],
      ],
    },
    {
      nombre: 'Mogolla',
      categoria: 'panaderia',
      precio: 1400,
      rendimiento: 18,
      gas: 1000,
      receta: [
        ['Harina de trigo', 900],
        ['Azúcar', 150],
        ['Mantequilla', 100],
        ['Huevo', 2],
        ['Levadura', 15],
        ['Sal', 12],
      ],
    },
    {
      nombre: 'Roscón',
      categoria: 'panaderia',
      precio: 2000,
      rendimiento: 10,
      gas: 1300,
      receta: [
        ['Harina de trigo', 600],
        ['Mantequilla', 150],
        ['Huevo', 3],
        ['Azúcar', 120],
        ['Bocadillo', 200],
        ['Levadura', 12],
        ['Sal', 8],
      ],
    },
  ]);

  const clientes = [
    ['Alberto Vélez', '3101112233', 20, null],
    ['Mónica Henao', '3102223344', 14, null],
    ['Don José Giraldo', '3103334455', 11, null],
    ['Sandra Ospina', '3104445566', 9, sumarDias(hoy, -3)],
  ] as Array<[string, string, number, string | null]>;
  for (const [nombre, tel, dias, baja] of clientes) {
    await crearClienteSeed(tx, cuentaId, { nombre, whatsapp: `57${tel}`, diasConsentimiento: dias, fechaBaja: baja });
  }

  await ventaSemilla(tx, actOwner, productos, {
    fecha: hoy,
    hora: '08:10',
    medio: 'efectivo',
    items: [
      ['Pan aliñado', 5],
      ['Mogolla', 3],
      ['Roscón', 2],
    ],
    usuarioId: ownerId,
  });
  await ventaSemilla(tx, actOwner, productos, {
    fecha: hoy,
    hora: '09:30',
    medio: 'nequi',
    items: [
      ['Pan aliñado', 8],
      ['Mogolla', 4],
    ],
    usuarioId: ownerId,
  });
  await crearGastoSeed(tx, actOwner, {
    fecha: hoy,
    hora: '07:30',
    categoria: 'insumos',
    descripcion: 'Compra de harina y levadura',
    monto: 28000,
    medio: 'efectivo',
    usuarioId: ownerId,
  });

  await crearPedidoSeed(tx, actOwner, productos, {
    codigo: 'P-2031',
    clienteNombre: 'Carolina Zapata',
    whatsapp: '573101112233',
    fechaRecogida: hoy,
    horaRecogida: '12:00',
    pagoEstado: 'al_recoger',
    medio: 'efectivo',
    estado: 'pendiente',
    origen: 'mostrador',
    items: [
      ['Pan aliñado', 6],
      ['Roscón', 2],
    ],
    creadoEn: instanteBogotaSeed(hoy, '09:00'),
    usuarioId: ownerId,
  });

  await crearEncargoSeed(tx, actOwner, {
    clienteNombre: 'Familia Henao',
    whatsapp: '573102223344',
    descripcion: 'Roscón mediano para compartir',
    fechaEntrega: sumarDias(hoy, 2),
    horaEntrega: '15:00',
    valor: 38000,
    abono: 10000,
    costo: 15000,
    estado: 'pendiente',
    fechaCreacion: hoy,
    medioAbono: 'efectivo',
    medioSaldo: 'efectivo',
    usuarioId: ownerId,
  });

  await crearPlanB2BSeed(tx, actOwner, productos, {
    clienteNombre: 'Café Manrique',
    tipo: 'cafe',
    contacto: 'Luis Fernando',
    whatsapp: '573103334455',
    dias: [1, 3, 5],
    hora: '07:30',
    items: [
      ['Pan aliñado', 12, 1150],
      ['Mogolla', 8, 1250],
    ],
    usuarioId: ownerId,
  });
  await asegurarEntregasSemana(tx, cuentaId, lunes);
}

export async function ejecutarSeed(db: BaseDatos, opciones: { silencioso?: boolean } = {}): Promise<void> {
  const hoy = hoyBogota();
  const periodo = periodoDe(hoy);

  await db.tx(async (tx) => {
    const adminId = await crearUsuario(tx, {
      cuentaId: null,
      nombre: 'Administrador YMRO-FLOUR',
      email: 'admin@ymroflour.co',
      rol: 'superadmin',
      password: 'Admin2026!',
    });
    const admin: ContextoAuditor = {
      usuarioId: adminId,
      cuentaId: null,
      nombre: 'Administrador YMRO-FLOUR',
      rol: 'superadmin',
    };

    await seedLaEspiga(db, tx, admin);
    await seedElTrigal(tx, admin);

    // Costo real de ejemplo para el mes en curso. En producción lo registra el superadmin con la factura real.
    await tx.query(
      `INSERT INTO costos_infraestructura (periodo, monto_cop, monto_usd, tasa_cambio, notas, registrado_por)
       VALUES ($1, 80000, 20, 4000, 'Plan Pro de Amplify (valor de ejemplo para la demo)', $2)`,
      [periodo, adminId],
    );
    await generarCobrosPeriodo(tx, periodo, adminId);
    await auditar(tx, admin, {
      categoria: 'cuenta',
      accion: 'cobro.infraestructura_registrada',
      entidad: 'costos_infraestructura',
      entidadId: periodo,
      descripcion: `Registró el costo real de infraestructura de ${periodo}: $80.000 COP (ejemplo de demo).`,
    });
  });

  if (!opciones.silencioso) {
    console.log('Semilla lista: 2 panaderías de demostración + superadmin.');
  }
}
