import type { Consultable } from '../db/tipos';
import type { ContextoAuditor, ContextoUsuario, ContextoSuperadmin } from '../lib/contexto';

export function auditorDesdeUsuario(ctx: ContextoUsuario): ContextoAuditor {
  return { usuarioId: ctx.usuarioId, cuentaId: ctx.cuentaId, nombre: ctx.nombre, rol: ctx.rol };
}

export function auditorDesdeSuperadmin(ctx: ContextoSuperadmin, cuentaId: string | null): ContextoAuditor {
  return { usuarioId: ctx.usuarioId, cuentaId, nombre: ctx.nombre, rol: 'superadmin' };
}

export function auditorPublico(cuentaId: string): ContextoAuditor {
  return { usuarioId: null, cuentaId, nombre: 'Formulario público', rol: 'cliente' };
}

export interface EntradaAuditoria {
  categoria: string;
  accion: string;
  entidad?: string | null;
  entidadId?: string | null;
  descripcion: string;
  datos?: Record<string, unknown> | null;
}

/** Escribe la bitácora usando la misma conexión/transacción de la operación. */
export async function auditar(q: Consultable, actor: ContextoAuditor, entrada: EntradaAuditoria): Promise<void> {
  await q.query(
    `INSERT INTO auditoria (cuenta_id, usuario_id, usuario_nombre, usuario_rol, categoria, accion, entidad, entidad_id, descripcion, datos)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      actor.cuentaId,
      actor.usuarioId,
      actor.nombre,
      actor.rol,
      entrada.categoria,
      entrada.accion,
      entrada.entidad ?? null,
      entrada.entidadId ?? null,
      entrada.descripcion,
      entrada.datos ? JSON.stringify(entrada.datos) : null,
    ],
  );
}
