import { Minus, Plus } from 'lucide-react';
import { diaCorto, diaSemanaISO, fechaCorta, hoyBogota } from '../lib/fechas';
import { pesos, etiquetaCategoriaProducto } from '../lib/formato';
import { cx } from './ui';

export interface ProductoVenta {
  id: string;
  nombre: string;
  categoria?: string;
  precio_venta: number;
}

/** Lista de productos con pasos +/- para armar un pedido o una venta. */
export function ListaCantidades({
  productos,
  cantidades,
  onCambiar,
  max = 999,
  agrupar = false,
}: {
  productos: ProductoVenta[];
  cantidades: Record<string, number>;
  onCambiar: (productoId: string, cantidad: number) => void;
  max?: number;
  agrupar?: boolean;
}) {
  const total = (id: string) => cantidades[id] ?? 0;
  const fila = (p: ProductoVenta) => {
    const n = total(p.id);
    return (
      <div key={p.id} className="publico-producto">
        <div className="crecer">
          <div className="publico-producto-nombre">{p.nombre}</div>
          <div className="publico-producto-precio">{pesos(p.precio_venta)}</div>
        </div>
        <div className="pasos-cantidad">
          {n > 0 ? (
            <>
              <button type="button" onClick={() => onCambiar(p.id, n - 1)} aria-label={`Quitar uno de ${p.nombre}`}>
                <Minus size={16} />
              </button>
              <span className="cantidad" aria-live="polite">
                {n}
              </span>
            </>
          ) : null}
          <button
            type="button"
            className={n === 0 ? 'agregar' : undefined}
            onClick={() => onCambiar(p.id, Math.min(max, n + 1))}
            disabled={n >= max}
            aria-label={n === 0 ? `Agregar ${p.nombre}` : `Agregar uno más de ${p.nombre}`}
          >
            {n === 0 ? (
              <>
                <Plus size={15} aria-hidden /> Agregar
              </>
            ) : (
              <Plus size={16} />
            )}
          </button>
        </div>
      </div>
    );
  };

  if (!agrupar) {
    return <div className="lista">{productos.map(fila)}</div>;
  }

  const grupos = new Map<string, ProductoVenta[]>();
  for (const p of productos) {
    const clave = p.categoria ?? 'otro';
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave)!.push(p);
  }
  return (
    <div className="columna gap-16">
      {Array.from(grupos.entries()).map(([categoria, lista]) => (
        <div key={categoria}>
          <div className="categoria-titulo">{etiquetaCategoriaProducto(categoria)}</div>
          <div className="lista">{lista.map(fila)}</div>
        </div>
      ))}
    </div>
  );
}

/** Barras de ventas vs. gastos por día de la semana. */
export function GraficaSemana({
  dias,
  compacta,
}: {
  dias: Array<{ fecha: string; ventas: number; gastos: number }>;
  compacta?: boolean;
}) {
  const maximo = Math.max(1, ...dias.map((d) => Math.max(d.ventas, d.gastos)));
  const hoy = hoyBogota();
  return (
    <div className="columna gap-8">
      <div className="mini-barras" style={compacta ? { height: 118 } : undefined}>
        {dias.map((d) => {
          const altV = d.ventas > 0 ? Math.max(4, (d.ventas / maximo) * 100) : 2;
          const altG = d.gastos > 0 ? Math.max(4, (d.gastos / maximo) * 100) : 2;
          return (
            <div key={d.fecha} className={cx('mini-barra', d.fecha === hoy && 'mini-barra-hoy')} title={`${fechaCorta(d.fecha)} · Ventas ${pesos(d.ventas)} · Gastos ${pesos(d.gastos)}`}>
              <div className="pistas">
                <span className="pista pista-venta" style={{ height: `${altV}%` }} />
                <span className="pista pista-gasto" style={{ height: `${altG}%` }} />
              </div>
              <span>{d.fecha === hoy ? 'Hoy' : diaCorto(diaSemanaISO(d.fecha))}</span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-16 mas-pequeno texto-2" style={{ justifyContent: 'center' }}>
        <span className="flex gap-6">
          <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--marca)', display: 'inline-block' }} /> Ventas
        </span>
        <span className="flex gap-6">
          <span style={{ width: 10, height: 10, borderRadius: 3, background: '#d9b88f', display: 'inline-block' }} /> Gastos
        </span>
      </div>
    </div>
  );
}

/** Fila de barra horizontal con etiqueta y valor. */
export function BarraDato({
  etiqueta,
  valor,
  total,
  formato = pesos,
}: {
  etiqueta: string;
  valor: number;
  total: number;
  formato?: (n: number) => string;
}) {
  const pct = total > 0 ? (valor / total) * 100 : 0;
  return (
    <div className="barra-fila">
      <span>{etiqueta}</span>
      <span className="barra-valor">{formato(valor)}</span>
      <div className="progreso">
        <span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
}
