import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Cake,
  CheckCircle2,
  Clock,
  Megaphone,
  PieChart,
  ShoppingBag,
  Store,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { api, urlPublicaPanaderia } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { nombreMesCorto } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import type { CajaResumen, MetaSemana, UtilidadAtribuible } from '../../lib/tipos';
import { fechaCortaConHoy, saludoBogota } from './comunes';
import { Alerta, Badge, BarraProgreso, CajaQR, Cargando, ErrorCaja, Kpi, Truco } from '../../componentes/ui';
import { GraficaSemana } from '../../componentes/datos';
import { etiquetaEstadoMargen, etiquetaMedio, pesos, porcentaje, etiquetaTipoB2B } from '../../lib/formato';

interface InicioRespuesta {
  rol: 'dueno' | 'ayudante';
  nombre: string;
  cuenta_nombre: string;
  hoy: string;
  semana: Omit<CajaResumen, 'movimientos' | 'fiados'>;
  meta: MetaSemana | null;
  pedidos_en_cola: {
    total: number;
    items: Array<{
      id: string;
      codigo: string;
      cliente_nombre: string;
      fecha_recogida: string;
      hora_recogida: string | null;
      estado: string;
      pago_estado: string;
      medio_pago: string;
      total: number;
      origen: string;
    }>;
  };
  encargos_proximos: {
    total: number;
    items: Array<{
      id: string;
      cliente_nombre: string;
      descripcion: string;
      fecha_entrega: string;
      hora_entrega: string | null;
      valor: number;
      abono: number;
      saldo: number;
      estado: string;
      dias_para_entrega: number;
    }>;
  };
  b2b_hoy: Array<{ id: string; cliente_nombre: string; tipo: string; hora_entrega: string; total: number; pago_estado: string; estado: string }>;
  clientes: { total: number; aceptan: number };
  solo_dueno: null | {
    alertas_margen: Array<{
      id: string;
      nombre: string;
      precio_venta: number;
      costo_unitario: number;
      margen_pesos: number;
      margen_porcentaje: number;
      estado_margen: string;
    }>;
    utilidad_mes: UtilidadAtribuible;
    margen_minimo_porcentaje: number;
    limite_campanas_dia: number;
    campanas_hoy: number;
  };
}

