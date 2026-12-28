import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  ChevronRight,
  CircleDollarSign,
  Package,
  Pencil,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react';
import { api, mensajeError } from '../../lib/api';
import { useTitulo } from '../../lib/hooks';
import {
  UNIDADES_INSUMO,
  cantidadConUnidad,
  etiquetaCategoriaProducto,
  etiquetaEstadoMargen,
  pesos,
  porcentaje,
} from '../../lib/formato';
import type { ConfigCuenta, Insumo, ProductoDetalle } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Campo,
  Cargando,
  DineroInput,
  ErrorCaja,
  Hoja,
  Kpi,
  Segmentado,
  SelectorMedio,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';

function tonoMargen(estado: string): 'ok' | 'aviso' | 'alerta' | 'neutro' {
  switch (estado) {
    case 'ok':
      return 'ok';
    case 'bajo':
      return 'aviso';
    case 'perdida':
      return 'alerta';
    default:
      return 'neutro';
  }
}

function presentacionUnidad(unidad: string): string {
  if (unidad === 'g') return 'por kg (1.000 g)';
  if (unidad === 'ml') return 'por litro (1.000 ml)';
  return 'por unidad';
}

export function PaginaCostos() {
  useTitulo('Costos y precios');
  const [vista, setVista] = useState<'productos' | 'insumos'>('productos');
  const [insumoForm, setInsumoForm] = useState<{ abierto: boolean; insumo: Insumo | null }>({
    abierto: false,
    insumo: null,
  });

  const productos = useQuery({
    queryKey: ['productos-costos'],
    queryFn: () =>
      api.get<{ productos: ProductoDetalle[]; margen_minimo_porcentaje: number; solo_venta: boolean }>('/app/productos'),
  });
  const insumos = useQuery({
    queryKey: ['insumos'],
    queryFn: () => api.get<{ insumos: Insumo[] }>('/app/insumos'),
  });

  const listaProductos = productos.data?.productos ?? [];
  const minimo = productos.data?.margen_minimo_porcentaje ?? 30;
  const activos = useMemo(() => listaProductos.filter((p) => p.activo), [listaProductos]);
  const alertas = activos.filter((p) => p.estado_margen !== 'ok');
  const promedio = activos.length
    ? Math.round((activos.reduce((s, p) => s + p.margen_porcentaje, 0) / activos.length) * 10) / 10
    : 0;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Números</span>
          <h1>Costos y precios</h1>
          <p className="cabecera-pagina-sub">
            Arma la receta de cada producto con lo que te cuestan los insumos. Así sabes cuánto ganas de verdad y cuándo
            te conviene ajustar el precio.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          {vista === 'productos' ? (
            <Link to="/app/costos/producto/nuevo" className="btn btn-primario">
              <Plus size={18} aria-hidden /> Nuevo producto
            </Link>
          ) : (
            <Boton variante="primario" icono={Plus} onClick={() => setInsumoForm({ abierto: true, insumo: null })}>
              Nuevo insumo
            </Boton>
          )}
        </div>
      </header>

      <div className="flex entre envolver">
        <Segmentado
          ariaLabel="Sección de costos"
          valor={vista}
          onCambiar={setVista}
          opciones={[
            { valor: 'productos', etiqueta: 'Productos', icono: Package, conteo: listaProductos.length },
            { valor: 'insumos', etiqueta: 'Insumos', icono: Scale, conteo: insumos.data?.insumos.length ?? 0 },
          ]}
        />
      </div>

      {vista === 'productos' ? (
        productos.isLoading ? (
          <div className="tarjeta">
            <Cargando texto="Calculando costos y márgenes…" />
          </div>
        ) : productos.error || !productos.data ? (
          <ErrorCaja error={productos.error} onReintentar={() => productos.refetch()} />
        ) : listaProductos.length === 0 ? (
          <div className="tarjeta">
            <div className="vacio">
              <div className="vacio-icono">
                <Package size={26} aria-hidden />
              </div>
              <h3>Todavía no tienes productos</h3>
              <p>
                Empieza registrando tus insumos (harina, queso, huevos…) y luego crea tus productos con su receta para
                conocer el costo y el margen de cada uno.
              </p>
              <div className="flex envolver" style={{ justifyContent: 'center' }}>
                <Link to="/app/costos/producto/nuevo" className="btn btn-primario">
                  <Plus size={18} aria-hidden /> Crear mi primer producto
                </Link>
                <Boton variante="secundario" icono={Scale} onClick={() => setVista('insumos')}>
                  Ver insumos
                </Boton>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section className="grid grid-kpi">
              <Kpi etiqueta="Productos activos" valor={activos.length} pie={`${listaProductos.length - activos.length} inactivo(s)`} icono={Package} />
              <Kpi
                etiqueta="Margen promedio"
                valor={porcentaje(promedio)}
                tono={promedio >= minimo ? 'verde' : 'marca'}
                pie={`Tu margen mínimo es ${porcentaje(minimo)}`}
              />
              <Kpi
                etiqueta="Productos por revisar"
                valor={alertas.length}
                tono={alertas.length > 0 ? 'rojo' : 'verde'}
                pie={alertas.length === 0 ? 'Todos con margen saludable' : 'Margen bajo, pérdida o sin receta'}
              />
            </section>

            <Alerta tipo={alertas.length > 0 ? 'aviso' : 'exito'}>
              {alertas.length === 0 ? (
                <>
                  <strong>Todos tus productos activos están por encima de tu margen mínimo ({porcentaje(minimo)}).</strong>{' '}
                  Puedes cambiar ese mínimo en <Link to="/app/ajustes">Ajustes</Link>.
                </>
              ) : (
                <>
                  <strong>
                    {alertas.length} producto(s) necesitan revisión:
                  </strong>{' '}
                  {alertas
                    .slice(0, 4)
                    .map((p) => `${p.nombre} (${etiquetaEstadoMargen(p.estado_margen).toLowerCase()})`)
                    .join(', ')}
                  {alertas.length > 4 ? ` y ${alertas.length - 4} más` : ''}. Entra a cada producto para ajustar receta o
                  precio.
                </>
              )}
            </Alerta>

            <div className="grid grid-2">
              {listaProductos.map((p) => (
                <Link
                  key={p.id}
                  to={`/app/costos/producto/${p.id}`}
                  className="ficha-producto"
                  style={{ color: 'inherit', textDecoration: 'none', ...(p.activo ? {} : { opacity: 0.72 }) }}
                >
                  <div className="crecer" style={{ minWidth: 0 }}>
                    <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                      <span className="ficha-producto-nombre">{p.nombre}</span>
                      <Badge tipo="neutro">{etiquetaCategoriaProducto(p.categoria)}</Badge>
                      {!p.activo && <Badge tipo="neutro">Inactivo</Badge>}
                      <Badge tipo={tonoMargen(p.estado_margen)}>{etiquetaEstadoMargen(p.estado_margen)}</Badge>
                    </div>
                    <div className="ficha-producto-datos">
                      <span>
                        Precio <strong>{pesos(p.precio_venta)}</strong>
                      </span>
                      <span>
                        Costo <strong>{pesos(p.costo_unitario)}</strong>
                      </span>
                      <span>
                        Ganas <strong>{pesos(p.margen_pesos)}</strong>
                      </span>
                      <span>{p.rendimiento > 1 ? `Rendimiento: ${p.rendimiento} unidades` : 'Rendimiento: 1 unidad'}</span>
                    </div>
                    {p.estado_margen === 'sin_receta' && (
                      <div className="mas-pequeno texto-marca" style={{ marginTop: 6, fontWeight: 600 }}>
                        Sin receta: el costo es solo el gas. Agrega los insumos para conocer tu margen real.
                      </div>
                    )}
                  </div>
                  <div className="ficha-producto-derecha">
                    <div className="ficha-margen">
                      <span className={cx(p.margen_porcentaje < 0 ? 'texto-rojo' : p.estado_margen === 'ok' ? 'texto-verde' : 'texto-marca')}>
                        {porcentaje(p.margen_porcentaje)}
                      </span>
                      <span className="mas-pequeno texto-3">margen</span>
                    </div>
                    <ChevronRight size={18} aria-hidden className="texto-3" />
                  </div>
                </Link>
              ))}
            </div>
          </>
        )
      ) : insumos.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando insumos…" />
        </div>
      ) : insumos.error ? (
        <ErrorCaja error={insumos.error} onReintentar={() => insumos.refetch()} />
      ) : (
        <ListaInsumos
          insumos={insumos.data?.insumos ?? []}
          onNuevo={() => setInsumoForm({ abierto: true, insumo: null })}
          onEditar={(insumo) => setInsumoForm({ abierto: true, insumo })}
        />
      )}

      {insumoForm.abierto && (
        <HojaInsumo insumo={insumoForm.insumo} onCerrar={() => setInsumoForm({ abierto: false, insumo: null })} />
      )}
    </div>
  );
}

