/**
 * Fotos genéricas reutilizables para el catálogo público.
 *
 * No hay una foto por panadería ni por registro: varias panaderías venden el mismo
 * producto base (pandebono, gaseosa personal, etc.) y comparten la misma imagen
 * alojada en /public/fotos. La clave se deduce del nombre del producto y, si no
 * hay coincidencia, se usa una foto por categoría.
 */
const FOTOS_POR_NOMBRE: Array<{ patron: RegExp; archivo: string }> = [
  { patron: /gaseosa|bebida|jugo|agua|cola|refresco/, archivo: 'gaseosa-personal' },
  { patron: /pandebono/, archivo: 'pandebono' },
  { patron: /almojbana|almojabana/, archivo: 'almojabana' },
  { patron: /bunuelo/, archivo: 'bunuelo' },
  { patron: /pastel.*pollo|pastel/, archivo: 'pastel-de-pollo' },
  { patron: /milhoja/, archivo: 'milhoja' },
  { patron: /roscon/, archivo: 'roscon' },
  { patron: /mogolla/, archivo: 'mogolla' },
  { patron: /pan\b|pan\s|panecillo|baguette|bolillo/, archivo: 'pan-alinado' },
];

const FOTO_POR_CATEGORIA: Record<string, string> = {
  panaderia: 'pan-alinado',
  reposteria: 'milhoja',
  bebida: 'gaseosa-personal',
  otro: 'vitrina',
};

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** URL pública de la foto genérica que corresponde a un producto. */
export function fotoProducto(nombre: string, categoria: string): string {
  const clave = normalizar(nombre);
  const porNombre = FOTOS_POR_NOMBRE.find((f) => f.patron.test(clave));
  const archivo = porNombre?.archivo ?? FOTO_POR_CATEGORIA[categoria] ?? 'pan-alinado';
  return `/fotos/${archivo}.jpg`;
}
