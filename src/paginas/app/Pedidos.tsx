import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCheck,
  Clock,
  MessageCircle,
  PackageCheck,
  Phone,
  Plus,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { api, mensajeError, qs } from '../../lib/api';
import { fechaCorta, hoyBogota, sumarDias } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import { MEDIOS, enlaceWhatsapp, etiquetaMedio, pesos, mostrarWhatsapp } from '../../lib/formato';
import type { Pedido, PedidosRespuesta, Producto } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Campo,
  Cargando,
  DineroInput,
  ErrorCaja,
  Hoja,
  Segmentado,
  SelectorMedio,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { ListaCantidades } from '../../componentes/datos';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';
import { fechaCortaConHoy } from './comunes';

type Filtro = 'activos' | 'por_confirmar' | 'pendiente' | 'listo' | 'entregado' | 'cancelado' | 'todos';

function tonoEstado(estado: string): 'ok' | 'aviso' | 'alerta' | 'info' | 'neutro' | 'marca' {
  switch (estado) {
    case 'por_confirmar':
      return 'marca';
    case 'pendiente':
      return 'aviso';
    case 'listo':
      return 'info';
    case 'entregado':
      return 'ok';
    case 'cancelado':
      return 'neutro';
    default:
      return 'neutro';
  }
}

export function PaginaPedidos() {
  useTitulo('Pedidos');
  const [filtro, setFiltro] = useState<Filtro>('activos');
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [pedidoEntregar, setPedidoEntregar] = useState<Pedido | null>(null);

  const pedidos = useQuery({
    queryKey: ['pedidos', filtro],
    queryFn: () => api.get<PedidosRespuesta>(`/app/pedidos${qs({ estado: filtro })}`),
  });

  const c = pedidos.data?.contadores;
  const lista = pedidos.data?.pedidos ?? [];
  const hoy = pedidos.data?.hoy ?? hoyBogota();

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Día a día</span>
          <h1>Pedidos para recoger</h1>
          <p className="cabecera-pagina-sub">
            Pedidos por enlace, mostrador, llamada o WhatsApp. Confirma los del enlace antes de prepararlos.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton variante="primario" icono={Plus} onClick={() => setNuevoAbierto(true)}>
            Nuevo pedido
          </Boton>
        </div>
      </header>

      {c && c.por_confirmar > 0 && filtro !== 'por_confirmar' && (
        <Alerta tipo="aviso">
          <strong>{c.por_confirmar} pedido(s) por confirmar</strong> desde tu enlace de pedidos. Revísalos y confírmalos
          o recházalos.{' '}
          <button
            type="button"
            className="enlace-boton"
            style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontWeight: 700 }}
            onClick={() => setFiltro('por_confirmar')}
          >
            Ver por confirmar
          </button>
        </Alerta>
      )}

      <div className="flex entre envolver">
        <Segmentado<Filtro>
          ariaLabel="Filtrar pedidos por estado"
          valor={filtro}
          onCambiar={setFiltro}
          opciones={[
            { valor: 'activos', etiqueta: 'En cola', conteo: c?.activos },
            { valor: 'por_confirmar', etiqueta: 'Por confirmar', conteo: c?.por_confirmar },
            { valor: 'pendiente', etiqueta: 'Pendientes', conteo: c?.pendiente },
            { valor: 'listo', etiqueta: 'Listos', conteo: c?.listo },
            { valor: 'entregado', etiqueta: 'Entregados', conteo: c?.entregado },
            { valor: 'cancelado', etiqueta: 'Cancelados', conteo: c?.cancelado },
            { valor: 'todos', etiqueta: 'Todos' },
          ]}
        />
      </div>

      {pedidos.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Buscando pedidos…" />
        </div>
      ) : pedidos.error ? (
        <ErrorCaja error={pedidos.error} onReintentar={() => pedidos.refetch()} />
      ) : lista.length === 0 ? (
        <div className="tarjeta">
          <div className="vacio">
            <div className="vacio-icono">
              <ShoppingBag size={26} aria-hidden />
            </div>
            <h3>
              {filtro === 'activos'
                ? 'No hay pedidos en cola'
                : filtro === 'por_confirmar'
                  ? 'No tienes pedidos por confirmar'
                  : filtro === 'todos'
                    ? 'Todavía no tienes pedidos'
                    : 'No hay pedidos con ese estado'}
            </h3>
            <p>
              {filtro === 'activos'
                ? 'Cuando recibas un pedido por tu enlace, mostrador o WhatsApp, aparecerá aquí.'
                : filtro === 'por_confirmar'
                  ? 'Los pedidos que hagan tus clientes desde el enlace público aparecerán aquí para que los confirmes o rechaces.'
                  : 'Prueba con otro filtro o crea un pedido nuevo desde el mostrador.'}
            </p>
            <Boton variante="secundario" icono={Plus} onClick={() => setNuevoAbierto(true)}>
              Anotar pedido de mostrador
            </Boton>
          </div>
        </div>
      ) : (
        <div className="grid grid-2">
          {lista.map((p) => (
            <TarjetaPedido key={p.id} pedido={p} hoy={hoy} onEntregar={() => setPedidoEntregar(p)} />
          ))}
        </div>
      )}

      {nuevoAbierto && <HojaNuevoPedido onCerrar={() => setNuevoAbierto(false)} />}
      {pedidoEntregar && <HojaEntregar pedido={pedidoEntregar} onCerrar={() => setPedidoEntregar(null)} />}
    </div>
  );
}