/* ===================== Lista de insumos ===================== */
function ListaInsumos({
  insumos,
  onNuevo,
  onEditar,
}: {
  insumos: Insumo[];
  onNuevo: () => void;
  onEditar: (insumo: Insumo) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<string | null>(null);

  const eliminar = async (insumo: Insumo) => {
    const ok = await confirmar({
      titulo: `¿Eliminar ${insumo.nombre}?`,
      texto:
        insumo.usados_en > 0
          ? 'Este insumo está en una o más recetas. Primero quítalo de esos productos.'
          : 'El insumo se borrará de tu lista. Esta acción no se puede deshacer.',
      textoConfirmar: 'Sí, eliminar',
      textoCancelar: 'Volver',
      peligro: true,
    });
    if (!ok) return;
    setOcupado(insumo.id);
    try {
      await api.del(`/app/insumos/${insumo.id}`);
      toast.exito(`Insumo ${insumo.nombre} eliminado.`);
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  if (insumos.length === 0) {
    return (
      <div className="tarjeta">
        <div className="vacio">
          <div className="vacio-icono">
            <Scale size={26} aria-hidden />
          </div>
          <h3>No tienes insumos registrados</h3>
          <p>
            Registra lo que compras para producir: harina, queso, huevos, mantequilla, gasas… Con su precio actual y su
            unidad. Cuando cambie el precio, actualízalo aquí y los costos se recalculan solos.
          </p>
          <Boton variante="primario" icono={Plus} onClick={onNuevo}>
            Registrar mi primer insumo
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <section className="tarjeta">
      <div className="tarjeta-cabecera">
        <div>
          <h3>
            <Scale size={19} aria-hidden /> Insumos y precios
          </h3>
          <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
            {insumos.length} insumo(s). El precio se guarda por kilo, por litro o por unidad. Cuando lo cambias, se
            recalculan los productos que lo usan.
          </p>
        </div>
        <Boton variante="secundario" tamano="sm" icono={Plus} onClick={onNuevo}>
          Nuevo insumo
        </Boton>
      </div>

      <div className="tabla-envoltura">
        <table className="tabla">
          <thead>
            <tr>
              <th>Insumo</th>
              <th>Unidad</th>
              <th className="num">Precio</th>
              <th className="num">En recetas</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {insumos.map((i) => (
              <tr key={i.id}>
                <td>
                  <strong>{i.nombre}</strong>
                  {i.usados_en > 0 && (
                    <div className="mas-pequeno texto-3">
                      Se usa en {i.usados_en} producto(s)
                    </div>
                  )}
                </td>
                <td>{i.unidad_base === 'g' ? 'Gramos' : i.unidad_base === 'ml' ? 'Mililitros' : 'Unidad'}</td>
                <td className="num">
                  <strong>{pesos(i.precio_presentacion)}</strong>
                  <div className="mas-pequeno texto-3">{presentacionUnidad(i.unidad_base)}</div>
                </td>
                <td className="num">{i.usados_en}</td>
                <td>
                  <div className="flex gap-6" style={{ justifyContent: 'flex-end' }}>
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      icono={Pencil}
                      onClick={() => onEditar(i)}
                      aria-label={`Editar ${i.nombre}`}
                    >
                      Editar
                    </Boton>
                    <Boton
                      variante="peligro-suave"
                      tamano="sm"
                      icono={Trash2}
                      disabled={ocupado === i.id || i.usados_en > 0}
                      title={i.usados_en > 0 ? 'Está en una receta: quítalo primero de los productos' : undefined}
                      onClick={() => eliminar(i)}
                      aria-label={`Eliminar ${i.nombre}`}
                    >
                      Eliminar
                    </Boton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ===================== Hoja: crear / editar insumo ===================== */
function HojaInsumo({ insumo, onCerrar }: { insumo: Insumo | null; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const esEdicion = Boolean(insumo);
  const [nombre, setNombre] = useState(insumo?.nombre ?? '');
  const [unidad, setUnidad] = useState(insumo?.unidad_base ?? 'g');
  const [precio, setPrecio] = useState(insumo ? String(insumo.precio_presentacion) : '');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const bloqueaUnidad = Boolean(insumo && insumo.usados_en > 0);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nombre.trim().length < 2) {
      setError('Escribe el nombre del insumo.');
      return;
    }
    const valor = aNumeroTexto(precio);
    if (!Number.isFinite(valor) || valor <= 0) {
      setError('Escribe el precio del insumo (mayor que cero).');
      return;
    }
    setEnviando(true);
    try {
      const body = {
        nombre: nombre.trim(),
        ...(bloqueaUnidad ? {} : { unidad_base: unidad }),
        precio_presentacion: valor,
      };
      if (esEdicion && insumo) {
        const r = await api.patch<{ insumo: Insumo; productos_recalculados: number }>(
          `/app/insumos/${insumo.id}`,
          body,
        );
        toast.exito(
          r.productos_recalculados > 0
            ? `${nombre.trim()} actualizado. Se recalcularon ${r.productos_recalculados} producto(s).`
            : `${nombre.trim()} actualizado.`,
        );
      } else {
        await api.post('/app/insumos', body);
        toast.exito(`Insumo ${nombre.trim()} creado.`);
      }
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const unidadInfo = UNIDADES_INSUMO.find((u) => u.valor === unidad);

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo={esEdicion ? 'Editar insumo' : 'Nuevo insumo'}
      subtitulo="Registra el precio actual del insumo tal como lo compras."
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-insumo" cargando={enviando} icono={Scale}>
            {esEdicion ? 'Guardar cambios' : 'Guardar insumo'}
          </Boton>
        </>
      }
    >
      <form id="form-insumo" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <Campo etiqueta="Nombre del insumo" requerido htmlFor="ins-nombre">
          <input
            id="ins-nombre"
            className="control"
            maxLength={80}
            placeholder="Ej.: Harina de trigo, Queso costeño, Huevo"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoFocus
          />
        </Campo>

        <div className="campo">
          <span className="campo-etiqueta">
            Unidad de medida <span className="req">*</span>
          </span>
          <SelectorMedio
            valor={unidad}
            onCambiar={(v) => !bloqueaUnidad && setUnidad(v as 'g' | 'ml' | 'unidad')}
            opciones={UNIDADES_INSUMO.map((u) => ({ valor: u.valor, etiqueta: u.etiqueta }))}
          />
          <span className="campo-ayuda">
            {bloqueaUnidad
              ? 'Este insumo ya está en recetas, por eso no se puede cambiar la unidad. Si lo necesitas, crea un insumo nuevo.'
              : `Escribe el precio ${unidadInfo?.presentacion ?? ''}.`}
          </span>
        </div>

        <Campo
          etiqueta={unidad === 'g' ? 'Precio por kilogramo (1.000 g)' : unidad === 'ml' ? 'Precio por litro (1.000 ml)' : 'Precio por unidad'}
          requerido
          htmlFor="ins-precio"
          ayuda={
            unidad === 'g'
              ? 'Ej.: si el kilo de harina cuesta $ 4.800, escribe 4800.'
              : unidad === 'ml'
                ? 'Ej.: si el litro de leche cuesta $ 3.200, escribe 3200.'
                : 'Ej.: si el huevo cuesta $ 650, escribe 650.'
          }
        >
          <DineroInput
            id="ins-precio"
            valor={precio}
            onCambiar={setPrecio}
            placeholder="0"
            sufijo={unidad === 'g' ? 'por kg' : unidad === 'ml' ? 'por L' : 'por unidad'}
          />
        </Campo>

        {esEdicion && insumo && insumo.usados_en > 0 && (
          <Alerta tipo="info">
            Este insumo se usa en <strong>{insumo.usados_en} producto(s)</strong>. Al cambiar su precio, los costos y
            márgenes de esos productos se actualizan automáticamente.
          </Alerta>
        )}
      </form>
    </Hoja>
  );
}
