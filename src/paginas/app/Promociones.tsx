import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BellRing,
  Copy,
  Info,
  Megaphone,
  MessageCircle,
  Plus,
  Share2,
  ShoppingBag,
  Sparkles,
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
          <h1>Promociones de sobrantes</h1>
          <p className="cabecera-pagina-sub">
            Campañas de sobrantes por WhatsApp. Tú envías cada mensaje.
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
            <strong>¿Cómo funciona?</strong> Armas la campaña con el producto, la cantidad de sobrantes y el precio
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
                  Cuando te sobre pandebono, buñuelo o cualquier producto del día, crea una campaña de sobrantes y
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
                        {c.creado_en ? `Creada el ${fechaCorta(c.creado_en.slice(0, 10), true)}` : 'Campaña de sobrantes'}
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
function HojaNuevaCampana({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();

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
  const [cupos, setCupos] = useState('5');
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

  const sugerirTexto = (prod: ProductoDetalle | undefined, cant: number, precio: number, unds: number) => {
    const nombre = prod?.nombre ?? 'producto';
    const precioTexto = Number.isFinite(precio) && precio > 0 ? pesos(precio) : '$ 0';
    return `¡Hola! Hoy nos quedaron sobrantes de ${nombre} recién hechos. Tenemos ${unds} unidad(es) disponibles: llévate ${cant} por ${precioTexto}. Si quieres te los aparto, respóndeme por aquí.`;
  };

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
    if (!Number.isInteger(Number(cupos)) || Number(cupos) < 1) {
      setError('Escribe cuántos cupos o paquetes vas a ofrecer.');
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
    if (nCantidad * Number(cupos) > nUnidades) {
      setError(
        `Los cupos no cuadran: ${cupos} paquete(s) de ${nCantidad} unidad(es) suman ${Number(cupos) * nCantidad} unidades y solo tienes ${nUnidades} disponibles.`,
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
        cupos: Number(cupos),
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
      titulo="Nueva campaña de sobrantes"
      subtitulo="Ofrece lo que te sobró del día con un precio especial a los clientes que aceptan promociones."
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
              <Campo etiqueta="Producto con sobrantes" requerido htmlFor="camp-producto">
                <select
                  id="camp-producto"
                  className="control"
                  value={productoId}
                  onChange={(e) => elegirProducto(e.target.value)}
                >
                  <option value="">Elige un producto…</option>
                  {activos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} · precio de lista {pesos(p.precio_venta)} · costo {pesos(p.costo_unitario)}
                    </option>
                  ))}
                </select>
              </Campo>

              {producto && (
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

              {producto && sinReceta && (
                <Alerta tipo="aviso">
                  <strong>{producto.nombre} no tiene receta o su costo es $ 0.</strong> La utilidad del sobrante se
                  calculará con costo $ 0. Actualiza su receta en <Link to={`/app/costos/producto/${producto.id}`}>Costos y precios</Link>{' '}
                  para que la utilidad atribuible sea real.
                </Alerta>
              )}

              {producto && Number.isFinite(precioUnitario) && precioUnitario > 0 && utilidadUnidad < 0 && (
                <Alerta tipo="aviso">
                  El precio promocional por unidad ({pesos(precioUnitario)}) es menor que el costo unitario (
                  {pesos(costoUnitario)}). Cada unidad vendida restará {pesos(Math.abs(utilidadUnidad))} a tu utilidad
                  atribuible.
                </Alerta>
              )}

              <div className="campo-fila campo-fila-3">
                <Campo etiqueta="Unidades disponibles" requerido htmlFor="camp-unidades" ayuda="Total de sobrantes.">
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
                <Campo etiqueta="Cupos (paquetes)" requerido htmlFor="camp-cupos" ayuda="A cuántos clientes."
>
                  <input
                    id="camp-cupos"
                    className="control"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={cupos}
                    onChange={(e) => setCupos(e.target.value)}
                  />
                </Campo>
                <Campo etiqueta="Unidades por paquete" requerido htmlFor="camp-cantidad" ayuda="Ej.: 4, 6, 12.">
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
                        Utilidad potencial si vendes todo: <strong>{pesos(utilidadPotencial)}</strong>.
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
                ayuda="El enlace para darse de baja se agrega automáticamente a cada mensaje. Puedes editar el texto libremente."
              >
                <textarea
                  id="camp-texto"
                  className="control"
                  rows={4}
                  maxLength={1200}
                  placeholder="Ej.: ¡Hola! Hoy nos quedaron sobrantes de pandebono recién hechos…"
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
                      Solo aparecen clientes que aceptaron promociones y no se han dado de baja.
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
                  <div className="lista" style={{ maxHeight: 260, overflowY: 'auto' }}>
                    {elegibles.map((c) => {
                      const activo = seleccionados.has(c.id);
                      return (
                        <label key={c.id} className={cx('check-cliente', activo && 'activo')}>
                          <input type="checkbox" checked={activo} onChange={() => alternarCliente(c.id)} />
                          <span className="crecer">
                            <strong style={{ display: 'block' }}>{c.nombre}</strong>
                            <span className="mas-pequeno texto-3">{mostrarWhatsapp(c.whatsapp)}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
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

              <Alerta tipo="info">
                <MessageCircle size={16} aria-hidden style={{ display: 'inline', verticalAlign: '-3px' }} /> La
                aplicación no envía mensajes automáticamente. En la pantalla siguiente abrirás cada chat en WhatsApp con
                el texto listo y marcarás “Ya envié” cuando lo hayas hecho.
              </Alerta>
            </>
          )}
        </form>
      )}
    </Hoja>
  );
}
