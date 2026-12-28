import { Router } from 'express';
import type { BaseDatos, Consultable } from '../../db/tipos';
import { contextoUsuario, requiereDueno, requiereSesion } from '../../lib/auth';
import {
  badRequest,
  booleano,
  conflict,
  notFound,
  numeroRequerido,
  redondear,
  textoRequerido,
  unoDe,
} from '../../lib/errores';
import { auditar, auditorDesdeUsuario } from '../../services/auditoria';
import { param } from '../../lib/http';
import {
  UNIDADES_BASE,
  listarProductos,
  obtenerConfig,
  obtenerProducto,
  type UnidadBase,
} from '../../services/costos';

const CATEGORIAS_PRODUCTO = ['panaderia', 'reposteria', 'bebida', 'otro'] as const;

function precioPresentacion(unidad: string, precioBase: number): number {
  return redondear(unidad === 'unidad' ? precioBase : precioBase * 1000, 2);
}

function mapearInsumo(fila: Record<string, any>) {
  const precioBase = Number(fila.precio_base);
  return {
    id: fila.id,
    nombre: fila.nombre,
    unidad_base: fila.unidad_base as UnidadBase,
    precio_base: redondear(precioBase, 4),
    precio_presentacion: precioPresentacion(fila.unidad_base, precioBase),
    usados_en: fila.usados_en === undefined ? 0 : Number(fila.usados_en),
    creado_en: fila.creado_en instanceof Date ? fila.creado_en.toISOString() : fila.creado_en,
    actualizado_en: fila.actualizado_en instanceof Date ? fila.actualizado_en.toISOString() : fila.actualizado_en,
  };
}

interface RecetaEntrada {
  insumo_id: string;
  cantidad: number;
}

async function validarReceta(q: Consultable, cuentaId: string, receta: unknown): Promise<RecetaEntrada[]> {
  if (!Array.isArray(receta)) throw badRequest('La receta debe ser una lista de insumos.');
  const vistos = new Set<string>();
  const resultado: RecetaEntrada[] = [];
  for (const item of receta) {
    const insumoId = typeof item?.insumo_id === 'string' ? item.insumo_id : '';
    if (!insumoId) throw badRequest('Hay un insumo de la receta que no es válido.');
    if (vistos.has(insumoId)) throw badRequest('Un insumo aparece repetido en la receta.');
    vistos.add(insumoId);
    const cantidad = numeroRequerido(item?.cantidad, 'La cantidad de un insumo', { min: 0.001, max: 1000000 });
    const [existe] = await q.query('SELECT 1 FROM insumos WHERE cuenta_id = $1 AND id = $2', [cuentaId, insumoId]);
    if (!existe) throw badRequest('Uno de los insumos de la receta no pertenece a tu panadería.');
    resultado.push({ insumo_id: insumoId, cantidad: redondear(cantidad, 3) });
  }
  return resultado;
}

