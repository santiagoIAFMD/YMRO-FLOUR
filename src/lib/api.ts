import { fetchAuthSession } from 'aws-amplify/auth';
import salidasAmplify from '../../amplify_outputs.json';

/** 'local' usa la cookie de sesión del servidor; 'cognito' envía el token de Cognito como Bearer. */
export const AUTH_MODE: 'local' | 'cognito' =
  (import.meta.env.VITE_AUTH_MODE ?? 'local') === 'cognito' ? 'cognito' : 'local';

/**
 * En local la API vive en el mismo origen (/api). En AWS puede estar en una Function URL aparte:
 * se toma VITE_API_URL o, si no está, `custom.api_url` de amplify_outputs.json.
 */
function baseApi(): string {
  const configurada = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  const deAmplify = (salidasAmplify as { custom?: { api_url?: string } })?.custom?.api_url ?? '';
  return (configurada || deAmplify).replace(/\/+$/, '');
}

export class ApiError extends Error {
  status: number;
  codigo: string | null;
  constructor(status: number, message: string, codigo: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.codigo = codigo;
  }
}

async function cabecerasAuth(): Promise<Record<string, string>> {
  if (AUTH_MODE !== 'cognito') return {};
  try {
    const sesion = await fetchAuthSession();
    const token = sesion.tokens?.idToken?.toString();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export function qs(parametros: Record<string, string | number | boolean | undefined | null>): string {
  const partes = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== undefined && valor !== null && valor !== '') partes.set(clave, String(valor));
  }
  const texto = partes.toString();
  return texto ? `?${texto}` : '';
}

interface OpcionesPeticion {
  method?: string;
  body?: unknown;
}

export async function pedirApi<T>(ruta: string, opciones: OpcionesPeticion = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(await cabecerasAuth()) };
  const method = opciones.method ?? 'GET';
  let body: string | undefined;
  if (opciones.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opciones.body);
  }
  let res: Response;
  try {
    res = await fetch(`${baseApi()}/api${ruta}`, {
      method,
      headers,
      body,
      credentials: AUTH_MODE === 'cognito' ? 'omit' : 'include',
    });
  } catch {
    throw new ApiError(0, 'No pudimos conectarnos con el servidor. Revisa tu conexión e inténtalo de nuevo.', 'SIN_CONEXION');
  }
  const texto = await res.text();
  let datos: any = null;
  if (texto) {
    try {
      datos = JSON.parse(texto);
    } catch {
      datos = null;
    }
  }
  if (!res.ok) {
    const mensaje = datos?.error || 'No se pudo completar la solicitud. Inténtalo de nuevo.';
    if (res.status === 401 && !ruta.startsWith('/auth/login') && !ruta.startsWith('/public')) {
      window.dispatchEvent(new Event('ymro:sin-sesion'));
    }
    throw new ApiError(res.status, mensaje, datos?.codigo ?? null);
  }
  return datos as T;
}

export const api = {
  get: <T>(ruta: string) => pedirApi<T>(ruta),
  post: <T>(ruta: string, body: unknown = {}) => pedirApi<T>(ruta, { method: 'POST', body }),
  put: <T>(ruta: string, body: unknown = {}) => pedirApi<T>(ruta, { method: 'PUT', body }),
  patch: <T>(ruta: string, body: unknown = {}) => pedirApi<T>(ruta, { method: 'PATCH', body }),
  del: <T>(ruta: string) => pedirApi<T>(ruta, { method: 'DELETE' }),
};

/** Descarga un archivo (por ejemplo el corte CSV) respetando la sesión actual. */
export async function descargarArchivo(ruta: string, nombre: string): Promise<void> {
  const headers: Record<string, string> = { ...(await cabecerasAuth()) };
  const res = await fetch(`${baseApi()}/api${ruta}`, {
    headers,
    credentials: AUTH_MODE === 'cognito' ? 'omit' : 'include',
  });
  if (!res.ok) {
    let mensaje = 'No se pudo descargar el archivo.';
    try {
      const datos = await res.json();
      if (datos?.error) mensaje = datos.error;
    } catch {
      /* sin cuerpo JSON */
    }
    throw new ApiError(res.status, mensaje);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** URL base de la app para enlaces públicos (QR, baja de promociones). */
export function urlBasePublica(): string {
  const configurada = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined) ?? '';
  return (configurada || window.location.origin).replace(/\/+$/, '');
}

export function urlPublicaPanaderia(cuentaId: string): string {
  return `${urlBasePublica()}/r/${cuentaId}`;
}

export function urlBaja(tokenBaja: string): string {
  return `${urlBasePublica()}/baja/${tokenBaja}`;
}

export function mensajeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Ocurrió un error inesperado.';
}
