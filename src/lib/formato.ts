/** $ 12.345 (sin decimales, redondeado al peso). */
export function pesos(valor: number | null | undefined): string {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n)) return '$ 0';
  const negativo = n < 0;
  const redondeado = Math.round(Math.abs(n));
  return `${negativo ? '−' : ''}$ ${redondeado.toLocaleString('es-CO')}`;
}

/** $ 12.345,50 (con decimales cuando aportan). */
export function pesosExactos(valor: number | null | undefined): string {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n)) return '$ 0';
  const negativo = n < 0;
  const texto = Math.abs(n).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${negativo ? '−' : ''}$ ${texto}`;
}

export function numero(valor: number | null | undefined, decimales = 0): string {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: decimales });
}

export function porcentaje(valor: number | null | undefined, decimales = 1): string {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n)) return '0 %';
  return `${n.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: decimales })} %`;
}

export function cantidadConUnidad(cantidad: number, unidad: string): string {
  const n = Number(cantidad ?? 0);
  if (unidad === 'unidad') return `${numero(n, 2)} ${n === 1 ? 'unidad' : 'unidades'}`;
  if (unidad === 'g' && n >= 1000) return `${numero(n / 1000, 3)} kg`;
  if (unidad === 'ml' && n >= 1000) return `${numero(n / 1000, 3)} L`;
  return `${numero(n, 2)} ${unidad}`;
}

// ===================== Etiquetas en español =====================
export const MEDIOS: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'efectivo', etiqueta: 'Efectivo' },
  { valor: 'nequi', etiqueta: 'Nequi' },
  { valor: 'daviplata', etiqueta: 'Daviplata' },
  { valor: 'transferencia', etiqueta: 'Transferencia' },
];

export const CATEGORIAS_GASTO: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'insumos', etiqueta: 'Insumos' },
  { valor: 'servicios', etiqueta: 'Servicios' },
  { valor: 'arriendo', etiqueta: 'Arriendo' },
  { valor: 'sueldos', etiqueta: 'Sueldos' },
  { valor: 'otros', etiqueta: 'Otros' },
];

export const CATEGORIAS_PRODUCTO: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'panaderia', etiqueta: 'Panadería' },
  { valor: 'reposteria', etiqueta: 'Repostería' },
  { valor: 'bebida', etiqueta: 'Bebida' },
  { valor: 'otro', etiqueta: 'Otro' },
];

export const TIPOS_B2B: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'cafe', etiqueta: 'Café' },
  { valor: 'fonda', etiqueta: 'Fonda' },
  { valor: 'oficina', etiqueta: 'Oficina' },
  { valor: 'iglesia', etiqueta: 'Iglesia' },
  { valor: 'otro', etiqueta: 'Otro' },
];

export const UNIDADES_INSUMO: Array<{ valor: string; etiqueta: string; presentacion: string }> = [
  { valor: 'g', etiqueta: 'Gramos (g)', presentacion: 'precio por kilo o por 1.000 g' },
  { valor: 'ml', etiqueta: 'Mililitros (ml)', presentacion: 'precio por litro o por 1.000 ml' },
  { valor: 'unidad', etiqueta: 'Unidad', presentacion: 'precio por unidad' },
];

const MAPA_MEDIOS: Record<string, string> = Object.fromEntries(MEDIOS.map((m) => [m.valor, m.etiqueta]));
const MAPA_CATEGORIAS_GASTO: Record<string, string> = Object.fromEntries(CATEGORIAS_GASTO.map((m) => [m.valor, m.etiqueta]));
const MAPA_CATEGORIAS_PRODUCTO: Record<string, string> = Object.fromEntries(CATEGORIAS_PRODUCTO.map((m) => [m.valor, m.etiqueta]));
const MAPA_TIPOS_B2B: Record<string, string> = Object.fromEntries(TIPOS_B2B.map((m) => [m.valor, m.etiqueta]));

export function etiquetaMedio(valor: string | null | undefined): string {
  return MAPA_MEDIOS[valor ?? ''] ?? valor ?? '—';
}

export function etiquetaCategoriaGasto(valor: string | null | undefined): string {
  if (valor === 'gas') return 'Servicios';
  return MAPA_CATEGORIAS_GASTO[valor ?? ''] ?? valor ?? '—';
}

export function etiquetaCategoriaProducto(valor: string | null | undefined): string {
  return MAPA_CATEGORIAS_PRODUCTO[valor ?? ''] ?? valor ?? '—';
}

export function etiquetaTipoB2B(valor: string | null | undefined): string {
  return MAPA_TIPOS_B2B[valor ?? ''] ?? valor ?? '—';
}

export const ORIGENES_VENTA: Record<string, string> = {
  caja: 'Venta de mostrador',
  pedido: 'Pedido para recoger',
  b2b: 'Cliente fijo (B2B)',
  encargo: 'Saldo de encargo',
  encargo_abono: 'Abono de encargo',
  fiado_pago: 'Abono de fiado',
};

export function etiquetaOrigen(valor: string | null | undefined): string {
  return ORIGENES_VENTA[valor ?? ''] ?? valor ?? '—';
}

export function etiquetaEstadoPedido(estado: string): string {
  switch (estado) {
    case 'por_confirmar':
      return 'Por confirmar';
    case 'pendiente':
      return 'Pendiente';
    case 'listo':
      return 'Listo para recoger';
    case 'entregado':
      return 'Entregado';
    case 'cancelado':
      return 'Cancelado';
    case 'programada':
      return 'Programada';
    case 'omitida':
      return 'Omitida';
    case 'entregada':
      return 'Entregada';
    default:
      return estado;
  }
}

export function etiquetaEstadoMargen(estado: string): string {
  switch (estado) {
    case 'ok':
      return 'Margen saludable';
    case 'bajo':
      return 'Margen bajo';
    case 'perdida':
      return 'Se vende con pérdida';
    case 'sin_receta':
      return 'Sin receta';
    default:
      return estado;
  }
}

export function claseEstadoMargen(estado: string): string {
  switch (estado) {
    case 'ok':
      return 'badge-ok';
    case 'bajo':
      return 'badge-aviso';
    case 'perdida':
      return 'badge-alerta';
    default:
      return 'badge-neutro';
  }
}

/** "+57 300 123 4567" a partir de 573001234567. */
export function mostrarWhatsapp(numeroWhatsapp: string | null | undefined): string {
  if (!numeroWhatsapp) return '—';
  const soloDigitos = String(numeroWhatsapp).replace(/\D/g, '');
  if (soloDigitos.length === 12 && soloDigitos.startsWith('57')) {
    return `+57 ${soloDigitos.slice(2, 5)} ${soloDigitos.slice(5, 8)} ${soloDigitos.slice(8)}`;
  }
  return numeroWhatsapp;
}

/** Enlace wa.me con el mensaje codificado. */
export function enlaceWhatsapp(numeroWhatsapp: string, mensaje: string): string {
  const digitos = String(numeroWhatsapp).replace(/\D/g, '');
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensaje)}`;
}

export function iniciales(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}
