import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calculator,
  Info,
  Plus,
  Save,
  Scale,
  Trash2,
} from 'lucide-react';
import { api, mensajeError } from '../../lib/api';
import { useTitulo } from '../../lib/hooks';
import {
  CATEGORIAS_PRODUCTO,
  cantidadConUnidad,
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
  Segmentado,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';

interface RespuestaProducto {
  producto: ProductoDetalle;
  margen_minimo_porcentaje: number;
}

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

function etiquetaUnidadCorta(unidad: string): string {
  if (unidad === 'g') return 'g';
  if (unidad === 'ml') return 'ml';
  return 'unidad(es)';
}

export function PaginaProductoEditar() {
  const { id } = useParams();
  const esNuevo = !id || id === 'nuevo';
  useTitulo(esNuevo ? 'Nuevo producto' : 'Editar producto');

  const producto = useQuery({
    queryKey: ['producto', id],
    queryFn: () => api.get<RespuestaProducto>(`/app/productos/${id}`),
    enabled: !esNuevo,
  });
  const insumos = useQuery({
    queryKey: ['insumos'],
    queryFn: () => api.get<{ insumos: Insumo[] }>('/app/insumos'),
  });
  const config = useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<{ config: ConfigCuenta }>('/app/config'),
  });

  if (insumos.isLoading || config.isLoading || (!esNuevo && producto.isLoading)) {
    return (
      <div className="pagina">
        <div className="tarjeta">
          <Cargando texto="Cargando producto…" />
        </div>
      </div>
    );
  }

  const error = insumos.error || config.error || (!esNuevo && producto.error);
  if (error || !insumos.data || !config.data || (!esNuevo && !producto.data)) {
    return (
      <div className="pagina">
        <ErrorCaja
          error={error ?? new Error('No pudimos cargar la información del producto.')}
          onReintentar={() => {
            void insumos.refetch();
            void config.refetch();
            if (!esNuevo) void producto.refetch();
          }}
        />
      </div>
    );
  }

  const minimo = producto.data?.margen_minimo_porcentaje ?? config.data.config.margen_minimo_porcentaje;

  return (
    <FormularioProducto
      key={esNuevo ? 'nuevo' : producto.data!.producto.id}
      producto={esNuevo ? null : producto.data!.producto}
      insumos={insumos.data.insumos}
      minimo={minimo}
    />
  );
}

