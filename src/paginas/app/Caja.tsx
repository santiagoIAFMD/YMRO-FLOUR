import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  CalendarRange,
  Check,
  Download,
  FileSpreadsheet,
  HandCoins,
  Minus,
  NotebookPen,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react';
import { api, descargarArchivo, mensajeError, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fechaCorta, hoyBogota, lunesDe, sumarDias } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import {
  CATEGORIAS_GASTO,
  MEDIOS,
  etiquetaCategoriaGasto,
  etiquetaCategoriaProducto,
  etiquetaMedio,
  etiquetaOrigen,
  pesos,
} from '../../lib/formato';
import type { CajaResumen, CorteCaja, Fiado, ProductoVentaCaja } from '../../lib/tipos';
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
import { BarraDato, GraficaSemana } from '../../componentes/datos';
import { useToast } from '../../componentes/Toast';
import { fechaCortaConHoy } from './comunes';

function rangoSemana(fecha: string): { desde: string; hasta: string } {
  const desde = lunesDe(fecha);
  return { desde, hasta: sumarDias(desde, 6) };
}

export function PaginaCaja() {
  useTitulo('Caja');
  const { usuario } = useAuth();
  const esDueno = usuario?.rol === 'dueno';
  const [semana, setSemana] = useState(() => lunesDe(hoyBogota()));
  const [hoja, setHoja] = useState<'venta' | 'gasto' | 'fiado' | 'corte' | null>(null);
  const [fiadoAbono, setFiadoAbono] = useState<Fiado | null>(null);
  const [fiadoAumento, setFiadoAumento] = useState<Fiado | null>(null);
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
          {esDueno && (
            <Link to="/app/estadisticas" className="btn btn-secundario">
              <BarChart3 size={18} aria-hidden /> Estadísticas
            </Link>
          )}
          <Boton variante="secundario" icono={FileSpreadsheet} onClick={() => setHoja('corte')}>
            Corte de caja
          </Boton>
          <Boton variante="secundario" icono={NotebookPen} onClick={() => setHoja('gasto')}>
            Gasto
          </Boton>
          <Boton
            variante="primario"
            tamano="lg"
            className="btn-venta-principal"
            icono={Plus}
            onClick={() => setHoja('venta')}
          >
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
                  <Boton
                    variante="primario"
                    tamano="lg"
                    className="btn-venta-principal"
                    icono={Plus}
                    onClick={() => setHoja('venta')}
                  >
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
                        <div className="flex gap-6 envolver" style={{ marginTop: 6, justifyContent: 'flex-end' }}>
                          <Boton variante="secundario" tamano="sm" onClick={() => setFiadoAumento(f)}>
                            Fiar más
                          </Boton>
                          <Boton variante="primario" tamano="sm" onClick={() => setFiadoAbono(f)}>
                            Abonar
                          </Boton>
                        </div>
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
      {fiadoAumento && <HojaAumento fiado={fiadoAumento} onCerrar={() => setFiadoAumento(null)} />}
      {hoja === 'corte' && <HojaCorte desdeInicial={rango.desde} hastaInicial={rango.hasta} onCerrar={() => setHoja(null)} />}
    </div>
  );
}

/* ===================== Hoja: registrar venta ===================== */
const CLAVE_SEGUIR_ABIERTA = 'ymro_venta_seguir_abierta';
const MAX_UNIDADES_PRODUCTO = 999;
const MAX_MONTO_VENTA = 999999999;
const ORDEN_CATEGORIAS = ['panaderia', 'reposteria', 'bebida', 'otro'];

interface UltimaVenta {
  total: number;
  cambio: number;
}

