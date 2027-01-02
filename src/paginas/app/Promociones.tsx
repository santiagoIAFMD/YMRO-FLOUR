import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BellRing,
  ChevronDown,
  Copy,
  Info,
  Megaphone,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import { api, mensajeError, urlPedidosPanaderia } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fechaCorta } from '../../lib/fechas';
import { copiarTexto, useTitulo } from '../../lib/hooks';
import { pesos, porcentaje, mostrarWhatsapp } from '../../lib/formato';
import type { Campana, Cliente, ConfigCuenta, DetalleCampana, Producto, ProductoDetalle } from '../../lib/tipos';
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
  Truco,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { coincidenciasCliente } from './Clientes';

interface RespuestaCampanas {
  campanas: Campana[];
  campanas_hoy: number;
  limite_campanas_dia: number;
  clientes_aceptan: number;
}

export function PaginaPromociones() {
  useTitulo('Promociones');
  const { usuario } = useAuth();
  const toast = useToast();
  const [nuevaAbierta, setNuevaAbierta] = useState(false);
  const [copiadoEnlace, setCopiadoEnlace] = useState(false);

  const campanas = useQuery({
    queryKey: ['campanas'],
    queryFn: () => api.get<RespuestaCampanas>('/app/campanas'),
  });
  const config = useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<{ config: ConfigCuenta }>('/app/config'),
  });

  const d = campanas.data;
  const cuentaId = usuario?.cuenta?.id ?? '';
  const nombreCuenta = usuario?.cuenta?.nombre ?? 'Mi panadería';
  const enlacePedidos = cuentaId ? urlPedidosPanaderia(cuentaId) : '';
  const pedidosActivos = Boolean(
    config.data?.config.pedidos_remotos_activo && config.data?.config.whatsapp_pedidos,
  );

  const copiarEnlacePedidos = async () => {
    const ok = await copiarTexto(enlacePedidos);
    setCopiadoEnlace(ok);
    if (ok) toast.exito('Enlace de pedidos copiado.');
    else toast.error('No pudimos copiar el enlace.');
  };

  const compartirEnlacePedidos = async () => {
    if (!enlacePedidos) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: nombreCuenta,
          text: '¿Quieres apartar productos para recoger? Pide aquí:',
          url: enlacePedidos,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await copiarEnlacePedidos();
  };

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Crecimiento</span>
          <h1>Promociones</h1>
          <p className="cabecera-pagina-sub">
            Ofrece productos recién hechos por WhatsApp. Tú envías cada mensaje.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton variante="primario" icono={Plus} onClick={() => setNuevaAbierta(true)}>
            Nueva campaña
          </Boton>
        </div>
      </header>

      {campanas.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando tus campañas…" />
        </div>
      ) : campanas.error || !d ? (
        <ErrorCaja error={campanas.error} onReintentar={() => campanas.refetch()} />
      ) : (
        <>
          <section className="grid grid-kpi">
            <Kpi etiqueta="Aceptan promociones" valor={d.clientes_aceptan} icono={Users} tono={d.clientes_aceptan > 0 ? 'verde' : undefined} />
            <Kpi etiqueta="Campañas creadas hoy" valor={`${d.campanas_hoy} de ${d.limite_campanas_dia}`} icono={Megaphone} />
            <Kpi etiqueta="Campañas en total" valor={d.campanas.length} icono={Sparkles} />
          </section>

          {d.clientes_aceptan === 0 && (
            <Alerta tipo="aviso">
              <strong>Todavía no tienes clientes que acepten promociones.</strong> Comparte tu QR en{' '}
              <Link to="/app/clientes">Clientes y QR</Link> para que los vecinos se registren y acepten recibir
              promociones.
            </Alerta>
          )}

          {d.campanas_hoy >= d.limite_campanas_dia && d.limite_campanas_dia > 0 && (
            <Alerta tipo="aviso">
              Ya creaste {d.campanas_hoy} campaña(s) hoy. El límite recomendado es {d.limite_campanas_dia} al día para no
              cansar a tus clientes con demasiados mensajes. Puedes cambiarlo en <Link to="/app/ajustes">Ajustes</Link>.
            </Alerta>
          )}

          <Truco>
            <strong>¿Cómo funciona?</strong> Armas la promoción con el producto, las unidades disponibles y el precio
            especial. Luego abres cada chat de WhatsApp con el mensaje listo (incluye tu enlace de pedidos para recoger,
            si está activo, y el enlace para darse de baja) y marcas “Ya envié” cuando lo hayas mandado. Al final anotas
            cuántas unidades vendiste y verás tu utilidad.
          </Truco>

          {enlacePedidos && (
            <section className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <ShoppingBag size={19} aria-hidden /> Tu enlace para pedir y recoger
                </h3>
                <Badge tipo={pedidosActivos ? 'ok' : 'neutro'}>{pedidosActivos ? 'Activo' : 'Pausado'}</Badge>
              </div>
              <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                <div className="url-caja" style={{ minWidth: 200 }}>
                  <code>{enlacePedidos}</code>
                </div>
                <div className="flex gap-6 envolver">
                  <Boton variante="secundario" tamano="sm" icono={Copy} onClick={copiarEnlacePedidos}>
                    {copiadoEnlace ? 'Copiado' : 'Copiar enlace'}
                  </Boton>
                  <Boton variante="secundario" tamano="sm" icono={Share2} onClick={compartirEnlacePedidos}>
                    Compartir
                  </Boton>
                </div>
              </div>
              <p className="mas-pequeno texto-2" style={{ marginTop: 8, marginBottom: 0 }}>
                Cada mensaje de promoción agrega este enlace automáticamente antes del enlace de baja, con el texto
                “¿Quieres apartar productos para recoger? Pide aquí: …”. Compártelo también en estados de WhatsApp, tus
                redes, Google Maps y respuestas rápidas.{' '}
                {!pedidosActivos && (
                  <>
                    Ahora está pausado; <Link to="/app/ajustes">actívalo en Ajustes</Link>.
                  </>
                )}
              </p>
            </section>
          )}

          {d.campanas.length === 0 ? (
            <div className="tarjeta">
              <div className="vacio">
                <div className="vacio-icono">
                  <Megaphone size={26} aria-hidden />
                </div>
                <h3>Aún no has creado campañas</h3>
                <p>
                  Cuando quieras ofrecer pandebono, buñuelo o cualquier producto del día, crea una promoción y
                  ofrécelo a tus clientes del barrio con un precio especial.
                </p>
                <Boton variante="primario" icono={Plus} onClick={() => setNuevaAbierta(true)}>
                  Crear mi primera campaña
                </Boton>
              </div>
            </div>
          ) : (
            <div className="grid grid-2">
              {d.campanas.map((c) => (
                <article key={c.id} className="tarjeta">
                  <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
                    <div className="crecer">
                      <h3>
                        <Megaphone size={19} aria-hidden /> {c.producto_nombre}
                      </h3>
                      <div className="mas-pequeno texto-3" style={{ marginTop: 4 }}>
                        {c.creado_en ? `Creada el ${fechaCorta(c.creado_en.slice(0, 10), true)}` : 'Promoción'}
                      </div>
                    </div>
                    <Badge tipo={c.enviados === c.total_destinatarios && c.total_destinatarios > 0 ? 'ok' : 'marca'}>
                      {c.enviados} de {c.total_destinatarios} enviados
                    </Badge>
                  </div>
                  <p className="texto-2" style={{ fontSize: '0.94rem', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                    {c.texto.length > 180 ? `${c.texto.slice(0, 180)}…` : c.texto}
                  </p>
                  <div className="grid grid-3 mt-12" style={{ gap: 8 }}>
                    <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 11, padding: '9px 11px' }}>
                      <div className="mas-pequeno texto-3">Precio por unidad</div>
                      <div className="negrita cifra">{pesos(c.precio_promocional_unidad)}</div>
                    </div>
                    <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 11, padding: '9px 11px' }}>
                      <div className="mas-pequeno texto-3">Vendidas</div>
                      <div className="negrita cifra">
                        {c.unidades_vendidas} de {c.unidades_ofrecidas}
                      </div>
                    </div>
                    <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 11, padding: '9px 11px' }}>
                      <div className="mas-pequeno texto-3">Utilidad sobrante</div>
                      <div className={cx('negrita cifra', c.utilidad_sobrante < 0 ? 'texto-rojo' : 'texto-verde')}>
                        {pesos(c.utilidad_sobrante)}
                      </div>
                    </div>
                  </div>
                  <div className="tarjeta-pie">
                    <span>
                      Costo unitario {pesos(c.costo_unitario)} · margen{' '}
                      {c.precio_promocional_unidad > 0
                        ? porcentaje(((c.precio_promocional_unidad - c.costo_unitario) / c.precio_promocional_unidad) * 100)
                        : '—'}
                    </span>
                    <Link to={`/app/promociones/${c.id}`} className="btn btn-secundario btn-sm">
                      Ver y enviar <ArrowRight size={15} aria-hidden />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {nuevaAbierta && <HojaNuevaCampana onCerrar={() => setNuevaAbierta(false)} />}
    </div>
  );
}

