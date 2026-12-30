import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarRange,
  Download,
  FileSpreadsheet,
  HandCoins,
  NotebookPen,
  Plus,
  Receipt,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { api, descargarArchivo, mensajeError, qs } from '../../lib/api';
import { fechaCorta, hoyBogota, lunesDe, sumarDias } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import {
  CATEGORIAS_GASTO,
  MEDIOS,
  etiquetaCategoriaGasto,
  etiquetaMedio,
  etiquetaOrigen,
  pesos,
} from '../../lib/formato';
import type { CajaResumen, CorteCaja, Fiado, Producto } from '../../lib/tipos';
import {
  Alerta,
  Boton,
  Campo,
  Cargando,
  DineroInput,
  ErrorCaja,
  Hoja,
  Kpi,
  NavegadorSemana,
  Plegable,
  SelectorMedio,
  Segmentado,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { BarraDato, GraficaSemana, ListaCantidades } from '../../componentes/datos';
import { useToast } from '../../componentes/Toast';
import { fechaCortaConHoy } from './comunes';

function rangoSemana(fecha: string): { desde: string; hasta: string } {
  const desde = lunesDe(fecha);
  return { desde, hasta: sumarDias(desde, 6) };
}

export function PaginaCaja() {
  useTitulo('Caja');
  const [semana, setSemana] = useState(() => lunesDe(hoyBogota()));
  const [hoja, setHoja] = useState<'venta' | 'gasto' | 'fiado' | 'corte' | null>(null);
  const [fiadoAbono, setFiadoAbono] = useState<Fiado | null>(null);
  const [verTodosMovimientos, setVerTodosMovimientos] = useState(false);
  const rango = rangoSemana(semana);

  const resumen = useQuery({
    queryKey: ['caja', rango.desde],
    queryFn: () => api.get<CajaResumen>(`/app/caja/resumen${qs({ semana: rango.desde })}`),
  });

  const datos = resumen.data;
  const pendientes = useMemo(() => (datos?.fiados ?? []).filter((f) => f.estado === 'pendiente'), [datos]);
  const movimientosVisibles = datos
    ? verTodosMovimientos
      ? datos.movimientos
      : datos.movimientos.slice(0, 6)
    : [];

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Día a día</span>
          <h1>Caja</h1>
          <p className="cabecera-pagina-sub">Anota tus ventas y gastos de la semana.</p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton variante="secundario" icono={FileSpreadsheet} onClick={() => setHoja('corte')}>
            Corte de caja
          </Boton>
          <Boton variante="secundario" icono={NotebookPen} onClick={() => setHoja('gasto')}>
            Gasto
          </Boton>
          <Boton variante="primario" icono={Plus} onClick={() => setHoja('venta')}>
            Registrar venta
          </Boton>
        </div>
      </header>

      <div className="flex entre envolver">
        <NavegadorSemana semana={rango.desde} onCambiar={setSemana} />
        {datos && (
          <span className="mas-pequeno texto-3">
            Semana del {fechaCorta(rango.desde, true)} al {fechaCorta(rango.hasta, true)}
          </span>
        )}
      </div>

      {resumen.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Revisando tu caja…" />
        </div>
      ) : resumen.error || !datos ? (
        <ErrorCaja error={resumen.error} onReintentar={() => resumen.refetch()} />
      ) : (
        <>
          {/* ===== Resumen de la semana: ingresos, gastos, disponible y fiados ===== */}
          <section className="grid grid-4" aria-label="Resumen de la semana">
            <Kpi
              etiqueta="Ingresos"
              valor={pesos(datos.ventas_total)}
              tono="verde"
              icono={ArrowUpRight}
              pie="Ventas de la semana"
            />
            <Kpi
              etiqueta="Gastos"
              valor={pesos(datos.gastos_total)}
              tono="rojo"
              icono={ArrowDownLeft}
              pie="Gastos de la semana"
            />
            <Kpi
              etiqueta={datos.en_rojo ? 'Faltante' : 'Disponible'}
              valor={pesos(datos.en_rojo ? datos.faltante : datos.disponible)}
              tono={datos.en_rojo ? 'rojo' : 'azul'}
              icono={Wallet}
              pie={datos.en_rojo ? 'Los gastos superan los ingresos' : 'Ingresos menos gastos'}
            />
            <Kpi
              etiqueta="Fiados por cobrar"
              valor={pesos(datos.fiados_por_cobrar)}
              icono={HandCoins}
              pie={`${pendientes.length} pendiente(s) · nuevos: ${pesos(datos.fiados_nuevos_semana)}`}
            />
          </section>

          {datos.en_rojo && (
            <Alerta tipo="aviso">
              Los gastos superan los ingresos por <strong className="cifra">{pesos(datos.faltante)}</strong>.
            </Alerta>
          )}

          {/* ===== Análisis secundario, plegado ===== */}
          <Plegable
            titulo="Análisis de la semana"
            resumen="Ventas y gastos por día, medios de pago y categorías"
            icono={CalendarRange}
          >
            <div className="grid grid-13">
              <div>
                <div className="etiqueta-seccion" style={{ marginBottom: 10 }}>
                  Ventas y gastos por día
                </div>
                <GraficaSemana dias={datos.ventas_por_dia} />
              </div>
              <div className="columna gap-16">
                <div>
                  <div className="etiqueta-seccion" style={{ marginBottom: 10 }}>
                    Ventas por medio de pago
                  </div>
                  {datos.ventas_total > 0 ? (
                    <div className="columna gap-12">
                      {datos.ventas_por_medio.map((m) => (
                        <BarraDato
                          key={m.medio}
                          etiqueta={etiquetaMedio(m.medio)}
                          valor={m.total}
                          total={datos.ventas_total}
                          tono="verde"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="texto-2" style={{ fontSize: '0.9rem' }}>
                      Aún no hay ventas esta semana.
                    </p>
                  )}
                </div>
                <div>
                  <div className="etiqueta-seccion" style={{ marginBottom: 10 }}>
                    Gastos por categoría
                  </div>
                  {datos.gastos_total > 0 ? (
                    <div className="columna gap-12">
                      {datos.gastos_por_categoria.map((g) => (
                        <BarraDato
                          key={g.categoria}
                          etiqueta={etiquetaCategoriaGasto(g.categoria)}
                          valor={g.total}
                          total={datos.gastos_total}
                          tono="rojo"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="texto-2" style={{ fontSize: '0.9rem' }}>
                      No has registrado gastos esta semana.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </Plegable>

          {/* ===== Movimientos ===== */}
          <section className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <Receipt size={19} aria-hidden /> Movimientos de la semana
              </h3>
              <span className="mas-pequeno texto-3">{datos.movimientos.length} movimiento(s)</span>
            </div>
            {datos.movimientos.length === 0 ? (
              <div className="vacio">
                <div className="vacio-icono">
                  <Receipt size={26} aria-hidden />
                </div>
                <h3>Aún no hay movimientos</h3>
                <p>Registra tu primera venta o gasto de la semana.</p>
                <div className="flex envolver" style={{ justifyContent: 'center' }}>
                  <Boton variante="primario" icono={Plus} onClick={() => setHoja('venta')}>
                    Registrar venta
                  </Boton>
                  <Boton variante="secundario" icono={NotebookPen} onClick={() => setHoja('gasto')}>
                    Registrar gasto
                  </Boton>
                </div>
              </div>
            ) : (
              <>
                <div>
                  {movimientosVisibles.map((m) => (
                    <div key={`${m.tipo}-${m.id}`} className="movimiento">
                      <span className={cx('icono-circulo', m.tipo === 'venta' ? 'verde' : 'rojo')}>
                        {m.tipo === 'venta' ? (
                          <ArrowUpRight size={18} aria-hidden />
                        ) : (
                          <ArrowDownLeft size={18} aria-hidden />
                        )}
                      </span>
                      <div className="crecer">
                        <div className="lista-titulo">{m.descripcion}</div>
                        <div className="lista-sub">
                          {fechaCortaConHoy(m.fecha)} ·{' '}
                          {m.tipo === 'venta' ? etiquetaMedio(m.medio_pago) : etiquetaCategoriaGasto(m.categoria)}
                          {m.tipo === 'venta' && m.origen ? ` · ${etiquetaOrigen(m.origen)}` : ''}
                          {m.registrado_por_nombre ? ` · ${m.registrado_por_nombre}` : ''}
                        </div>
                      </div>
                      <div className="derecha">
                        <div className={cx('movimiento-monto', m.tipo === 'venta' ? 'texto-verde' : 'texto-rojo')}>
                          {m.tipo === 'venta' ? '+' : '−'} {pesos(m.monto)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {datos.movimientos.length > 6 && (
                  <div className="flex" style={{ justifyContent: 'center', marginTop: 12 }}>
                    <Boton variante="fantasma" tamano="sm" onClick={() => setVerTodosMovimientos((v) => !v)}>
                      {verTodosMovimientos
                        ? 'Ver menos'
                        : `Ver todos (${datos.movimientos.length})`}
                    </Boton>
                  </div>
                )}
              </>
            )}
          </section>

          {/* ===== Fiados ===== */}
          <section className="tarjeta">
            <div className="tarjeta-cabecera">
              <div>
                <h3>
                  <HandCoins size={19} aria-hidden /> Fiados por cobrar
                </h3>
                <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                  Lo que te deben tus clientes. Al abonar, entra como venta.
                </p>
              </div>
              <Boton variante="secundario" tamano="sm" icono={Plus} onClick={() => setHoja('fiado')}>
                Registrar fiado
              </Boton>
            </div>

            {pendientes.length === 0 ? (
              <Alerta tipo="exito">No tienes fiados pendientes.</Alerta>
            ) : (
              <>
                <div className="flex gap-16 envolver mas-pequeno texto-2" style={{ marginBottom: 8 }}>
                  <span>
                    <strong>{pendientes.length}</strong> pendiente(s)
                  </span>
                  <span>
                    Total por cobrar: <strong className="cifra">{pesos(datos.fiados_por_cobrar)}</strong>
                  </span>
                </div>
                <div className="lista">
                  {pendientes.map((f) => (
                    <div key={f.id} className="lista-item" style={{ alignItems: 'center' }}>
                      <div className="crecer">
                        <div className="lista-titulo">{f.cliente_nombre}</div>
                        <div className="lista-sub">
                          {fechaCortaConHoy(f.fecha)} · {f.dias_desde === 0 ? 'hoy' : `hace ${f.dias_desde} día(s)`}
                          {f.nota ? ` · ${f.nota}` : ''}
                        </div>
                        <div className="mas-pequeno texto-3">
                          Fiado {pesos(f.monto)} · abonado {pesos(f.abonado)}
                        </div>
                      </div>
                      <div className="derecha">
                        <div className="negrita cifra">{pesos(f.saldo)}</div>
                        <div className="mas-pequeno texto-3">saldo</div>
                        <Boton
                          variante="primario"
                          tamano="sm"
                          style={{ marginTop: 6 }}
                          onClick={() => setFiadoAbono(f)}
                        >
                          Abonar
                        </Boton>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </>
      )}

      {hoja === 'venta' && <HojaVenta onCerrar={() => setHoja(null)} />}
      {hoja === 'gasto' && <HojaGasto onCerrar={() => setHoja(null)} />}
      {hoja === 'fiado' && <HojaFiado onCerrar={() => setHoja(null)} />}
      {fiadoAbono && <HojaAbono fiado={fiadoAbono} onCerrar={() => setFiadoAbono(null)} />}
      {hoja === 'corte' && <HojaCorte desdeInicial={rango.desde} hastaInicial={rango.hasta} onCerrar={() => setHoja(null)} />}
    </div>
  );
}

/* ===================== Hoja: registrar venta ===================== */
function HojaVenta({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const hoy = hoyBogota();
  const [modo, setModo] = useState<'productos' | 'monto'>('productos');
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [medio, setMedio] = useState('efectivo');
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const productos = useQuery({
    queryKey: ['productos-venta'],
    queryFn: () => api.get<{ productos: Producto[]; solo_venta: boolean }>('/app/productos'),
  });
  const lista = useMemo(() => (productos.data?.productos ?? []).filter((p) => p.activo !== false), [productos.data]);

  const lineas = Object.entries(cantidades).filter(([, n]) => n > 0);
  const totalProductos = lineas.reduce((s, [id, n]) => s + (lista.find((p) => p.id === id)?.precio_venta ?? 0) * n, 0);
  const unidades = lineas.reduce((s, [, n]) => s + n, 0);

  const cambiar = (id: string, n: number) =>
    setCantidades((prev) => {
      const copia = { ...prev };
      if (n <= 0) delete copia[id];
      else copia[id] = Math.min(999, n);
      return copia;
    });

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    let body: Record<string, unknown>;
    if (modo === 'productos') {
      if (lineas.length === 0) {
        setError('Agrega al menos un producto a la venta.');
        return;
      }
      body = {
        items: lineas.map(([producto_id, cantidad]) => ({ producto_id, cantidad })),
        medio_pago: medio,
        fecha,
        nota: nota.trim() || undefined,
      };
    } else {
      const valor = aNumeroTexto(monto);
      if (!Number.isFinite(valor) || valor <= 0) {
        setError('Escribe el monto de la venta.');
        return;
      }
      body = {
        monto: valor,
        descripcion: descripcion.trim() || undefined,
        medio_pago: medio,
        fecha,
      };
    }
    setEnviando(true);
    try {
      const r = await api.post<{ venta: { total: number }; alerta: string | null }>('/app/caja/ventas', body);
      toast.exito(`Venta registrada por ${pesos(r.venta.total)}.`);
      if (r.alerta) toast.info(r.alerta);
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Registrar venta"
      subtitulo="Anota lo que vendiste."
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-venta" cargando={enviando} icono={ShoppingBag}>
            {modo === 'productos' ? `Registrar venta${unidades > 0 ? ` · ${pesos(totalProductos)}` : ''}` : 'Registrar venta'}
          </Boton>
        </>
      }
    >
      <form id="form-venta" className="columna gap-16" onSubmit={guardar} noValidate>
        <Segmentado
          ariaLabel="Tipo de venta"
          valor={modo}
          onCambiar={setModo}
          opciones={[
            { valor: 'productos', etiqueta: 'Con productos', icono: ShoppingBag },
            { valor: 'monto', etiqueta: 'Solo monto', icono: Wallet },
          ]}
        />

        {error && <Alerta tipo="error">{error}</Alerta>}

        {modo === 'productos' ? (
          productos.isLoading ? (
            <Cargando texto="Cargando productos…" />
          ) : lista.length === 0 ? (
            <Alerta tipo="aviso">No tienes productos activos. Crea productos en Costos y precios o usa “Solo monto”.</Alerta>
          ) : (
            <div>
              <ListaCantidades productos={lista} cantidades={cantidades} onCambiar={cambiar} agrupar />
            </div>
          )
        ) : (
          <>
            <Campo etiqueta="Monto de la venta" requerido htmlFor="venta-monto">
              <DineroInput id="venta-monto" valor={monto} onCambiar={setMonto} placeholder="0" autoFocus />
            </Campo>
            <Campo etiqueta="¿Qué vendiste?" htmlFor="venta-desc" ayuda="Opcional.">
              <input
                id="venta-desc"
                className="control"
                placeholder="Ej.: venta de la tarde, domicilio, docena de panes"
                maxLength={160}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
              />
            </Campo>
          </>
        )}

        <div className="campo">
          <span className="campo-etiqueta">¿Cómo te pagaron?</span>
          <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
        </div>

        <Campo etiqueta="Fecha de la venta" requerido htmlFor="venta-fecha">
          <input id="venta-fecha" className="control" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>

        <Campo etiqueta="Nota" htmlFor="venta-nota">
          <input
            id="venta-nota"
            className="control"
            maxLength={240}
            placeholder="Opcional"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </Campo>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: registrar gasto ===================== */
function HojaGasto({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const hoy = hoyBogota();
  const [categoria, setCategoria] = useState('insumos');
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [medio, setMedio] = useState('efectivo');
  const [fecha, setFecha] = useState(hoy);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (descripcion.trim().length < 2) {
      setError('Escribe en qué fue el gasto.');
      return;
    }
    const valor = aNumeroTexto(monto);
    if (!Number.isFinite(valor) || valor <= 0) {
      setError('Escribe el monto del gasto.');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ gasto: { monto: number }; alerta: string | null }>('/app/caja/gastos', {
        categoria,
        descripcion: descripcion.trim(),
        monto: valor,
        medio_pago: medio,
        fecha,
      });
      toast.exito(`Gasto registrado por ${pesos(r.gasto.monto)}.`);
      if (r.alerta) toast.info(r.alerta);
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Registrar gasto"
      subtitulo="Insumos, servicios, arriendo u otros."
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-gasto" cargando={enviando} icono={NotebookPen}>
            Guardar gasto
          </Boton>
        </>
      }
    >
      <form id="form-gasto" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}
        <Campo etiqueta="Categoría" requerido htmlFor="gasto-categoria">
          <select id="gasto-categoria" className="control" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {CATEGORIAS_GASTO.map((c) => (
              <option key={c.valor} value={c.valor}>
                {c.etiqueta}
              </option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="¿En qué fue el gasto?" requerido htmlFor="gasto-desc">
          <input
            id="gasto-desc"
            className="control"
            maxLength={160}
            placeholder="Ej.: bulto de harina, pipa de gas, arriendo"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            autoFocus
          />
        </Campo>
        <Campo etiqueta="Monto" requerido htmlFor="gasto-monto">
          <DineroInput id="gasto-monto" valor={monto} onCambiar={setMonto} placeholder="0" />
        </Campo>
        <div className="campo">
          <span className="campo-etiqueta">¿Con qué lo pagaste?</span>
          <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
        </div>
        <Campo etiqueta="Fecha" requerido htmlFor="gasto-fecha">
          <input id="gasto-fecha" className="control" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: registrar fiado ===================== */
function HojaFiado({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const hoy = hoyBogota();
  const [cliente, setCliente] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (cliente.trim().length < 2) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    const valor = aNumeroTexto(monto);
    if (!Number.isFinite(valor) || valor <= 0) {
      setError('Escribe el monto fiado.');
      return;
    }
    setEnviando(true);
    try {
      await api.post('/app/caja/fiados', {
        cliente_nombre: cliente.trim(),
        whatsapp: whatsapp.trim() || undefined,
        monto: valor,
        fecha,
        nota: nota.trim() || undefined,
      });
      toast.exito(`Fiado registrado para ${cliente.trim()}.`);
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Registrar fiado"
      subtitulo="Para clientes que pagan después."
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-fiado" cargando={enviando} icono={HandCoins}>
            Guardar fiado
          </Boton>
        </>
      }
    >
      <form id="form-fiado" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}
        <Campo etiqueta="Nombre del cliente" requerido htmlFor="fiado-cliente">
          <input
            id="fiado-cliente"
            className="control"
            placeholder="Ej.: Doña Rosa"
            maxLength={80}
            value={cliente}
            onChange={(e) => setCliente(e.target.value)}
            autoFocus
          />
        </Campo>
        <Campo etiqueta="WhatsApp" htmlFor="fiado-whatsapp" ayuda="Opcional. Ej.: 300 123 4567">
          <input
            id="fiado-whatsapp"
            className="control"
            type="tel"
            inputMode="tel"
            placeholder="300 123 4567"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
          />
        </Campo>
        <div className="campo-fila">
          <Campo etiqueta="Monto fiado" requerido htmlFor="fiado-monto">
            <DineroInput id="fiado-monto" valor={monto} onCambiar={setMonto} placeholder="0" />
          </Campo>
          <Campo etiqueta="Fecha" requerido htmlFor="fiado-fecha">
            <input id="fiado-fecha" className="control" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Campo>
        </div>
        <Campo etiqueta="Nota" htmlFor="fiado-nota">
          <input
            id="fiado-nota"
            className="control"
            placeholder="Ej.: 6 panes y 2 gaseosas"
            maxLength={240}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </Campo>
        <p className="mas-pequeno texto-3">Entra como venta cuando el cliente pague.</p>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: abonar a un fiado ===================== */
function HojaAbono({ fiado, onCerrar }: { fiado: Fiado; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const hoy = hoyBogota();
  const [monto, setMonto] = useState(String(fiado.saldo));
  const [medio, setMedio] = useState('efectivo');
  const [fecha, setFecha] = useState(hoy);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const valor = aNumeroTexto(monto);
    if (!Number.isFinite(valor) || valor <= 0) {
      setError('Escribe el monto del abono.');
      return;
    }
    if (valor > fiado.saldo + 0.009) {
      setError(`El abono no puede superar el saldo pendiente (${pesos(fiado.saldo)}).`);
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ fiado: Fiado }>(`/app/fiados/${fiado.id}/abonos`, {
        monto: valor,
        medio_pago: medio,
        fecha,
      });
      toast.exito(
        r.fiado.estado === 'pagado'
          ? `¡Fiado de ${fiado.cliente_nombre} pagado por completo!`
          : `Abono registrado. Saldo pendiente: ${pesos(r.fiado.saldo)}.`,
      );
      await qc.invalidateQueries();
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo={`Abono de ${fiado.cliente_nombre}`}
      subtitulo={`Debe ${pesos(fiado.saldo)} de un fiado de ${pesos(fiado.monto)}.`}
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-abono" cargando={enviando} icono={HandCoins}>
            Registrar abono
          </Boton>
        </>
      }
    >
      <form id="form-abono" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}
        <Campo etiqueta="¿Cuánto abonó?" requerido htmlFor="abono-monto" ayuda={`Saldo pendiente: ${pesos(fiado.saldo)}.`}>
          <DineroInput id="abono-monto" valor={monto} onCambiar={setMonto} placeholder="0" autoFocus />
        </Campo>
        <div className="campo">
          <span className="campo-etiqueta">¿Con qué pagó?</span>
          <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
        </div>
        <Campo etiqueta="Fecha del abono" requerido htmlFor="abono-fecha">
          <input id="abono-fecha" className="control" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: corte de caja ===================== */
function HojaCorte({
  desdeInicial,
  hastaInicial,
  onCerrar,
}: {
  desdeInicial: string;
  hastaInicial: string;
  onCerrar: () => void;
}) {
  const toast = useToast();
  const [desde, setDesde] = useState(desdeInicial);
  const [hasta, setHasta] = useState(hastaInicial);
  const [descargando, setDescargando] = useState(false);

  const corte = useQuery({
    queryKey: ['corte', desde, hasta],
    queryFn: () => api.get<CorteCaja>(`/app/caja/corte${qs({ desde, hasta })}`),
    enabled: Boolean(desde && hasta) && desde <= hasta,
  });

  const descargar = async () => {
    setDescargando(true);
    try {
      await descargarArchivo(`/app/caja/corte.csv${qs({ desde, hasta })}`, `corte-${desde}-a-${hasta}.csv`);
      toast.exito('Corte descargado en CSV.');
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setDescargando(false);
    }
  };

  const d = corte.data;

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Corte de caja"
      subtitulo="Elige el rango de fechas y descarga el reporte."
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cerrar
          </Boton>
          <Boton variante="primario" icono={Download} cargando={descargando} onClick={descargar} disabled={!d}>
            Descargar CSV
          </Boton>
        </>
      }
    >
      <div className="campo-fila">
        <Campo etiqueta="Desde" requerido htmlFor="corte-desde">
          <input id="corte-desde" className="control" type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
        </Campo>
        <Campo etiqueta="Hasta" requerido htmlFor="corte-hasta">
          <input id="corte-hasta" className="control" type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
        </Campo>
      </div>

      {desde > hasta && <Alerta tipo="aviso">La fecha inicial no puede ser posterior a la final.</Alerta>}

      {desde <= hasta &&
        (corte.isLoading ? (
          <Cargando texto="Armando el corte…" />
        ) : corte.error || !d ? (
          <ErrorCaja error={corte.error} onReintentar={() => corte.refetch()} />
        ) : (
          <>
            <div className="grid grid-kpi">
              <Kpi etiqueta="Ingresos" valor={pesos(d.totales.ventas_total)} tono="verde" />
              <Kpi etiqueta="Gastos" valor={pesos(d.totales.gastos_total)} tono="rojo" />
              <Kpi
                etiqueta={d.totales.disponible < 0 ? 'Faltante' : 'Disponible'}
                valor={pesos(d.totales.disponible < 0 ? Math.abs(d.totales.disponible) : d.totales.disponible)}
                tono={d.totales.disponible < 0 ? 'rojo' : 'azul'}
              />
              <Kpi etiqueta="Fiados por cobrar" valor={pesos(d.totales.fiados_por_cobrar)} />
            </div>

            <div className="grid grid-2">
              <div>
                <div className="etiqueta-seccion" style={{ marginBottom: 8 }}>
                  Ventas por medio
                </div>
                <div className="columna gap-8">
                  {d.ventas_por_medio.filter((m) => m.total > 0).length === 0 ? (
                    <span className="mas-pequeno texto-3">Sin ventas en el rango.</span>
                  ) : (
                    d.ventas_por_medio
                      .filter((m) => m.total > 0)
                      .map((m) => (
                        <div key={m.medio} className="flex entre mas-pequeno">
                          <span>{etiquetaMedio(m.medio)}</span>
                          <strong className="cifra">{pesos(m.total)}</strong>
                        </div>
                      ))
                  )}
                </div>
              </div>
              <div>
                <div className="etiqueta-seccion" style={{ marginBottom: 8 }}>
                  Gastos por categoría
                </div>
                <div className="columna gap-8">
                  {d.gastos_por_categoria.filter((g) => g.total > 0).length === 0 ? (
                    <span className="mas-pequeno texto-3">Sin gastos en el rango.</span>
                  ) : (
                    d.gastos_por_categoria
                      .filter((g) => g.total > 0)
                      .map((g) => (
                        <div key={g.categoria} className="flex entre mas-pequeno">
                          <span>{etiquetaCategoriaGasto(g.categoria)}</span>
                          <strong className="cifra">{pesos(g.total)}</strong>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="etiqueta-seccion" style={{ marginBottom: 6 }}>
                Movimientos ({d.movimientos.length})
              </div>
              {d.movimientos.length === 0 ? (
                <span className="mas-pequeno texto-3">No hubo movimientos en estas fechas.</span>
              ) : (
                <div className="tabla-envoltura">
                  <table className="tabla">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Detalle</th>
                        <th>Medio / categoría</th>
                        <th className="num">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.movimientos.map((m) => (
                        <tr key={`${m.tipo}-${m.id}`}>
                          <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(m.fecha)}</td>
                          <td>
                            <strong>{m.descripcion}</strong>
                            <div className="mas-pequeno texto-3">
                              {m.tipo === 'venta' ? etiquetaOrigen(m.origen) : 'Gasto'}
                              {m.registrado_por_nombre ? ` · ${m.registrado_por_nombre}` : ''}
                            </div>
                          </td>
                          <td>{m.tipo === 'venta' ? etiquetaMedio(m.medio_pago) : etiquetaCategoriaGasto(m.categoria)}</td>
                          <td className={cx('num negrita', m.tipo === 'venta' ? 'texto-verde' : 'texto-rojo')}>
                            {m.tipo === 'venta' ? '+' : '−'} {pesos(m.monto)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {d.fiados_pendientes.length > 0 && (
              <div>
                <div className="etiqueta-seccion" style={{ marginBottom: 6 }}>
                  Fiados pendientes ({d.fiados_pendientes.length})
                </div>
                <div className="tabla-envoltura">
                  <table className="tabla">
                    <thead>
                      <tr>
                        <th>Cliente</th>
                        <th>Desde</th>
                        <th className="num">Monto</th>
                        <th className="num">Abonado</th>
                        <th className="num">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.fiados_pendientes.map((f) => (
                        <tr key={f.id}>
                          <td>
                            <strong>{f.cliente_nombre}</strong>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(f.fecha)}</td>
                          <td className="num">{pesos(f.monto)}</td>
                          <td className="num">{pesos(f.abonado)}</td>
                          <td className="num negrita">{pesos(f.saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ))}
      <p className="mas-pequeno texto-3">El CSV se abre en Excel o Google Sheets.</p>
    </Hoja>
  );
}
