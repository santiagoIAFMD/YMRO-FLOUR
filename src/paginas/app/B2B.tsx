import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Building2,
  CalendarCheck,
  CheckCheck,
  Clock,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { api, mensajeError, qs } from '../../lib/api';
import { diaSemanaISO, fechaCorta, hoyBogota, lunesDe, sumarDias } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import {
  MEDIOS,
  TIPOS_B2B,
  etiquetaEstadoPedido,
  etiquetaMedio,
  etiquetaTipoB2B,
  pesos,
  mostrarWhatsapp,
} from '../../lib/formato';
import type { EntregasB2BRespuesta, EntregaB2B, PlanB2B, Producto } from '../../lib/tipos';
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
  NavegadorSemana,
  Segmentado,
  SelectorMedio,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';
import { fechaCortaConHoy } from './comunes';

const DIAS = [
  { valor: 1, etiqueta: 'Lun' },
  { valor: 2, etiqueta: 'Mar' },
  { valor: 3, etiqueta: 'Mié' },
  { valor: 4, etiqueta: 'Jue' },
  { valor: 5, etiqueta: 'Vie' },
  { valor: 6, etiqueta: 'Sáb' },
  { valor: 7, etiqueta: 'Dom' },
];

function nombreDia(dia: number): string {
  return DIAS.find((d) => d.valor === dia)?.etiqueta ?? String(dia);
}

export function PaginaB2B() {
  useTitulo('Clientes fijos');
  const [vista, setVista] = useState<'entregas' | 'planes'>('entregas');
  const [semana, setSemana] = useState(() => lunesDe(hoyBogota()));
  const [formulario, setFormulario] = useState<{ abierto: boolean; plan: PlanB2B | null }>({
    abierto: false,
    plan: null,
  });
  const [entregaAccion, setEntregaAccion] = useState<EntregaB2B | null>(null);

  const entregas = useQuery({
    queryKey: ['b2b-entregas', semana],
    queryFn: () => api.get<EntregasB2BRespuesta>(`/app/b2b/entregas${qs({ semana })}`),
  });
  const planes = useQuery({
    queryKey: ['b2b-planes'],
    queryFn: () => api.get<{ planes: PlanB2B[] }>('/app/b2b/planes'),
  });
  const productos = useQuery({
    queryKey: ['productos-venta'],
    queryFn: () => api.get<{ productos: Producto[] }>('/app/productos'),
  });
  const productosActivos = useMemo(
    () => (productos.data?.productos ?? []).filter((p) => p.activo !== false),
    [productos.data],
  );

  const d = entregas.data;
  const hoy = d?.hoy ?? hoyBogota();

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Día a día</span>
          <h1>Clientes fijos</h1>
          <p className="cabecera-pagina-sub">
            Cafeterías, fondas, oficinas o iglesias que te compran todas las semanas. Aquí llevas tus planes de entrega
            recurrente y las entregas de cada semana.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton variante="primario" icono={Plus} onClick={() => setFormulario({ abierto: true, plan: null })}>
            Nuevo cliente fijo
          </Boton>
        </div>
      </header>

      <div className="flex entre envolver">
        <Segmentado
          ariaLabel="Sección de clientes fijos"
          valor={vista}
          onCambiar={setVista}
          opciones={[
            { valor: 'entregas', etiqueta: 'Entregas de la semana', icono: Truck, conteo: d?.resumen.pendientes ?? 0 },
            { valor: 'planes', etiqueta: 'Planes y clientes', icono: Building2, conteo: planes.data?.planes.filter((p) => p.activo).length ?? 0 },
          ]}
        />
        {vista === 'entregas' && <NavegadorSemana semana={semana} onCambiar={setSemana} />}
      </div>

      {vista === 'entregas' ? (
        entregas.isLoading ? (
          <div className="tarjeta">
            <Cargando texto="Cargando entregas de la semana…" />
          </div>
        ) : entregas.error || !d ? (
          <ErrorCaja error={entregas.error} onReintentar={() => entregas.refetch()} />
        ) : (
          <VistaEntregas datos={d} onEntregar={setEntregaAccion} onIrAPlanes={() => setFormulario({ abierto: true, plan: null })} />
        )
      ) : planes.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando clientes fijos…" />
        </div>
      ) : planes.error ? (
        <ErrorCaja error={planes.error} onReintentar={() => planes.refetch()} />
      ) : (
        <VistaPlanes
          planes={planes.data?.planes ?? []}
          onNuevo={() => setFormulario({ abierto: true, plan: null })}
          onEditar={(plan) => setFormulario({ abierto: true, plan })}
        />
      )}

      {formulario.abierto && (
        <HojaPlan
          plan={formulario.plan}
          productos={productosActivos}
          onCerrar={() => setFormulario({ abierto: false, plan: null })}
        />
      )}
      {entregaAccion && <HojaEntregarB2B entrega={entregaAccion} onCerrar={() => setEntregaAccion(null)} />}
    </div>
  );
}