function redondear2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Minúsculas y sin tildes, para buscar "alm" y encontrar "Almojábana". */
function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Busca coincidencias por prefijo (primero) y por texto contenido, sin importar tildes ni mayúsculas. */
function buscarProductos(
  productos: ProductoVentaCaja[],
  consulta: string,
): { filtrados: ProductoVentaCaja[]; sugerencias: ProductoVentaCaja[] } {
  const q = normalizarBusqueda(consulta);
  if (!q) return { filtrados: productos, sugerencias: [] };
  const tokens = q.split(/\s+/).filter(Boolean);
  const conPuntaje: Array<{ producto: ProductoVentaCaja; puntos: number; indice: number }> = [];
  productos.forEach((producto, indice) => {
    const nombre = normalizarBusqueda(producto.nombre);
    const palabras = nombre.split(/\s+/);
    let peor: number | null = null;
    for (const token of tokens) {
      let puntos: number | null = null;
      if (nombre.startsWith(token)) puntos = 0;
      else if (palabras.some((palabra) => palabra.startsWith(token))) puntos = 1;
      else if (nombre.includes(token)) puntos = 2;
      if (puntos === null) return;
      peor = peor === null ? puntos : Math.max(peor, puntos);
    }
    conPuntaje.push({ producto, puntos: peor ?? 0, indice });
  });
  conPuntaje.sort((a, b) => a.puntos - b.puntos || a.indice - b.indice);
  return {
    filtrados: conPuntaje.map((c) => c.producto),
    sugerencias: conPuntaje
      .filter((c) => c.puntos <= 1)
      .slice(0, 4)
      .map((c) => c.producto),
  };
}

function agruparProductos(productos: ProductoVentaCaja[]): Array<{ categoria: string; productos: ProductoVentaCaja[] }> {
  const mapa = new Map<string, ProductoVentaCaja[]>();
  for (const p of productos) {
    const categoria = ORDEN_CATEGORIAS.includes(p.categoria) ? p.categoria : 'otro';
    if (!mapa.has(categoria)) mapa.set(categoria, []);
    mapa.get(categoria)!.push(p);
  }
  return ORDEN_CATEGORIAS.filter((c) => mapa.has(c)).map((categoria) => ({
    categoria,
    productos: mapa.get(categoria)!,
  }));
}

/** Parte un nombre para resaltar la parte que coincide con la búsqueda. */
function partirCoincidencia(nombre: string, consulta: string): { antes: string; coincide: string; despues: string } | null {
  const q = normalizarBusqueda(consulta);
  if (!q) return null;
  const norma = normalizarBusqueda(nombre);
  if (norma.length !== nombre.length) return null;
  const i = norma.indexOf(q);
  if (i < 0) return null;
  return {
    antes: nombre.slice(0, i),
    coincide: nombre.slice(i, i + q.length),
    despues: nombre.slice(i + q.length),
  };
}

function NombreResaltado({ nombre, consulta }: { nombre: string; consulta: string }) {
  const partes = partirCoincidencia(nombre, consulta);
  if (!partes) return <>{nombre}</>;
  return (
    <>
      {partes.antes}
      <mark className="venta-coincidencia">{partes.coincide}</mark>
      {partes.despues}
    </>
  );
}

