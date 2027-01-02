import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { crearApp } from '../src/app';
import { crearBasePglite } from '../src/db/pglite';
import type { BaseDatos } from '../src/db/tipos';
import { hoyBogota, lunesDe, sumarDias } from '../src/lib/fechas';
import { reiniciarLimitePedidosPorIp } from '../src/routes/publico';

process.env.AUTH_MODE = 'local';

let db: BaseDatos;
let server: Server;
let base = '';

async function pedir(
  method: string,
  path: string,
  opciones: { cookie?: string; body?: unknown; redirect?: 'follow' | 'manual' | 'error' } = {},
) {
  const headers: Record<string, string> = {};
  if (opciones.cookie) headers.cookie = opciones.cookie;
  if (opciones.body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(base + path, {
    method,
    headers,
    body: opciones.body !== undefined ? JSON.stringify(opciones.body) : undefined,
    redirect: opciones.redirect ?? 'follow',
  });
  const texto = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(texto);
  } catch {
    /* respuesta que no es JSON (CSV, HTML) */
  }
  return { status: res.status, json, texto, headers: res.headers };
}

async function login(email: string, password: string): Promise<string> {
  const r = await pedir('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, `login ${email}: ${r.texto}`);
  const setCookie = r.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0];
}

function conCookie(cookie: string) {
  return (method: string, path: string, opciones?: unknown) => {
    // Acepta tanto el cuerpo directo como { body } para mayor comodidad en las pruebas.
    const esEnvuelto =
      opciones !== null &&
      typeof opciones === 'object' &&
      !Array.isArray(opciones) &&
      Object.keys(opciones as object).length === 1 &&
      'body' in (opciones as object);
    const body = esEnvuelto ? (opciones as { body: unknown }).body : opciones;
    return pedir(method, path, { cookie, body });
  };
}

const hoy = hoyBogota();
const periodo = hoy.slice(0, 7);
const [ay, am, ad] = hoy.split('-').map(Number);
const diaSemana = new Date(Date.UTC(ay, am - 1, ad)).getUTCDay() || 7;

let cookieMaria = '';
let cookieAyudante = '';
let cookieCarlos = '';
let cookieAdmin = '';
let maria: ReturnType<typeof conCookie>;
let ayudante: ReturnType<typeof conCookie>;
let carlos: ReturnType<typeof conCookie>;
let admin: ReturnType<typeof conCookie>;

const ctx: Record<string, any> = {};