/* ===================== Entregas de la semana ===================== */
function VistaEntregas({
  datos,
  onEntregar,
  onIrAPlanes,
}: {
  datos: EntregasB2BRespuesta;
  onEntregar: (e: EntregaB2B) => void;
  onIrAPlanes: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const { entregas, resumen, hoy } = datos;

  const cambiar = async (e: EntregaB2B, body: Record<string, unknown>, mensaje: string, confirmacion?: { titulo: string; texto: string; textoConfirmar: string; peligro?: boolean }) => {
    if (confirmacion) {
      const ok = await confirmar(confirmacion);
      if (!ok) return;
    }
    setOcupado(e.id);
    try {
      await api.patch(`/app/b2b/entregas/${e.id}`, body);
      toast.exito(mensaje);
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  const grupos = useMemo(() => {
    const mapa = new Map<string, EntregaB2B[]>();
    for (const e of entregas) {
      if (!mapa.has(e.fecha)) mapa.set(e.fecha, []);
      mapa.get(e.fecha)!.push(e);
    }
    return Array.from(mapa.entries());
  }, [entregas]);

  if (entregas.length === 0) {
    return (
      <div className="tarjeta">
        <div className="vacio">
          <div className="vacio-icono">
            <Truck size={26} aria-hidden />
          </div>
          <h3>No hay entregas programadas esta semana</h3>
          <p>
            Cuando crees un cliente fijo con sus días y productos, las entregas de la semana se arman solas aquí. Puedes
            cambiar de semana con las flechas de arriba.
          </p>
          <Boton variante="secundario" icono={Plus} onClick={onIrAPlanes}>
            Crear cliente fijo
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-kpi">
        <Kpi etiqueta="Total de la semana" valor={pesos(resumen.total_semana)} icono={Store} />
        <Kpi etiqueta="Cobrado" valor={pesos(resumen.cobrado)} tono="verde" />
        <Kpi etiqueta="Por cobrar" valor={pesos(resumen.por_cobrar)} tono={resumen.por_cobrar > 0 ? 'marca' : undefined} />
        <Kpi
          etiqueta="Entregas"
          valor={`${resumen.entregadas} de ${resumen.entregadas + resumen.pendientes}`}
          pie={resumen.omitidas > 0 ? `${resumen.omitidas} omitida(s)` : 'Sin omitidas'}
        />
      </div>

      {grupos.map(([fecha, lista]) => {
        const esHoy = fecha === hoy;
        return (
          <section key={fecha} className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <CalendarCheck size={19} aria-hidden /> {fechaCortaConHoy(fecha)}
                <span className="mas-pequeno texto-3" style={{ fontWeight: 500 }}>
                  {fechaCorta(fecha, fecha.slice(0, 4) !== hoy.slice(0, 4))}
                </span>
              </h3>
              {esHoy && <Badge tipo="marca">Hoy</Badge>}
            </div>
            <div className="lista">
              {lista.map((e) => {
                const esFutura = e.fecha > hoy;
                const entregada = e.estado === 'entregada';
                const omitida = e.estado === 'omitida';
                return (
                  <div key={e.id} className="lista-item" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                    <div className="crecer" style={{ minWidth: 200 }}>
                      <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                        <span className="lista-titulo">{e.cliente_nombre}</span>
                        <Badge tipo="neutro">{etiquetaTipoB2B(e.tipo)}</Badge>
                        <Badge tipo={entregada ? 'ok' : omitida ? 'neutro' : esHoy ? 'marca' : 'aviso'}>
                          {entregada ? 'Entregada' : omitida ? 'Omitida' : 'Programada'}
                        </Badge>
                        {entregada && (
                          <Badge tipo={e.pago_estado === 'pagada' ? 'ok' : 'alerta'}>
                            {e.pago_estado === 'pagada' ? 'Pagada' : 'Pendiente de pago'}
                          </Badge>
                        )}
                      </div>
                      <div className="meta-linea" style={{ marginTop: 4 }}>
                        <Clock size={14} aria-hidden /> Entrega {e.hora_entrega}
                        {e.contacto ? ` · ${e.contacto}` : ''}
                        {e.whatsapp ? (
                          <>
                            {' · '}
                            <Phone size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} />{' '}
                            {mostrarWhatsapp(e.whatsapp)}
                          </>
                        ) : (
                          ''
                        )}
                      </div>
                      <div className="pedido-items" style={{ marginTop: 8, maxWidth: 360 }}>
                        {e.items.map((i) => (
                          <div key={i.id}>
                            <span>
                              {i.cantidad} × {i.nombre_producto}
                            </span>
                            <span className="negrita">{pesos(i.precio_unitario * i.cantidad)}</span>
                          </div>
                        ))}
                        <div style={{ borderTop: '1px dashed var(--borde-fuerte)', paddingTop: 4, marginTop: 2 }}>
                          <span className="negrita">Total</span>
                          <span className="negrita">{pesos(e.total)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="derecha columna gap-6" style={{ alignItems: 'flex-end' }}>
                      <div className="cifra negrita" style={{ fontSize: '1.15rem' }}>
                        {pesos(e.total)}
                      </div>
                      {e.estado === 'programada' && (
                        <div className="flex gap-6 envolver" style={{ justifyContent: 'flex-end' }}>
                          <Boton
                            variante="primario"
                            tamano="sm"
                            icono={CheckCheck}
                            disabled={esFutura || ocupado === e.id}
                            title={esFutura ? 'Solo puedes entregar el día programado o después' : undefined}
                            onClick={() => onEntregar(e)}
                          >
                            {esHoy ? 'Entregar' : esFutura ? 'Aún no es el día' : 'Entregar'}
                          </Boton>
                          <Boton
                            variante="peligro-suave"
                            tamano="sm"
                            icono={Ban}
                            disabled={ocupado === e.id}
                            onClick={() =>
                              cambiar(
                                e,
                                { estado: 'omitida' },
                                `Entrega de ${e.cliente_nombre} marcada como omitida.`,
                                {
                                  titulo: `¿Omitir la entrega de ${e.cliente_nombre}?`,
                                  texto: `La entrega de ${fechaCortaConHoy(e.fecha)} no se entregó y no sumará a la caja. Si luego la haces, puedes reprogramarla.`,
                                  textoConfirmar: 'Sí, omitir',
                                  peligro: true,
                                },
                              )
                            }
                          >
                            Omitir
                          </Boton>
                        </div>
                      )}
                      {omitida && (
                        <Boton
                          variante="secundario"
                          tamano="sm"
                          icono={RotateCcw}
                          disabled={ocupado === e.id || esFutura}
                          onClick={() => cambiar(e, { estado: 'programada' }, `Entrega de ${e.cliente_nombre} reprogramada.`)}
                        >
                          Reprogramar
                        </Boton>
                      )}
                      {entregada && (
                        <Boton
                          variante={e.pago_estado === 'pagada' ? 'secundario' : 'primario'}
                          tamano="sm"
                          icono={e.pago_estado === 'pagada' ? RotateCcw : CheckCheck}
                          disabled={ocupado === e.id}
                          onClick={() =>
                            cambiar(
                              e,
                              { pago_estado: e.pago_estado === 'pagada' ? 'pendiente' : 'pagada' },
                              e.pago_estado === 'pagada'
                                ? `Entrega de ${e.cliente_nombre} marcada como pendiente de pago.`
                                : `Entrega de ${e.cliente_nombre} marcada como pagada.`,
                            )
                          }
                        >
                          {e.pago_estado === 'pagada' ? 'Marcar por cobrar' : 'Marcar pagada'}
                        </Boton>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

/* ===================== Planes / clientes fijos ===================== */
function VistaPlanes({
  planes,
  onNuevo,
  onEditar,
}: {
  planes: PlanB2B[];
  onNuevo: () => void;
  onEditar: (plan: PlanB2B) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<string | null>(null);

  const alternarActivo = async (plan: PlanB2B) => {
    const nuevo = !plan.activo;
    if (!nuevo) {
      const ok = await confirmar({
        titulo: `¿Desactivar a ${plan.cliente_nombre}?`,
        texto:
          'Dejará de generar entregas nuevas desde hoy en adelante. Las entregas ya hechas y su historial se conservan. Puedes reactivarlo cuando quieras.',
        textoConfirmar: 'Sí, desactivar',
        textoCancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(plan.id);
    try {
      await api.patch(`/app/b2b/planes/${plan.id}`, { activo: nuevo });
      toast.exito(nuevo ? `${plan.cliente_nombre} reactivado.` : `${plan.cliente_nombre} desactivado.`);
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  const eliminar = async (plan: PlanB2B) => {
    const ok = await confirmar({
      titulo: `¿Eliminar a ${plan.cliente_nombre}?`,
      texto:
        'Se borrará el plan y las entregas programadas de esta semana que aún no se han hecho. Solo se puede eliminar si no tiene entregas realizadas.',
      textoConfirmar: 'Sí, eliminar',
      textoCancelar: 'Volver',
      peligro: true,
    });
    if (!ok) return;
    setOcupado(plan.id);
    try {
      await api.del(`/app/b2b/planes/${plan.id}`);
      toast.exito(`Cliente fijo ${plan.cliente_nombre} eliminado.`);
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  if (planes.length === 0) {
    return (
      <div className="tarjeta">
        <div className="vacio">
          <div className="vacio-icono">
            <Building2 size={26} aria-hidden />
          </div>
          <h3>Aún no tienes clientes fijos</h3>
          <p>
            Anota aquí a la cafetería, fonda u oficina que te compra cada semana. Eliges los días, la hora y los productos,
            y las entregas se programan solas.
          </p>
          <Boton variante="primario" icono={Plus} onClick={onNuevo}>
            Nuevo cliente fijo
          </Boton>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-2">
      {planes.map((p) => (
        <article key={p.id} className="tarjeta" style={!p.activo ? { opacity: 0.78 } : undefined}>
          <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ marginBottom: 6 }}>
                <Store size={19} aria-hidden /> {p.cliente_nombre}
              </h3>
              <div className="flex gap-6 envolver">
                <Badge tipo="neutro">{etiquetaTipoB2B(p.tipo)}</Badge>
                <Badge tipo={p.activo ? 'ok' : 'neutro'}>{p.activo ? 'Activo' : 'Desactivado'}</Badge>
              </div>
            </div>
            <div className="derecha">
              <div className="cifra negrita" style={{ fontSize: '1.15rem' }}>
                {pesos(p.total_por_entrega)}
              </div>
              <div className="mas-pequeno texto-3">por entrega</div>
            </div>
          </div>

          <div className="columna gap-10">
            <div>
              <div className="etiqueta-seccion" style={{ marginBottom: 6 }}>
                Días de entrega · {p.hora_entrega}
              </div>
              <div className="flex gap-6 envolver">
                {DIAS.map((dia) => (
                  <span
                    key={dia.valor}
                    className={cx('chip-dia', p.dias_semana.includes(dia.valor) && 'activo')}
                    style={{ cursor: 'default', minWidth: 44, justifyContent: 'center', display: 'inline-flex', alignItems: 'center', height: 32, borderRadius: 999 }}
                  >
                    {dia.etiqueta}
                  </span>
                ))}
              </div>
            </div>

            <div className="pedido-items">
              {p.items.map((i) => (
                <div key={i.id}>
                  <span>
                    {i.cantidad} × {i.nombre_producto}
                    {Math.abs(i.precio_unitario - i.subtotal / Math.max(i.cantidad, 1)) < 0.001 ? '' : ''}
                  </span>
                  <span>
                    {pesos(i.precio_unitario)} c/u · <strong>{pesos(i.subtotal)}</strong>
                  </span>
                </div>
              ))}
              <div style={{ borderTop: '1px dashed var(--borde-fuerte)', paddingTop: 4, marginTop: 2 }}>
                <span className="negrita">Total por entrega</span>
                <span className="negrita">{pesos(p.total_por_entrega)}</span>
              </div>
            </div>

            {(p.contacto || p.whatsapp || p.nota) && (
              <div className="mas-pequeno texto-2 columna gap-4">
                {p.contacto && <span>Contacto: {p.contacto}</span>}
                {p.whatsapp && <span>WhatsApp: {mostrarWhatsapp(p.whatsapp)}</span>}
                {p.nota && <span>Nota: {p.nota}</span>}
              </div>
            )}
          </div>

          <div className="tarjeta-pie flex envolver" style={{ gap: 8 }}>
            <Boton variante="secundario" tamano="sm" icono={Pencil} disabled={ocupado === p.id} onClick={() => onEditar(p)}>
              Editar
            </Boton>
            <Boton
              variante="secundario"
              tamano="sm"
              icono={p.activo ? Ban : RotateCcw}
              disabled={ocupado === p.id}
              onClick={() => alternarActivo(p)}
            >
              {p.activo ? 'Desactivar' : 'Reactivar'}
            </Boton>
            <Boton
              variante="peligro-suave"
              tamano="sm"
              icono={Trash2}
              disabled={ocupado === p.id}
              onClick={() => eliminar(p)}
              style={{ marginLeft: 'auto' }}
            >
              Eliminar
            </Boton>
          </div>
        </article>
      ))}
    </div>
  );
}

/* ===================== Hoja: crear / editar plan B2B ===================== */
interface LineaEdicion {
  cantidad: string;
  precio: string;
}

function HojaPlan({
  plan,
  productos,
  onCerrar,
}: {
  plan: PlanB2B | null;
  productos: Producto[];
  onCerrar: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const esEdicion = Boolean(plan);

  const [cliente, setCliente] = useState(plan?.cliente_nombre ?? '');
  const [tipo, setTipo] = useState(plan?.tipo ?? 'cafe');
  const [contacto, setContacto] = useState(plan?.contacto ?? '');
  const [whatsapp, setWhatsapp] = useState(plan?.whatsapp ?? '');
  const [nota, setNota] = useState(plan?.nota ?? '');
  const [dias, setDias] = useState<number[]>(plan?.dias_semana ?? [1, 2, 3, 4, 5]);
  const [hora, setHora] = useState(plan?.hora_entrega ?? '07:00');
  const [lineas, setLineas] = useState<Record<string, LineaEdicion>>(() => {
    const inicial: Record<string, LineaEdicion> = {};
    for (const i of plan?.items ?? []) {
      inicial[i.producto_id] = { cantidad: String(i.cantidad), precio: String(i.precio_unitario) };
    }
    return inicial;
  });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const porId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const activas = Object.entries(lineas);
  const total = activas.reduce((s, [id, l]) => {
    const c = Number(l.cantidad) || 0;
    const precio = l.precio.trim() === '' ? porId.get(id)?.precio_venta ?? 0 : aNumeroTexto(l.precio);
    return s + c * (Number.isFinite(precio) ? precio : 0);
  }, 0);

  const agregar = (p: Producto) =>
    setLineas((prev) => ({ ...prev, [p.id]: { cantidad: '1', precio: String(p.precio_venta) } }));
  const quitar = (id: string) =>
    setLineas((prev) => {
      const copia = { ...prev };
      delete copia[id];
      return copia;
    });
  const cambiarLinea = (id: string, campo: keyof LineaEdicion, valor: string) =>
    setLineas((prev) => ({ ...prev, [id]: { ...prev[id], [campo]: valor } }));

  const alternarDia = (dia: number) =>
    setDias((prev) => (prev.includes(dia) ? prev.filter((d) => d !== dia) : [...prev, dia].sort((a, b) => a - b)));

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (cliente.trim().length < 2) {
      setError('Escribe el nombre del cliente fijo.');
      return;
    }
    if (dias.length === 0) {
      setError('Elige al menos un día de entrega a la semana.');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
      setError('Escribe la hora de entrega (HH:MM).');
      return;
    }
    if (activas.length === 0) {
      setError('Agrega al menos un producto al pedido fijo.');
      return;
    }
    const items: Array<{ producto_id: string; cantidad: number; precio_unitario?: number }> = [];
    for (const [producto_id, l] of activas) {
      const cantidad = Number(l.cantidad.replace(',', '.'));
      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        setError(`La cantidad de ${porId.get(producto_id)?.nombre ?? 'un producto'} debe ser mayor que cero.`);
        return;
      }
      const item: { producto_id: string; cantidad: number; precio_unitario?: number } = { producto_id, cantidad };
      if (l.precio.trim() !== '') {
        const precio = aNumeroTexto(l.precio);
        if (!Number.isFinite(precio) || precio < 0) {
          setError(`El precio acordado de ${porId.get(producto_id)?.nombre ?? 'un producto'} no es válido.`);
          return;
        }
        const base = porId.get(producto_id)?.precio_venta ?? 0;
        if (Math.abs(precio - base) > 0.004) item.precio_unitario = precio;
      }
      items.push(item);
    }

    setEnviando(true);
    try {
      const body = {
        cliente_nombre: cliente.trim(),
        tipo,
        contacto: contacto.trim() || undefined,
        whatsapp: whatsapp.trim() || undefined,
        nota: nota.trim() || undefined,
        dias_semana: dias,
        hora_entrega: hora,
        items,
      };
      if (esEdicion && plan) {
        await api.patch(`/app/b2b/planes/${plan.id}`, {
          ...body,
          contacto: contacto.trim(),
          whatsapp: whatsapp.trim(),
          nota: nota.trim(),
        });
        toast.exito(`Cliente fijo ${cliente.trim()} actualizado. Las entregas de hoy en adelante se regeneraron.`);
      } else {
        await api.post('/app/b2b/planes', body);
        toast.exito(`Cliente fijo ${cliente.trim()} creado.`);
      }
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
      titulo={esEdicion ? 'Editar cliente fijo' : 'Nuevo cliente fijo'}
      subtitulo={
        esEdicion
          ? 'Los cambios aplican a las entregas programadas de hoy en adelante. Las ya entregadas no cambian.'
          : 'Un cliente que te compra siempre los mismos días. Las entregas se programan solas cada semana.'
      }
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-b2b" cargando={enviando} icono={Store}>
            {esEdicion ? 'Guardar cambios' : `Crear cliente fijo${total > 0 ? ` · ${pesos(total)}` : ''}`}
          </Boton>
        </>
      }
    >
      <form id="form-b2b" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <div className="campo-fila">
          <Campo etiqueta="Nombre del cliente fijo" requerido htmlFor="b2b-cliente">
            <input
              id="b2b-cliente"
              className="control"
              maxLength={100}
              placeholder="Ej.: Cafetería La Esquina"
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
              autoFocus
            />
          </Campo>
          <Campo etiqueta="Tipo de cliente" requerido htmlFor="b2b-tipo">
            <select id="b2b-tipo" className="control" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {TIPOS_B2B.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.etiqueta}
                </option>
              ))}
            </select>
          </Campo>
        </div>

        <div className="campo-fila">
          <Campo etiqueta="Persona de contacto" htmlFor="b2b-contacto" ayuda="Opcional">
            <input
              id="b2b-contacto"
              className="control"
              maxLength={80}
              placeholder="Ej.: Don Jorge"
              value={contacto}
              onChange={(e) => setContacto(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="WhatsApp" htmlFor="b2b-whatsapp" ayuda="Opcional">
            <input
              id="b2b-whatsapp"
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
          <span className="campo-etiqueta">
            Días de entrega a la semana <span className="req">*</span>
          </span>
          <div className="chips-dias" role="group" aria-label="Días de entrega">
            {DIAS.map((d) => (
              <button
                key={d.valor}
                type="button"
                className={cx('chip-dia', dias.includes(d.valor) && 'activo')}
                aria-pressed={dias.includes(d.valor)}
                onClick={() => alternarDia(d.valor)}
                style={{ minWidth: 52, justifyContent: 'center' }}
              >
                {d.etiqueta}
              </button>
            ))}
          </div>
          <span className="campo-ayuda">
            {dias.length === 0 ? 'Elige al menos un día.' : `Entregas: ${dias.map(nombreDia).join(', ')}.`}
          </span>
        </div>

        <Campo etiqueta="Hora de entrega" requerido htmlFor="b2b-hora" ayuda="A qué hora llevas el pedido cada uno de esos días.">
          <input
            id="b2b-hora"
            className="control"
            type="time"
            value={hora}
            onChange={(e) => setHora(e.target.value)}
            style={{ maxWidth: 180 }}
          />
        </Campo>

        <div>
          <div className="flex entre envolver" style={{ marginBottom: 8, gap: 8 }}>
            <div>
              <span className="campo-etiqueta">
                Productos del pedido fijo <span className="req">*</span>
              </span>
              <span className="campo-ayuda" style={{ display: 'block' }}>
                Agrega los productos y ajusta la cantidad y, si lo acordaste distinto, el precio por unidad.
              </span>
            </div>
            {total > 0 && (
              <Badge tipo="marca">
                Total por entrega: {pesos(total)}
              </Badge>
            )}
          </div>

          {productos.length === 0 ? (
            <Alerta tipo="aviso">No tienes productos activos. Crea productos en Costos y precios para armar el pedido fijo.</Alerta>
          ) : (
            <div className="lista">
              {productos.map((p) => {
                const linea = lineas[p.id];
                if (!linea) {
                  return (
                    <div key={p.id} className="publico-producto">
                      <div className="crecer">
                        <div className="publico-producto-nombre">{p.nombre}</div>
                        <div className="publico-producto-precio">{pesos(p.precio_venta)} por unidad</div>
                      </div>
                      <div className="pasos-cantidad">
                        <button type="button" className="agregar" onClick={() => agregar(p)}>
                          <Plus size={15} aria-hidden /> Agregar
                        </button>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={p.id} className="receta-fila" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <div className="crecer" style={{ minWidth: 140 }}>
                      <div className="negrita">{p.nombre}</div>
                      <div className="mas-pequeno texto-3">Precio de lista: {pesos(p.precio_venta)}</div>
                    </div>
                    <div className="flex gap-8 envolver" style={{ alignItems: 'flex-end' }}>
                      <div style={{ width: 92 }}>
                        <label className="campo-etiqueta" htmlFor={`cant-${p.id}`} style={{ fontSize: '0.74rem' }}>
                          Cantidad
                        </label>
                        <input
                          id={`cant-${p.id}`}
                          className="control"
                          inputMode="decimal"
                          value={linea.cantidad}
                          onChange={(e) => cambiarLinea(p.id, 'cantidad', e.target.value.replace(/[^\d.,]/g, ''))}
                        />
                      </div>
                      <div style={{ width: 132 }}>
                        <label className="campo-etiqueta" htmlFor={`precio-${p.id}`} style={{ fontSize: '0.74rem' }}>
                          Precio acordado
                        </label>
                        <DineroInput
                          id={`precio-${p.id}`}
                          valor={linea.precio}
                          onCambiar={(v) => cambiarLinea(p.id, 'precio', v)}
                        />
                      </div>
                      <Boton variante="peligro-suave" tamano="sm" icono={Trash2} onClick={() => quitar(p.id)} aria-label={`Quitar ${p.nombre}`}>
                        Quitar
                      </Boton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Campo etiqueta="Nota" htmlFor="b2b-nota" ayuda="Opcional. Ej.: entregar en la puerta de atrás, empacado por separado.">
          <input
            id="b2b-nota"
            className="control"
            maxLength={240}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </Campo>

        {esEdicion && (
          <Alerta tipo="info">
            Al guardar cambios en días, hora o productos se regeneran las entregas <strong>programadas de hoy en adelante</strong>.
            Las entregas ya realizadas u omitidas se conservan igual.
          </Alerta>
        )}
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: entregar entrega B2B ===================== */
function HojaEntregarB2B({ entrega, onCerrar }: { entrega: EntregaB2B; onCerrar: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [medio, setMedio] = useState('efectivo');
  const [pagoEstado, setPagoEstado] = useState<'pagada' | 'pendiente'>('pagada');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const entregar = async () => {
    setError(null);
    setEnviando(true);
    try {
      await api.patch(`/app/b2b/entregas/${entrega.id}`, {
        estado: 'entregada',
        medio_pago: medio,
        pago_estado: pagoEstado,
      });
      toast.exito(
        `Entrega de ${entrega.cliente_nombre} registrada por ${pesos(entrega.total)}. La venta entró a la caja.`,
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
      titulo={`Entregar a ${entrega.cliente_nombre}`}
      subtitulo={`${fechaCortaConHoy(entrega.fecha)} · ${entrega.hora_entrega} · ${pesos(entrega.total)}`}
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
        {entrega.items.map((i) => (
          <div key={i.id}>
            <span>
              {i.cantidad} × {i.nombre_producto}
            </span>
            <span className="negrita">{pesos(i.precio_unitario * i.cantidad)}</span>
          </div>
        ))}
        <div style={{ borderTop: '1px dashed var(--borde-fuerte)', paddingTop: 4, marginTop: 2 }}>
          <span className="negrita">Total</span>
          <span className="negrita">{pesos(entrega.total)}</span>
        </div>
      </div>

      <div className="campo">
        <span className="campo-etiqueta">¿Cómo te pagó el cliente fijo?</span>
        <label className={cx('opcion-tarjeta', pagoEstado === 'pagada' && 'activa')}>
          <input type="radio" name="b2b-pago" checked={pagoEstado === 'pagada'} onChange={() => setPagoEstado('pagada')} />
          <span>
            <strong>Pagada</strong>
            <span>Te pagó en el momento de la entrega.</span>
          </span>
        </label>
        <label className={cx('opcion-tarjeta', pagoEstado === 'pendiente' && 'activa')} style={{ marginTop: 8 }}>
          <input type="radio" name="b2b-pago" checked={pagoEstado === 'pendiente'} onChange={() => setPagoEstado('pendiente')} />
          <span>
            <strong>Pendiente de pago</strong>
            <span>Te paga después (quincena o fin de mes). Igual entra a la caja como venta.</span>
          </span>
        </label>
      </div>

      <div className="campo">
        <span className="campo-etiqueta">Medio de pago</span>
        <SelectorMedio valor={medio} onCambiar={setMedio} opciones={MEDIOS} />
      </div>

      <Alerta tipo="info">
        Al confirmar, la entrega se marca como realizada y se registra la venta de {pesos(entrega.total)} en la caja con
        fecha de hoy.
      </Alerta>
    </Hoja>
  );
}