export function PaginaInicio() {
  useTitulo('Inicio');
  const { usuario } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['inicio'],
    queryFn: () => api.get<InicioRespuesta>('/app/inicio'),
  });

  if (isLoading) return <div className="pagina"><Cargando texto="Preparando el resumen de tu panadería…" /></div>;
  if (error || !data) return <div className="pagina"><ErrorCaja error={error} onReintentar={() => refetch()} /></div>;

  const { semana, solo_dueno: soloDueno } = data;
  const primerNombre = data.nombre.split(' ')[0];
  const esDueno = data.rol === 'dueno';

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">{fechaCortaConHoy(data.hoy)}</span>
          <h1>
            {saludoBogota()}, {primerNombre}
          </h1>
          <p className="cabecera-pagina-sub">
            {esDueno
              ? 'Así van las cuentas de tu panadería esta semana. Todo lo que ves es solo de tu negocio.'
              : 'Este es el resumen de hoy en la panadería. Desde aquí puedes ir a Caja, Pedidos y Encargos.'}
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Link to="/app/caja" className="btn btn-primario">
            <Wallet size={18} aria-hidden /> Ir a la caja
          </Link>
          <Link to="/app/pedidos" className="btn btn-secundario">
            <ShoppingBag size={18} aria-hidden /> Pedidos
            {data.pedidos_en_cola.total > 0 && <Badge tipo="marca">{data.pedidos_en_cola.total}</Badge>}
          </Link>
        </div>
      </header>

      {/* ===== Plata de la semana ===== */}
      <section className="tarjeta tarjeta-oscura" aria-label="Resumen de la semana">
        <div className="entre entre-arriba">
          <div>
            <div className="etiqueta-seccion" style={{ color: '#e0bf98' }}>
              Plata de la semana · {fechasSemanaTexto(semana.semana_inicio, semana.semana_fin)}
            </div>
            <div className="flex" style={{ alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
              <span style={{ fontFamily: 'var(--fuente-titulo)', fontWeight: 700, fontSize: 'clamp(2.3rem, 1.9rem + 2.4vw, 3.3rem)', lineHeight: 1.05, color: '#fff7ea' }} className="cifra">
                {pesos(semana.disponible)}
              </span>
              <span style={{ color: '#ecd2b2', fontWeight: 600 }}>
                {semana.en_rojo ? 'te falta para cubrir los gastos' : 'te queda disponible'}
              </span>
            </div>
            <p style={{ color: '#e6cdb0', marginTop: 6, fontSize: '0.9rem' }}>
              {semana.en_rojo
                ? `Los gastos de la semana superan lo vendido por ${pesos(semana.faltante)}.`
                : 'Es lo que queda de lo vendido después de restar los gastos de la semana.'}
            </p>
          </div>
          <Link to="/app/caja" className="btn btn-sm" style={{ background: 'rgba(255,240,220,0.14)', color: '#fff3e2', border: '1px solid rgba(255,240,220,0.2)' }}>
            Ver caja <ArrowRight size={15} aria-hidden />
          </Link>
        </div>

        <div className="grid grid-4 mt-16" style={{ gap: 10 }}>
          <MiniDatoOscuro etiqueta="Vendido" valor={pesos(semana.ventas_total)} icono={Wallet} />
          <MiniDatoOscuro etiqueta="Gastado" valor={pesos(semana.gastos_total)} icono={TrendingUp} />
          <MiniDatoOscuro etiqueta="Fiados por cobrar" valor={pesos(semana.fiados_por_cobrar)} icono={Users} />
          <MiniDatoOscuro etiqueta="Fiados nuevos" valor={pesos(semana.fiados_nuevos_semana)} icono={Clock} />
        </div>
      </section>

      {/* ===== Gráfica + meta / medios ===== */}
      <section className="grid grid-13">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <TrendingUp size={19} aria-hidden /> Ventas y gastos por día
            </h3>
            <span className="mas-pequeno texto-3">Esta semana</span>
          </div>
          <GraficaSemana dias={semana.ventas_por_dia} />
          <div className="tarjeta-pie">
            {semana.ventas_total === 0 && semana.gastos_total === 0
              ? 'Todavía no hay ventas ni gastos registrados esta semana. Cuando registres el primero, lo verás aquí.'
              : `Hasta hoy llevas ${pesos(semana.ventas_total)} vendidos y ${pesos(semana.gastos_total)} en gastos.`}
          </div>
        </div>

        <div className="columna gap-16">
          {esDueno && data.meta ? (
            <TarjetaMeta meta={data.meta} semana={semana} />
          ) : (
            <div className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <Target size={19} aria-hidden /> Meta de la semana
                </h3>
              </div>
              {esDueno ? (
                <>
                  <p className="texto-2" style={{ fontSize: '0.92rem' }}>
                    Aún no has definido la meta de esta semana. Pon una meta de ventas o de utilidad y mira qué tan cerca
                    estás.
                  </p>
                  <Link to="/app/meta" className="btn btn-secundario btn-sm mt-12">
                    Definir meta <ArrowRight size={15} aria-hidden />
                  </Link>
                </>
              ) : (
                <p className="texto-2" style={{ fontSize: '0.92rem' }}>
                  La meta semanal la define el dueño de la panadería. Tú puedes ver las ventas del día en Caja.
                </p>
              )}
            </div>
          )}

          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <Wallet size={19} aria-hidden /> ¿Cómo te han pagado?
              </h3>
            </div>
            <div className="columna gap-12">
              {semana.ventas_por_medio.map((m) => (
                <div key={m.medio} className="barra-fila">
                  <span>{etiquetaMedio(m.medio)}</span>
                  <span className="barra-valor">{pesos(m.total)}</span>
                  <div className="progreso">
                    <span style={{ width: `${semana.ventas_total > 0 ? Math.min(100, (m.total / semana.ventas_total) * 100) : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ===== Pedidos y encargos ===== */}
      <section className="grid grid-2">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <ShoppingBag size={19} aria-hidden /> Pedidos en cola
              {data.pedidos_en_cola.total > 0 && <Badge tipo="marca">{data.pedidos_en_cola.total}</Badge>}
            </h3>
            <Link to="/app/pedidos" className="enlace-boton mas-pequeno">
              Ver todos
            </Link>
          </div>
          {data.pedidos_en_cola.items.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.92rem' }}>
              No hay pedidos pendientes por entregar. Cuando un cliente pida desde el QR o desde el mostrador, aparecerá
              aquí.
            </p>
          ) : (
            <div className="lista">
              {data.pedidos_en_cola.items.map((p) => (
                <div key={p.id} className="lista-item" style={{ alignItems: 'center' }}>
                  <div className="crecer">
                    <div className="flex gap-8 envolver">
                      <span className="pedido-codigo" style={{ fontSize: '1.08rem' }}>
                        {p.codigo}
                      </span>
                      <Badge tipo={p.estado === 'listo' ? 'ok' : 'aviso'}>{p.estado === 'listo' ? 'Listo' : 'Pendiente'}</Badge>
                    </div>
                    <div className="lista-sub">
                      {p.cliente_nombre} · {fechaCortaConHoy(p.fecha_recogida)}
                      {p.hora_recogida ? ` · ${p.hora_recogida}` : ''}
                    </div>
                  </div>
                  <div className="derecha">
                    <div className="negrita cifra">{pesos(p.total)}</div>
                    <div className="mas-pequeno texto-3">{p.pago_estado === 'pagado' ? 'Pagado' : 'Paga al recoger'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {data.pedidos_en_cola.total > data.pedidos_en_cola.items.length && (
            <div className="tarjeta-pie">Y {data.pedidos_en_cola.total - data.pedidos_en_cola.items.length} pedido(s) más en la cola.</div>
          )}
        </div>

        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Cake size={19} aria-hidden /> Encargos próximos
              {data.encargos_proximos.total > 0 && <Badge tipo="marca">{data.encargos_proximos.total}</Badge>}
            </h3>
            <Link to="/app/encargos" className="enlace-boton mas-pequeno">
              Ver todos
            </Link>
          </div>
          {data.encargos_proximos.items.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.92rem' }}>
              No tienes encargos pendientes. Anota aquí las tortas, roscones y pedidos especiales para que no se te pasen.
            </p>
          ) : (
            <div className="lista">
              {data.encargos_proximos.items.map((e) => (
                <div key={e.id} className="lista-item" style={{ alignItems: 'center' }}>
                  <div className="crecer">
                    <div className="lista-titulo">{e.descripcion}</div>
                    <div className="lista-sub">
                      {e.cliente_nombre} · {textoEntrega(e.dias_para_entrega)}
                      {e.hora_entrega ? ` · ${e.hora_entrega}` : ''}
                    </div>
                  </div>
                  <div className="derecha">
                    <div className="negrita cifra">{pesos(e.saldo)}</div>
                    <div className="mas-pequeno texto-3">saldo</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {data.encargos_proximos.total > data.encargos_proximos.items.length && (
            <div className="tarjeta-pie">
              Y {data.encargos_proximos.total - data.encargos_proximos.items.length} encargo(s) más pendientes.
            </div>
          )}
        </div>
      </section>

      {/* ===== B2B hoy y clientes ===== */}
      <section className="grid grid-2">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Store size={19} aria-hidden /> Entregas fijas de hoy
            </h3>
            <Link to="/app/b2b" className="enlace-boton mas-pequeno">
              Ver entregas
            </Link>
          </div>
          {data.b2b_hoy.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.92rem' }}>
              Hoy no tienes entregas de clientes fijos programadas.
            </p>
          ) : (
            <div className="lista">
              {data.b2b_hoy.map((b) => (
                <div key={b.id} className="lista-item" style={{ alignItems: 'center' }}>
                  <div className="crecer">
                    <div className="lista-titulo">{b.cliente_nombre}</div>
                    <div className="lista-sub">
                      {etiquetaTipoB2B(b.tipo)} · entrega {b.hora_entrega}
                    </div>
                  </div>
                  <div className="derecha">
                    <div className="negrita cifra">{pesos(b.total)}</div>
                    <Badge tipo={b.pago_estado === 'pagada' ? 'ok' : 'neutro'}>{b.pago_estado === 'pagada' ? 'Pagada' : 'Por cobrar'}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Users size={19} aria-hidden /> Clientes del barrio
            </h3>
            <Link to="/app/clientes" className="enlace-boton mas-pequeno">
              Ver clientes y QR
            </Link>
          </div>
          <div className="flex gap-16 envolver" style={{ alignItems: 'center' }}>
            <div className="crecer" style={{ minWidth: 160 }}>
              <div className="grid grid-2" style={{ gap: 10 }}>
                <Kpi etiqueta="Registrados" valor={data.clientes.total} />
                <Kpi etiqueta="Aceptan promos" valor={data.clientes.aceptan} tono="verde" />
              </div>
              <p className="mas-pequeno texto-2 mt-12">
                Comparte tu QR en el mostrador para que los vecinos se registren y hagan pedidos desde el celular.
              </p>
            </div>
            <CajaQR
              url={urlPublicaPanaderia(usuario?.cuenta?.id ?? '')}
              nombreArchivo="qr-panaderia.png"
              idCanvas="qr-inicio"
              mini
              sinBotones
            />
          </div>
        </div>
      </section>

      {/* ===== Solo dueño ===== */}
      {esDueno && soloDueno && (
        <>
          <div className="flex entre" style={{ marginTop: 4 }}>
            <h2>Para ti, que llevas las cuentas</h2>
            <span className="mas-pequeno texto-3">Solo lo ve el dueño de la panadería</span>
          </div>

          <section className="grid grid-2">
            <div className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <PieChart size={19} aria-hidden /> Utilidad atribuible de {nombreMesCorto(soloDueno.utilidad_mes.periodo)}
                </h3>
                <Link to="/app/utilidad" className="enlace-boton mas-pequeno">
                  Ver detalle
                </Link>
              </div>
              <div className="flex" style={{ alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span className="titulo-display cifra" style={{ fontSize: '2rem', fontWeight: 700 }}>
                  {pesos(soloDueno.utilidad_mes.total)}
                </span>
                <span className="mas-pequeno texto-2">en el mes</span>
              </div>
              <div className="grid grid-2 mt-12" style={{ gap: 8 }}>
                {(
                  [
                    ['Sobrantes', soloDueno.utilidad_mes.componentes.sobrantes],
                    ['Pedidos', soloDueno.utilidad_mes.componentes.pedidos],
                    ['Clientes fijos', soloDueno.utilidad_mes.componentes.b2b],
                    ['Encargos', soloDueno.utilidad_mes.componentes.encargos],
                    ['Corrección de margen', soloDueno.utilidad_mes.componentes.margen_corregido],
                  ] as Array<[string, number]>
                ).map(([etiqueta, valor]) => (
                  <div key={etiqueta} className="flex entre" style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 10, padding: '8px 11px', gap: 6 }}>
                    <span className="mas-pequeno texto-2">{etiqueta}</span>
                    <span className="mas-pequeno negrita cifra">{pesos(valor)}</span>
                  </div>
                ))}
              </div>
              <div className="tarjeta-pie">
                Cargo variable ({soloDueno.utilidad_mes.porcentaje_cargo_variable} % de la utilidad positiva, tope {pesos(soloDueno.utilidad_mes.tope_cargo_variable_cop)}):{' '}
                <strong>{pesos(soloDueno.utilidad_mes.cargo_variable)}</strong>
              </div>
            </div>

            <div className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <AlertTriangle size={19} aria-hidden /> Productos para revisar
                </h3>
                <span className="mas-pequeno texto-3">Margen mínimo: {porcentaje(soloDueno.margen_minimo_porcentaje)}</span>
              </div>
              {soloDueno.alertas_margen.length === 0 ? (
                <Alerta tipo="exito">
                  <strong>Todos tus productos activos tienen margen saludable.</strong> Así se ve el margen de cada uno frente
                  a tu mínimo de {porcentaje(soloDueno.margen_minimo_porcentaje)}.
                </Alerta>
              ) : (
                <div className="lista">
                  {soloDueno.alertas_margen.map((p) => (
                    <Link
                      key={p.id}
                      to={`/app/costos/producto/${p.id}`}
                      className="lista-item"
                      style={{ alignItems: 'center', color: 'inherit', textDecoration: 'none' }}
                    >
                      <div className="crecer">
                        <div className="lista-titulo">{p.nombre}</div>
                        <div className="lista-sub">
                          Precio {pesos(p.precio_venta)} · Costo {pesos(p.costo_unitario)}
                        </div>
                      </div>
                      <div className="derecha">
                        <Badge tipo={tonoMargen(p.estado_margen)}>{etiquetaEstadoMargen(p.estado_margen)}</Badge>
                        <div className={`mas-pequeno negrita mt-4 ${p.margen_pesos < 0 ? 'texto-rojo' : ''}`}>{porcentaje(p.margen_porcentaje)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              <div className="tarjeta-pie flex entre envolver">
                <span>
                  Campañas de sobrantes hoy: <strong>{soloDueno.campanas_hoy}</strong> de {soloDueno.limite_campanas_dia} recomendadas
                </span>
                <Link to="/app/margen" className="enlace-boton mas-pequeno">
                  Reporte de margen <ArrowRight size={13} aria-hidden style={{ display: 'inline' }} />
                </Link>
              </div>
            </div>
          </section>
        </>
      )}

      {esDueno && soloDueno && soloDueno.campanas_hoy >= soloDueno.limite_campanas_dia && soloDueno.limite_campanas_dia > 0 && (
        <Truco>
          Ya generaste {soloDueno.campanas_hoy} campaña(s) hoy. El límite recomendado es {soloDueno.limite_campanas_dia} al día
          para no cansar a tus clientes con demasiados mensajes.{' '}
          <Link to="/app/promociones">Ir a Promociones</Link>
        </Truco>
      )}
    </div>
  );
}

function MiniDatoOscuro({ etiqueta, valor, icono: Icono }: { etiqueta: string; valor: string; icono: typeof Wallet }) {
  return (
    <div style={{ background: 'rgba(255, 240, 220, 0.09)', border: '1px solid rgba(255, 240, 220, 0.13)', borderRadius: 13, padding: '11px 13px' }}>
      <div className="flex gap-6" style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#dcbf9c' }}>
        <Icono size={14} aria-hidden /> {etiqueta}
      </div>
      <div className="titulo-display cifra" style={{ fontSize: '1.32rem', fontWeight: 700, color: '#fff7ea', marginTop: 3 }}>
        {valor}
      </div>
    </div>
  );
}

function TarjetaMeta({ meta, semana }: { meta: MetaSemana; semana: Omit<CajaResumen, 'movimientos' | 'fiados'> }) {
  const tipo = meta.meta?.tipo === 'utilidad' ? 'utilidad disponible' : 'ventas';
  const pct = meta.progreso_porcentaje;
  return (
    <div className="tarjeta">
      <div className="tarjeta-cabecera">
        <h3>
          <Target size={19} aria-hidden /> Meta de la semana
        </h3>
        <Badge tipo={meta.cumplida ? 'ok' : 'marca'}>{meta.cumplida ? '¡Cumplida!' : `${porcentaje(pct)}`}</Badge>
      </div>
      {meta.meta ? (
        <>
          <div className="flex gap-8" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className="titulo-display cifra" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
              {pesos(meta.actual)}
            </span>
            <span className="texto-2 mas-pequeno">de {pesos(meta.meta.monto)} en {tipo}</span>
          </div>
          <div className="mt-12">
            <BarraProgreso valor={pct} verde={meta.cumplida} />
          </div>
          <p className="mas-pequeno texto-2 mt-8">
            {meta.cumplida
              ? `¡Meta cumplida! Superaste o igualaste la meta de ${tipo} de la semana.`
              : `Te faltan ${pesos(meta.restante)} para cumplir la meta de ${tipo}.`}
          </p>
          <div className="tarjeta-pie flex entre envolver">
            <span>
              Vendido {pesos(semana.ventas_total)} · Gastos {pesos(semana.gastos_total)}
            </span>
            <Link to="/app/meta" className="enlace-boton mas-pequeno">
              Cambiar meta
            </Link>
          </div>
        </>
      ) : (
        <p className="texto-2">Esta semana aún no tiene meta.</p>
      )}
    </div>
  );
}

function textoEntrega(dias: number): string {
  if (dias === 0) return 'Se entrega hoy';
  if (dias === 1) return 'Se entrega mañana';
  if (dias > 1) return `Se entrega en ${dias} días`;
  if (dias === -1) return 'Se entregaba ayer';
  return `Atrasado ${Math.abs(dias)} días`;
}

function fechasSemanaTexto(inicio: string, fin: string): string {
  return `${fechaCortaConHoy(inicio)} al ${fechaCortaConHoy(fin)}`;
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