before(async () => {
  db = await crearBasePglite({ dataDir: 'memory://', silencioso: true });
  const app = crearApp(db, { modoAuth: 'local' });
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const puerto = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${puerto}`;
  cookieMaria = await login('maria@laespiga.co', 'Panaderia2026!');
  cookieAyudante = await login('ayudante@laespiga.co', 'Ayudante2026!');
  cookieCarlos = await login('carlos@eltrigal.co', 'Panaderia2026!');
  cookieAdmin = await login('admin@ymroflour.co', 'Admin2026!');
  maria = conCookie(cookieMaria);
  ayudante = conCookie(cookieAyudante);
  carlos = conCookie(cookieCarlos);
  admin = conCookie(cookieAdmin);
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.cerrar();
});

test('enlace público de promociones: solo nombre de la panadería y registro con consentimiento (sin menú ni precios)', async () => {
  // Los productos se consultan con sesión; el enlace /r/ no muestra catálogo ni precios.
  const productosEspiga = await maria('GET', '/api/app/productos');
  ctx.pandebono = productosEspiga.json.productos.find((p: any) => p.nombre === 'Pandebono');
  ctx.pastel = productosEspiga.json.productos.find((p: any) => p.nombre === 'Pastel de pollo');
  const productosTrigal = await carlos('GET', '/api/app/productos');
  ctx.productoTrigal = productosTrigal.json.productos[0];

  const publico = await pedir('GET', '/api/public/cuentas/c_01H');
  assert.equal(publico.status, 200);
  assert.equal(publico.json.cuenta.nombre, 'Panadería La Espiga');
  assert.deepEqual(Object.keys(publico.json).sort(), ['cuenta']);
  assert.equal(publico.json.productos, undefined, 'el enlace público no expone productos');
  const trigal = await pedir('GET', '/api/public/cuentas/c_02H');
  assert.equal(trigal.json.cuenta.nombre, 'Panadería El Trigal');
  assert.equal(trigal.json.productos, undefined);

  // El registro público exige aceptar promociones y no permite consultar clientes.
  let r = await pedir('POST', '/api/public/cuentas/c_01H/clientes', {
    body: { nombre: 'Sin permiso', whatsapp: '3001110001', acepta_promociones: false },
  });
  assert.equal(r.status, 400);
  r = await pedir('POST', '/api/public/cuentas/c_01H/clientes', {
    body: { nombre: 'Sin permiso', whatsapp: '3001110001' },
  });
  assert.equal(r.status, 400);
  ctx.telPublico = `3${String(Date.now()).slice(-9)}`;
  r = await pedir('POST', '/api/public/cuentas/c_01H/clientes', {
    body: { nombre: 'Cliente Público', whatsapp: ctx.telPublico, acepta_promociones: true },
  });
  assert.equal(r.status, 201, r.texto);
  r = await pedir('POST', '/api/public/cuentas/c_01H/clientes', {
    body: { nombre: 'Cliente Público', whatsapp: ctx.telPublico, acepta_promociones: true },
  });
  assert.equal(r.status, 409, 'no se puede duplicar el número');

  const listar = await pedir('GET', '/api/public/cuentas/c_01H/clientes');
  assert.equal(listar.status, 404, 'el público no puede listar clientes');
  const cuentaPausada = await pedir('GET', '/api/public/cuentas/no_existe');
  assert.equal(cuentaPausada.status, 404);
});

test('pedidos por enlace: configuración del WhatsApp y activar o pausar en Ajustes', async () => {
  let r = await maria('GET', '/api/app/config');
  assert.equal(r.status, 200);
  assert.equal(r.json.config.whatsapp_pedidos, '573001234567');
  assert.equal(r.json.config.pedidos_remotos_activo, true);

  // El ayudante no puede cambiar la configuración: solo el dueño.
  r = await ayudante('PATCH', '/api/app/config', { body: { pedidos_remotos_activo: false } });
  assert.equal(r.status, 403);

  // El Trigal: no se puede quitar el WhatsApp mientras los pedidos estén activos.
  r = await carlos('PATCH', '/api/app/config', { body: { whatsapp_pedidos: null } });
  assert.equal(r.status, 400, 'primero hay que pausar los pedidos');
  r = await carlos('PATCH', '/api/app/config', { body: { whatsapp_pedidos: '123' } });
  assert.equal(r.status, 400);
  r = await carlos('PATCH', '/api/app/config', { body: { pedidos_remotos_activo: 'sí' } });
  assert.equal(r.status, 400);

  // Pausar: el enlace deja de mostrar catálogo y de recibir pedidos, sin borrar los existentes.
  r = await carlos('PATCH', '/api/app/config', { body: { pedidos_remotos_activo: false } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.config.pedidos_remotos_activo, false);
  const catalogoPausado = await pedir('GET', '/api/public/cuentas/c_02H/pedidos');
  assert.equal(catalogoPausado.status, 200);
  assert.equal(catalogoPausado.json.pedidos_remotos_activo, false);
  assert.deepEqual(catalogoPausado.json.productos, [], 'pausado no muestra catálogo');
  const productosTrigal = (await carlos('GET', '/api/app/productos')).json.productos;
  const pedidoPausado = await pedir('POST', '/api/public/cuentas/c_02H/pedidos', {
    body: {
      cliente_nombre: 'Cliente Pausado',
      cliente_whatsapp: '3001230000',
      fecha_recogida: hoy,
      items: [{ producto_id: productosTrigal[0].id, cantidad: 1 }],
    },
  });
  assert.equal(pedidoPausado.status, 409, 'pausado no recibe pedidos');

  // Quitar el WhatsApp, intentar activar sin número y volver a dejarlo como estaba.
  r = await carlos('PATCH', '/api/app/config', { body: { whatsapp_pedidos: null } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.config.whatsapp_pedidos, null);
  r = await carlos('PATCH', '/api/app/config', { body: { pedidos_remotos_activo: true } });
  assert.equal(r.status, 400, 'sin WhatsApp no se puede activar');
  r = await carlos('PATCH', '/api/app/config', { body: { whatsapp_pedidos: '300 123 4567' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.config.whatsapp_pedidos, '573001234567', 'se normaliza el celular colombiano');
  r = await carlos('PATCH', '/api/app/config', { body: { pedidos_remotos_activo: true } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.config.pedidos_remotos_activo, true);
  r = await carlos('PATCH', '/api/app/config', { body: { whatsapp_pedidos: '573101234567' } });
  assert.equal(r.status, 200, r.texto);
});

test('catálogo y pedido público: fotos, precio del servidor, entra por confirmar y se confirma o rechaza', async () => {
  reiniciarLimitePedidosPorIp();

  // Catálogo de La Espiga: solo productos activos de la cuenta, precios públicos y fotos genéricas.
  let r = await pedir('GET', '/api/public/cuentas/c_01H/pedidos');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.cuenta.nombre, 'Panadería La Espiga');
  assert.equal(r.json.pedidos_remotos_activo, true);
  assert.equal(r.json.whatsapp_pedidos, '573001234567');
  assert.equal(r.json.fecha_min, hoy);
  assert.equal(r.json.fecha_max, sumarDias(hoy, 7));
  assert.equal(r.json.productos.length, 9);
  const publicos = r.json.productos;
  assert.ok(
    publicos.every(
      (p: any) =>
        p.id &&
        p.nombre &&
        p.categoria &&
        p.precio_venta > 0 &&
        /^\/fotos\/[a-z0-9-]+\.jpg$/.test(p.foto) &&
        !('costo_unitario' in p) &&
        !('margen_porcentaje' in p) &&
        !('receta' in p),
    ),
    'catálogo público sin costos ni márgenes',
  );
  const fotoPorNombre = Object.fromEntries(publicos.map((p: any) => [p.nombre, p.foto]));
  assert.equal(fotoPorNombre['Pandebono'], '/fotos/pandebono.jpg');
  assert.equal(fotoPorNombre['Almojábana'], '/fotos/almojabana.jpg');
  assert.equal(fotoPorNombre['Buñuelo'], '/fotos/bunuelo.jpg');
  assert.equal(fotoPorNombre['Pastel de pollo'], '/fotos/pastel-de-pollo.jpg');
  assert.equal(fotoPorNombre['Milhoja'], '/fotos/milhoja.jpg');
  assert.equal(fotoPorNombre['Gaseosa personal'], '/fotos/gaseosa-personal.jpg');
  const trigal = await pedir('GET', '/api/public/cuentas/c_02H/pedidos');
  assert.equal(trigal.json.productos.length, 3);
  assert.equal(trigal.json.whatsapp_pedidos, '573101234567');

  // Pedido seed de ejemplo: ya está en La Espiga como por confirmar y con el WhatsApp visible.
  r = await maria('GET', '/api/app/pedidos?estado=por_confirmar');
  assert.equal(r.status, 200);
  const seed = r.json.pedidos.find((p: any) => p.codigo === 'P-1046');
  assert.ok(seed, 'el pedido público de ejemplo está en la bandeja');
  assert.equal(seed.estado, 'por_confirmar');
  assert.equal(seed.origen, 'publico');
  assert.equal(seed.cliente_whatsapp, '573155550606');
  assert.equal(r.json.contadores.por_confirmar, r.json.pedidos.length);
  assert.ok(r.json.contadores.activos >= r.json.contadores.por_confirmar);

  // La panadería no puede saltarse la confirmación: ni listo ni entregado.
  r = await maria('PATCH', `/api/app/pedidos/${seed.id}/estado`, { estado: 'listo' });
  assert.equal(r.status, 409, 'primero se confirma');
  r = await maria('PATCH', `/api/app/pedidos/${seed.id}/estado`, { estado: 'entregado' });
  assert.equal(r.status, 409, 'primero se confirma');

  // El cliente hace un pedido: precios, total, estado y forma de pago los define el servidor.
  const tel = `3${String(Date.now()).slice(-9)}`;
  ctx.telPedidoPublico = tel;
  r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', {
    body: {
      cliente_nombre: 'Camila Pedido',
      cliente_whatsapp: tel,
      fecha_recogida: sumarDias(hoy, 1),
      hora_recogida: '10:30',
      nota: 'Si no hay gaseosa, ofrecer cambio.',
      total: 1,
      estado: 'pendiente',
      origen: 'mostrador',
      pago_estado: 'pagado',
      medio_pago: 'nequi',
      items: [
        { producto_id: ctx.pandebono.id, cantidad: 2, precio_unitario: 1 },
        { producto_id: ctx.pastel.id, cantidad: 1, precio_unitario: 1 },
      ],
    },
  });
  assert.equal(r.status, 201, r.texto);
  const creado = r.json.pedido;
  assert.equal(creado.estado, 'por_confirmar');
  assert.equal(creado.total, 2 * ctx.pandebono.precio_venta + ctx.pastel.precio_venta);
  assert.equal(r.json.whatsapp_pedidos, '573001234567');
  assert.ok(creado.items.every((i: any) => !('costo_unitario' in i)), 'sin costos en la respuesta pública');
  assert.equal(creado.items.find((i: any) => i.nombre_producto === 'Pandebono').precio_unitario, ctx.pandebono.precio_venta);
  ctx.pedidoPublicoId = creado.id;

  // La panadería lo ve en su bandeja con WhatsApp y datos del cliente; El Trigal no.
  r = await maria('GET', `/api/app/pedidos/${creado.id}`);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.pedido.origen, 'publico');
  assert.equal(r.json.pedido.estado, 'por_confirmar');
  assert.equal(r.json.pedido.pago_estado, 'al_recoger');
  assert.equal(r.json.pedido.medio_pago, 'efectivo');
  assert.equal(r.json.pedido.cliente_whatsapp, `57${tel}`);
  assert.equal(r.json.pedido.nota, 'Si no hay gaseosa, ofrecer cambio.');
  r = await carlos('GET', `/api/app/pedidos/${creado.id}`);
  assert.equal(r.status, 404);
  r = await carlos('PATCH', `/api/app/pedidos/${creado.id}/estado`, { estado: 'pendiente' });
  assert.equal(r.status, 404);

  // Validaciones y límites anti-abuso.
  const base = {
    cliente_nombre: 'Cliente Prueba',
    cliente_whatsapp: '3001239999',
    fecha_recogida: sumarDias(hoy, 1),
    items: [{ producto_id: ctx.pandebono.id, cantidad: 1 }],
  };
  const intentos: Array<[string, any]> = [
    ['sin fecha', { ...base, fecha_recogida: undefined }],
    ['fecha pasada', { ...base, fecha_recogida: sumarDias(hoy, -1) }],
    ['fecha muy lejana', { ...base, fecha_recogida: sumarDias(hoy, 8) }],
    ['hora ya pasada hoy', { ...base, fecha_recogida: hoy, hora_recogida: '00:00' }],
    ['hora inválida', { ...base, hora_recogida: '25:00' }],
    ['sin WhatsApp', { ...base, cliente_whatsapp: undefined }],
    ['WhatsApp inválido', { ...base, cliente_whatsapp: '123' }],
    ['nombre muy corto', { ...base, cliente_nombre: 'A' }],
    ['sin productos', { ...base, items: [] }],
    ['cantidad cero', { ...base, items: [{ producto_id: ctx.pandebono.id, cantidad: 0 }] }],
    ['cantidad decimal', { ...base, items: [{ producto_id: ctx.pandebono.id, cantidad: 1.5 }] }],
    ['cantidad excesiva', { ...base, items: [{ producto_id: ctx.pandebono.id, cantidad: 100 }] }],
    ['producto de otra panadería', { ...base, items: [{ producto_id: ctx.productoTrigal.id, cantidad: 1 }] }],
  ];
  for (const [caso, body] of intentos) {
    r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', { body });
    assert.equal(r.status, 400, `${caso}: ${r.texto}`);
  }

  // Una nota demasiado larga no rompe el pedido: se recorta a 240 caracteres.
  r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', {
    body: { ...base, nota: 'x'.repeat(300) },
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.pedido.nota.length, 240);

  // Producto desactivado: no está en el catálogo ni se puede pedir (se reactiva enseguida).
  reiniciarLimitePedidosPorIp();
  r = await carlos('PATCH', `/api/app/productos/${ctx.productoTrigal.id}`, { body: { activo: false } });
  assert.equal(r.status, 200, r.texto);
  r = await pedir('POST', '/api/public/cuentas/c_02H/pedidos', {
    body: { ...base, items: [{ producto_id: ctx.productoTrigal.id, cantidad: 1 }] },
  });
  assert.equal(r.status, 400, 'un producto desactivado no se puede pedir');
  r = await pedir('GET', '/api/public/cuentas/c_02H/pedidos');
  assert.ok(r.json.productos.every((p: any) => p.id !== ctx.productoTrigal.id));
  r = await carlos('PATCH', `/api/app/productos/${ctx.productoTrigal.id}`, { body: { activo: true } });
  assert.equal(r.status, 200, r.texto);

  // Demasiadas unidades en un pedido (máximo 200) aunque los productos estén activos.
  const otros = publicos.filter((p: any) => p.id !== ctx.pandebono.id && p.id !== ctx.pastel.id).slice(0, 2);
  r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', {
    body: {
      ...base,
      items: [{ producto_id: ctx.pandebono.id, cantidad: 70 }, ...otros.map((p: any) => ({ producto_id: p.id, cantidad: 70 }))],
    },
  });
  assert.equal(r.status, 400, 'máximo 200 unidades');
  assert.match(r.json.error, /demasiadas unidades/i);
});

test('pedido público: confirmar, listo, entregar y rechazar; topes por WhatsApp', async () => {
  reiniciarLimitePedidosPorIp();

  // Confirmar el pedido público (el ayudante también puede) → pasa a la cola pendiente.
  let r = await ayudante('PATCH', `/api/app/pedidos/${ctx.pedidoPublicoId}/estado`, { body: { estado: 'pendiente' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.pedido.estado, 'pendiente');
  r = await ayudante('PATCH', `/api/app/pedidos/${ctx.pedidoPublicoId}/estado`, { body: { estado: 'pendiente' } });
  assert.equal(r.status, 409, 'no se confirma dos veces');
  r = await maria('PATCH', `/api/app/pedidos/${ctx.pedidoPublicoId}/estado`, { body: { estado: 'listo' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.pedido.estado, 'listo');
  r = await maria('PATCH', `/api/app/pedidos/${ctx.pedidoPublicoId}/estado`, { body: { estado: 'entregado' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.pedido.estado, 'entregado');
  assert.equal(r.json.pedido.pago_estado, 'pagado');
  assert.equal(r.json.pedido.medio_pago, 'efectivo', 'por defecto se paga en efectivo al recoger');
  assert.ok(r.json.pedido.venta_id);

  // Rechazar un pedido por confirmar: queda cancelado, con nota y auditoría de rechazo.
  r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', {
    body: {
      cliente_nombre: 'Rechazable',
      cliente_whatsapp: '3001238888',
      fecha_recogida: sumarDias(hoy, 1),
      nota: 'Para el viernes',
      items: [{ producto_id: ctx.pandebono.id, cantidad: 1 }],
    },
  });
  assert.equal(r.status, 201, r.texto);
  const porRechazar = r.json.pedido.id;
  r = await maria('PATCH', `/api/app/pedidos/${porRechazar}/estado`, { body: { estado: 'cancelado' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.pedido.estado, 'cancelado');
  assert.match(r.json.pedido.nota, /Rechazado/);
  assert.equal(r.json.pedido.venta_id, null);
  r = await maria('PATCH', `/api/app/pedidos/${porRechazar}/estado`, { body: { estado: 'pendiente' } });
  assert.equal(r.status, 409, 'un pedido rechazado no se confirma');

  r = await maria('GET', '/api/app/auditoria?categoria=pedidos&limite=50');
  assert.equal(r.status, 200);
  const acciones = r.json.registros.map((x: any) => x.accion);
  assert.ok(acciones.includes('pedido.creado_publico'));
  assert.ok(acciones.includes('pedido.rechazado'));
  assert.ok(acciones.includes('pedido.confirmado'));

  r = await maria('GET', '/api/app/pedidos?estado=por_confirmar');
  assert.ok(r.json.pedidos.every((p: any) => p.estado === 'por_confirmar'));

  // Tope: máximo 3 pedidos por confirmar del mismo WhatsApp en una panadería.
  const tel = `3${String(Date.now()).slice(-9)}`;
  const pedidoTrigal = (cliente: string, whatsapp: string) =>
    pedir('POST', '/api/public/cuentas/c_02H/pedidos', {
      body: {
        cliente_nombre: cliente,
        cliente_whatsapp: whatsapp,
        fecha_recogida: sumarDias(hoy, 1),
        items: [{ producto_id: ctx.productoTrigal.id, cantidad: 1 }],
      },
    });
  for (let i = 0; i < 3; i++) {
    r = await pedidoTrigal('Cliente Tope', tel);
    assert.equal(r.status, 201, `pedido ${i + 1}: ${r.texto}`);
  }
  r = await pedidoTrigal('Cliente Tope', tel);
  assert.equal(r.status, 409, 'cuarto pedido por confirmar del mismo número');
  assert.match(r.json.error, /esperando confirmación/i);
  r = await pedidoTrigal('Otro Cliente', `3${String(Date.now() + 7).slice(-9)}`);
  assert.equal(r.status, 201, r.texto);

  // Inicio muestra cuántos pedidos por confirmar hay para el dueño y para el ayudante.
  r = await maria('GET', '/api/app/inicio');
  assert.equal(r.status, 200);
  assert.ok(r.json.pedidos_en_cola.por_confirmar >= 1);
  assert.equal(r.json.pedidos_en_cola.items[0].estado, 'por_confirmar', 'los pendientes de confirmar van primero');
  r = await ayudante('GET', '/api/app/inicio');
  assert.equal(r.status, 200);
  assert.ok(r.json.pedidos_en_cola.por_confirmar >= 1);
});

test('pedido público: límite por IP frena ráfagas de pedidos falsos', async () => {
  reiniciarLimitePedidosPorIp();
  // Los primeros 15 intentos desde la misma IP pasan el filtro y fallan por datos incompletos.
  for (let i = 0; i < 15; i++) {
    const r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', { body: {} });
    assert.equal(r.status, 400, `intento ${i + 1}`);
  }
  const r = await pedir('POST', '/api/public/cuentas/c_01H/pedidos', { body: {} });
  assert.equal(r.status, 409, 'el intento 16 se frena por IP');
  assert.match(r.json.error, /muchos pedidos/i);
  reiniciarLimitePedidosPorIp();
});

test('pedidos de la panadería: calcula el total en el servidor y rechaza productos ajenos o datos inválidos', async () => {
  const basePedido = {
    cliente_nombre: 'Pedido Mostrador',
    cliente_whatsapp: '3005550001',
    fecha_recogida: hoy,
    hora_recogida: '17:00',
    pago_estado: 'al_recoger',
    medio_pago: 'efectivo',
  };
  // Aunque se envíe un total o un precio, se ignora: se cobra lo que diga la base.
  let r = await maria('POST', '/api/app/pedidos', {
    body: {
      ...basePedido,
      total: 1,
      items: [
        { producto_id: ctx.pandebono.id, cantidad: 3, precio_unitario: 1 },
        { producto_id: ctx.pastel.id, cantidad: 2, precio_unitario: 1 },
      ],
    },
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.pedido.total, 3 * ctx.pandebono.precio_venta + 2 * ctx.pastel.precio_venta);
  assert.match(r.json.pedido.codigo, /^P-/);
  assert.equal(r.json.pedido.origen, 'mostrador');
  ctx.pedidoMostrador = { codigo: r.json.pedido.codigo };
  ctx.pedidoId = r.json.pedido.id;

  r = await maria('POST', '/api/app/pedidos', {
    body: { ...basePedido, items: [{ producto_id: ctx.productoTrigal.id, cantidad: 1 }] },
  });
  assert.equal(r.status, 400, 'producto de otra panadería');
  r = await maria('POST', '/api/app/pedidos', {
    body: { ...basePedido, fecha_recogida: '2020-01-01', items: [{ producto_id: ctx.pandebono.id, cantidad: 1 }] },
  });
  assert.equal(r.status, 400, 'fecha pasada');
  r = await maria('POST', '/api/app/pedidos', {
    body: { ...basePedido, items: [{ producto_id: ctx.pandebono.id, cantidad: 1.5 }] },
  });
  assert.equal(r.status, 400, 'cantidad no entera');
});

test('sesión y permisos: sin sesión 401, ayudante limitado, dueño completo', async () => {
  let r = await pedir('GET', '/api/app/inicio');
  assert.equal(r.status, 401);
  r = await pedir('GET', '/api/app/productos', { cookie: cookieMaria });
  assert.equal(r.status, 200);
  ctx.pandebonoCompleto = r.json.productos.find((p: any) => p.nombre === 'Pandebono');
  ctx.pastelCompleto = r.json.productos.find((p: any) => p.nombre === 'Pastel de pollo');
  assert.ok(ctx.pandebonoCompleto.costo_unitario > 0);

  // Ayudante: sin costos, sin recetas, sin finanzas, sin equipo, sin auditoría, sin campañas.
  r = await ayudante('GET', '/api/app/productos');
  assert.equal(r.status, 200);
  assert.equal(r.json.solo_venta, true);
  assert.ok(r.json.productos.every((p: any) => !('costo_unitario' in p) && !('margen_porcentaje' in p)));
  const bloqueados: Array<[string, string]> = [
    ['GET', '/api/app/insumos'],
    ['GET', `/api/app/productos/${ctx.pandebono.id}`],
    ['GET', '/api/app/margen'],
    ['GET', `/api/app/utilidad?periodo=${periodo}`],
    ['GET', `/api/app/cobro?periodo=${periodo}`],

    ['GET', '/api/app/equipo'],
    ['GET', '/api/app/auditoria'],
    ['GET', '/api/app/meta'],
    ['PUT', '/api/app/meta'],
    ['PATCH', '/api/app/config'],
    ['POST', '/api/app/insumos'],
    ['POST', '/api/app/productos'],
    ['GET', '/api/superadmin/cuentas'],
  ];
  for (const [m, p] of bloqueados) {
    r = await ayudante(m, p, m === 'GET' ? undefined : {});
    assert.equal(r.status, 403, `ayudante ${m} ${p} → ${r.status} ${r.texto}`);
  }
  r = await ayudante('GET', '/api/app/campanas');
  assert.equal(r.status, 200, 'el ayudante puede ver las promociones');
  const clientesAyudante = await ayudante('GET', '/api/app/clientes');
  const paraDestacar = clientesAyudante.json.clientes[0];
  r = await ayudante('PATCH', `/api/app/clientes/${paraDestacar.id}/destacado`, { body: { destacado: true } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.cliente.destacado, true);
  r = await ayudante('GET', '/api/app/clientes');
  assert.equal(r.json.clientes[0].id, paraDestacar.id, 'el destacado queda de primero');
  r = await ayudante('GET', '/api/app/inicio');
  assert.equal(r.status, 200);
  assert.equal(r.json.solo_dueno, null);
  assert.equal(r.json.meta, null);

  // El ayudante sí puede operar la caja, pedidos, encargos, clientes y B2B.
  r = await ayudante('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', items: [{ producto_id: ctx.pandebono.id, cantidad: 1 }] },
  });
  assert.equal(r.status, 201, r.texto);
  r = await ayudante('GET', '/api/app/clientes');
  assert.equal(r.status, 200);
  const idClienteAyudante = r.json.clientes[0].id;
  r = await ayudante('PATCH', `/api/app/clientes/${idClienteAyudante}/baja`, {});
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.cliente.acepta_promociones, false);
  r = await ayudante('PATCH', `/api/app/clientes/${idClienteAyudante}/reactivar`, {});
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.cliente.acepta_promociones, true);
  r = await ayudante('GET', '/api/app/auditoria');
  assert.equal(r.status, 403);

  // La dueña no puede entrar a superadmin.
  r = await maria('GET', '/api/superadmin/cuentas');
  assert.equal(r.status, 403);
});

test('aislamiento por cuenta: La Espiga y El Trigal no se ven ni se tocan entre sí', async () => {
  // La dueña ve el pedido de mostrador en su bandeja y lo puede trabajar.
  let r = await maria('GET', '/api/app/pedidos');
  assert.equal(r.status, 200);
  const pedido = r.json.pedidos.find((p: any) => p.codigo === ctx.pedidoMostrador.codigo);
  assert.ok(pedido, 'el pedido de la panadería aparece en la bandeja de La Espiga');
  assert.equal(pedido.origen, 'mostrador');
  assert.equal(pedido.id, ctx.pedidoId);

  // El Trigal no ve ese pedido ni lo puede consultar o modificar.
  r = await carlos('GET', '/api/app/pedidos');
  assert.ok(r.json.pedidos.every((p: any) => p.codigo !== ctx.pedidoMostrador.codigo));
  r = await carlos('GET', `/api/app/pedidos/${ctx.pedidoId}`);
  assert.equal(r.status, 404);
  r = await carlos('PATCH', `/api/app/pedidos/${ctx.pedidoId}/estado`, { estado: 'listo' });
  assert.equal(r.status, 404);

  // La dueña marca listo y entrega con otro medio de pago.
  ctx.utilidadAntesEntrega = (await maria('GET', `/api/app/utilidad?periodo=${periodo}`)).json;
  r = await maria('PATCH', `/api/app/pedidos/${ctx.pedidoId}/estado`, { estado: 'listo' });
  assert.equal(r.status, 200);
  assert.equal(r.json.pedido.estado, 'listo');
  r = await maria('PATCH', `/api/app/pedidos/${ctx.pedidoId}/estado`, { estado: 'entregado', medio_pago: 'nequi' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.pedido.estado, 'entregado');
  assert.equal(r.json.pedido.pago_estado, 'pagado');
  assert.ok(r.json.pedido.venta_id);
  r = await maria('PATCH', `/api/app/pedidos/${ctx.pedidoId}/estado`, { estado: 'entregado' });
  assert.equal(r.status, 409, 'un pedido entregado no se entrega dos veces');
  ctx.pedidoEntregado = r.json?.pedido;

  // Productos, insumos y configuración: cada quien los suyos.
  r = await carlos('GET', '/api/app/productos');
  const productosTrigal = r.json.productos;
  assert.ok(productosTrigal.length >= 3);
  assert.ok(productosTrigal.every((p: any) => p.id !== ctx.pandebono.id));
  r = await carlos('PATCH', `/api/app/productos/${ctx.pandebono.id}`, { precio_venta: 1 });
  assert.equal(r.status, 404);
  r = await carlos('GET', `/api/app/productos/${ctx.pandebono.id}`);
  assert.equal(r.status, 404);
  r = await maria('PATCH', `/api/app/productos/${productosTrigal[0].id}`, { precio_venta: 1 });
  assert.equal(r.status, 404);
  const insumosEspiga = (await maria('GET', '/api/app/insumos')).json.insumos;
  r = await carlos('GET', '/api/app/insumos');
  const idsEspiga = new Set(insumosEspiga.map((i: any) => i.id));
  assert.ok(r.json.insumos.length >= 3);
  assert.ok(r.json.insumos.every((i: any) => !idsEspiga.has(i.id)), 'El Trigal solo ve sus propios insumos');
  const insumoEspiga = insumosEspiga[0];
  r = await carlos('PATCH', `/api/app/insumos/${insumoEspiga.id}`, { precio_presentacion: 1 });
  assert.equal(r.status, 404);

  // Fiados: El Trigal crea uno; La Espiga no lo ve ni le abona.
  r = await carlos('POST', '/api/app/caja/fiados', { body: { cliente_nombre: 'Vecino Trigal', monto: 5000 } });
  assert.equal(r.status, 201, r.texto);
  const fiadoTrigal = r.json.fiado.id;
  r = await maria('POST', `/api/app/fiados/${fiadoTrigal}/abonos`, { body: { monto: 1000, medio_pago: 'efectivo' } });
  assert.equal(r.status, 404);
  r = await carlos('GET', '/api/app/fiados');
  assert.ok(r.json.fiados.every((f: any) => f.cliente_nombre !== 'Doña Rosa'));
  r = await maria('GET', '/api/app/fiados');
  assert.ok(r.json.fiados.every((f: any) => f.id !== fiadoTrigal));

  // Encargos: el de La Espiga no existe para El Trigal.
  r = await maria('GET', '/api/app/encargos?estado=todos');
  ctx.encargoAjeno = r.json.encargos[0];
  r = await carlos('GET', `/api/app/encargos/${ctx.encargoAjeno.id}`);
  assert.equal(r.status, 404);
  r = await carlos('PATCH', `/api/app/encargos/${ctx.encargoAjeno.id}/estado`, { estado: 'entregado' });
  assert.equal(r.status, 404);
  r = await carlos('PATCH', `/api/app/encargos/${ctx.encargoAjeno.id}`, { valor: 1 });
  assert.equal(r.status, 404);

  // B2B: planes y entregas aislados.
  r = await carlos('GET', '/api/app/b2b/planes');
  const planesTrigal = r.json.planes.map((p: any) => p.id);
  r = await maria('GET', '/api/app/b2b/planes');
  assert.ok(r.json.planes.length >= 4);
  assert.ok(r.json.planes.every((p: any) => !planesTrigal.includes(p.id)));
  const planAjeno = planesTrigal[0];
  r = await maria('PATCH', `/api/app/b2b/planes/${planAjeno}`, { activo: false });
  assert.equal(r.status, 404);
  r = await maria('DELETE', `/api/app/b2b/planes/${planAjeno}`);
  assert.equal(r.status, 404);

  // Superadmin nunca ve datos de negocio de las panaderías.
  r = await admin('GET', '/api/superadmin/cuentas');
  assert.equal(r.status, 200);
  for (const c of r.json.cuentas) {
    assert.deepEqual(Object.keys(c).sort(), [
      'actualizada_en',
      'ciudad',
      'clientes',
      'cobro_periodo_actual',
      'creada_en',
      'eliminada_en',
      'estado',
      'id',
      'nombre',
      'pago_periodo_actual',
      'propietario_email',
      'propietario_nombre',
      'usuarios',
    ]);
  }
  for (const ruta of ['/api/superadmin/clientes', '/api/superadmin/ventas', '/api/superadmin/pedidos', '/api/superadmin/resumen-negocio']) {
    r = await admin('GET', ruta);
    assert.equal(r.status, 404, ruta);
  }
  r = await admin('GET', '/api/app/inicio');
  assert.ok(r.status === 401 || r.status === 403);
  r = await admin('GET', '/api/app/caja/resumen');
  assert.ok(r.status === 401 || r.status === 403);
});

test('utilidad atribuible: sobrantes, pedidos, b2b, encargos y margen corregido se suman por separado', async () => {
  const leer = async () => {
    const r = await maria('GET', `/api/app/utilidad?periodo=${periodo}`);
    assert.equal(r.status, 200, r.texto);
    return r.json;
  };
  const utilidad = async () => (await leer()) as any;
  const redondear = (n: number) => Math.round(n * 100) / 100;
  const base = await utilidad();
  const sumaComponentes = (u: any) => redondear(
    u.componentes.sobrantes + u.componentes.pedidos + u.componentes.b2b + u.componentes.encargos + u.componentes.margen_corregido,
  );
  assert.equal(base.total, sumaComponentes(base));

  // 1) Pedido de la panadería ya entregado en la prueba anterior: total − costo congelado de sus ítems.
  const costosPedido = 3 * ctx.pandebonoCompleto.costo_unitario + 2 * ctx.pastelCompleto.costo_unitario;
  const totalPedido = 3 * ctx.pandebonoCompleto.precio_venta + 2 * ctx.pastelCompleto.precio_venta;
  const esperadoPedido = redondear(totalPedido - costosPedido);
  const previo = ctx.utilidadAntesEntrega;
  assert.ok(Math.abs(base.componentes.pedidos - previo.componentes.pedidos - esperadoPedido) < 0.02, 'rubro pedidos');
  assert.ok(Math.abs(base.total - previo.total - esperadoPedido) < 0.02, 'total con pedido');
  // Las ventas de mostrador normales NO hacen parte de la utilidad atribuible.
  let r = await maria('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', items: [{ producto_id: ctx.pandebono.id, cantidad: 4 }] },
  });
  assert.equal(r.status, 201);
  let misma = await utilidad();
  assert.equal(misma.total, base.total, 'una venta de mostrador no cambia la utilidad atribuible');
  let despues: any;

  // 2) Encargo entregado: valor − costo_estimado (el abono no se cuenta aparte).
  const antesEncargo = misma;
  r = await maria('POST', '/api/app/encargos', {
    body: {
      cliente_nombre: 'Sra. Prueba',
      descripcion: 'Torta de vainilla',
      fecha_entrega: hoy,
      valor: 80000,
      abono: 20000,
      medio_abono: 'efectivo',
      costo_estimado: 30000,
    },
  });
  assert.equal(r.status, 201, r.texto);
  const encargoId = r.json.encargo.id;
  assert.equal(r.json.encargo.saldo, 60000);
  assert.ok(r.json.encargo.venta_abono_id);
  despues = await utilidad();
  assert.equal(despues.total, antesEncargo.total, 'el abono de un encargo no es utilidad atribuible');
  r = await maria('PATCH', `/api/app/encargos/${encargoId}/estado`, { estado: 'entregado', medio_pago: 'nequi' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.encargo.estado, 'entregado');
  assert.ok(r.json.encargo.venta_saldo_id);
  const trasEncargo = await utilidad();
  assert.ok(Math.abs(trasEncargo.componentes.encargos - antesEncargo.componentes.encargos - 50000) < 0.02, 'rubro encargos = 80.000 − 30.000');
  assert.ok(Math.abs(trasEncargo.total - antesEncargo.total - 50000) < 0.02);

  // 3) Campaña de sobrantes: unidades vendidas × (precio promocional unidad − costo unitario).
  const costoActualPandebono = (await utilidad()).componentes ? (await maria('GET', `/api/app/productos/${ctx.pandebono.id}`)).json.producto.costo_unitario : 0;
  r = await maria('GET', '/api/app/clientes');
  const aceptan = r.json.clientes.filter((c: any) => c.acepta_promociones && !c.fecha_baja).slice(0, 2);
  r = await maria('POST', '/api/app/campanas', {
    body: {
      producto_id: ctx.pandebono.id,
      unidades_ofrecidas: 10,
      cupos: 2,
      cantidad_por_paquete: 5,
      precio_paquete: 5000,
      texto: 'Hola {nombre}, tenemos sobrantes de pandebono para hoy.',
      cliente_ids: aceptan.map((c: any) => c.id),
    },
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.campana.precio_promocional_unidad, 1000);
  const campanaId = r.json.campana.id;
  ctx.campanaId = campanaId;
  ctx.aceptan = aceptan;
  despues = await utilidad();
  assert.equal(despues.total, trasEncargo.total, 'una campaña sin unidades vendidas no suma');
  r = await maria('PATCH', `/api/app/campanas/${campanaId}`, { body: { unidades_vendidas: 6 } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.campana.unidades_vendidas, 6);
  const esperadoSobrante = redondear(6 * (1000 - costoActualPandebono));
  assert.ok(Math.abs(r.json.utilidad_sobrante - esperadoSobrante) < 0.02);
  const trasSobrante = await utilidad();
  assert.ok(Math.abs(trasSobrante.componentes.sobrantes - trasEncargo.componentes.sobrantes - esperadoSobrante) < 0.02, 'rubro sobrantes');
  r = await maria('PATCH', `/api/app/campanas/${campanaId}`, { body: { unidades_vendidas: 11 } });
  assert.equal(r.status, 400, 'no puede vender más unidades de las ofrecidas');

  // 4) Margen corregido: (margen nuevo − margen anterior) × unidades vendidas después del cambio.
  r = await maria('GET', `/api/app/productos/${ctx.pastel.id}`);
  const pastel = r.json.producto;
  const precioNuevo = pastel.precio_venta + 150;
  r = await maria('PATCH', `/api/app/productos/${pastel.id}`, {
    body: { precio_venta: precioNuevo, motivo_cambio_precio: 'correccion_margen' },
  });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.cambio_precio.motivo, 'correccion_margen');
  const trasCambio = await utilidad();
  assert.equal(trasCambio.total, trasSobrante.total, 'el cambio de precio solo no suma hasta que haya ventas');
  assert.equal(trasCambio.detalle.cambios_precio_margen, base.detalle.cambios_precio_margen + 1, 'queda registrado un cambio de margen más');
  // Venta de mostrador posterior: 2 unidades.
  r = await maria('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', items: [{ producto_id: pastel.id, cantidad: 2 }] },
  });
  assert.equal(r.status, 201);
  const trasVenta = await utilidad();
  assert.ok(Math.abs(trasVenta.componentes.margen_corregido - trasCambio.componentes.margen_corregido - 300) < 0.02, 'margen corregido = 150 × 2');
  assert.ok(Math.abs(trasVenta.total - trasCambio.total - 300) < 0.02);
  // Una venta anterior al cambio no cuenta: se vende 1 unidad más (total 3).
  r = await maria('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', items: [{ producto_id: pastel.id, cantidad: 1 }] },
  });
  const trasVenta2 = await utilidad();
  assert.ok(Math.abs(trasVenta2.componentes.margen_corregido - trasCambio.componentes.margen_corregido - 450) < 0.02, '3 unidades × 150');
  // Un cambio de precio con otro motivo no se atribuye.
  r = await maria('PATCH', `/api/app/productos/${pastel.id}`, {
    body: { precio_venta: precioNuevo + 200, motivo_cambio_precio: 'otro' },
  });
  assert.equal(r.status, 200);
  r = await maria('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', items: [{ producto_id: pastel.id, cantidad: 1 }] },
  });
  const trasOtroMotivo = await utilidad();
  assert.equal(trasOtroMotivo.componentes.margen_corregido, trasVenta2.componentes.margen_corregido, 'motivo distinto no se atribuye');

  // 5) B2B: entrega del día con precio acordado y costo actual.
  r = await maria('POST', '/api/app/b2b/planes', {
    body: {
      cliente_nombre: 'Cafetería Prueba',
      tipo: 'cafe',
      dias_semana: [diaSemana],
      hora_entrega: '07:30',
      items: [{ producto_id: ctx.pandebono.id, cantidad: 10, precio_unitario: 1500 }],
    },
  });
  assert.equal(r.status, 201, r.texto);
  const planId = r.json.plan.id;
  assert.equal(r.json.plan.total_por_entrega, 15000);
  r = await maria('GET', '/api/app/b2b/entregas');
  assert.equal(r.status, 200);
  const entregaHoy = r.json.entregas.find((e: any) => e.pedido_b2b_id === planId && e.fecha === hoy);
  assert.ok(entregaHoy, 'se programó la entrega de hoy');
  assert.equal(entregaHoy.estado, 'programada');
  // No se puede entregar una entrega futura.
  const futura = r.json.entregas.find((e: any) => e.estado === 'programada' && e.fecha > hoy);
  if (futura) {
    const rf = await maria('PATCH', `/api/app/b2b/entregas/${futura.id}`, { body: { estado: 'entregada' } });
    assert.equal(rf.status, 400, 'no se entrega antes del día programado');
  }
  // El ayudante también puede marcar entregas del día.
  r = await ayudante('PATCH', `/api/app/b2b/entregas/${entregaHoy.id}`, { body: { estado: 'entregada', medio_pago: 'efectivo' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.entrega.estado, 'entregada');
  assert.equal(r.json.entrega.pago_estado, 'pagada');
  assert.ok(r.json.entrega.venta_id);
  const esperadoB2b = redondear(10 * (1500 - costoActualPandebono));
  const trasB2b = await utilidad();
  assert.ok(Math.abs(trasB2b.componentes.b2b - trasOtroMotivo.componentes.b2b - esperadoB2b) < 0.02, 'rubro b2b');
  assert.ok(Math.abs(trasB2b.total - trasOtroMotivo.total - esperadoB2b) < 0.02, 'total con b2b');
  // Ya entregada: no se vuelve a entregar ni a cambiar de estado, pero sí el pago.
  r = await maria('PATCH', `/api/app/b2b/entregas/${entregaHoy.id}`, { body: { estado: 'entregada' } });
  assert.equal(r.status, 409);
  r = await maria('PATCH', `/api/app/b2b/entregas/${entregaHoy.id}`, { body: { estado: 'omitida' } });
  assert.equal(r.status, 409);
  r = await maria('PATCH', `/api/app/b2b/entregas/${entregaHoy.id}`, { body: { pago_estado: 'pendiente' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.entrega.pago_estado, 'pendiente');
  // Plan con entrega realizada: no se puede borrar, solo desactivar.
  r = await maria('DELETE', `/api/app/b2b/planes/${planId}`);
  assert.equal(r.status, 409);
  r = await maria('PATCH', `/api/app/b2b/planes/${planId}`, { body: { activo: false } });
  assert.equal(r.status, 200);
  assert.equal(r.json.plan.activo, false);
  // Un plan sin entregas realizadas sí se puede borrar.
  r = await maria('POST', '/api/app/b2b/planes', {
    body: {
      cliente_nombre: 'Cliente Borrable',
      tipo: 'otro',
      dias_semana: [diaSemana === 1 ? 2 : 1],
      hora_entrega: '08:00',
      items: [{ producto_id: ctx.pandebono.id, cantidad: 2 }],
    },
  });
  assert.equal(r.status, 201);
  r = await maria('DELETE', `/api/app/b2b/planes/${r.json.plan.id}`);
  assert.equal(r.status, 200);
  ctx.utilidadActual = trasB2b;
});

test('promociones: solo clientes con consentimiento vigente, baja y reactivación manual', async () => {
  // Cliente que se dio de baja no puede entrar a una campaña nueva.
  let r = await maria('GET', '/api/app/clientes');
  const deBaja = r.json.clientes.find((c: any) => !c.acepta_promociones);
  assert.ok(deBaja, 'la semilla trae clientes dados de baja');
  r = await maria('POST', '/api/app/campanas', {
    body: {
      producto_id: ctx.pandebono.id,
      unidades_ofrecidas: 5,
      cupos: 1,
      cantidad_por_paquete: 5,
      precio_paquete: 5000,
      texto: 'Campaña con un cliente dado de baja.',
      cliente_ids: [deBaja.id],
    },
  });
  assert.equal(r.status, 400, 'un cliente dado de baja no recibe campañas');
  // Un cliente de otra panadería tampoco.
  r = await carlos('POST', '/api/app/campanas', {
    body: {
      producto_id: ctx.productoTrigal.id,
      unidades_ofrecidas: 5,
      cupos: 1,
      cantidad_por_paquete: 5,
      precio_paquete: 5000,
      texto: 'Campaña de El Trigal.',
      cliente_ids: [ctx.aceptan[0].id],
    },
  });
  assert.equal(r.status, 400, 'no se puede usar un cliente de otra panadería');
  r = await maria('POST', '/api/app/campanas', {
    body: {
      producto_id: ctx.pandebono.id,
      unidades_ofrecidas: 4,
      cupos: 0,
      cantidad_por_paquete: 2,
      precio_paquete: 3000,
      texto: 'Hola, hoy salió pandebono recién hecho.',
      cliente_ids: [ctx.aceptan[1].id],
    },
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.campana.cupos, 0);

  // Dueño y ayudante pueden dar de baja y reactivar.
  r = await maria('PATCH', `/api/app/clientes/${ctx.aceptan[0].id}/baja`, {});
  assert.equal(r.status, 200);
  assert.equal(r.json.cliente.acepta_promociones, false);
  r = await maria('POST', '/api/app/campanas', {
    body: {
      producto_id: ctx.pandebono.id,
      unidades_ofrecidas: 5,
      cupos: 1,
      cantidad_por_paquete: 5,
      precio_paquete: 5000,
      texto: 'Campaña con cliente recién dado de baja.',
      cliente_ids: [ctx.aceptan[0].id],
    },
  });
  assert.equal(r.status, 400);
  r = await maria('PATCH', `/api/app/clientes/${ctx.aceptan[0].id}/reactivar`, {});
  assert.equal(r.status, 200);
  assert.equal(r.json.cliente.acepta_promociones, true);

  // El enlace de baja del mensaje funciona sin sesión y es idempotente.
  r = await maria('GET', `/api/app/campanas/${ctx.campanaId}`);
  const dest = r.json.destinatarios.find((d: any) => d.cliente_id === ctx.aceptan[0].id && !d.ya_enviado);
  assert.ok(dest, 'el destinatario dado de baja aparece en la campaña');
  ctx.destBaja = dest;
  const publico = await pedir('GET', `/api/public/baja/${dest.token_baja}`);
  assert.equal(publico.status, 200);
  assert.equal(publico.json.panaderia, 'Panadería La Espiga');
  r = await pedir('POST', `/api/public/baja/${dest.token_baja}`, {});
  assert.equal(r.status, 200);
  r = await pedir('POST', `/api/public/baja/${dest.token_baja}`, {});
  assert.equal(r.status, 200);
  const baja = await pedir('GET', `/api/public/baja/${dest.token_baja}`);
  assert.equal(baja.json.ya_dado_de_baja, true);
  r = await maria('GET', '/api/app/clientes');
  const bajaCliente = r.json.clientes.find((c: any) => c.id === dest.cliente_id);
  assert.equal(bajaCliente.acepta_promociones, false);
  const tokenInvalido = await pedir('GET', '/api/public/baja/token-que-no-existe');
  assert.equal(tokenInvalido.status, 404);

  // Marcar "ya envié" es manual y por destinatario; el que pidió baja ya no se marca.
  r = await maria('GET', `/api/app/campanas/${ctx.campanaId}`);
  const otro = r.json.destinatarios.find((d: any) => d.id !== ctx.destBaja.id);
  assert.ok(otro);
  r = await maria('PATCH', `/api/app/campanas/${ctx.campanaId}/destinatarios/${otro.id}`, { body: { ya_enviado: true } });
  assert.equal(r.status, 200);
  assert.equal(r.json.destinatario.ya_enviado, true);
  r = await maria('GET', `/api/app/campanas/${ctx.campanaId}`);
  assert.equal(r.json.total_destinatarios, 2);
  assert.equal(r.json.enviados, 1, 'solo se marca como enviado lo que realmente se envió');
  const trasBaja = r.json.destinatarios.find((d: any) => d.id === ctx.destBaja.id);
  assert.equal(trasBaja.ya_enviado, false, 'quien pidió baja no figura como enviado');
  // Un destinatario de otra panadería no existe para este dueño.
  r = await carlos('PATCH', `/api/app/campanas/${ctx.campanaId}/destinatarios/${otro.id}`, { body: { ya_enviado: false } });
  assert.equal(r.status, 404);
});

test('cobro mensual: infraestructura repartida, mantenimiento cada 4 meses y tope del 20 %', async () => {
  // Empujamos la utilidad atribuible por encima de $1.000.000 con una entrega B2B grande.
  let r = await maria('POST', '/api/app/b2b/planes', {
    body: {
      cliente_nombre: 'Cliente Grande',
      tipo: 'oficina',
      dias_semana: [diaSemana],
      hora_entrega: '06:00',
      items: [{ producto_id: ctx.pandebono.id, cantidad: 500, precio_unitario: 5000 }],
    },
  });
  assert.equal(r.status, 201, r.texto);
  const planGrande = r.json.plan.id;
  r = await maria('GET', '/api/app/b2b/entregas');
  const entregaGrande = r.json.entregas.find((e: any) => e.pedido_b2b_id === planGrande && e.fecha === hoy);
  assert.ok(entregaGrande);
  r = await maria('PATCH', `/api/app/b2b/entregas/${entregaGrande.id}`, { body: { estado: 'entregada', medio_pago: 'transferencia' } });
  assert.equal(r.status, 200, r.texto);
  const utilidad = await maria('GET', `/api/app/utilidad?periodo=${periodo}`);
  assert.ok(utilidad.json.total > 1000000, `utilidad total ${utilidad.json.total}`);
  assert.equal(utilidad.json.cargo_variable, 200000, 'la utilidad alta paga el tope de $200.000');

  // El dueño no puede registrar infraestructura ni generar cobros.
  r = await maria('PUT', '/api/superadmin/cobro/infraestructura', { body: { periodo, monto_cop: 1 } });
  assert.equal(r.status, 403);

  // Superadmin registra el costo real del mes: $100.000 COP repartidos entre 2 activas.
  r = await admin('PUT', '/api/superadmin/cobro/infraestructura', {
    body: { periodo, monto_cop: 100000, monto_usd: 25, tasa_cambio: 4000, notas: 'Factura de prueba' },
  });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.infraestructura.monto_cop, 100000);
  assert.equal(r.json.cuentas_activas, 2);
  assert.equal(r.json.reparto_infraestructura_cop, 50000);

  r = await admin('POST', '/api/superadmin/cobro/generar', { body: { periodo } });
  assert.equal(r.status, 200, r.texto);
  const espiga = r.json.cobros.find((c: any) => c.cuenta_id === 'c_01H');
  const trigal = r.json.cobros.find((c: any) => c.cuenta_id === 'c_02H');
  assert.ok(espiga && trigal);
  // La Espiga se creó hace 4 meses: paga mantenimiento este mes. El Trigal tiene 2 meses: no.
  assert.equal(espiga.mantenimiento_aplica, true);
  assert.equal(espiga.mantenimiento_cop, 250000);
  assert.equal(trigal.mantenimiento_aplica, false);
  assert.equal(trigal.mantenimiento_cop, 0);
  assert.equal(espiga.infraestructura_cop, 50000);
  assert.equal(espiga.cargo_variable_cop, 200000);
  assert.equal(espiga.total_cop, 50000 + 250000 + 200000);
  assert.equal(espiga.estado_pago, 'debe');
  assert.equal(trigal.total_cop, 50000 + trigal.cargo_variable_cop);
  assert.equal(r.json.totales.facturado, Math.round((espiga.total_cop + trigal.total_cop) * 100) / 100);

  // La dueña ve su cobro generado.
  r = await maria('GET', `/api/app/cobro?periodo=${periodo}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.generado, true);
  assert.equal(r.json.cobro.total_cop, espiga.total_cop);
  assert.equal(r.json.cobro.mantenimiento_cop, 250000);
  assert.equal(r.json.cobro.estado_pago, 'debe');

  // Superadmin marca pagado el cobro del Trigal; queda fecha de pago y se refleja en totales.
  r = await admin('PATCH', `/api/superadmin/cobro/c_02H/${periodo}`, { body: { estado_pago: 'pagado', notas: 'Transferencia Bancolombia' } });
  assert.equal(r.status, 200, r.texto);
  const trigalPagado = r.json.cobros.find((c: any) => c.cuenta_id === 'c_02H');
  assert.equal(trigalPagado.estado_pago, 'pagado');
  assert.equal(trigalPagado.fecha_pago, hoy);
  assert.equal(trigalPagado.notas, 'Transferencia Bancolombia');
  assert.equal(r.json.totales.por_cobrar, Math.round(espiga.total_cop * 100) / 100);
  assert.equal(r.json.totales.recaudado, Math.round(trigalPagado.total_cop * 100) / 100);

  // Recalcular cobros conserva el estado manual de pago.
  r = await admin('POST', '/api/superadmin/cobro/generar', { body: { periodo } });
  assert.equal(r.status, 200);
  assert.equal(r.json.cobros.find((c: any) => c.cuenta_id === 'c_02H').estado_pago, 'pagado');

  // Sin infraestructura registrada no se pueden generar los cobros de un periodo nuevo.
  r = await admin('POST', '/api/superadmin/cobro/generar', { body: { periodo: '2030-01' } });
  assert.equal(r.status, 400);

  // Un periodo futuro sin cobro generado muestra una estimación para la dueña.
  r = await maria('GET', '/api/app/cobro?periodo=2030-01');
  assert.equal(r.status, 200);
  assert.equal(r.json.generado, false);
  assert.equal(r.json.cobro.estado_pago, null);
  assert.equal(r.json.estimado.infraestructura_registrada, false);
  ctx.cobroEspiga = espiga;
});

