import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { diaCorto, diaSemanaISO, fechaCorta, fechaLarga, hoyBogota } from '../lib/fechas';
import { pesos, etiquetaCategoriaProducto } from '../lib/formato';
import { Boton, Hoja, cx } from './ui';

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

/** Barras de ventas vs. gastos por día (semana, mes o rango de días). */
export function GraficaSemana({
  dias,
  compacta,
  etiquetaDia,
  cadaEtiquetas,
  densa,
}: {
  dias: Array<{ fecha: string; ventas: number; gastos: number }>;
  compacta?: boolean;
  /** Etiqueta bajo cada barra; por defecto "Hoy" o el día de la semana. */
  etiquetaDia?: (fecha: string, indice: number) => string;
  /** Muestra la etiqueta solo cada N barras (para meses). */
  cadaEtiquetas?: number;
  /** Barras más delgadas cuando hay muchos días (mes). */
  densa?: boolean;
}) {
  const maximo = Math.max(1, ...dias.map((d) => Math.max(d.ventas, d.gastos)));
  const hoy = hoyBogota();
  const [fechaAbierta, setFechaAbierta] = useState<string | null>(null);
  const dia = fechaAbierta ? dias.find((d) => d.fecha === fechaAbierta) ?? null : null;
  const total = dias.length || 1;

  return (
    <div className="columna gap-8">
      <div
        className={cx('mini-barras', densa && 'mini-barras-densa')}
        style={{
          ...(compacta ? { height: 118 } : null),
          gridTemplateColumns: `repeat(${Math.max(1, dias.length)}, minmax(0, 1fr))`,
        }}
      >
        {dias.map((d, i) => {
          const altV = d.ventas > 0 ? Math.max(4, (d.ventas / maximo) * 100) : 2;
          const altG = d.gastos > 0 ? Math.max(4, (d.gastos / maximo) * 100) : 2;
          const esHoy = d.fecha === hoy;
          // En los extremos el globo se alinea al borde para que no se salga de la tarjeta.
          const posicion =
            i === 0 ? 'translate(-8%, -100%)' : i === total - 1 ? 'translate(-92%, -100%)' : 'translate(-50%, -100%)';
          const mostrarEtiqueta = !cadaEtiquetas || i % cadaEtiquetas === 0 || i === dias.length - 1;
          const etiqueta = etiquetaDia
            ? etiquetaDia(d.fecha, i)
            : esHoy
              ? 'Hoy'
              : diaCorto(diaSemanaISO(d.fecha));
          return (
            <button
              key={d.fecha}
              type="button"
              className={cx('mini-barra', esHoy && 'mini-barra-hoy')}
              onClick={() => setFechaAbierta(d.fecha)}
              aria-haspopup="dialog"
              aria-label={`Ver detalle del ${fechaLarga(d.fecha)}: ventas ${pesos(d.ventas)}, gastos ${pesos(d.gastos)}`}
            >
              <span
                className="mini-barra-tip"
                aria-hidden="true"
                style={{ left: `${((i + 0.5) / total) * 100}%`, transform: posicion }}
              >
                <span>
                  <b>Ventas</b> {pesos(d.ventas)}
                </span>
                <span>
                  <b>Gastos</b> {pesos(d.gastos)}
                </span>
              </span>
              <span className="pistas">
                <span className="pista pista-venta" style={{ height: `${altV}%` }} />
                <span className="pista pista-gasto" style={{ height: `${altG}%` }} />
              </span>
              <span className="mini-barra-dia">{mostrarEtiqueta ? etiqueta : '\u00A0'}</span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-16 mas-pequeno texto-2" style={{ justifyContent: 'center' }}>
        <span className="flex gap-6">
          <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--verde)', display: 'inline-block' }} /> Ventas
        </span>
        <span className="flex gap-6">
          <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--rojo)', display: 'inline-block' }} /> Gastos
        </span>
      </div>
      <p className="mas-pequeno texto-3" style={{ textAlign: 'center' }}>
        Toca un día para ver sus ventas y gastos.
      </p>

      <Hoja
        abierto={Boolean(dia)}
        onCerrar={() => setFechaAbierta(null)}
        titulo={dia ? `${dia.fecha === hoy ? 'Hoy · ' : ''}${capitalizar(fechaLarga(dia.fecha))}` : ''}
        subtitulo={dia ? 'Ventas y gastos de ese día' : undefined}
        ancho="estrecha"
        pie={
          <Boton variante="secundario" onClick={() => setFechaAbierta(null)}>
            Cerrar
          </Boton>
        }
      >
        {dia && <DetalleDia dia={dia} />}
      </Hoja>
    </div>
  );
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function DetalleDia({ dia }: { dia: { fecha: string; ventas: number; gastos: number } }) {
  const sinMovimientos = dia.ventas === 0 && dia.gastos === 0;
  const diferencia = dia.ventas - dia.gastos;
  const resultado = sinMovimientos
    ? { tono: 'neutro', etiqueta: 'Sin movimientos', detalle: 'No se registraron ventas ni gastos ese día.', icono: Minus }
    : diferencia > 0
      ? {
          tono: 'ok',
          etiqueta: `Disponible: ${pesos(diferencia)}`,
          detalle: 'Los ingresos superaron los gastos.',
          icono: CheckCircle2,
        }
      : diferencia < 0
        ? {
            tono: 'alerta',
            etiqueta: `Faltante: ${pesos(Math.abs(diferencia))}`,
            detalle: 'Los gastos superaron los ingresos.',
            icono: AlertTriangle,
          }
        : {
            tono: 'neutro',
            etiqueta: 'Quedó en cero',
            detalle: 'Los ingresos y los gastos fueron iguales.',
            icono: Minus,
          };
  const IconoResultado = resultado.icono;
  return (
    <div className="columna gap-12">
      <div className="dia-resumen">
        <div className="dia-fila dia-fila-ventas">
          <span className="dia-icono">
            <TrendingUp size={18} aria-hidden />
          </span>
          <div className="crecer">
            <div className="dia-etiqueta">Ventas</div>
            <div className="mas-pequeno texto-2">Lo que entró ese día</div>
          </div>
          <div className="dia-valor cifra texto-verde">{pesos(dia.ventas)}</div>
        </div>
        <div className="dia-fila dia-fila-gastos">
          <span className="dia-icono">
            <TrendingDown size={18} aria-hidden />
          </span>
          <div className="crecer">
            <div className="dia-etiqueta">Gastos</div>
            <div className="mas-pequeno texto-2">Lo que se gastó ese día</div>
          </div>
          <div className="dia-valor cifra texto-rojo">{pesos(dia.gastos)}</div>
        </div>
      </div>
      <div className={cx('dia-resultado', `dia-resultado-${resultado.tono}`)} role="status">
        <IconoResultado size={20} aria-hidden />
        <div>
          <div className="dia-resultado-titulo">{resultado.etiqueta}</div>
          <div className="mas-pequeno">{resultado.detalle}</div>
        </div>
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
  tono,
}: {
  etiqueta: string;
  valor: number;
  total: number;
  formato?: (n: number) => string;
  tono?: 'verde' | 'rojo' | 'azul';
}) {
  const pct = total > 0 ? (valor / total) * 100 : 0;
  return (
    <div className="barra-fila">
      <span>{etiqueta}</span>
      <span className="barra-valor">{formato(valor)}</span>
      <div className={`progreso${tono ? ` progreso-${tono}` : ''}`}>
        <span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
}