function HojaVenta({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [paso, setPaso] = useState<'productos' | 'pago'>('productos');
  const [modo, setModo] = useState<'productos' | 'monto'>('productos');
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [busqueda, setBusqueda] = useState('');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [medio, setMedio] = useState('efectivo');
  const [fecha, setFecha] = useState(() => hoyBogota());
  const [nota, setNota] = useState('');
  const [recibido, setRecibido] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [seguirAbierta, setSeguirAbierta] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_SEGUIR_ABIERTA) === '1';
    } catch {
      return false;
    }
  });
  const [ultimaVenta, setUltimaVenta] = useState<UltimaVenta | null>(null);
  const buscadorRef = useRef<HTMLInputElement>(null);

  const productos = useQuery({
    queryKey: ['productos-venta'],
    queryFn: () => api.get<{ productos: ProductoVentaCaja[] }>('/app/caja/productos-venta'),
  });
  const lista = useMemo(() => productos.data?.productos ?? [], [productos.data]);
  const porId = useMemo(() => new Map(lista.map((p) => [p.id, p])), [lista]);

  const lineas = useMemo(
    () => Object.entries(cantidades).filter(([id, n]) => n > 0 && porId.has(id)),
    [cantidades, porId],
  );
  const unidades = lineas.reduce((s, [, n]) => s + n, 0);
  const totalProductos = redondear2(
    lineas.reduce((s, [id, n]) => s + (porId.get(id)?.precio_venta ?? 0) * n, 0),
  );
  const montoNum = aNumeroTexto(monto);
  const total =
    modo === 'productos'
      ? totalProductos
      : Number.isFinite(montoNum) && montoNum > 0
        ? redondear2(montoNum)
        : 0;

  const { filtrados, sugerencias } = useMemo(() => buscarProductos(lista, busqueda), [lista, busqueda]);
  const grupos = useMemo(() => agruparProductos(filtrados), [filtrados]);

  const hoy = hoyBogota();

  useEffect(() => {
    if (paso === 'productos' && modo === 'productos' && ultimaVenta) buscadorRef.current?.focus();
  }, [paso, modo, ultimaVenta]);

  // En la ventana de pago, el total y el monto recibido se recalculan en vivo.
  const recibidoTexto = recibido.trim();
  const recibidoNum = recibidoTexto === '' ? NaN : aNumeroTexto(recibido);
  const recibidoValido = Number.isFinite(recibidoNum) && recibidoNum > 0;
  const insuficiente = recibidoValido && recibidoNum + 0.009 < total;
  const cambioCalculado = recibidoValido && !insuficiente ? redondear2(recibidoNum - total) : 0;

  const cambiar = (id: string, n: number) =>
    setCantidades((prev) => {
      const copia = { ...prev };
      const valor = Math.max(0, Math.min(MAX_UNIDADES_PRODUCTO, Math.floor(n) || 0));
      if (valor <= 0) delete copia[id];
      else copia[id] = valor;
      return copia;
    });

  const limpiarBusqueda = () => {
    setBusqueda('');
    buscadorRef.current?.focus();
  };

  const cambiarSeguirAbierta = (valor: boolean) => {
    setSeguirAbierta(valor);
    try {
      localStorage.setItem(CLAVE_SEGUIR_ABIERTA, valor ? '1' : '0');
    } catch {
      /* sin almacenamiento: solo queda para esta ventana */
    }
  };

  const confirmar = () => {
    setError(null);
    if (modo === 'productos') {
      if (lineas.length === 0) {
        setError('Agrega al menos un producto a la venta.');
        return;
      }
      if (lineas.length > 60) {
        setError('Una venta no puede llevar tantos productos distintos.');
        return;
      }
    } else {
      if (!Number.isFinite(montoNum) || montoNum < 1) {
        setError('Escribe el monto de la venta.');
        return;
      }
      if (montoNum > MAX_MONTO_VENTA) {
        setError('El monto de la venta es demasiado alto.');
        return;
      }
      const texto = descripcion.trim();
      if (texto && texto.length < 4) {
        setError('La descripción es demasiado corta.');
        return;
      }
      if (texto.length > 100) {
        setError('La descripción es demasiado larga.');
        return;
      }
    }
    setFecha(hoyBogota());
    setRecibido('');
    setPaso('pago');
  };

  const registrar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const hoyActual = hoyBogota();
    if (!fecha) {
      setError('Escribe la fecha de la venta.');
      return;
    }
    if (fecha !== hoyActual) {
      setError(
        fecha < hoyActual
          ? 'La fecha de la venta no puede ser anterior a hoy.'
          : 'La fecha de la venta no puede ser futura; debe ser la de hoy.',
      );
      return;
    }
    const notaTexto = nota.trim();
    if (notaTexto && notaTexto.length < 3) {
      setError('La nota es demasiado corta.');
      return;
    }
    if (notaTexto.length > 200) {
      setError('La nota es demasiado larga.');
      return;
    }
    if (modo === 'productos') {
      if (lineas.length === 0) {
        setError('Agrega al menos un producto a la venta.');
        return;
      }
    } else {
      if (!Number.isFinite(montoNum) || montoNum < 1 || montoNum > MAX_MONTO_VENTA) {
        setError('Revisa el monto de la venta.');
        return;
      }
      const texto = descripcion.trim();
      if (texto && (texto.length < 4 || texto.length > 100)) {
        setError('Revisa la descripción de la venta.');
        return;
      }
    }
    if (recibidoTexto !== '') {
      if (!recibidoValido) {
        setError('Escribe un monto recibido válido.');
        return;
      }
      if (insuficiente) {
        setError(`Lo recibido no alcanza para el total: faltan ${pesos(total - recibidoNum)}.`);
        return;
      }
    }

    const body: Record<string, unknown> = { medio_pago: medio, fecha };
    if (notaTexto) body.nota = notaTexto;
    if (modo === 'productos') {
      body.items = lineas.map(([producto_id, cantidad]) => ({ producto_id, cantidad }));
    } else {
      body.monto = redondear2(montoNum);
      body.descripcion = descripcion.trim();
    }

    setEnviando(true);
    try {
      const r = await api.post<{ venta: { total: number }; alerta: string | null }>('/app/caja/ventas', body);
      const cambioEntregado = recibidoValido && recibidoNum + 0.009 >= r.venta.total ? redondear2(recibidoNum - r.venta.total) : 0;
      await qc.invalidateQueries();
      toast.exito(`Venta registrada por ${pesos(r.venta.total)}.`);
      if (r.alerta) toast.info(r.alerta);
      if (seguirAbierta) {
        setUltimaVenta({ total: r.venta.total, cambio: cambioEntregado });
        setCantidades({});
        setBusqueda('');
        setMonto('');
        setDescripcion('');
        setNota('');
        setRecibido('');
        setFecha(hoyBogota());
        setError(null);
        setPaso('productos');
      } else {
        onCerrar();
      }
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const filaProducto = (p: ProductoVentaCaja) => {
    const n = cantidades[p.id] ?? 0;
    return (
      <div key={p.id} className={cx('publico-producto', 'venta-producto', n > 0 && 'venta-producto-activo')}>
        <div className="crecer">
          <div className="publico-producto-nombre">
            <NombreResaltado nombre={p.nombre} consulta={busqueda} />
          </div>
          <div className="publico-producto-precio">
            {pesos(p.precio_venta)}
            {n > 0 && <span className="venta-producto-subtotal"> · subtotal {pesos(n * p.precio_venta)}</span>}
          </div>
        </div>
        <div className="pasos-cantidad pasos-venta">
          <button
            type="button"
            onClick={() => cambiar(p.id, n - 1)}
            disabled={n <= 0}
            aria-label={`Quitar uno de ${p.nombre}`}
          >
            <Minus size={16} aria-hidden />
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            className="cantidad-campo"
            value={n === 0 ? '' : String(n)}
            placeholder="0"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const digitos = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
              cambiar(p.id, digitos === '' ? 0 : Math.min(MAX_UNIDADES_PRODUCTO, Number(digitos)));
            }}
            aria-label={`Cantidad de ${p.nombre} (puedes escribirla)`}
          />
          <button
            type="button"
            className={cx(n === 0 && 'agregar-venta')}
            onClick={() => cambiar(p.id, n + 1)}
            disabled={n >= MAX_UNIDADES_PRODUCTO}
            aria-label={n === 0 ? `Agregar ${p.nombre}` : `Agregar uno más de ${p.nombre}`}
          >
            <Plus size={16} aria-hidden />
          </button>
        </div>
      </div>
    );
  };

  const resumenProductos = lineas
    .map(([id, n]) => `${n} × ${porId.get(id)?.nombre ?? 'Producto'}`)
    .join(' · ');

  return (
    <>
      <Hoja
        abierto
        onCerrar={onCerrar}
        titulo="Registrar venta"
        subtitulo={modo === 'productos' ? 'Busca el producto y ajusta la cantidad.' : 'Escribe el monto y qué vendiste.'}
        ancho="ancha"
        cerrarConEscape={paso !== 'pago'}
        pie={
          <>
            <div className="venta-pie-resumen" aria-live="polite">
              <span className="mas-pequeno texto-2">
                {modo === 'productos'
                  ? `${unidades} ${unidades === 1 ? 'unidad' : 'unidades'} · ${lineas.length} ${lineas.length === 1 ? 'producto' : 'productos'}`
                  : 'Venta por monto'}
              </span>
              <strong className="cifra">{pesos(total)}</strong>
            </div>
            <Boton variante="fantasma" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton
              variante="primario"
              tamano="lg"
              icono={Check}
              onClick={confirmar}
              disabled={enviando || paso === 'pago'}
            >
              Confirmar
            </Boton>
          </>
        }
      >
        <Segmentado
          ariaLabel="Tipo de venta"
          valor={modo}
          onCambiar={(nuevo) => {
            setModo(nuevo);
            setError(null);
          }}
          opciones={[
            { valor: 'productos', etiqueta: 'Con productos', icono: ShoppingBag },
            { valor: 'monto', etiqueta: 'Solo monto', icono: Wallet },
          ]}
        />

        <label className={cx('casilla', 'check-seguir', seguirAbierta && 'casilla-activa')}>
          <input
            id="venta-seguir-abierta"
            type="checkbox"
            checked={seguirAbierta}
            onChange={(e) => cambiarSeguirAbierta(e.target.checked)}
          />
          <span>
            <strong>Dejar abierta para varias ventas</strong>
            <span className="campo-ayuda">Al registrar una venta, la ventana queda lista para la siguiente.</span>
          </span>
        </label>

        {ultimaVenta && (
          <Alerta tipo="exito">
            Última venta registrada: <strong className="cifra">{pesos(ultimaVenta.total)}</strong>.
            {ultimaVenta.cambio > 0 && (
              <>
                {' '}
                Cambio entregado: <strong className="cifra">{pesos(ultimaVenta.cambio)}</strong>.
              </>
            )}
          </Alerta>
        )}

        {error && <Alerta tipo="error">{error}</Alerta>}

        {modo === 'productos' ? (
          productos.isLoading ? (
            <Cargando texto="Cargando productos…" />
          ) : productos.error ? (
            <ErrorCaja error={productos.error} onReintentar={() => productos.refetch()} />
          ) : lista.length === 0 ? (
            <Alerta tipo="aviso">
              No tienes productos activos en tu catálogo. Créalos en Costos y precios o usa “Solo monto”.
            </Alerta>
          ) : (
            <>
              <div className="buscador-venta">
                <Search size={20} aria-hidden className="buscador-venta-icono" />
                <input
                  ref={buscadorRef}
                  id="venta-buscar"
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  className="buscador-venta-input"
                  placeholder="Buscar producto"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  maxLength={60}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label="Buscar producto por nombre"
                  aria-controls="venta-lista-productos"
                />
                <button
                  type="button"
                  className={cx('buscador-venta-limpiar', busqueda !== '' && 'activo')}
                  onClick={limpiarBusqueda}
                  disabled={busqueda === ''}
                  aria-label="Borrar búsqueda"
                  title="Borrar todo el texto"
                >
                  <X size={20} strokeWidth={3} aria-hidden />
                </button>
              </div>

              {busqueda.trim() !== '' && sugerencias.length > 0 && (
                <div className="venta-sugerencias" aria-live="polite">
                  <span className="venta-sugerencias-titulo">
                    {sugerencias.length === 1 ? 'Sugerencia' : 'Sugerencias'}
                  </span>
                  <div className="venta-sugerencias-chips">
                    {sugerencias.map((p) => {
                      const n = cantidades[p.id] ?? 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={cx('venta-sugerencia', n > 0 && 'activa')}
                          onClick={() => cambiar(p.id, n + 1)}
                          aria-label={`Agregar ${p.nombre} a la venta`}
                        >
                          <Plus size={14} aria-hidden />
                          <span>{p.nombre}</span>
                          {n > 0 && <span className="venta-sugerencia-cuenta">{n}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filtrados.length === 0 ? (
                <div className="venta-sin-resultados">
                  <p>No encontramos productos con «{busqueda.trim()}».</p>
                  <Boton variante="secundario" icono={X} onClick={limpiarBusqueda}>
                    Borrar búsqueda
                  </Boton>
                </div>
              ) : (
                <div className="venta-lista" id="venta-lista-productos">
                  {grupos.map((grupo) => (
                    <div key={grupo.categoria}>
                      <div className="categoria-titulo">{etiquetaCategoriaProducto(grupo.categoria)}</div>
                      <div className="lista">{grupo.productos.map(filaProducto)}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )
        ) : (
          <>
            <Campo etiqueta="Monto de la venta" requerido htmlFor="venta-monto">
              <DineroInput id="venta-monto" valor={monto} onCambiar={setMonto} placeholder="0" autoFocus maxDigitos={9} />
            </Campo>
            <Campo etiqueta="¿Qué vendiste?" htmlFor="venta-desc" ayuda="Opcional.">
              <input
                id="venta-desc"
                className="control"
                placeholder="Escribe qué vendiste"
                maxLength={100}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
              />
            </Campo>
          </>
        )}
      </Hoja>

      {paso === 'pago' && (
        <Hoja
          abierto
          onCerrar={() => {
            setError(null);
            setPaso('productos');
          }}
          titulo="Cobrar venta"
          subtitulo="Revisa el total y cómo te pagaron."
          pie={
            <>
              <Boton
                variante="fantasma"
                icono={ArrowLeft}
                onClick={() => {
                  setError(null);
                  setPaso('productos');
                }}
              >
                Volver
              </Boton>
              <Boton variante="primario" type="submit" form="form-venta-pago" cargando={enviando} icono={ShoppingBag}>
                Registrar venta
              </Boton>
            </>
          }
        >
          <form id="form-venta-pago" className="columna gap-16" onSubmit={registrar} noValidate>
            <div className="venta-cobro-resumen">
              <span className="etiqueta-seccion">Total a cobrar</span>
              <div className="venta-cobro-total cifra">{pesos(total)}</div>
              <div className="venta-cobro-detalle">
                {modo === 'productos' ? resumenProductos : descripcion.trim() || 'Venta sin detalle'}
              </div>
            </div>

            {error && <Alerta tipo="error">{error}</Alerta>}

            <div className="campo">
              <span className="campo-etiqueta">¿Cómo te pagaron?</span>
              <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
            </div>

            <Campo
              etiqueta="Monto recibido"
              htmlFor="venta-recibido"
              ayuda="Opcional. Si te pagaron en efectivo, escribe cuánto te dieron."
            >
              <DineroInput
                id="venta-recibido"
                valor={recibido}
                onCambiar={setRecibido}
                placeholder="0"
                maxDigitos={9}
              />
            </Campo>

            <div
              className={cx(
                'venta-cambio',
                insuficiente ? 'venta-cambio-falta' : recibidoValido ? 'venta-cambio-ok' : 'venta-cambio-neutro',
              )}
              aria-live="polite"
              role="status"
            >
              <div>
                <div className="venta-cambio-etiqueta">{insuficiente ? 'Falta por cubrir' : 'Cambio'}</div>
                <div className="mas-pequeno texto-2">
                  {recibidoTexto === ''
                    ? 'Escribe lo que te dieron para calcular el cambio.'
                    : !recibidoValido
                      ? 'Revisa el monto recibido.'
                      : insuficiente
                        ? `Lo recibido no alcanza para el total de ${pesos(total)}.`
                        : recibidoNum === total
                          ? 'Pagó con el monto exacto.'
                          : `Recibiste ${pesos(recibidoNum)} de ${pesos(total)}.`}
                </div>
              </div>
              <strong className="venta-cambio-valor cifra">
                {insuficiente ? pesos(total - recibidoNum) : pesos(cambioCalculado)}
              </strong>
            </div>

            <Campo etiqueta="Fecha de la venta" requerido htmlFor="venta-fecha" ayuda="Solo puedes registrar ventas de hoy.">
              <input
                id="venta-fecha"
                className="control"
                type="date"
                min={hoy}
                max={hoy}
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
              />
            </Campo>

            <Campo etiqueta="Nota" htmlFor="venta-nota" ayuda="Opcional.">
              <input
                id="venta-nota"
                className="control"
                maxLength={200}
                placeholder="Agrega una nota si hace falta"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
            </Campo>
          </form>
        </Hoja>
      )}
    </>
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
          <DineroInput id="gasto-monto" valor={monto} onCambiar={setMonto} placeholder="0" maxDigitos={9} />
        </Campo>
        <div className="campo">
          <span className="campo-etiqueta">¿Con qué lo pagaste?</span>
          <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
          <p className="mas-pequeno texto-3" style={{ margin: '6px 0 0' }}>
            Así se sabe si el dinero salió de la caja o de una cuenta.
          </p>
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
            <DineroInput id="fiado-monto" valor={monto} onCambiar={setMonto} placeholder="0" maxDigitos={9} />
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
            maxLength={200}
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
function HojaAumento({ fiado, onCerrar }: { fiado: Fiado; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [monto, setMonto] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const valor = aNumeroTexto(monto);
    if (!Number.isFinite(valor) || valor <= 0) {
      setError('Escribe cuánto más le vas a fiar.');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ fiado: Fiado }>(`/app/fiados/${fiado.id}/aumentos`, {
        monto: valor,
        nota: nota.trim() || undefined,
      });
      toast.exito(`Listo. ${fiado.cliente_nombre} ahora debe ${pesos(r.fiado.saldo)}.`);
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
      titulo={`Fiar más a ${fiado.cliente_nombre}`}
      subtitulo={`Hoy debe ${pesos(fiado.saldo)}. Lo nuevo se suma a este mismo fiado.`}
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-aumento" cargando={enviando} icono={Plus}>
            Sumar al fiado
          </Boton>
        </>
      }
    >
      <form id="form-aumento" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}
        <Campo etiqueta="¿Cuánto más le fías?" requerido htmlFor="aumento-monto" ayuda={`Saldo actual: ${pesos(fiado.saldo)}. `}>
          <DineroInput id="aumento-monto" valor={monto} onCambiar={setMonto} placeholder="0" autoFocus maxDigitos={9} />
        </Campo>
        <Campo etiqueta="Nota" htmlFor="aumento-nota" ayuda="Opcional.">
          <input
            id="aumento-nota"
            className="control"
            maxLength={200}
            placeholder="Qué le fiaste"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </Campo>
      </form>
    </Hoja>
  );
}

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
          <DineroInput id="abono-monto" valor={monto} onCambiar={setMonto} placeholder="0" autoFocus maxDigitos={9} />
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
      await descargarArchivo(`/app/caja/corte.xls${qs({ desde, hasta })}`, `corte-${desde}-a-${hasta}.xls`);
      toast.exito('Corte descargado.');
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
            Descargar corte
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
            <div className="grid grid-kpi corte-kpis">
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
                <div className="etiqueta-seccion tono-verde" style={{ marginBottom: 8 }}>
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
                <div className="etiqueta-seccion tono-rojo" style={{ marginBottom: 8 }}>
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
                <div className="lista">
                  {d.movimientos.map((m) => (
                    <div key={`${m.tipo}-${m.id}`} className="lista-item">
                      <div className="crecer">
                        <div className="lista-titulo">{m.descripcion}</div>
                        <div className="lista-sub">
                          {fechaCorta(m.fecha, true)}
                          {' · '}
                          {m.tipo === 'venta'
                            ? etiquetaMedio(m.medio_pago)
                            : `${etiquetaMedio(m.medio_pago)} · ${etiquetaCategoriaGasto(m.categoria)}`}
                        </div>
                        <div className="mas-pequeno texto-3">
                          {m.tipo === 'venta' ? etiquetaOrigen(m.origen) : 'Gasto'}
                          {m.registrado_por_nombre ? ` · ${m.registrado_por_nombre}` : ''}
                        </div>
                      </div>
                      <div className={cx('negrita cifra', m.tipo === 'venta' ? 'texto-verde' : 'texto-rojo')} style={{ whiteSpace: 'nowrap' }}>
                        {m.tipo === 'venta' ? '+' : '−'} {pesos(m.monto)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {d.fiados_pendientes.length > 0 && (
              <div>
                <div className="etiqueta-seccion" style={{ marginBottom: 6 }}>
                  Fiados pendientes ({d.fiados_pendientes.length})
                </div>
                <div className="lista">
                  {d.fiados_pendientes.map((f) => (
                    <div key={f.id} className="lista-item">
                      <div className="crecer">
                        <div className="lista-titulo">{f.cliente_nombre}</div>
                        <div className="lista-sub">
                          Desde {fechaCorta(f.fecha, true)} · fiado {pesos(f.monto)} · abonado {pesos(f.abonado)}
                        </div>
                      </div>
                      <div className="derecha">
                        <div className="negrita cifra" style={{ whiteSpace: 'nowrap' }}>{pesos(f.saldo)}</div>
                        <div className="mas-pequeno texto-3">saldo</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ))}
      <p className="mas-pequeno texto-3">El archivo se abre en Excel.</p>
    </Hoja>
  );
}