/* ===================== Hoja: nueva campaña ===================== */
function textoCantidadClientes(cupos: number): string {
  if (cupos <= 0) return '';
  if (cupos === 1) return 'Esta promoción es solo para la primera persona que llegue o que nos escriba para apartarla.';
  return `Esta promoción es solo para las primeras ${cupos} personas que lleguen o que nos escriban para apartarla.`;
}

function sugerirTextoPromo(
  nombreProducto: string,
  cant: number,
  precio: number,
  unds: number,
  cupos: number,
  panaderia: string,
): string {
  const precioTexto = Number.isFinite(precio) && precio > 0 ? pesos(precio) : '';
  const oferta =
    cant > 0 && precioTexto
      ? `Llévate ${cant} ${cant === 1 ? 'unidad' : 'unidades'} por ${precioTexto}.`
      : '';
  const disponibles =
    unds > 0 ? `Hoy tenemos ${unds} ${unds === 1 ? 'unidad lista' : 'unidades listas'}.` : '';
  const limite = textoCantidadClientes(cupos);
  return [
    `¡Hola, {nombre}! :) Te escribe ${panaderia}.`,
    `🍞 Hoy salió ${nombreProducto} recién hecho y te lo dejamos en promoción.`,
    [oferta, disponibles].filter(Boolean).join(' '),
    limite,
    'Si te gusta, respóndeme por este mismo chat y te lo aparto.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function HojaNuevaCampana({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const panaderia = usuario?.cuenta?.nombre ?? 'tu panadería';
  const esDueno = usuario?.rol === 'dueno';

  const productos = useQuery({
    queryKey: ['productos-costos'],
    queryFn: () => api.get<{ productos: ProductoDetalle[]; margen_minimo_porcentaje: number }>('/app/productos'),
  });
  const clientes = useQuery({
    queryKey: ['clientes'],
    queryFn: () => api.get<{ clientes: Cliente[] }>('/app/clientes'),
  });

  const [productoId, setProductoId] = useState('');
  const [unidades, setUnidades] = useState('20');
  const [cupos, setCupos] = useState('');
  const [listaProductosAbierta, setListaProductosAbierta] = useState(false);
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [sugerenciasAbiertas, setSugerenciasAbiertas] = useState(false);
  const [destacando, setDestacando] = useState<string | null>(null);
  const [cantidadPaquete, setCantidadPaquete] = useState('4');
  const [precioPaquete, setPrecioPaquete] = useState('');
  const [texto, setTexto] = useState('');
  const [textoEditado, setTextoEditado] = useState(false);
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const todos = productos.data?.productos ?? [];
  const activos = useMemo(() => todos.filter((p) => p.activo), [todos]);
  const producto = todos.find((p) => p.id === productoId);
  const elegibles = useMemo(
    () => (clientes.data?.clientes ?? []).filter((c) => c.acepta_promociones && !c.fecha_baja),
    [clientes.data],
  );

  const nUnidades = Number(unidades) || 0;
  const nCantidad = Number(cantidadPaquete) || 0;
  const nPrecio = aNumeroTexto(precioPaquete);
  const precioUnitario = nCantidad > 0 && Number.isFinite(nPrecio) ? nPrecio / nCantidad : 0;
  const costoUnitario = producto?.costo_unitario ?? 0;
  const utilidadUnidad = precioUnitario - costoUnitario;
  const utilidadPotencial = utilidadUnidad * nUnidades;
  const sinReceta = producto ? costoUnitario <= 0 : false;

  const nCupos = cupos.trim() === '' ? 0 : Number(cupos);
  const sugerirTexto = (prod: ProductoDetalle | undefined, cant: number, precio: number, unds: number, clientesTope = nCupos) =>
    sugerirTextoPromo(prod?.nombre ?? 'este producto', cant, precio, unds, clientesTope, panaderia);

  const elegirProducto = (id: string) => {
    setProductoId(id);
    const p = todos.find((x) => x.id === id);
    if (!textoEditado) setTexto(sugerirTexto(p, nCantidad, Number.isFinite(nPrecio) ? nPrecio : 0, nUnidades));
  };

  const cambiarUnidades = (v: string) => {
    setUnidades(v);
    if (!textoEditado) setTexto(sugerirTexto(producto, nCantidad, Number.isFinite(nPrecio) ? nPrecio : 0, Number(v) || 0));
  };
  const cambiarCantidad = (v: string) => {
    setCantidadPaquete(v);
    if (!textoEditado) setTexto(sugerirTexto(producto, Number(v) || 0, Number.isFinite(nPrecio) ? nPrecio : 0, nUnidades));
  };
  const cambiarPrecio = (v: string) => {
    setPrecioPaquete(v);
    if (!textoEditado) setTexto(sugerirTexto(producto, nCantidad, aNumeroTexto(v), nUnidades));
  };

  const alternarCliente = (id: string) =>
    setSeleccionados((prev) => {
      const copia = new Set(prev);
      if (copia.has(id)) copia.delete(id);
      else copia.add(id);
      return copia;
    });

  const todosMarcados = elegibles.length > 0 && seleccionados.size === elegibles.length;
  const clientesVisibles = useMemo(() => {
    const q = busquedaCliente.trim();
    const base = q ? coincidenciasCliente(elegibles, q) : elegibles;
    return [...base].sort((a, b) => Number(Boolean(b.destacado)) - Number(Boolean(a.destacado)) || a.nombre.localeCompare(b.nombre, 'es'));
  }, [elegibles, busquedaCliente]);
  const sugerenciasCliente = busquedaCliente.trim() ? clientesVisibles.slice(0, 6) : [];

  const destacar = async (cliente: Cliente) => {
    const siguiente = !cliente.destacado;
    setDestacando(cliente.id);
    try {
      await api.patch(`/app/clientes/${cliente.id}/destacado`, { destacado: siguiente });
      toast.exito(siguiente ? `${cliente.nombre} quedó destacado y saldrá de primero.` : `${cliente.nombre} ya no está destacado.`);
      await qc.invalidateQueries({ queryKey: ['clientes'] });
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setDestacando(null);
    }
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!productoId) {
      setError('Elige el producto que vas a promocionar.');
      return;
    }
    if (!Number.isInteger(nUnidades) || nUnidades < 1) {
      setError('Escribe cuántas unidades tienes disponibles (número entero).');
      return;
    }
    if (cupos.trim() !== '' && (!Number.isInteger(nCupos) || nCupos < 0)) {
      setError('La cantidad de clientes debe ser un número entero, o déjala vacía.');
      return;
    }
    if (!Number.isInteger(nCantidad) || nCantidad < 1) {
      setError('Escribe cuántas unidades van en cada paquete.');
      return;
    }
    if (!Number.isFinite(nPrecio) || nPrecio <= 0) {
      setError('Escribe el precio del paquete.');
      return;
    }
    if (nCupos > 0 && nCantidad * nCupos > nUnidades) {
      setError(
        `Con ${nCupos} ${nCupos === 1 ? 'cliente' : 'clientes'} de ${nCantidad} ${nCantidad === 1 ? 'unidad' : 'unidades'} se necesitan ${nCupos * nCantidad} unidades y solo tienes ${nUnidades} disponibles.`,
      );
      return;
    }
    if (texto.trim().length < 5) {
      setError('Escribe el mensaje que vas a enviar por WhatsApp.');
      return;
    }
    if (seleccionados.size === 0) {
      setError('Elige al menos un cliente que haya aceptado promociones.');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<DetalleCampana & { aviso_limite: boolean }>('/app/campanas', {
        producto_id: productoId,
        unidades_ofrecidas: nUnidades,
        cupos: nCupos,
        cantidad_por_paquete: nCantidad,
        precio_paquete: nPrecio,
        texto: texto.trim(),
        cliente_ids: Array.from(seleccionados),
      });
      toast.exito(`Campaña creada para ${r.total_destinatarios} cliente(s).`);
      if (r.aviso_limite) {
        toast.info(
          `Ya es la campaña ${r.campanas_hoy} de hoy (recomendado: ${r.limite_campanas_dia}). No satures a tus clientes.`,
        );
      }
      await qc.invalidateQueries();
      onCerrar();
      navigate(`/app/promociones/${r.campana.id}`);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const cargandoDatos = productos.isLoading || clientes.isLoading;

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Nueva promoción"
      subtitulo="Ofrece un producto recién hecho, con un precio especial, a quienes aceptan promociones."
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            variante="primario"
            type="submit"
            form="form-campana"
            cargando={enviando}
            icono={Megaphone}
            disabled={cargandoDatos || elegibles.length === 0 || activos.length === 0}
          >
            Crear campaña{seleccionados.size > 0 ? ` · ${seleccionados.size} chat(s)` : ''}
          </Boton>
        </>
      }
    >
      {cargandoDatos ? (
        <Cargando texto="Cargando productos y clientes…" />
      ) : (
        <form id="form-campana" className="columna gap-16" onSubmit={guardar} noValidate>
          {error && <Alerta tipo="error">{error}</Alerta>}

          {activos.length === 0 && (
            <Alerta tipo="aviso">
              No tienes productos activos. Crea productos en <Link to="/app/costos">Costos y precios</Link> para poder
              armar una campaña.
            </Alerta>
          )}

          {elegibles.length === 0 && (
            <Alerta tipo="aviso">
              <strong>No hay clientes que acepten promociones.</strong> Comparte tu QR en{' '}
              <Link to="/app/clientes">Clientes y QR</Link>. Solo puedes escribir a quienes marcaron “Sí, quiero recibir
              promociones”.
            </Alerta>
          )}

          {activos.length > 0 && (
            <>
              <Campo etiqueta="Producto" requerido htmlFor="camp-producto">
                <div className="selector-producto">
                  <button
                    type="button"
                    id="camp-producto"
                    className="control selector-producto-boton"
                    aria-expanded={listaProductosAbierta}
                    aria-haspopup="listbox"
                    onClick={() => setListaProductosAbierta((v) => !v)}
                  >
                    <span>{producto?.nombre ?? 'Elige un producto…'}</span>
                    <ChevronDown size={18} aria-hidden />
                  </button>
                  {listaProductosAbierta && (
                    <ul className="selector-producto-lista" role="listbox" aria-label="Productos">
                      {activos.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={p.id === productoId}
                            onClick={() => {
                              elegirProducto(p.id);
                              setListaProductosAbierta(false);
                            }}
                          >
                            {p.nombre}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Campo>

              {esDueno && producto && (
                <div className={cx('caja-viva', utilidadUnidad < 0 && 'alerta')}>
                  <div>
                    <div className="dato-etiqueta">Precio de lista</div>
                    <div className="dato-valor">{pesos(producto.precio_venta)}</div>
                  </div>
                  <div>
                    <div className="dato-etiqueta">Costo unitario</div>
                    <div className="dato-valor">{pesos(costoUnitario)}</div>
                  </div>
                  <div>
                    <div className="dato-etiqueta">Precio promo por unidad</div>
                    <div className="dato-valor">{Number.isFinite(precioUnitario) ? pesos(precioUnitario) : '—'}</div>
                  </div>
                  <div>
                    <div className="dato-etiqueta">Utilidad por unidad</div>
                    <div className={cx('dato-valor', utilidadUnidad < 0 ? 'texto-rojo' : 'texto-verde')}>
                      {Number.isFinite(precioUnitario) ? pesos(utilidadUnidad) : '—'}
                    </div>
                  </div>
                </div>
              )}

              {esDueno && producto && sinReceta && (
                <Alerta tipo="aviso">
                  <strong>{producto.nombre} no tiene receta o su costo es $ 0.</strong> La utilidad del sobrante se
                  calculará con costo $ 0. Actualiza su receta en <Link to={`/app/costos/producto/${producto.id}`}>Costos y precios</Link>{' '}
                  para que la utilidad atribuible sea real.
                </Alerta>
              )}

              {esDueno && producto && Number.isFinite(precioUnitario) && precioUnitario > 0 && utilidadUnidad < 0 && (
                <Alerta tipo="aviso">
                  El precio promocional por unidad ({pesos(precioUnitario)}) es menor que el costo unitario (
                  {pesos(costoUnitario)}). Cada unidad vendida restará {pesos(Math.abs(utilidadUnidad))} a tu utilidad
                  atribuible.
                </Alerta>
              )}

              <div className="campo-fila campo-fila-3">
                <Campo etiqueta="Unidades disponibles" requerido htmlFor="camp-unidades" ayuda="Cuántas tienes listas para ofrecer.">
                  <input
                    id="camp-unidades"
                    className="control"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={unidades}
                    onChange={(e) => cambiarUnidades(e.target.value)}
                  />
                </Campo>
                <Campo
                  etiqueta="Cantidad de clientes"
                  htmlFor="camp-cupos"
                  ayuda="Opcional. Si lo dejas vacío o en 0, el mensaje no menciona un tope."
                >
                  <input
                    id="camp-cupos"
                    className="control"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder="Sin tope"
                    value={cupos}
                    onChange={(e) => {
                      const valor = e.target.value;
                      setCupos(valor);
                      if (!textoEditado) {
                        setTexto(
                          sugerirTexto(
                            producto,
                            nCantidad,
                            Number.isFinite(nPrecio) ? nPrecio : 0,
                            nUnidades,
                            valor.trim() === '' ? 0 : Number(valor) || 0,
                          ),
                        );
                      }
                    }}
                  />
                </Campo>
                <Campo etiqueta="Unidades por paquete" requerido htmlFor="camp-cantidad" ayuda="Cuántas van juntas.">
                  <input
                    id="camp-cantidad"
                    className="control"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={cantidadPaquete}
                    onChange={(e) => cambiarCantidad(e.target.value)}
                  />
                </Campo>
              </div>

              <div className="campo-fila">
                <Campo
                  etiqueta="Precio del paquete"
                  requerido
                  htmlFor="camp-precio"
                  ayuda="Lo que paga el cliente por el paquete completo."
                >
                  <DineroInput id="camp-precio" valor={precioPaquete} onCambiar={cambiarPrecio} placeholder="0" />
                </Campo>
                <div className="campo">
                  <span className="campo-etiqueta">Resumen de la oferta</span>
                  <div
                    style={{
                      background: 'var(--superficie-2)',
                      border: '1px solid var(--borde)',
                      borderRadius: 12,
                      padding: '10px 12px',
                      minHeight: 44,
                    }}
                    className="mas-pequeno texto-2"
                  >
                    {nCantidad > 0 && Number.isFinite(nPrecio) && nPrecio > 0 ? (
                      <>
                        <strong>
                          {nCantidad} unidad(es) por {pesos(nPrecio)}
                        </strong>{' '}
                        = {pesos(precioUnitario)} c/u.
                        <br />
                        {esDueno ? (
                          <>
                            Utilidad potencial si vendes todo: <strong>{pesos(utilidadPotencial)}</strong>.
                          </>
                        ) : (
                          'El dueño ve la utilidad de esta promoción en sus números.'
                        )}
                      </>
                    ) : (
                      'Escribe la cantidad por paquete y el precio para ver el resumen.'
                    )}
                  </div>
                </div>
              </div>

              <Campo
                etiqueta="Mensaje para WhatsApp"
                requerido
                htmlFor="camp-texto"
                ayuda="Puedes editarlo. Al enviarlo se agregan, aparte, el enlace de pedidos y una nota breve para salir de la lista."
              >
                <textarea
                  id="camp-texto"
                  className="control"
                  rows={4}
                  maxLength={1200}
                  placeholder="¡Hola! Hoy salió pandebono recién hecho y te lo dejamos en promoción."
                  value={texto}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    setTextoEditado(true);
                  }}
                  style={{ resize: 'vertical', minHeight: 96 }}
                />
              </Campo>

              <div>
                <div className="flex entre envolver" style={{ marginBottom: 8, gap: 8 }}>
                  <div>
                    <span className="campo-etiqueta">
                      Clientes que recibirán el mensaje <span className="req">*</span>
                    </span>
                    <span className="campo-ayuda" style={{ display: 'block' }}>
                      La estrella solo los pone de primeros. No los elige para el mensaje.
                    </span>
                  </div>
                  <div className="flex gap-8">
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      icono={BellRing}
                      onClick={() =>
                        setSeleccionados(todosMarcados ? new Set() : new Set(elegibles.map((c) => c.id)))
                      }
                    >
                      {todosMarcados ? 'Quitar todos' : 'Elegir todos'}
                    </Boton>
                  </div>
                </div>

                {elegibles.length === 0 ? (
                  <Alerta tipo="aviso">No hay clientes disponibles para promociones.</Alerta>
                ) : (
                  <>
                    <div className="buscador-clientes" style={{ marginBottom: 8 }}>
                      <Search size={16} aria-hidden style={{ position: 'absolute', left: 12, top: 14, color: 'var(--tinta-3)' }} />
                      <input
                        className="control"
                        style={{ paddingLeft: 36 }}
                        placeholder="Buscar por nombre o celular"
                        value={busquedaCliente}
                        onChange={(e) => {
                          setBusquedaCliente(e.target.value);
                          setSugerenciasAbiertas(true);
                        }}
                        onFocus={() => setSugerenciasAbiertas(true)}
                        onBlur={() => window.setTimeout(() => setSugerenciasAbiertas(false), 150)}
                        aria-label="Buscar cliente para la promoción"
                      />
                      {sugerenciasAbiertas && busquedaCliente.trim() && sugerenciasCliente.length > 0 && (
                        <ul className="buscador-clientes-sugerencias" role="listbox">
                          {sugerenciasCliente.map((c) => (
                            <li key={c.id}>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setBusquedaCliente(c.nombre);
                                  setSugerenciasAbiertas(false);
                                }}
                              >
                                <strong>{c.nombre}</strong>
                                <span>{mostrarWhatsapp(c.whatsapp)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {clientesVisibles.length === 0 ? (
                      <Alerta tipo="info">No encontramos clientes que empiecen por “{busquedaCliente.trim()}”.</Alerta>
                    ) : (
                      <div className="columna gap-8" style={{ maxHeight: 280, overflowY: 'auto' }}>
                        {clientesVisibles.map((c) => {
                          const activo = seleccionados.has(c.id);
                          return (
                            <div key={c.id} className="flex gap-6" style={{ alignItems: 'center' }}>
                              <button
                                type="button"
                                className={cx('estrella-cliente', c.destacado && 'activa')}
                                aria-pressed={Boolean(c.destacado)}
                                aria-label={c.destacado ? `Quitar destacado a ${c.nombre}` : `Destacar a ${c.nombre}`}
                                disabled={destacando === c.id}
                                onClick={() => destacar(c)}
                              >
                                <Star size={18} fill={c.destacado ? 'currentColor' : 'none'} aria-hidden />
                              </button>
                              <label className={cx('check-cliente crecer', activo && 'activo')}>
                                <input type="checkbox" checked={activo} onChange={() => alternarCliente(c.id)} />
                                <span className="crecer">
                                  <strong style={{ display: 'block' }}>{c.nombre}</strong>
                                  <span className="mas-pequeno texto-3">{mostrarWhatsapp(c.whatsapp)}</span>
                                </span>
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                <div className="flex gap-12 envolver mas-pequeno texto-2" style={{ marginTop: 8 }}>
                  <span>
                    <strong>{seleccionados.size}</strong> cliente(s) elegido(s)
                  </span>
                  {seleccionados.size > 10 && (
                    <span className="texto-marca flex gap-6">
                      <Info size={14} aria-hidden /> Son muchos chats (&gt; 10). Considera priorizar a los más fieles.
                    </span>
                  )}
                </div>
              </div>


            </>
          )}
        </form>
      )}
    </Hoja>
  );
}
