import { Router } from 'express';
import type { BaseDatos } from '../../db/tipos';
import { contextoUsuario, requiereDueno } from '../../lib/auth';
import { badRequest } from '../../lib/errores';
import { esFechaISO } from '../../lib/fechas';

const CATEGORIAS_AUDITORIA = [
  'ventas',
  'gastos',
  'fiados',
  'clientes',
  'campanas',
  'pedidos',
  'b2b',
  'encargos',
  'meta',
  'precios',
  'config',
  'equipo',
  'cuenta',
  'cobro',
] as const;

export function rutasAuditoria(db: BaseDatos): Router {
  const router = Router();

  router.get('/auditoria', requiereDueno, async (req, res) => {
    const ctx = contextoUsuario(req);
    const categoria = typeof req.query.categoria === 'string' && req.query.categoria ? req.query.categoria : '';
    if (categoria && !(CATEGORIAS_AUDITORIA as readonly string[]).includes(categoria)) {
      throw badRequest('La categoría de la bitácora no es válida.');
    }
    const desde = typeof req.query.desde === 'string' && req.query.desde ? req.query.desde : '';
    const hasta = typeof req.query.hasta === 'string' && req.query.hasta ? req.query.hasta : '';
    if (desde && !esFechaISO(desde)) throw badRequest('La fecha inicial no es válida.');
    if (hasta && !esFechaISO(hasta)) throw badRequest('La fecha final no es válida.');
    if (desde && hasta && desde > hasta) throw badRequest('La fecha inicial no puede ser posterior a la final.');
    const limiteBruto = Number(req.query.limite ?? 100);
    const limite = Number.isInteger(limiteBruto) ? Math.min(Math.max(limiteBruto, 1), 300) : 100;
    const offsetBruto = Number(req.query.offset ?? 0);
    const offset = Number.isInteger(offsetBruto) && offsetBruto > 0 ? offsetBruto : 0;

    const condiciones = ['cuenta_id = $1'];
    const params: unknown[] = [ctx.cuentaId];
    if (categoria) {
      params.push(categoria);
      condiciones.push(`categoria = $${params.length}`);
    }
    if (desde) {
      params.push(desde);
      condiciones.push(`(creado_en AT TIME ZONE 'America/Bogota')::date >= $${params.length}`);
    }
    if (hasta) {
      params.push(hasta);
      condiciones.push(`(creado_en AT TIME ZONE 'America/Bogota')::date <= $${params.length}`);
    }
    const where = condiciones.join(' AND ');
    const [{ total }] = await db.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM auditoria WHERE ${where}`, params);
    const filas = await db.query(
      `SELECT id, usuario_nombre, usuario_rol, categoria, accion, entidad, entidad_id, descripcion, datos, creado_en
       FROM auditoria WHERE ${where}
       ORDER BY creado_en DESC, id DESC
       LIMIT ${limite} OFFSET ${offset}`,
      params,
    );
    const registros = filas.map((f) => ({
      id: String(f.id),
      usuario_nombre: f.usuario_nombre,
      usuario_rol: f.usuario_rol,
      categoria: f.categoria,
      accion: f.accion,
      entidad: f.entidad ?? null,
      entidad_id: f.entidad_id ?? null,
      descripcion: f.descripcion,
      datos: f.datos ?? null,
      creado_en: f.creado_en instanceof Date ? f.creado_en.toISOString() : f.creado_en,
    }));
    res.json({ registros, total: Number(total), limite, offset, categorias: CATEGORIAS_AUDITORIA });
  });

  return router;
}
