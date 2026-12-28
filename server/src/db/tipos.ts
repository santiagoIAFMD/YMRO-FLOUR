export type Registro = Record<string, any>;

export interface Consultable {
  query<T = Registro>(texto: string, params?: unknown[]): Promise<T[]>;
}

export interface BaseDatos extends Consultable {
  tx<T>(fn: (q: Consultable) => Promise<T>): Promise<T>;
  cerrar(): Promise<void>;
}

/** Convierte timestamptz (Date o string) a ISO; deja null si no hay valor. */
export function iso(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString();
  return new Date(String(valor)).toISOString();
}

export function textoFecha(valor: unknown): string {
  if (valor instanceof Date) {
    // Las fechas DATE se manejan como cadenas; si llega un Date, se usa UTC.
    return valor.toISOString().slice(0, 10);
  }
  return String(valor).slice(0, 10);
}