test('superadmin: crear, pausar, reactivar y eliminar cuentas; los eliminados no vuelven', async () => {
  // Solo el dueño de la cuenta nueva puede entrar con la contraseña temporal.
  const email = `nuevo.${Date.now()}@prueba.co`;
  let r = await admin('POST', '/api/superadmin/cuentas', {
    body: { nombre: 'Panadería El Buen Pan', ciudad: 'Cali', propietario_nombre: 'Pedro Pérez', propietario_email: email },
  });
  assert.equal(r.status, 201, r.texto);
  const cuentaId = r.json.cuenta.id;
  const password = r.json.password_temporal;
  assert.match(cuentaId, /^c_/);
  assert.ok(password.length >= 10);
  assert.equal(r.json.cuenta.estado, 'activa');

  // Correo repetido → 409.
  r = await admin('POST', '/api/superadmin/cuentas', {
    body: { nombre: 'Otra', propietario_nombre: 'Alguien', propietario_email: email },
  });
  assert.equal(r.status, 409);

  // La cuenta nueva arranca con su configuración por defecto y sin datos de otras panaderías.
  const cookiePedro = await login(email, password);
  const pedro = conCookie(cookiePedro);
  r = await pedro('GET', '/api/app/productos');
  assert.equal(r.status, 200);
  assert.equal(r.json.productos.length, 0);
  r = await pedro('GET', '/api/app/config');
  assert.equal(r.json.config.mantenimiento_cop, 250000);
  assert.equal(r.json.config.porcentaje_cargo_variable, 20);
  assert.equal(r.json.config.tope_cargo_variable_cop, 200000);
  r = await pedro('GET', `/api/app/utilidad?periodo=${periodo}`);
  assert.equal(r.json.total, 0);
  assert.equal(r.json.cargo_variable, 0);

  // Pausar: no pueden ingresar, el enlace público no existe y no se genera cobro nuevo.
  r = await admin('PATCH', `/api/superadmin/cuentas/${cuentaId}/estado`, { body: { estado: 'pausada' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.cuenta.estado, 'pausada');
  r = await pedro('GET', '/api/app/inicio');
  assert.equal(r.status, 403);
  const loginPausado = await pedir('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(loginPausado.status, 403);
  r = await pedir('GET', `/api/public/cuentas/${cuentaId}`);
  assert.equal(r.status, 404);

  // Reactivar: vuelve a funcionar.
  r = await admin('PATCH', `/api/superadmin/cuentas/${cuentaId}/estado`, { body: { estado: 'activa' } });
  assert.equal(r.status, 200);
  r = await pedro('GET', '/api/app/inicio');
  assert.equal(r.status, 200);
  assert.equal(r.json.cuenta_nombre, 'Panadería El Buen Pan');

  // Restablecer contraseña temporal: invalida la sesión abierta y la contraseña anterior.
  r = await admin('POST', `/api/superadmin/cuentas/${cuentaId}/password-temporal`, {
    body: { password_temporal: 'NuevaClave2026!' },
  });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.password_temporal, 'NuevaClave2026!');
  assert.equal(r.json.propietario_email, email);
  r = await pedro('GET', '/api/app/inicio');
  assert.equal(r.status, 401);
  r = await pedir('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(r.status, 401);
  const pedroNuevo = conCookie(await login(email, 'NuevaClave2026!'));
  r = await pedroNuevo('GET', '/api/app/inicio');
  assert.equal(r.status, 200);
  // Contraseña demasiado corta → 400; cuenta inexistente → 404.
  r = await admin('POST', `/api/superadmin/cuentas/${cuentaId}/password-temporal`, {
    body: { password_temporal: 'corta' },
  });
  assert.equal(r.status, 400);
  r = await admin('POST', '/api/superadmin/cuentas/c_no_existe/password-temporal', { body: {} });
  assert.equal(r.status, 404);

  // Eliminar es definitivo.
  r = await admin('PATCH', `/api/superadmin/cuentas/${cuentaId}/estado`, { body: { estado: 'eliminada' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.cuenta.estado, 'eliminada');
  assert.ok(r.json.cuenta.eliminada_en);
  r = await admin('PATCH', `/api/superadmin/cuentas/${cuentaId}/estado`, { body: { estado: 'activa' } });
  assert.equal(r.status, 409);
  r = await pedroNuevo('GET', '/api/app/inicio');
  assert.ok(r.status === 401 || r.status === 403);
  // Una cuenta eliminada no puede recuperar su contraseña.
  r = await admin('POST', `/api/superadmin/cuentas/${cuentaId}/password-temporal`, { body: {} });
  assert.equal(r.status, 409);
  const loginEliminado = await pedir('POST', '/api/auth/login', { body: { email, password } });
  assert.ok(loginEliminado.status === 401 || loginEliminado.status === 403);
  r = await pedir('GET', `/api/public/cuentas/${cuentaId}`);
  assert.equal(r.status, 404);

  // Estado inválido → 400.
  r = await admin('PATCH', `/api/superadmin/cuentas/${cuentaId}/estado`, { body: { estado: 'borrada' } });
  assert.equal(r.status, 400);
});

test('equipo: el dueño crea ayudantes, los desactiva y su sesión deja de servir', async () => {
  let r = await maria('GET', '/api/app/equipo');
  assert.equal(r.status, 200);
  assert.equal(r.json.usuarios.length, 2);
  const email = `ayudante.prueba.${Date.now()}@laespiga.co`;
  r = await maria('POST', '/api/app/equipo', { body: { nombre: 'Luis Ayudante', email, rol: 'dueno' } });
  assert.equal(r.status, 400, 'no se puede crear otro dueño');
  r = await maria('POST', '/api/app/equipo', { body: { nombre: 'Luis Ayudante', email } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.usuario.rol, 'ayudante');
  const pass = r.json.password_temporal;
  const id = r.json.usuario.id;
  const cookieLuis = await login(email, pass);
  const luis = conCookie(cookieLuis);
  r = await luis('GET', '/api/app/productos');
  assert.equal(r.json.solo_venta, true);

  r = await maria('POST', '/api/app/equipo', { body: { nombre: 'Luis Repetido', email } });
  assert.equal(r.status, 409);

  // El dueño no puede desactivarse a sí mismo ni tocar a otro dueño.
  const equipo = (await maria('GET', '/api/app/equipo')).json.usuarios;
  const duena = equipo.find((u: any) => u.rol === 'dueno');
  r = await maria('PATCH', `/api/app/equipo/${duena.id}`, { body: { activo: false } });
  assert.equal(r.status, 400);
  const otroDueno = (await maria('GET', '/api/app/equipo')).json.usuarios.find((u: any) => u.rol === 'dueno');
  r = await maria('PATCH', `/api/app/equipo/${otroDueno.id}`, { body: { activo: true } });
  assert.equal(r.status, 400);

  // Desactivar al ayudante: su sesión abierta deja de funcionar y no puede volver a entrar.
  r = await maria('PATCH', `/api/app/equipo/${id}`, { body: { activo: false } });
  assert.equal(r.status, 200);
  assert.equal(r.json.usuario.activo, false);
  r = await luis('GET', '/api/app/inicio');
  assert.equal(r.status, 401);
  r = await pedir('POST', '/api/auth/login', { body: { email, password: pass } });
  assert.ok(r.status === 401 || r.status === 403);
  // El dueño de otra panadería no puede desactivar ayudantes ajenos.
  r = await carlos('PATCH', `/api/app/equipo/${id}`, { body: { activo: true } });
  assert.equal(r.status, 404);
  // Reactivar.
  r = await maria('PATCH', `/api/app/equipo/${id}`, { body: { activo: true } });
  assert.equal(r.status, 200);
  const cookieLuis2 = await login(email, pass);
  r = await pedir('GET', '/api/app/inicio', { cookie: cookieLuis2 });
  assert.equal(r.status, 200);
});

test('caja: resumen semanal, meta, gastos, fiados y corte CSV', async () => {
  let r = await maria('GET', '/api/app/caja/resumen');
  assert.equal(r.status, 200);
  assert.equal(r.json.semana_inicio, lunesDe(hoy));
  assert.ok(r.json.ventas_total > 0 && r.json.gastos_total > 0);
  assert.equal(r.json.disponible, Math.round((r.json.ventas_total - r.json.gastos_total) * 100) / 100);
  assert.equal(r.json.ventas_por_dia.length, 7);
  assert.equal(r.json.ventas_por_medio.length, 4);
  assert.equal(r.json.gastos_por_categoria.length, 5);

  // Gasto que supera lo disponible → alerta de semana en rojo.
  const gastosPrevios = r.json.gastos_total;
  const gastoGrande = Math.ceil(r.json.ventas_total + 50000);
  r = await maria('POST', '/api/app/caja/gastos', {
    body: { categoria: 'arriendo', descripcion: 'Arriendo de prueba', monto: gastoGrande, medio_pago: 'transferencia' },
  });
  assert.equal(r.status, 201, r.texto);
  assert.ok(r.json.alerta && /supera lo disponible|rojo/.test(r.json.alerta), `alerta: ${r.json.alerta}`);
  assert.equal(r.json.semana.en_rojo, true);
  // Lo que falta para cubrir la semana = gastos anteriores + este gasto de $50.000 por encima de lo vendido.
  assert.ok(Math.abs(r.json.semana.faltante - (gastosPrevios + 50000)) < 1, `faltante ${r.json.semana.faltante}`);
  r = await maria('POST', '/api/app/caja/gastos', { body: { categoria: 'inventada', descripcion: 'X', monto: 1000 } });
  assert.equal(r.status, 400);
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', fecha: '2999-01-01', monto: 1000 } });
  assert.equal(r.status, 400, 'no se registran ventas con fecha futura');

  // Venta por monto libre (sin productos).
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 12345, descripcion: 'Venta rápida' } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.venta.total, 12345);
  assert.equal(r.json.venta.origen, 'caja');

  // Meta semanal: se guarda por semana y solo la ve el dueño.
  r = await maria('GET', '/api/app/meta');
  const metaBase = r.json.meta?.monto ?? 0;
  r = await maria('PUT', '/api/app/meta', { body: { monto: metaBase + 25000, tipo: 'ventas' } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.meta.tipo, 'ventas');
  assert.equal(r.json.meta.monto, metaBase + 25000);
  assert.equal(r.json.actual, r.json.actuales.ventas_total);
  r = await maria('PUT', '/api/app/meta', { body: { monto: 0 } });
  assert.equal(r.status, 400);
  r = await maria('PUT', '/api/app/meta', { body: { monto: 50000, tipo: 'utilidad' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.actual, r.json.actuales.disponible);

  // Fiado + abono parcial + abono final.
  r = await maria('POST', '/api/app/caja/fiados', { body: { cliente_nombre: 'Vecino Fiado', whatsapp: '3112223344', monto: 30000 } });
  assert.equal(r.status, 201, r.texto);
  const fiado = r.json.fiado;
  assert.equal(fiado.saldo, 30000);
  assert.equal(fiado.whatsapp, '573112223344');
  r = await maria('POST', `/api/app/fiados/${fiado.id}/abonos`, { body: { monto: 50000, medio_pago: 'efectivo' } });
  assert.equal(r.status, 400, 'no se abona más que el saldo');
  r = await maria('POST', `/api/app/fiados/${fiado.id}/abonos`, { body: { monto: 12000, medio_pago: 'nequi' } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.fiado.saldo, 18000);
  assert.equal(r.json.fiado.estado, 'pendiente');
  assert.equal(r.json.fiado.abonos.length, 1);
  r = await maria('POST', `/api/app/fiados/${fiado.id}/abonos`, { body: { monto: 18000, medio_pago: 'efectivo' } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.fiado.saldo, 0);
  assert.equal(r.json.fiado.estado, 'pagado');
  r = await maria('POST', `/api/app/fiados/${fiado.id}/abonos`, { body: { monto: 1, medio_pago: 'efectivo' } });
  assert.equal(r.status, 409, 'un fiado pagado no recibe más abonos');
  r = await maria('POST', `/api/app/fiados/${fiado.id}/aumentos`, { body: { monto: 2000 } });
  assert.equal(r.status, 409, 'un fiado pagado no se aumenta');

  r = await maria('POST', '/api/app/caja/fiados', { body: { cliente_nombre: 'Vecino que fía de nuevo', monto: 1000 } });
  assert.equal(r.status, 201, r.texto);
  const fiadoExtra = r.json.fiado;
  r = await maria('POST', `/api/app/fiados/${fiadoExtra.id}/aumentos`, { body: { monto: 2000, nota: 'Pan del día siguiente' } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.fiado.monto, 3000);
  assert.equal(r.json.fiado.saldo, 3000);
  assert.equal(r.json.fiado.estado, 'pendiente');

  // Corte CSV: incluye el resumen y el detalle del rango pedido.
  r = await maria('GET', `/api/app/caja/corte.csv?desde=${hoy}&hasta=${hoy}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /text\/csv/);
  assert.ok(r.texto.includes('Corte de caja;Panadería La Espiga'));
  assert.ok(r.texto.includes(`Periodo;${hoy} a ${hoy}`));
  assert.ok(r.texto.includes('Venta rápida'));
  assert.ok(r.texto.includes('Arriendo de prueba'));
  assert.ok(r.texto.includes('Vecino Fiado'));
  // Neutraliza fórmulas de hoja de cálculo.
  r = await maria('POST', '/api/app/caja/gastos', { body: { categoria: 'otros', descripcion: '=HYPERLINK("x")', monto: 100, medio_pago: 'efectivo' } });
  assert.equal(r.status, 201);
  r = await maria('GET', `/api/app/caja/corte.csv?desde=${hoy}&hasta=${hoy}`);
  assert.ok(r.texto.includes(`'=HYPERLINK`), 'el texto que empieza con = se neutraliza');
  r = await maria('GET', '/api/app/caja/corte?desde=2026-12-10&hasta=2026-12-01');
  assert.equal(r.status, 400);
  r = await maria('GET', `/api/app/caja/corte.csv?desde=${hoy}&hasta=${hoy}`);
  assert.equal(r.status, 200);

  r = await maria('GET', `/api/app/caja/corte.xls?desde=${hoy}&hasta=${hoy}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /excel/);
  assert.ok(r.texto.includes('CORTE DE CAJA'));
  assert.ok(r.texto.includes('Panadería La Espiga'));
  assert.ok(r.texto.includes('De dónde salió el dinero') || r.texto.includes('DE DÓNDE SALIÓ EL DINERO'));
  assert.ok(r.texto.includes('Arriendo de prueba'));
  assert.ok(r.texto.includes('Vecino Fiado'));
  assert.ok(r.texto.includes("'=HYPERLINK"), 'el texto que empieza con = no queda como fórmula');
  r = await maria('GET', '/api/app/caja/corte.xls?desde=2026-12-10&hasta=2026-12-01');
  assert.equal(r.status, 400);
});

test('caja ronda 2: catálogo de venta, validaciones estrictas y estadísticas por día/semana/mes', async () => {
  const ayer = sumarDias(hoy, -1);
  const manana = sumarDias(hoy, 1);

  // Catálogo de venta: todos los productos activos de la panadería, con los campos mínimos.
  let r = await maria('GET', '/api/app/caja/productos-venta');
  assert.equal(r.status, 200, r.texto);
  assert.ok(r.json.productos.length >= 8, 'se listan todos los productos activos del catálogo');
  assert.ok(
    r.json.productos.every(
      (p: any) =>
        p.id &&
        p.nombre &&
        p.categoria &&
        typeof p.precio_venta === 'number' &&
        Object.keys(p).sort().join(',') === 'categoria,id,nombre,precio_venta',
    ),
  );
  r = await ayudante('GET', '/api/app/caja/productos-venta');
  assert.equal(r.status, 200, 'el ayudante también puede consultar el catálogo para vender');
  const idsEspiga = new Set(r.json.productos.map((p: any) => p.id));
  r = await carlos('GET', '/api/app/caja/productos-venta');
  assert.equal(r.status, 200);
  assert.ok(r.json.productos.length > 0);
  assert.ok(r.json.productos.every((p: any) => !idsEspiga.has(p.id)), 'el catálogo está aislado por cuenta');

  // Fechas de venta: solo hoy (ni pasadas ni futuras ni inválidas).
  for (const fecha of [ayer, '10/10/2026', '2026-02-30', '2999-01-01', '3000-01-01']) {
    r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', fecha, monto: 5000 } });
    assert.equal(r.status, 400, `venta con fecha ${fecha} debe rechazarse (${r.status})`);
  }

  // Montos, textos y cantidades: límites reales, sin recortar en silencio.
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 0 } });
  assert.equal(r.status, 400);
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 1000000000 } });
  assert.equal(r.status, 400);
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 'abc' } });
  assert.equal(r.status, 400);
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 5000, descripcion: 'abc' } });
  assert.equal(r.status, 400, 'descripción demasiado corta');
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 5000, descripcion: 'x'.repeat(101) } });
  assert.equal(r.status, 400, 'descripción demasiado larga');
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 5000, nota: 'ok' } });
  assert.equal(r.status, 400, 'nota demasiado corta');
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 5000, nota: 'n'.repeat(201) } });
  assert.equal(r.status, 400, 'nota demasiado larga');
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', items: [{ producto_id: ctx.pandebono.id, cantidad: 0 }] } });
  assert.equal(r.status, 400);
  r = await maria('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', items: Array.from({ length: 61 }, () => ({ producto_id: ctx.pandebono.id, cantidad: 1 })) },
  });
  assert.equal(r.status, 400, 'máximo 60 productos por venta');
  r = await maria('POST', '/api/app/caja/fiados', { body: { cliente_nombre: 'Nota corta', monto: 5000, nota: 'ok' } });
  assert.equal(r.status, 400, 'nota de fiado demasiado corta');

  // Venta válida con todos los campos completos.
  r = await maria('POST', '/api/app/caja/ventas', {
    body: { medio_pago: 'efectivo', monto: 5000, fecha: hoy, descripcion: 'Docena de panes', nota: 'Cliente del barrio' },
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.venta.total, 5000);

  // Estadísticas: solo el dueño; el ayudante no entra.
  r = await ayudante('GET', `/api/app/estadisticas?vista=dia&fecha=${hoy}`);
  assert.equal(r.status, 403, 'el ayudante no ve estadísticas');

  const est = (vista: string, fecha: string) => maria('GET', `/api/app/estadisticas?vista=${vista}&fecha=${fecha}`);
  const sumaDia = (d: any) => d.ventas_por_dia.reduce((s: number, x: any) => s + x.ventas, 0);
  const sumaGastosDia = (d: any) => d.ventas_por_dia.reduce((s: number, x: any) => s + x.gastos, 0);

  // Semana por defecto (lunes a domingo).
  r = await maria('GET', '/api/app/estadisticas');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.vista, 'semana');
  assert.equal(r.json.hoy, hoy);
  assert.equal(r.json.desde, lunesDe(hoy));
  assert.equal(r.json.hasta, sumarDias(lunesDe(hoy), 6));
  assert.equal(r.json.ventas_por_dia.length, 7);
  assert.equal(r.json.ventas_por_medio.length, 4);
  assert.equal(r.json.gastos_por_categoria.length, 5);
  assert.ok(Math.abs(r.json.utilidad - (r.json.ingresos - r.json.gastos)) < 0.01);
  assert.equal(r.json.en_rojo, r.json.utilidad < 0);
  assert.ok(Math.abs(sumaDia(r.json) - r.json.ingresos) < 0.01, 'la suma por día coincide con los ingresos');
  assert.ok(Math.abs(sumaGastosDia(r.json) - r.json.gastos) < 0.01, 'la suma de gastos por día coincide');
  assert.ok(Math.abs(r.json.ventas_por_medio.reduce((s: number, m: any) => s + m.total, 0) - r.json.ingresos) < 0.01);
  assert.ok(Math.abs(r.json.gastos_por_categoria.reduce((s: number, g: any) => s + g.total, 0) - r.json.gastos) < 0.01);

  // Día específico: una venta y un gasto de hoy mueven solo el día de hoy.
  const baseDia = await est('dia', hoy);
  assert.equal(baseDia.status, 200, baseDia.texto);
  assert.equal(baseDia.json.desde, hoy);
  assert.equal(baseDia.json.hasta, hoy);
  assert.equal(baseDia.json.ventas_por_dia.length, 1);
  assert.equal(baseDia.json.ventas_por_dia[0].fecha, hoy);
  assert.ok(baseDia.json.ingresos >= 5000);

  const ayerAntes = await est('dia', ayer);
  assert.equal(ayerAntes.status, 200, ayerAntes.texto);
  assert.equal(ayerAntes.json.desde, ayer);
  assert.equal(ayerAntes.json.hasta, ayer);
  assert.equal(ayerAntes.json.ventas_por_dia.length, 1);
  assert.equal(ayerAntes.json.ventas_por_dia[0].fecha, ayer);
  assert.equal(ayerAntes.json.ventas_por_dia[0].ventas, ayerAntes.json.ingresos);
  assert.equal(ayerAntes.json.ventas_por_dia[0].gastos, ayerAntes.json.gastos);

  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'nequi', monto: 7000 } });
  assert.equal(r.status, 201, r.texto);
  r = await maria('POST', '/api/app/caja/gastos', {
    body: { categoria: 'insumos', descripcion: 'Levadura de prueba', monto: 2000, medio_pago: 'efectivo' },
  });
  assert.equal(r.status, 201, r.texto);

  const despuesDia = await est('dia', hoy);
  assert.equal(despuesDia.status, 200);
  assert.ok(Math.abs(despuesDia.json.ingresos - baseDia.json.ingresos - 7000) < 0.01);
  assert.ok(Math.abs(despuesDia.json.gastos - baseDia.json.gastos - 2000) < 0.01);
  assert.ok(Math.abs(despuesDia.json.utilidad - baseDia.json.utilidad - 5000) < 0.01);
  assert.ok(despuesDia.json.ventas_por_medio.some((m: any) => m.medio === 'nequi' && m.total > 0));
  const ayerDespues = await est('dia', ayer);
  assert.equal(ayerDespues.json.ingresos, ayerAntes.json.ingresos, 'otro día no cambia');
  assert.equal(ayerDespues.json.gastos, ayerAntes.json.gastos);

  // Aislamiento: lo que vende La Espiga no aparece en El Trigal.
  const carlosDia = await carlos('GET', `/api/app/estadisticas?vista=dia&fecha=${hoy}`);
  assert.equal(carlosDia.status, 200, carlosDia.texto);
  assert.equal(carlosDia.json.desde, hoy);
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', monto: 1000 } });
  assert.equal(r.status, 201, r.texto);
  const carlosDespues = await carlos('GET', `/api/app/estadisticas?vista=dia&fecha=${hoy}`);
  assert.equal(carlosDespues.json.ingresos, carlosDia.json.ingresos);
  assert.equal(carlosDespues.json.gastos, carlosDia.json.gastos);

  // Semana y mes calendario: rangos completos y sumas consistentes.
  const semana = await est('semana', hoy);
  assert.equal(semana.status, 200);
  assert.equal(semana.json.desde, lunesDe(hoy));
  assert.equal(semana.json.hasta, sumarDias(lunesDe(hoy), 6));
  assert.equal(semana.json.ventas_por_dia.length, 7);
  assert.ok(semana.json.ingresos >= despuesDia.json.ingresos, 'la semana incluye lo vendido hoy');

  const mes = await est('mes', hoy);
  assert.equal(mes.status, 200);
  assert.equal(mes.json.vista, 'mes');
  assert.equal(mes.json.periodo, periodo);
  assert.equal(mes.json.desde, `${periodo}-01`);
  const [anio, mesNum] = periodo.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(anio, mesNum, 0)).getUTCDate();
  assert.equal(mes.json.hasta, `${periodo}-${String(ultimoDia).padStart(2, '0')}`);
  assert.equal(mes.json.ventas_por_dia.length, ultimoDia);
  assert.ok(Math.abs(sumaDia(mes.json) - mes.json.ingresos) < 0.01);
  assert.ok(Math.abs(sumaGastosDia(mes.json) - mes.json.gastos) < 0.01);
  assert.ok(mes.json.ingresos >= despuesDia.json.ingresos, 'el mes incluye lo vendido hoy');

  // Validaciones del endpoint.
  r = await maria('GET', '/api/app/estadisticas?vista=anual');
  assert.equal(r.status, 400);
  r = await maria('GET', `/api/app/estadisticas?vista=dia&fecha=${manana}`);
  assert.equal(r.status, 400, 'no hay estadísticas de fechas futuras');
  r = await maria('GET', '/api/app/estadisticas?vista=dia&fecha=2999-01-01');
  assert.equal(r.status, 400);
  r = await maria('GET', '/api/app/estadisticas?vista=dia&fecha=2019-12-31');
  assert.equal(r.status, 400);
  r = await maria('GET', '/api/app/estadisticas?vista=dia&fecha=10-10-2026');
  assert.equal(r.status, 400);
});

test('configuración, recetas y bitácora de auditoría', async () => {
  // Cambiar la unidad de un insumo en uso está prohibido; el precio sí se puede cambiar y recalcula.
  let r = await maria('GET', '/api/app/insumos');
  const queso = r.json.insumos.find((i: any) => i.nombre === 'Queso costeño');
  assert.ok(queso && queso.usados_en >= 1);
  r = await maria('PATCH', `/api/app/insumos/${queso.id}`, { body: { unidad_base: 'unidad' } });
  assert.equal(r.status, 400);
  const precioAnterior = queso.precio_presentacion;
  r = await maria('PATCH', `/api/app/insumos/${queso.id}`, { body: { precio_presentacion: precioAnterior + 2000 } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.insumo.precio_presentacion, precioAnterior + 2000);
  assert.ok(r.json.productos_recalculados >= 1);
  // El producto que usa el queso subió de costo: su margen baja.
  r = await maria('GET', `/api/app/margen`);
  assert.equal(r.status, 200);
  assert.equal(r.json.resumen.total, 9);
  assert.ok(r.json.productos[0].estado_margen === 'bajo' || r.json.productos[0].estado_margen === 'perdida');
  const primero = r.json.productos[0];
  const pesos = { perdida: 0, bajo: 1, sin_receta: 2, ok: 3 } as Record<string, number>;
  for (let i = 1; i < r.json.productos.length; i++) {
    const a = r.json.productos[i - 1];
    const b = r.json.productos[i];
    assert.ok(pesos[a.estado_margen] <= pesos[b.estado_margen], 'primero los que necesitan atención');
  }
  assert.ok(primero);

  // Insumo nuevo + producto con receta + rendimiento.
  r = await maria('POST', '/api/app/insumos', { body: { nombre: 'Harina de prueba', unidad_base: 'g', precio_presentacion: 6000 } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.insumo.precio_base, 6);
  const insumoId = r.json.insumo.id;
  r = await maria('POST', '/api/app/productos', {
    body: {
      nombre: 'Pan de prueba',
      categoria: 'panaderia',
      precio_venta: 2500,
      rendimiento: 10,
      costo_gas_estimado: 1000,
      receta: [{ insumo_id: insumoId, cantidad: 250 }],
    },
  });
  assert.equal(r.status, 201, r.texto);
  // costo = (250 g × $6/g + $1.000 gas) / 10 unidades = $250
  assert.equal(r.json.producto.costo_unitario, 250);
  assert.equal(r.json.producto.margen_pesos, 2250);
  assert.equal(r.json.producto.margen_porcentaje, 90);
  assert.equal(r.json.producto.estado_margen, 'ok');
  const productoNuevo = r.json.producto.id;
  // Receta con insumo de otra panadería → 400.
  const insumosTrigal = (await carlos('GET', '/api/app/insumos')).json.insumos;
  r = await maria('POST', '/api/app/productos', {
    body: { nombre: 'Producto malo', precio_venta: 1000, receta: [{ insumo_id: insumosTrigal[0].id, cantidad: 1 }] },
  });
  assert.equal(r.status, 400);
  // No se puede borrar un insumo en uso.
  r = await maria('DELETE', `/api/app/insumos/${insumoId}`);
  assert.equal(r.status, 409);
  // Producto desactivado no se vende.
  r = await maria('PATCH', `/api/app/productos/${productoNuevo}`, { body: { activo: false } });
  assert.equal(r.status, 200);
  r = await maria('POST', '/api/app/caja/ventas', { body: { medio_pago: 'efectivo', items: [{ producto_id: productoNuevo, cantidad: 1 }] } });
  assert.equal(r.status, 400);

  // Configuración: límites validados y persistidos.
  r = await maria('PATCH', '/api/app/config', { body: { limite_campanas_dia: 2, margen_minimo_porcentaje: 35 } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.config.limite_campanas_dia, 2);
  assert.equal(r.json.config.margen_minimo_porcentaje, 35);
  r = await maria('PATCH', '/api/app/config', { body: { limite_campanas_dia: 99 } });
  assert.equal(r.status, 400);
  r = await maria('PATCH', '/api/app/config', { body: { margen_minimo_porcentaje: 95 } });
  assert.equal(r.status, 400);

  // Auditoría: solo registros de la propia panadería y con filtros.
  r = await maria('GET', '/api/app/auditoria?limite=10');
  assert.equal(r.status, 200);
  assert.ok(r.json.registros.length > 0 && r.json.registros.length <= 10);
  assert.ok(r.json.registros.every((reg: any) => reg.categoria && reg.descripcion));
  const totalEspiga = r.json.total;
  r = await carlos('GET', '/api/app/auditoria?limite=100');
  assert.ok(r.json.total < totalEspiga, 'El Trigal no ve la bitácora de La Espiga');
  assert.ok(r.json.registros.every((reg: any) => !reg.descripcion.includes('La Espiga') || reg.categoria === 'cuenta'));
  r = await maria('GET', '/api/app/auditoria?categoria=precios&limite=5');
  assert.ok(r.json.registros.every((reg: any) => reg.categoria === 'precios'));
  r = await maria('GET', '/api/app/auditoria?categoria=inventada');
  assert.equal(r.status, 400);
  r = await maria('GET', `/api/app/auditoria?desde=${hoy}&hasta=${hoy}&limite=300`);
  assert.equal(r.status, 200);
  assert.ok(r.json.total >= 1);

  // Inicio: el dueño ve alertas de margen y utilidad; el ayudante no.
  r = await maria('GET', '/api/app/inicio');
  assert.equal(r.status, 200);
  assert.ok(r.json.solo_dueno);
  assert.ok(Array.isArray(r.json.solo_dueno.alertas_margen));
  assert.ok(r.json.pedidos_en_cola && r.json.encargos_proximos && Array.isArray(r.json.b2b_hoy));
  // La semilla ubica su campaña demo ayer, salvo el día 1 del mes (queda hoy).
  const campanasEsperadasHoy = hoy.endsWith('-01') ? 3 : 2;
  assert.equal(r.json.solo_dueno.campanas_hoy, campanasEsperadasHoy, `campañas de hoy (${hoy})`);
  r = await maria('GET', '/api/health');
  assert.deepEqual(r.json, { ok: true, modo_auth: 'local' });
  r = await maria('GET', '/api/no-existe');
  assert.equal(r.status, 404);
  assert.ok(r.json.error);

  // Cerrar sesión invalida la cookie.
  const salir = await pedir('POST', '/api/auth/logout', { cookie: cookieMaria });
  assert.equal(salir.status, 200);
  r = await maria('GET', '/api/app/inicio');
  assert.equal(r.status, 401);
});