export function rutasProductos(db: BaseDatos): Router {
  const router = Router();

  // ===================== INSUMOS (solo dueño) =====================
  router.get('/insumos', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const filas = await db.query(
      `SELECT i.*, COUNT(DISTINCT ri.producto_id)::int AS usados_en
       FROM insumos i
       LEFT JOIN receta_items ri ON ri.cuenta_id = i.cuenta_id AND ri.insumo_id = i.id
       WHERE i.cuenta_id = $1
       GROUP BY i.id
       ORDER BY i.nombre ASC`,
      [ctx.cuentaId],
    );
    res.json({ insumos: filas.map(mapearInsumo) });
  });

  router.post('/insumos', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const nombre = textoRequerido(body.nombre, 'el nombre del insumo', 2, 80);
    const unidad = unoDe(body.unidad_base, UNIDADES_BASE, 'La unidad de medida') as UnidadBase;
    const precioPres = numeroRequerido(body.precio_presentacion, 'El precio', { min: 0.01, max: 100000000 });
    const precioBase = redondear(unidad === 'unidad' ? precioPres : precioPres / 1000, 4);
    try {
      const insumo = await db.tx(async (tx) => {
        const [fila] = await tx.query(
          `INSERT INTO insumos (cuenta_id, nombre, unidad_base, precio_base) VALUES ($1,$2,$3,$4) RETURNING *`,
          [ctx.cuentaId, nombre, unidad, precioBase],
        );
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'precios',
          accion: 'insumo.creado',
          entidad: 'insumo',
          entidadId: fila.id,
          descripcion: `Creó el insumo ${nombre} (${unidad}) con precio de $${Math.round(precioPres).toLocaleString('es-CO')}.`,
        });
        return mapearInsumo(fila);
      });
      res.status(201).json({ insumo });
    } catch (error: any) {
      if (error?.code === '23505') throw conflict('Ya tienes un insumo con ese nombre.');
      throw error;
    }
  });

  router.patch('/insumos/:id', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const id = param(req, 'id');
    const body = req.body ?? {};
    try {
      const resultado = await db.tx(async (tx) => {
        const [actual] = await tx.query('SELECT * FROM insumos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, id]);
        if (!actual) throw notFound('No encontramos ese insumo en tu panadería.');
        const [{ usados }] = await tx.query<{ usados: number }>(
          'SELECT COUNT(DISTINCT producto_id)::int AS usados FROM receta_items WHERE cuenta_id = $1 AND insumo_id = $2',
          [ctx.cuentaId, id],
        );
        const nombre = body.nombre !== undefined ? textoRequerido(body.nombre, 'el nombre del insumo', 2, 80) : actual.nombre;
        const unidad = body.unidad_base !== undefined ? unoDe(body.unidad_base, UNIDADES_BASE, 'La unidad de medida') : actual.unidad_base;
        if (unidad !== actual.unidad_base && Number(usados) > 0) {
          throw badRequest('No puedes cambiar la unidad de medida de un insumo que ya está en recetas. Crea un insumo nuevo si lo necesitas.');
        }
        const precioPres = body.precio_presentacion !== undefined
          ? numeroRequerido(body.precio_presentacion, 'El precio', { min: 0.01, max: 100000000 })
          : precioPresentacion(actual.unidad_base, Number(actual.precio_base));
        const precioBase = redondear(unidad === 'unidad' ? precioPres : precioPres / 1000, 4);
        const [fila] = await tx.query(
          `UPDATE insumos SET nombre = $3, unidad_base = $4, precio_base = $5, actualizado_en = now()
           WHERE cuenta_id = $1 AND id = $2 RETURNING *`,
          [ctx.cuentaId, id, nombre, unidad, precioBase],
        );
        const cambioPrecio = Math.abs(Number(actual.precio_base) - precioBase) > 0.00001;
        let descripcion = `Actualizó el insumo ${nombre}.`;
        if (cambioPrecio) {
          descripcion = `Cambió el precio de ${nombre} de $${precioPresentacion(actual.unidad_base, Number(actual.precio_base)).toLocaleString('es-CO')} a $${precioPresentacion(unidad, precioBase).toLocaleString('es-CO')}. Se recalcularon ${usados} producto(s).`;
        }
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'precios',
          accion: cambioPrecio ? 'insumo.precio_cambiado' : 'insumo.actualizado',
          entidad: 'insumo',
          entidadId: id,
          descripcion,
          datos: {
            precio_anterior: Number(actual.precio_base),
            precio_nuevo: precioBase,
            productos_recalculados: Number(usados),
          },
        });
        return { insumo: mapearInsumo({ ...fila, usados_en: usados }), productos_recalculados: Number(usados) };
      });
      res.json(resultado);
    } catch (error: any) {
      if (error?.code === '23505') throw conflict('Ya tienes un insumo con ese nombre.');
      throw error;
    }
  });

  router.delete('/insumos/:id', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    await db.tx(async (tx) => {
      const [actual] = await tx.query('SELECT * FROM insumos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      if (!actual) throw notFound('No encontramos ese insumo en tu panadería.');
      const [{ usados }] = await tx.query<{ usados: number }>(
        'SELECT COUNT(*)::int AS usados FROM receta_items WHERE cuenta_id = $1 AND insumo_id = $2',
        [ctx.cuentaId, param(req, 'id')],
      );
      if (Number(usados) > 0) throw conflict('No puedes borrar un insumo que está en una receta. Quítalo primero de los productos.');
      await tx.query('DELETE FROM insumos WHERE cuenta_id = $1 AND id = $2', [ctx.cuentaId, param(req, 'id')]);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'precios',
        accion: 'insumo.eliminado',
        entidad: 'insumo',
        entidadId: param(req, 'id'),
        descripcion: `Eliminó el insumo ${actual.nombre}.`,
      });
    });
    res.json({ ok: true });
  });

  // ===================== PRODUCTOS =====================
  router.get('/productos', requiereSesion, async (req, res) => {
    const ctx = contextoUsuario(req);
    const soloActivos = req.query.activos === '1' || req.query.activos === 'true';
    const config = await obtenerConfig(db, ctx.cuentaId);
    if (ctx.rol === 'ayudante') {
      // El ayudante solo ve lo necesario para vender: sin costos, márgenes ni recetas.
      const filas = await db.query(
        `SELECT id, nombre, categoria, precio_venta, activo FROM productos
         WHERE cuenta_id = $1 AND activo = true ORDER BY categoria, nombre`,
        [ctx.cuentaId],
      );
      return res.json({
        productos: filas.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          categoria: p.categoria,
          precio_venta: Number(p.precio_venta),
          activo: true,
        })),
        margen_minimo_porcentaje: config.margen_minimo_porcentaje,
        solo_venta: true,
      });
    }
    const productos = await listarProductos(db, ctx.cuentaId, {
      soloActivos,
      margenMinimo: config.margen_minimo_porcentaje,
    });
    res.json({ productos, margen_minimo_porcentaje: config.margen_minimo_porcentaje, solo_venta: false });
  });

  router.get('/productos/:id', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const config = await obtenerConfig(db, ctx.cuentaId);
    const producto = await obtenerProducto(db, ctx.cuentaId, param(req, 'id'), config.margen_minimo_porcentaje);
    res.json({ producto, margen_minimo_porcentaje: config.margen_minimo_porcentaje });
  });

  router.post('/productos', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const body = req.body ?? {};
    const config = await obtenerConfig(db, ctx.cuentaId);
    const nombre = textoRequerido(body.nombre, 'el nombre del producto', 2, 80);
    const categoria = unoDe(body.categoria ?? 'panaderia', CATEGORIAS_PRODUCTO, 'La categoría');
    const precio = redondear(numeroRequerido(body.precio_venta, 'El precio de venta', { min: 1, max: 100000000 }), 2);
    const rendimiento = numeroRequerido(body.rendimiento ?? 1, 'El rendimiento', { min: 1, max: 100000, entero: true });
    const gas = redondear(numeroRequerido(body.costo_gas_estimado ?? 0, 'El gasto de gas', { min: 0, max: 100000000 }), 2);
    const activo = body.activo === undefined ? true : booleano(body.activo, 'El estado del producto');

    const productoId = await db.tx(async (tx) => {
      const receta = await validarReceta(tx, ctx.cuentaId, body.receta ?? []);
      const [prod] = await tx.query(
        `INSERT INTO productos (cuenta_id, nombre, categoria, precio_venta, rendimiento, costo_gas_estimado, activo)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [ctx.cuentaId, nombre, categoria, precio, rendimiento, gas, activo],
      );
      for (const item of receta) {
        await tx.query(
          'INSERT INTO receta_items (cuenta_id, producto_id, insumo_id, cantidad) VALUES ($1,$2,$3,$4)',
          [ctx.cuentaId, prod.id, item.insumo_id, item.cantidad],
        );
      }
      const detalle = await obtenerProducto(tx, ctx.cuentaId, prod.id, config.margen_minimo_porcentaje);
      await auditar(tx, auditorDesdeUsuario(ctx), {
        categoria: 'precios',
        accion: 'producto.creado',
        entidad: 'producto',
        entidadId: prod.id,
        descripcion: `Creó el producto ${nombre} con precio de venta $${precio.toLocaleString('es-CO')} y costo unitario $${Math.round(detalle.costo_unitario).toLocaleString('es-CO')}.`,
        datos: { precio_venta: precio, costo_unitario: detalle.costo_unitario, margen_porcentaje: detalle.margen_porcentaje },
      });
      return prod.id as string;
    });
    const producto = await obtenerProducto(db, ctx.cuentaId, productoId, config.margen_minimo_porcentaje);
    res.status(201).json({ producto, margen_minimo_porcentaje: config.margen_minimo_porcentaje });
  });

  router.patch('/productos/:id', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const id = param(req, 'id');
    const body = req.body ?? {};
    const config = await obtenerConfig(db, ctx.cuentaId);

    const resultado = await db.tx(async (tx) => {
      const anterior = await obtenerProducto(tx, ctx.cuentaId, id, config.margen_minimo_porcentaje);

      const nombre = body.nombre !== undefined ? textoRequerido(body.nombre, 'el nombre del producto', 2, 80) : anterior.nombre;
      const categoria = body.categoria !== undefined ? unoDe(body.categoria, CATEGORIAS_PRODUCTO, 'La categoría') : anterior.categoria;
      const precio = body.precio_venta !== undefined
        ? redondear(numeroRequerido(body.precio_venta, 'El precio de venta', { min: 1, max: 100000000 }), 2)
        : anterior.precio_venta;
      const rendimiento = body.rendimiento !== undefined
        ? numeroRequerido(body.rendimiento, 'El rendimiento', { min: 1, max: 100000, entero: true })
        : anterior.rendimiento;
      const gas = body.costo_gas_estimado !== undefined
        ? redondear(numeroRequerido(body.costo_gas_estimado, 'El gasto de gas', { min: 0, max: 100000000 }), 2)
        : anterior.costo_gas_estimado;
      const activo = body.activo !== undefined ? booleano(body.activo, 'El estado del producto') : anterior.activo;

      const recetaNueva = body.receta !== undefined ? await validarReceta(tx, ctx.cuentaId, body.receta) : null;

      await tx.query(
        `UPDATE productos SET nombre = $3, categoria = $4, precio_venta = $5, rendimiento = $6,
                              costo_gas_estimado = $7, activo = $8, actualizado_en = now()
         WHERE cuenta_id = $1 AND id = $2`,
        [ctx.cuentaId, id, nombre, categoria, precio, rendimiento, gas, activo],
      );
      if (recetaNueva !== null) {
        await tx.query('DELETE FROM receta_items WHERE cuenta_id = $1 AND producto_id = $2', [ctx.cuentaId, id]);
        for (const item of recetaNueva) {
          await tx.query(
            'INSERT INTO receta_items (cuenta_id, producto_id, insumo_id, cantidad) VALUES ($1,$2,$3,$4)',
            [ctx.cuentaId, id, item.insumo_id, item.cantidad],
          );
        }
      }

      const actualizado = await obtenerProducto(tx, ctx.cuentaId, id, config.margen_minimo_porcentaje);
      const cambioPrecio = Math.abs(precio - anterior.precio_venta) > 0.004;
      let cambioRegistrado: { motivo: 'correccion_margen' | 'otro' } | null = null;

      if (cambioPrecio) {
        const motivoBruto = body.motivo_cambio_precio;
        const motivo = motivoBruto === 'correccion_margen' ? 'correccion_margen' : 'otro';
        // El efecto del cambio de precio se mide contra el costo vigente: así el delta es solo el del precio.
        const margenAnterior = anterior.precio_venta - actualizado.costo_unitario;
        const margenNuevo = actualizado.precio_venta - actualizado.costo_unitario;
        await tx.query(
          `INSERT INTO cambios_precio (cuenta_id, producto_id, precio_anterior, precio_nuevo, costo_momento, margen_anterior, margen_nuevo, motivo, usuario_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [ctx.cuentaId, id, anterior.precio_venta, actualizado.precio_venta, actualizado.costo_unitario, margenAnterior, margenNuevo, motivo, ctx.usuarioId],
        );
        cambioRegistrado = { motivo };
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'precios',
          accion: 'producto.precio_cambiado',
          entidad: 'producto',
          entidadId: id,
          descripcion: `Cambió el precio de ${nombre} de $${Math.round(anterior.precio_venta).toLocaleString('es-CO')} a $${Math.round(actualizado.precio_venta).toLocaleString('es-CO')} (${motivo === 'correccion_margen' ? 'corrección de margen' : 'otro motivo'}).`,
          datos: {
            precio_anterior: anterior.precio_venta,
            precio_nuevo: actualizado.precio_venta,
            margen_anterior_porcentaje: anterior.margen_porcentaje,
            margen_nuevo_porcentaje: actualizado.margen_porcentaje,
            motivo,
          },
        });
      } else {
        await auditar(tx, auditorDesdeUsuario(ctx), {
          categoria: 'precios',
          accion: 'producto.actualizado',
          entidad: 'producto',
          entidadId: id,
          descripcion: `Actualizó ${nombre}${recetaNueva !== null ? ' y su receta' : ''}. Costo unitario $${Math.round(actualizado.costo_unitario).toLocaleString('es-CO')}, margen ${actualizado.margen_porcentaje} %.`,
        });
      }

      return { producto: actualizado, cambio_precio: cambioRegistrado };
    });

    res.json({ ...resultado, margen_minimo_porcentaje: config.margen_minimo_porcentaje });
  });

  return router;
}