function TarjetaPedido({ pedido: p, hoy, onEntregar }: { pedido: Pedido; hoy: string; onEntregar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<'pendiente' | 'listo' | 'cancelado' | null>(null);

  const cambiarEstado = async (estado: 'pendiente' | 'listo' | 'cancelado') => {
    const esRechazo = estado === 'cancelado' && p.estado === 'por_confirmar';
    if (estado === 'cancelado') {
      const ok = await confirmar({
        titulo: esRechazo ? `¿Rechazar el pedido ${p.codigo}?` : `¿Cancelar el pedido ${p.codigo}?`,
        texto: esRechazo
          ? `El pedido de ${p.cliente_nombre} quedará rechazado y no sumará a la caja. Si falta algún producto, puedes escribirle por WhatsApp antes de rechazarlo.`
          : `El pedido de ${p.cliente_nombre} quedará cancelado y no sumará a la caja. Esta acción no se puede deshacer.`,
        textoConfirmar: esRechazo ? 'Sí, rechazar pedido' : 'Sí, cancelar pedido',
        textoCancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(estado);
    try {
      await api.patch(`/app/pedidos/${p.id}/estado`, { estado });
      toast.exito(
        estado === 'pendiente'
          ? `Pedido ${p.codigo} confirmado y en cola.`
          : estado === 'listo'
            ? `Pedido ${p.codigo} marcado como listo.`
            : esRechazo
              ? `Pedido ${p.codigo} rechazado.`
              : `Pedido ${p.codigo} cancelado.`,
      );
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  const activo = p.estado === 'por_confirmar' || p.estado === 'pendiente' || p.estado === 'listo';
  const esHoy = p.fecha_recogida === hoy;
  const atrasado = activo && p.fecha_recogida < hoy;

  return (
    <article className="pedido-card">
      <div className="pedido-card-cabeza">
        <div>
          <div className="flex gap-8 envolver">
            <span className="pedido-codigo">{p.codigo}</span>
            <Badge tipo={tonoEstado(p.estado)}>{etiquetaEstado(p.estado)}</Badge>
            {p.origen === 'publico' && <Badge tipo="info">Pedido por enlace</Badge>}
          </div>
        </div>
        <div className="derecha">
          <div className="lista-titulo" style={{ fontSize: '1.15rem' }}>
            {pesos(p.total)}
          </div>
          <div className="mas-pequeno texto-3">{p.items.reduce((s, i) => s + i.cantidad, 0)} unidad(es)</div>
        </div>
      </div>

      <div className="pedido-card-cuerpo">
        <div>
          <div className="lista-titulo" style={{ fontSize: '1.02rem' }}>
            {p.cliente_nombre}
          </div>
          {(p.cliente_whatsapp || p.nota) && (
            <div className="columna gap-4 mt-4">
              {p.cliente_whatsapp && (
                <span className="meta-linea">
                  <Phone size={14} aria-hidden /> {mostrarWhatsapp(p.cliente_whatsapp)}
                </span>
              )}
              {p.nota && (
                <span className="meta-linea">
                  <MessageCircle size={14} aria-hidden /> <span className="texto-2">“{p.nota}”</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-8 envolver">
          <Badge tipo={atrasado ? 'alerta' : esHoy && activo ? 'marca' : 'neutro'}>
            <CalendarClock size={12} aria-hidden />
            {p.fecha_recogida === hoy ? 'Hoy' : fechaCortaConHoy(p.fecha_recogida)}
            {p.hora_recogida ? ` · ${p.hora_recogida}` : ''}
          </Badge>
          <Badge tipo={p.pago_estado === 'pagado' ? 'ok' : 'aviso'}>
            {p.pago_estado === 'pagado' ? `Pagado · ${etiquetaMedio(p.medio_pago)}` : `Paga al recoger · ${etiquetaMedio(p.medio_pago)}`}
          </Badge>
          {atrasado && (
            <Badge tipo="alerta">
              <Clock size={12} aria-hidden /> Fecha de recogida pasada
            </Badge>
          )}
        </div>

        {p.estado === 'por_confirmar' && (
          <p className="mas-pequeno texto-2" style={{ margin: 0 }}>
            Lo hizo el cliente desde tu enlace público. Confírmalo para pasarlo a la cola o recházalo si no puedes
            cumplirlo.
          </p>
        )}

        <div className="pedido-items">
          {p.items.map((i) => (
            <div key={i.id}>
              <span>
                {i.cantidad} × {i.nombre_producto}
              </span>
              <span className="negrita">{pesos(i.precio_unitario * i.cantidad)}</span>
            </div>
          ))}
          <div style={{ borderTop: '1px dashed var(--borde-fuerte)', paddingTop: 4, marginTop: 2 }}>
            <span className="negrita">Total</span>
            <span className="negrita">{pesos(p.total)}</span>
          </div>
        </div>
      </div>

      {activo && (
        <div className="pedido-card-pie">
          {p.estado === 'por_confirmar' ? (
            <>
              <Boton
                variante="primario"
                icono={CheckCheck}
                cargando={ocupado === 'pendiente'}
                disabled={ocupado !== null}
                onClick={() => cambiarEstado('pendiente')}
              >
                Confirmar
              </Boton>
              {p.cliente_whatsapp && (
                <a
                  className="btn btn-secundario"
                  href={enlaceWhatsapp(p.cliente_whatsapp, mensajeWhatsappCliente(p))}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle size={16} aria-hidden /> Escribir por WhatsApp
                </a>
              )}
              <Boton
                variante="peligro-suave"
                tamano="sm"
                icono={XCircle}
                cargando={ocupado === 'cancelado'}
                disabled={ocupado !== null}
                onClick={() => cambiarEstado('cancelado')}
                aria-label={`Rechazar pedido ${p.codigo}`}
              >
                Rechazar
              </Boton>
            </>
          ) : (
            <>
              {p.estado === 'pendiente' && (
                <Boton
                  variante="secundario"
                  icono={PackageCheck}
                  cargando={ocupado === 'listo'}
                  disabled={ocupado !== null}
                  onClick={() => cambiarEstado('listo')}
                >
                  Marcar listo
                </Boton>
              )}
              <Boton variante="primario" icono={CheckCheck} onClick={onEntregar} disabled={ocupado !== null}>
                Entregar
              </Boton>
              <Boton
                variante="peligro-suave"
                tamano="sm"
                icono={XCircle}
                cargando={ocupado === 'cancelado'}
                disabled={ocupado !== null}
                onClick={() => cambiarEstado('cancelado')}
                aria-label={`Cancelar pedido ${p.codigo}`}
              >
                Cancelar
              </Boton>
            </>
          )}
        </div>
      )}
      {p.estado === 'entregado' && (
        <div className="pedido-card-pie" style={{ justifyContent: 'space-between' }}>
          <span className="mas-pequeno texto-2 flex gap-6">
            <CheckCheck size={15} aria-hidden className="texto-verde" /> Entregado y sumado a la caja
          </span>
          {p.cliente_whatsapp && (
            <a
              className="btn btn-secundario btn-sm"
              href={`https://wa.me/${p.cliente_whatsapp.replace(/\D/g, '')}`}
              target="_blank"
              rel="noreferrer"
            >
              <Phone size={14} aria-hidden /> WhatsApp
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function mensajeWhatsappCliente(p: Pedido): string {
  const resumen = p.items.map((i) => `${i.cantidad} × ${i.nombre_producto}`).join(', ');
  const cuando = `${fechaCortaConHoy(p.fecha_recogida)}${p.hora_recogida ? ` a las ${p.hora_recogida}` : ''}`;
  return `Hola ${p.cliente_nombre}, te saluda la panadería por tu pedido ${p.codigo} (${resumen}) para recoger ${cuando}. Estamos revisando tu pedido: si falta algún producto, te ofrecemos cambiarlo por otro de igual valor o quitarlo del pedido. ¿Qué prefieres?`;
}

function etiquetaEstado(estado: string): string {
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
    default:
      return estado;
  }
}

/* ===================== Hoja: nuevo pedido de mostrador ===================== */
function HojaNuevoPedido({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const hoy = hoyBogota();
  const [cliente, setCliente] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [hora, setHora] = useState('08:00');
  const [pagoEstado, setPagoEstado] = useState<'al_recoger' | 'pagado'>('al_recoger');
  const [medio, setMedio] = useState('efectivo');
  const [nota, setNota] = useState('');
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const productos = useQuery({
    queryKey: ['productos-venta'],
    queryFn: () => api.get<{ productos: Producto[] }>('/app/productos'),
  });
  const lista = useMemo(() => (productos.data?.productos ?? []).filter((p) => p.activo !== false), [productos.data]);
  const lineas = Object.entries(cantidades).filter(([, n]) => n > 0);
  const total = lineas.reduce((s, [id, n]) => s + (lista.find((p) => p.id === id)?.precio_venta ?? 0) * n, 0);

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
    if (cliente.trim().length < 2) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    if (lineas.length === 0) {
      setError('Agrega al menos un producto al pedido.');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ pedido: Pedido }>('/app/pedidos', {
        cliente_nombre: cliente.trim(),
        cliente_whatsapp: whatsapp.trim() || undefined,
        fecha_recogida: fecha,
        hora_recogida: hora || undefined,
        pago_estado: pagoEstado,
        medio_pago: medio,
        nota: nota.trim() || undefined,
        items: lineas.map(([producto_id, cantidad]) => ({ producto_id, cantidad })),
      });
      toast.exito(`Pedido ${r.pedido.codigo} creado para ${r.pedido.cliente_nombre}.`);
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
      titulo="Nuevo pedido de mostrador"
      subtitulo="Anota el pedido de un cliente que te llamó, escribió o vino a la panadería."
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-nuevo-pedido" cargando={enviando} icono={ShoppingBag}>
            Crear pedido{total > 0 ? ` · ${pesos(total)}` : ''}
          </Boton>
        </>
      }
    >
      <form id="form-nuevo-pedido" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <div className="campo-fila">
          <Campo etiqueta="Nombre del cliente" requerido htmlFor="np-cliente">
            <input
              id="np-cliente"
              className="control"
              maxLength={80}
              placeholder="Ej.: Sra. Marta"
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="WhatsApp" htmlFor="np-whatsapp" ayuda="Opcional">
            <input
              id="np-whatsapp"
              className="control"
              type="tel"
              inputMode="tel"
              placeholder="300 123 4567"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </Campo>
        </div>

        <div>
          <div className="etiqueta-seccion" style={{ marginBottom: 8 }}>
            Productos del pedido
          </div>
          {productos.isLoading ? (
            <Cargando texto="Cargando productos…" />
          ) : lista.length === 0 ? (
            <Alerta tipo="aviso">No tienes productos activos para vender.</Alerta>
          ) : (
            <ListaCantidades productos={lista} cantidades={cantidades} onCambiar={cambiar} agrupar />
          )}
        </div>

        <div className="campo-fila">
          <Campo etiqueta="Fecha de recogida" requerido htmlFor="np-fecha">
            <input
              id="np-fecha"
              className="control"
              type="date"
              min={hoy}
              max={sumarDias(hoy, 30)}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Hora de recogida" htmlFor="np-hora" ayuda="Opcional, pero ayuda a tener el pedido a tiempo.">
            <input id="np-hora" className="control" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </Campo>
        </div>

        <div className="campo">
          <span className="campo-etiqueta">Pago</span>
          <label className={cx('opcion-tarjeta', pagoEstado === 'al_recoger' && 'activa')}>
            <input type="radio" name="np-pago" checked={pagoEstado === 'al_recoger'} onChange={() => setPagoEstado('al_recoger')} />
            <span>
              <strong>Paga al recoger</strong>
              <span>El cliente paga cuando venga por su pedido.</span>
            </span>
          </label>
          <label className={cx('opcion-tarjeta', pagoEstado === 'pagado' && 'activa')} style={{ marginTop: 8 }}>
            <input type="radio" name="np-pago" checked={pagoEstado === 'pagado'} onChange={() => setPagoEstado('pagado')} />
            <span>
              <strong>Ya pagó</strong>
              <span>Ya te pagó o transfirió por adelantado.</span>
            </span>
          </label>
        </div>

        <div className="campo">
          <span className="campo-etiqueta">{pagoEstado === 'pagado' ? '¿Con qué medio pagó?' : '¿Con qué medio va a pagar?'}</span>
          <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
        </div>

        <Campo etiqueta="Nota" htmlFor="np-nota">
          <input
            id="np-nota"
            className="control"
            maxLength={240}
            placeholder="Ej.: bolsa aparte, sin azúcar"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </Campo>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: entregar pedido ===================== */
function HojaEntregar({ pedido, onCerrar }: { pedido: Pedido; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [medio, setMedio] = useState(pedido.medio_pago);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const entregar = async () => {
    setError(null);
    setEnviando(true);
    try {
      await api.patch(`/app/pedidos/${pedido.id}/estado`, { estado: 'entregado', medio_pago: medio });
      toast.exito(`Pedido ${pedido.codigo} entregado. La venta de ${pesos(pedido.total)} entró a la caja.`);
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
      titulo={`Entregar pedido ${pedido.codigo}`}
      subtitulo={`${pedido.cliente_nombre} · ${pesos(pedido.total)}`}
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Volver
          </Boton>
          <Boton variante="primario" icono={CheckCheck} cargando={enviando} onClick={entregar}>
            Confirmar entrega
          </Boton>
        </>
      }
    >
      {error && <Alerta tipo="error">{error}</Alerta>}
      <div className="pedido-items">
        {pedido.items.map((i) => (
          <div key={i.id}>
            <span>
              {i.cantidad} × {i.nombre_producto}
            </span>
            <span className="negrita">{pesos(i.precio_unitario * i.cantidad)}</span>
          </div>
        ))}
        <div style={{ borderTop: '1px dashed var(--borde-fuerte)', paddingTop: 4, marginTop: 2 }}>
          <span className="negrita">Total</span>
          <span className="negrita">{pesos(pedido.total)}</span>
        </div>
      </div>

      <Alerta tipo={pedido.pago_estado === 'pagado' ? 'exito' : 'aviso'}>
        {pedido.pago_estado === 'pagado'
          ? `El cliente ya había pagado con ${etiquetaMedio(pedido.medio_pago)}. Al entregar, la venta entra a la caja con ese medio.`
          : 'El cliente paga ahora. La venta entra a la caja con el medio que elijas.'}
      </Alerta>

      <div className="campo">
        <span className="campo-etiqueta">¿Con qué medio pagó?</span>
        <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
      </div>

      {pedido.items.some((i) => i.costo_unitario === 0) && (
        <Alerta tipo="info">
          Alguno de los productos no tiene costo de receta al momento del pedido. Para que la utilidad atribuible sea
          exacta, manten las recetas actualizadas en Costos y precios.
        </Alerta>
      )}
    </Hoja>
  );
}
