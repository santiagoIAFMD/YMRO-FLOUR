export type Rol = 'dueno' | 'ayudante' | 'superadmin';

export interface ContextoUsuario {
  usuarioId: string;
  cuentaId: string;
  cuentaNombre: string;
  rol: 'dueno' | 'ayudante';
  nombre: string;
  email: string;
}

export interface ContextoSuperadmin {
  usuarioId: string;
  rol: 'superadmin';
  nombre: string;
  email: string;
}

export interface ContextoAuditor {
  usuarioId: string | null;
  cuentaId: string | null;
  nombre: string;
  rol: string;
}
