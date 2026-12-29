import crypto from 'node:crypto';

const ALFABETO_CUENTA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32 (sin I, L, O, U)
const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomBase32(longitud: number, alfabeto = ALFABETO_CUENTA): string {
  const bytes = crypto.randomBytes(longitud);
  let out = '';
  for (let i = 0; i < longitud; i++) out += alfabeto[bytes[i] % alfabeto.length];
  return out;
}

export function generarCuentaId(): string {
  return `c_${randomBase32(6)}`;
}

export function generarCodigoPedido(): string {
  return `P-${randomBase32(4, ALFABETO_CODIGO)}`;
}

export function generarTokenBaja(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function generarPasswordTemporal(): string {
  // Todas las palabras tienen al menos 5 letras (sin tildes ni eñes para que sean
  // fáciles de dictar y digitar) y el resultado siempre tiene 10 caracteres o más,
  // con mayúscula, minúscula, número y símbolo: cumple la política de contraseñas
  // del servicio de identidad de Amplify Gen 3 (mínimo 8 caracteres).
  const palabras = ['Horno', 'MasaMadre', 'Trigo', 'Queso', 'Panela', 'Cafecito', 'Bunuelo', 'Arequipe', 'Mogolla', 'Canela', 'Guayaba'];
  const palabra = palabras[crypto.randomInt(palabras.length)];
  const numero = crypto.randomInt(1000, 10000);
  return `${palabra}${numero}!`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verificarPassword(password: string, almacenado: string): boolean {
  const partes = almacenado.split('$');
  if (partes.length !== 3 || partes[0] !== 'scrypt') return false;
  const [, salt, hashHex] = partes;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = crypto.scryptSync(password, salt, 64);
  return esperado.length === calculado.length && crypto.timingSafeEqual(esperado, calculado);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Normaliza un celular colombiano para wa.me: 57 + 10 dígitos.
 * Acepta "300 123 4567", "+57 300...", "573001234567". Lanza error si no sirve.
 */
export function normalizarWhatsapp(valor: unknown): string {
  const texto = String(valor ?? '').trim();
  const bruto = texto.replace(/[\s().\-]/g, '');
  if (!/^\+?\d+$/.test(bruto)) {
    throw new Error('Escribe un celular colombiano válido de 10 dígitos (por ejemplo, 300 123 4567).');
  }
  let digitos = bruto.replace(/\D/g, '');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (digitos.length === 10 && digitos.startsWith('3')) return `57${digitos}`;
  if (digitos.length === 12 && digitos.startsWith('573')) return digitos;
  throw new Error('Escribe un celular colombiano válido de 10 dígitos (por ejemplo, 300 123 4567).');
}

export function whatsappValido(valor: unknown): string | null {
  try {
    return normalizarWhatsapp(valor);
  } catch {
    return null;
  }
}

export function emailValido(valor: unknown): boolean {
  return typeof valor === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
}

/** PRNG determinista para datos de demostración. */
export function crearAzar(min: number, max: number): () => number {
  let estado = 0x2f6e2b1 ^ (min * 7919 + max * 104729);
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return min + (estado / 0xffffffff) * (max - min);
  };
}