function FormularioProducto({
  producto,
  insumos,
  minimo,
}: {
  producto: ProductoDetalle | null;
  insumos: Insumo[];
  minimo: number;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const esEdicion = Boolean(producto);
  const siguienteKey = useRef(1);

  const [nombre, setNombre] = useState(producto?.nombre ?? '');
  const [categoria, setCategoria] = useState(producto?.categoria ?? 'panaderia');
  const [precio, setPrecio] = useState(producto ? String(producto.precio_venta) : '');
  const [rendimiento, setRendimiento] = useState(String(producto?.rendimiento ?? 1));
  const [gas, setGas] = useState(producto && producto.costo_gas_estimado > 0 ? String(producto.costo_gas_estimado) : '');
  const [activo, setActivo] = useState(producto?.activo ?? true);
  const [lineas, setLineas] = useState<Array<{ key: number; insumo_id: string; cantidad: string }>>(() =>
    (producto?.receta ?? []).map((r) => ({ key: siguienteKey.current++, insumo_id: r.insumo_id, cantidad: String(r.cantidad) })),
  );
  const [insumoAAgregar, setInsumoAAgregar] = useState('');
  const [motivo, setMotivo] = useState<'correccion_margen' | 'otro' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const porId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const disponibles = useMemo(
    () => insumos.filter((i) => !lineas.some((l) => l.insumo_id === i.id)),
    [insumos, lineas],
  );

  // ===== Cálculo en vivo =====
  const nPrecio = aNumeroTexto(precio) || 0;
  const nRendimiento = Math.max(1, Math.floor(aNumeroTexto(rendimiento) || 1));
  const nGas = aNumeroTexto(gas) || 0;
  const costoReceta = lineas.reduce((s, l) => {
    const ins = porId.get(l.insumo_id);
    const cant = aNumeroTexto(l.cantidad) || 0;
    return s + (ins ? ins.precio_base * cant : 0);
  }, 0);
  const costoUnitario = (costoReceta + nGas) / nRendimiento;
  const margenPesos = nPrecio - costoUnitario;
  const margenPct = nPrecio > 0 ? (margenPesos / nPrecio) * 100 : 0;
  const estado: 'sin_receta' | 'perdida' | 'bajo' | 'ok' =
    lineas.length === 0 ? 'sin_receta' : margenPesos < 0 ? 'perdida' : margenPct < minimo ? 'bajo' : 'ok';
  const precioCambio = Boolean(producto && Math.abs(nPrecio - producto.precio_venta) > 0.004);

  const agregarInsumo = () => {
    if (!insumoAAgregar) return;
    setLineas((prev) => [...prev, { key: siguienteKey.current++, insumo_id: insumoAAgregar, cantidad: '' }]);
    setInsumoAAgregar('');
  };
  const quitarLinea = (key: number) => setLineas((prev) => prev.filter((l) => l.key !== key));
  const cambiarCantidad = (key: number, valor: string) =>
    setLineas((prev) =>
      prev.map((l) => (l.key === key ? { ...l, cantidad: valor.replace(/[^\d.,]/g, '') } : l)),
    );

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nombre.trim().length < 2) {
      setError('Escribe el nombre del producto.');
      return;
    }
    if (!Number.isFinite(nPrecio) || nPrecio <= 0) {
      setError('Escribe el precio de venta.');
      return;
    }
    const rendNum = aNumeroTexto(rendimiento);
    if (!Number.isInteger(rendNum) || rendNum < 1) {
      setError('El rendimiento debe ser un número entero mayor o igual a 1.');
      return;
    }
    if (!Number.isFinite(nGas) || nGas < 0) {
      setError('El gasto de gas debe ser un número mayor o igual a cero.');
      return;
    }
    const receta: Array<{ insumo_id: string; cantidad: number }> = [];
    for (const l of lineas) {
      const ins = porId.get(l.insumo_id);
      if (!ins) {
        setError('Hay un insumo de la receta que ya no existe. Quítalo e inténtalo de nuevo.');
        return;
      }
      const cant = aNumeroTexto(l.cantidad);
      if (!Number.isFinite(cant) || cant <= 0) {
        setError(`Escribe la cantidad de ${ins.nombre} en la receta (mayor que cero).`);
        return;
      }
      receta.push({ insumo_id: l.insumo_id, cantidad: cant });
    }
    if (precioCambio && !motivo) {
      setError('Cuéntanos por qué cambiaste el precio. Si fue para corregir el margen, marca esa opción.');
      return;
    }

    setEnviando(true);
    try {
      const body: Record<string, unknown> = {
        nombre: nombre.trim(),
        categoria,
        precio_venta: nPrecio,
        rendimiento: rendNum,
        costo_gas_estimado: nGas,
        activo,
        receta,
      };
      if (precioCambio && motivo) body.motivo_cambio_precio = motivo;

      if (esEdicion && producto) {
        const r = await api.patch<{ producto: ProductoDetalle; cambio_precio: { motivo: string } | null }>(
          `/app/productos/${producto.id}`,
          body,
        );
        toast.exito(
          r.cambio_precio
            ? `Precio de ${r.producto.nombre} actualizado a ${pesos(r.producto.precio_venta)}. Margen: ${porcentaje(r.producto.margen_porcentaje)}.`
            : `${r.producto.nombre} actualizado. Margen: ${porcentaje(r.producto.margen_porcentaje)}.`,
        );
        if (r.cambio_precio?.motivo === 'correccion_margen') {
          toast.info(
            'El cambio quedó marcado como corrección de margen: contará en tu utilidad atribuible del mes con las unidades vendidas después del cambio.',
          );
        }
      } else {
        const r = await api.post<{ producto: ProductoDetalle }>('/app/productos', body);
        toast.exito(`Producto ${r.producto.nombre} creado. Costo unitario ${pesos(r.producto.costo_unitario)}.`);
      }
      await qc.invalidateQueries();
      navigate('/app/costos');
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="pagina">
      <Link to="/app/costos" className="migas">
        <ArrowLeft size={16} aria-hidden /> Volver a Costos y precios
      </Link>

      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">{esEdicion ? 'Editar producto' : 'Nuevo producto'}</span>
          <h1>{esEdicion ? producto!.nombre : 'Crear un producto'}</h1>
          <p className="cabecera-pagina-sub">
            {esEdicion
              ? 'Ajusta la receta, el rendimiento o el precio. El costo y el margen se recalculan al instante.'
              : 'Escribe los datos del producto, arma su receta y mira al instante cuánto te cuesta producirlo y cuánto ganas.'}
          </p>
        </div>
        {esEdicion && (
          <div className="cabecera-pagina-acciones">
            <Badge tipo={tonoMargen(estado)}>{etiquetaEstadoMargen(estado)}</Badge>
            {!producto!.activo && <Badge tipo="neutro">Inactivo</Badge>}
          </div>
        )}
      </header>

      <form className="grid grid-13" onSubmit={guardar} noValidate style={{ alignItems: 'start' }}>
        {/* ===== Columna izquierda: datos y receta ===== */}
        <div className="columna gap-16">
          <section className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <Calculator size={19} aria-hidden /> Datos del producto
              </h3>
            </div>
            <div className="columna gap-16">
              {error && <Alerta tipo="error">{error}</Alerta>}

              <div className="campo-fila">
                <Campo etiqueta="Nombre del producto" requerido htmlFor="prod-nombre">
                  <input
                    id="prod-nombre"
                    className="control"
                    maxLength={80}
                    placeholder="Ej.: Pandebono, Torta de chocolate"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    autoFocus
                  />
                </Campo>
                <Campo etiqueta="Categoría" requerido htmlFor="prod-categoria">
                  <select
                    id="prod-categoria"
                    className="control"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                  >
                    {CATEGORIAS_PRODUCTO.map((c) => (
                      <option key={c.valor} value={c.valor}>
                        {c.etiqueta}
                      </option>
                    ))}
                  </select>
                </Campo>
              </div>

              <div className="campo-fila">
                <Campo etiqueta="Precio de venta (por unidad)" requerido htmlFor="prod-precio">
                  <DineroInput
                    id="prod-precio"
                    valor={precio}
                    onCambiar={setPrecio}
                    placeholder="0"
                    sufijo="por unidad"
                  />
                </Campo>
                <Campo
                  etiqueta="Rendimiento de la receta"
                  requerido
                  htmlFor="prod-rendimiento"
                  ayuda="¿Cuántas unidades salen de la receta de abajo? Si es para una docena, escribe 12."
                >
                  <input
                    id="prod-rendimiento"
                    className="control"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={rendimiento}
                    onChange={(e) => setRendimiento(e.target.value)}
                  />
                </Campo>
              </div>

              <div className="campo-fila">
                <Campo
                  etiqueta="Gas o energía por hornada"
                  htmlFor="prod-gas"
                  ayuda="Opcional. Lo que gastas de gas o luz en producir toda la receta; se reparte entre las unidades."
                >
                  <DineroInput id="prod-gas" valor={gas} onCambiar={setGas} placeholder="0" />
                </Campo>
                <div className="campo">
                  <span className="campo-etiqueta">Estado</span>
                  <SelectorEstado activo={activo} onCambiar={setActivo} />
                  <span className="campo-ayuda">
                    {activo
                      ? 'Activo: se puede vender en Caja, Pedidos y en tu enlace público.'
                      : 'Inactivo: no aparece para vender, pero conservas su receta e historial.'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="tarjeta">
            <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
              <div>
                <h3>
                  <Scale size={19} aria-hidden /> Receta para {nRendimiento} unidad(es)
                </h3>
                <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                  Escribe las cantidades de insumos para producir {nRendimiento === 1 ? '1 unidad' : `${nRendimiento} unidades`}.
                  Usa la misma unidad con la que registraste cada insumo (gramos, mililitros o unidades).
                </p>
              </div>
              <Badge tipo={lineas.length === 0 ? 'neutro' : 'ok'}>
                {lineas.length} insumo(s)
              </Badge>
            </div>

            {lineas.length === 0 ? (
              <Alerta tipo={insumos.length === 0 ? 'aviso' : 'info'}>
                {insumos.length === 0 ? (
                  <>
                    Aún no tienes insumos registrados. Ve a <Link to="/app/costos">Costos y precios → Insumos</Link> y
                    crea al menos uno (harina, queso, huevos…). Mientras tanto puedes guardar el producto sin receta,
                    aunque su margen quedará como “Sin receta”.
                  </>
                ) : (
                  'Todavía no has agregado insumos a la receta. Elige uno abajo y escribe la cantidad para calcular el costo real.'
                )}
              </Alerta>
            ) : (
              <div className="columna gap-8">
                {lineas.map((l) => {
                  const ins = porId.get(l.insumo_id);
                  const cant = aNumeroTexto(l.cantidad) || 0;
                  const costoLinea = ins ? cant * ins.precio_base : 0;
                  return (
                    <div key={l.key} className="receta-fila">
                      <div className="crecer" style={{ minWidth: 130 }}>
                        <div className="negrita">{ins?.nombre ?? 'Insumo'}</div>
                        <div className="mas-pequeno texto-3">
                          {ins ? (
                            <>
                              {pesos(ins.precio_presentacion)} {ins.unidad_base === 'g' ? 'por kg' : ins.unidad_base === 'ml' ? 'por L' : 'por unidad'}
                              {' · '}
                              {cantidadConUnidad(ins.precio_base, ins.unidad_base).replace(/^1 /, '')} ≈ {pesos(ins.precio_base)}
                            </>
                          ) : (
                            'Insumo no disponible'
                          )}
                        </div>
                      </div>
                      <div style={{ width: 136 }}>
                        <DineroInput
                          valor={l.cantidad}
                          onCambiar={(v) => cambiarCantidad(l.key, v)}
                          placeholder="0"
                          sufijo={ins ? etiquetaUnidadCorta(ins.unidad_base) : ''}
                          inputMode="decimal"
                          aria-label={`Cantidad de ${ins?.nombre ?? 'insumo'}`}
                        />
                      </div>
                      <div className="costo-linea cifra" style={{ width: 96 }}>
                        {pesos(costoLinea)}
                      </div>
                      <Boton
                        variante="peligro-suave"
                        tamano="sm"
                        icono={Trash2}
                        onClick={() => quitarLinea(l.key)}
                        aria-label={`Quitar ${ins?.nombre ?? 'insumo'}`}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {insumos.length > 0 && (
              <div className="mt-12">
                {disponibles.length === 0 ? (
                  <span className="mas-pequeno texto-3">Ya agregaste todos tus insumos a la receta.</span>
                ) : (
                  <div className="flex gap-8 envolver" style={{ alignItems: 'flex-end' }}>
                    <div className="crecer" style={{ minWidth: 200 }}>
                      <label className="campo-etiqueta" htmlFor="prod-agregar-insumo">
                        Agregar insumo a la receta
                      </label>
                      <select
                        id="prod-agregar-insumo"
                        className="control"
                        value={insumoAAgregar}
                        onChange={(e) => setInsumoAAgregar(e.target.value)}
                      >
                        <option value="">Elige un insumo…</option>
                        {disponibles.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nombre} · {pesos(i.precio_presentacion)}{' '}
                            {i.unidad_base === 'g' ? 'por kg' : i.unidad_base === 'ml' ? 'por L' : 'por unidad'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Boton variante="secundario" icono={Plus} onClick={agregarInsumo} disabled={!insumoAAgregar}>
                      Agregar
                    </Boton>
                  </div>
                )}
              </div>
            )}
          </section>

          {precioCambio && (
            <section className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <Info size={19} aria-hidden /> ¿Por qué cambiaste el precio?
                </h3>
              </div>
              <p className="mas-pequeno texto-2" style={{ marginBottom: 10 }}>
                Antes costaba {pesos(producto!.precio_venta)} y ahora {pesos(nPrecio)}. Si el cambio es una{' '}
                <strong>corrección de margen</strong>, la diferencia de margen por las unidades vendidas después del
                cambio se suma a tu utilidad atribuible del mes (solo dentro de este mes y hasta el próximo cambio de
                precio de este producto).
              </p>
              <div className="columna gap-8">
                <label className={cx('opcion-tarjeta', motivo === 'correccion_margen' && 'activa')}>
                  <input
                    type="radio"
                    name="motivo-precio"
                    checked={motivo === 'correccion_margen'}
                    onChange={() => setMotivo('correccion_margen')}
                  />
                  <span>
                    <strong>Corrección de margen</strong>
                    <span>
                      El precio anterior estaba mal calculado, muy ajustado o por debajo del costo. Cuenta para la
                      utilidad atribuible.
                    </span>
                  </span>
                </label>
                <label className={cx('opcion-tarjeta', motivo === 'otro' && 'activa')}>
                  <input
                    type="radio"
                    name="motivo-precio"
                    checked={motivo === 'otro'}
                    onChange={() => setMotivo('otro')}
                  />
                  <span>
                    <strong>Otro motivo</strong>
                    <span>
                      Ajuste por competencia, temporada, promoción o decisión del negocio. No cuenta para la utilidad
                      atribuible.
                    </span>
                  </span>
                </label>
              </div>
            </section>
          )}
        </div>

        {/* ===== Columna derecha: costo vivo ===== */}
        <aside className="columna gap-16" style={{ position: 'sticky', top: 20 }}>
          <section className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>Costo y margen en vivo</h3>
              <Badge tipo={tonoMargen(estado)}>{etiquetaEstadoMargen(estado)}</Badge>
            </div>

            <div className="caja-viva" style={{ marginBottom: 12 }}>
              <div>
                <div className="dato-etiqueta">Costo por unidad</div>
                <div className="dato-valor cifra">{pesos(costoUnitario)}</div>
              </div>
              <div>
                <div className="dato-etiqueta">Precio de venta</div>
                <div className="dato-valor cifra">{pesos(nPrecio)}</div>
              </div>
              <div>
                <div className="dato-etiqueta">Ganas por unidad</div>
                <div className={cx('dato-valor cifra', margenPesos < 0 ? 'texto-rojo' : 'texto-verde')}>
                  {pesos(margenPesos)}
                </div>
              </div>
              <div>
                <div className="dato-etiqueta">Margen</div>
                <div
                  className={cx(
                    'dato-valor cifra',
                    margenPesos < 0 ? 'texto-rojo' : estado === 'ok' ? 'texto-verde' : 'texto-marca',
                  )}
                >
                  {nPrecio > 0 ? porcentaje(margenPct) : '—'}
                </div>
              </div>
            </div>

            <div className="lista" style={{ marginBottom: 12 }}>
              <div className="lista-item" style={{ padding: '7px 0' }}>
                <span className="mas-pequeno texto-2">
                  Insumos ({lineas.length === 0 ? 'sin receta' : cantidadConUnidad(lineas.reduce((s, l) => s + (aNumeroTexto(l.cantidad) || 0), 0), 'g').replace(/ g$/, '') === '0' ? 'receta' : 'receta'})
                </span>
                <strong className="cifra">{pesos(costoReceta)}</strong>
              </div>
              <div className="lista-item" style={{ padding: '7px 0' }}>
                <span className="mas-pequeno texto-2">Gas o energía</span>
                <strong className="cifra">{pesos(nGas)}</strong>
              </div>
              <div className="lista-item" style={{ padding: '7px 0' }}>
                <span className="mas-pequeno texto-2">Total de la hornada</span>
                <strong className="cifra">{pesos(costoReceta + nGas)}</strong>
              </div>
              <div className="lista-item" style={{ padding: '7px 0 0' }}>
                <span className="mas-pequeno texto-2">
                  ÷ Rendimiento <strong>{nRendimiento}</strong>
                </span>
                <strong className="cifra">{pesos(costoUnitario)} c/u</strong>
              </div>
            </div>

            <div className="mas-pequeno texto-2" style={{ lineHeight: 1.55 }}>
              Costo por unidad = (insumos de la receta + gas) ÷ rendimiento. Tu margen mínimo configurado es{' '}
              <strong>{porcentaje(minimo)}</strong>; puedes cambiarlo en <Link to="/app/ajustes">Ajustes</Link>.
            </div>

            {estado === 'sin_receta' && lineas.length === 0 && (
              <Alerta tipo="aviso" className="mt-12">
                Sin insumos en la receta el costo es solo el gas. El producto quedará marcado como “Sin receta” y su
                utilidad atribuible no será confiable.
              </Alerta>
            )}
            {estado === 'perdida' && (
              <Alerta tipo="error" className="mt-12">
                Con este precio pierdes {pesos(Math.abs(margenPesos))} por unidad. Sube el precio, ajusta la receta o
                revisa el rendimiento.
              </Alerta>
            )}
            {estado === 'bajo' && (
              <Alerta tipo="aviso" className="mt-12">
                Tu margen ({porcentaje(margenPct)}) está por debajo del mínimo ({porcentaje(minimo)}). Revisa el precio o
                los insumos.
              </Alerta>
            )}

            <div className="columna gap-8 mt-16">
              <Boton variante="primario" type="submit" bloque icono={Save} cargando={enviando}>
                {esEdicion ? 'Guardar cambios' : 'Crear producto'}
              </Boton>
              <Boton variante="fantasma" bloque onClick={() => navigate('/app/costos')} disabled={enviando}>
                Cancelar
              </Boton>
            </div>
          </section>
        </aside>
      </form>
    </div>
  );
}

function SelectorEstado({ activo, onCambiar }: { activo: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <Segmentado
      ariaLabel="Estado del producto"
      valor={activo ? 'activo' : 'inactivo'}
      onCambiar={(v) => onCambiar(v === 'activo')}
      opciones={[
        { valor: 'activo', etiqueta: 'Activo' },
        { valor: 'inactivo', etiqueta: 'Inactivo' },
      ]}
    />
  );
}
