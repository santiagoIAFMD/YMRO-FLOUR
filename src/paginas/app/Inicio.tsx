import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Cake,
  CalendarClock,
  CheckCircle2,
  Clock,
  PieChart,
  ShoppingBag,
  Store,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api } from '../../lib/api';
import { nombreMesCorto } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import type { CajaResumen, MetaSemana, UtilidadAtribuible } from '../../lib/tipos';
import { fechaCortaConHoy, saludoBogota } from './comunes';
import {
  Alerta,
  Badge,
  BarraProgreso,
  Cargando,
  ErrorCaja,
  Kpi,
  Plegable,
  Truco,
} from '../../componentes/ui';
import { BarraDato, GraficaSemana } from '../../componentes/datos';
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
    por_confirmar: number;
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
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['inicio'],
    queryFn: () => api.get<InicioRespuesta>('/app/inicio'),
  });

  if (isLoading) return <div className="pagina"><Cargando texto="Preparando el resumen de tu panadería…" /></div>;
  if (error || !data) return <div className="pagina"><ErrorCaja error={error} onReintentar={() => refetch()} /></div>;

  const { semana, solo_dueno: soloDueno } = data;
  const primerNombre = data.nombre.split(' ')[0];
  const esDueno = data.rol === 'dueno';
  const pagosSemana = [...semana.ventas_por_medio].sort((a, b) => b.total - a.total);
  const hayDisponible = !semana.en_rojo && semana.disponible > 0;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">{fechaCortaConHoy(data.hoy)}</span>
          <h1>
            {saludoBogota()}, {primerNombre}
          </h1>
          <p className="cabecera-pagina-sub">
            {esDueno ? 'Así van las cuentas de tu panadería esta semana.' : 'Este es el resumen de tu panadería esta semana.'}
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

      {/* ===== Resumen de la semana: ingresos, gastos y disponible ===== */}
      <section aria-label="Resumen de la semana" className="columna gap-10">
        <div className="entre">
          <h2 style={{ fontSize: '1.05rem' }}>Esta semana</h2>
          <span className="mas-pequeno texto-3">
            {fechasSemanaTexto(semana.semana_inicio, semana.semana_fin)}
          </span>
        </div>
        <div className="grid grid-3">
          <Kpi
            etiqueta="Ingresos"
            valor={pesos(semana.ventas_total)}
            tono="verde"
            icono={ArrowUpRight}
            pie="Lo vendido en la semana"
          />
          <Kpi
            etiqueta="Gastos"
            valor={pesos(semana.gastos_total)}
            tono="rojo"
            icono={ArrowDownLeft}
            pie="Lo gastado en la semana"
          />
          <Kpi
            etiqueta={semana.en_rojo ? 'Faltante' : 'Disponible'}
            valor={pesos(semana.en_rojo ? semana.faltante : semana.disponible)}
            tono={semana.en_rojo ? 'rojo' : 'azul'}
            icono={Wallet}
            insignia={
              semana.en_rojo
                ? { icono: AlertTriangle, tono: 'alerta' }
                : hayDisponible
                  ? { icono: CheckCircle2, tono: 'ok' }
                  : undefined
            }
            pie={
              semana.en_rojo
                ? 'Los gastos superan los ingresos'
                : hayDisponible
                  ? 'Vas por buen camino: ingresos mayores a gastos'
                  : 'Ingresos menos gastos'
            }
          />
        </div>
      </section>

      {/* ===== Gráfica + meta ===== */}
      <section className="grid grid-13">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <TrendingUp size={19} aria-hidden /> Ventas y gastos por día
            </h3>
          </div>
          <GraficaSemana dias={semana.ventas_por_dia} />
          {semana.ventas_total === 0 && semana.gastos_total === 0 && (
            <div className="tarjeta-pie">Todavía no hay movimientos esta semana.</div>
          )}
        </div>

        {esDueno && data.meta ? (
          <TarjetaMeta meta={data.meta} />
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
                  Aún no tienes meta para esta semana.
                </p>
                <Link to="/app/meta" className="btn btn-secundario btn-sm mt-12">
                  Definir meta <ArrowRight size={15} aria-hidden />
                </Link>
              </>
            ) : (
              <p className="texto-2" style={{ fontSize: '0.92rem' }}>
                La meta semanal la define el dueño de la panadería.
              </p>
            )}
          </div>
        )}
      </section>

      {/* ===== Pedidos y encargos ===== */}
      <section className="grid grid-2">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <ShoppingBag size={19} aria-hidden /> Pedidos en cola
              {data.pedidos_en_cola.total > 0 && <Badge tipo="marca">{data.pedidos_en_cola.total}</Badge>}
              {data.pedidos_en_cola.por_confirmar > 0 && (
                <Badge tipo="aviso">{data.pedidos_en_cola.por_confirmar} por confirmar</Badge>
              )}
            </h3>
            <Link to="/app/pedidos" className="enlace-boton">
              Ver todos
            </Link>
          </div>
          {data.pedidos_en_cola.items.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.92rem' }}>
              Sin pedidos pendientes.
            </p>
          ) : (
            <div className="lista">
              {data.pedidos_en_cola.items.map((p) => (
                <div key={p.id} className="lista-item" style={{ alignItems: 'center' }}>
                  <div className="crecer">
                    <div className="flex gap-8 envolver">
                      <span className="pedido-codigo">{p.codigo}</span>
                      <Badge
                        tipo={p.estado === 'por_confirmar' ? 'marca' : p.estado === 'listo' ? 'ok' : 'aviso'}
                      >
                        {p.estado === 'por_confirmar' ? 'Por confirmar' : p.estado === 'listo' ? 'Listo' : 'Pendiente'}
                      </Badge>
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
            <div className="tarjeta-pie">Y {data.pedidos_en_cola.total - data.pedidos_en_cola.items.length} pedido(s) más.</div>
          )}
        </div>

        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Cake size={19} aria-hidden /> Encargos próximos
              {data.encargos_proximos.total > 0 && <Badge tipo="marca">{data.encargos_proximos.total}</Badge>}
            </h3>
            <Link to="/app/encargos" className="enlace-boton">
              Ver todos
            </Link>
          </div>
          {data.encargos_proximos.items.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.92rem' }}>
              Sin encargos próximos.
            </p>
          ) : (
            <div className="lista">
              {data.encargos_proximos.items.map((e) => {
                const estado = estadoEncargo(e.dias_para_entrega);
                const IconoEstado = estado.icono;
                return (
                  <div key={e.id} className="lista-item" style={{ alignItems: 'center' }}>
                    <div className="crecer">
                      <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                        <span className="lista-titulo">{e.descripcion}</span>
                        <Badge tipo={estado.tipo}>
                          <IconoEstado size={12} aria-hidden /> {estado.etiqueta}
                        </Badge>
                      </div>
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
                );
              })}
            </div>
          )}
          {data.encargos_proximos.total > data.encargos_proximos.items.length && (
            <div className="tarjeta-pie">
              Y {data.encargos_proximos.total - data.encargos_proximos.items.length} encargo(s) más.
            </div>
          )}
        </div>
      </section>

      {esDueno && soloDueno && soloDueno.alertas_margen.length > 0 && (
        <Link
          to="/app/margen"
          className="alerta alerta-aviso"
          style={{ textDecoration: 'none', alignItems: 'center' }}
        >
          <AlertTriangle size={18} aria-hidden />
          <span className="crecer">
            <strong>{soloDueno.alertas_margen.length} producto(s)</strong> necesitan revisar su margen.
          </span>
          <ArrowRight size={16} aria-hidden />
        </Link>
      )}

      {/* ===== Secciones secundarias, plegadas para no saturar ===== */}
      <Plegable
        titulo="Más detalles de la semana"
        resumen={
          esDueno
            ? 'Formas de pago, entregas fijas, fiados y utilidad del mes'
            : 'Formas de pago, entregas fijas y fiados'
        }
        icono={PieChart}
      >
        <div className="grid grid-2">
          <div>
            <div className="etiqueta-seccion" style={{ marginBottom: 10 }}>
              ¿Cómo te han pagado?
            </div>
            {pagosSemana.length === 0 ? (
              <p className="texto-2" style={{ fontSize: '0.9rem' }}>
                Aún no hay ventas esta semana.
              </p>
            ) : (
              <div className="columna gap-12">
                {pagosSemana.map((m) => (
                  <BarraDato
                    key={m.medio}
                    etiqueta={etiquetaMedio(m.medio)}
                    valor={m.total}
                    total={semana.ventas_total}
                    tono="verde"
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="etiqueta-seccion" style={{ marginBottom: 10 }}>
              Entregas fijas de hoy
            </div>
            {data.b2b_hoy.length === 0 ? (
              <p className="texto-2" style={{ fontSize: '0.9rem' }}>
                Sin entregas fijas para hoy.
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
                      <Badge tipo={b.pago_estado === 'pagada' ? 'ok' : 'neutro'}>
                        {b.pago_estado === 'pagada' ? 'Pagada' : 'Por cobrar'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex entre envolver" style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 14, padding: '12px 14px' }}>
          <div>
            <div className="etiqueta-seccion">Fiados</div>
            <div className="mas-pequeno texto-2 mt-4">
              Por cobrar <strong className="cifra">{pesos(semana.fiados_por_cobrar)}</strong> · Nuevos esta semana{' '}
              <strong className="cifra">{pesos(semana.fiados_nuevos_semana)}</strong>
            </div>
          </div>
          <Link to="/app/caja" className="enlace-boton">
            Ver fiados
          </Link>
        </div>

        {esDueno && soloDueno && (
          <div style={{ borderTop: '1px solid var(--borde)', paddingTop: 16 }} className="columna gap-12">
            <div className="entre">
              <div>
                <div className="etiqueta-seccion">Utilidad atribuible</div>
                <div className="mas-pequeno texto-3">{nombreMesCorto(soloDueno.utilidad_mes.periodo)}</div>
              </div>
              <Link to="/app/utilidad" className="enlace-boton">
                Ver detalle
              </Link>
            </div>
            <Kpi
              etiqueta="Utilidad del mes"
              valor={pesos(soloDueno.utilidad_mes.total)}
              tono="azul"
              icono={PieChart}
              pie={`Cargo variable: ${pesos(soloDueno.utilidad_mes.cargo_variable)}`}
            />
            <div className="grid grid-2" style={{ gap: 8 }}>
              {(
                [
                  ['Sobrantes', soloDueno.utilidad_mes.componentes.sobrantes],
                  ['Pedidos', soloDueno.utilidad_mes.componentes.pedidos],
                  ['Clientes fijos', soloDueno.utilidad_mes.componentes.b2b],
                  ['Encargos', soloDueno.utilidad_mes.componentes.encargos],
                  ['Corrección de margen', soloDueno.utilidad_mes.componentes.margen_corregido],
                ] as Array<[string, number]>
              ).map(([etiqueta, valor]) => (
                <div
                  key={etiqueta}
                  className="flex entre"
                  style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 10, padding: '8px 11px', gap: 6 }}
                >
                  <span className="mas-pequeno texto-2">{etiqueta}</span>
                  <span className="mas-pequeno negrita cifra">{pesos(valor)}</span>
                </div>
              ))}
            </div>

            {soloDueno.alertas_margen.length > 0 && (
              <div>
                <div className="entre" style={{ marginBottom: 4 }}>
                  <div className="etiqueta-seccion">Productos para revisar</div>
                  <span className="mas-pequeno texto-3">Margen mínimo: {porcentaje(soloDueno.margen_minimo_porcentaje)}</span>
                </div>
                <div className="lista">
                  {soloDueno.alertas_margen.map((p) => (
                    <Link
                      key={p.id}
                      to={`/app/costos/producto/${p.id}`}
                      className="lista-item"
                      style={{ alignItems: 'center', color: 'inherit' }}
                    >
                      <div className="crecer">
                        <div className="lista-titulo">{p.nombre}</div>
                        <div className="lista-sub">
                          Precio {pesos(p.precio_venta)} · Costo {pesos(p.costo_unitario)}
                        </div>
                      </div>
                      <div className="derecha">
                        <Badge tipo={tonoMargen(p.estado_margen)}>{etiquetaEstadoMargen(p.estado_margen)}</Badge>
                        <div className={`mas-pequeno negrita mt-4 ${p.margen_pesos < 0 ? 'texto-rojo' : ''}`}>
                          {porcentaje(p.margen_porcentaje)}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Plegable>

      {esDueno && soloDueno && soloDueno.campanas_hoy >= soloDueno.limite_campanas_dia && soloDueno.limite_campanas_dia > 0 && (
        <Truco titulo="Límite de campañas de hoy">
          Ya generaste {soloDueno.campanas_hoy} campaña(s) hoy. El límite recomendado es {soloDueno.limite_campanas_dia} al día
          para no cansar a tus clientes. <Link to="/app/promociones">Ir a Promociones</Link>
        </Truco>
      )}
    </div>
  );
}

function TarjetaMeta({ meta }: { meta: MetaSemana }) {
  const esUtilidad = meta.meta?.tipo === 'utilidad';
  const tipo = esUtilidad ? 'utilidad disponible' : 'ventas';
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
            <span className="titulo-display cifra" style={{ fontSize: '1.75rem' }}>
              {pesos(meta.actual)}
            </span>
            <span className="texto-2 mas-pequeno">de {pesos(meta.meta.monto)} en {tipo}</span>
          </div>
          <div className="mt-12">
            <BarraProgreso valor={pct} verde={meta.cumplida} azul={esUtilidad && !meta.cumplida} />
          </div>
          <p className="mas-pequeno texto-2 mt-8">
            {meta.cumplida
              ? '¡Meta cumplida!'
              : `Te faltan ${pesos(meta.restante)} para cumplir la meta de ${tipo}.`}
          </p>
          <div className="flex entre" style={{ marginTop: 10 }}>
            <Link to="/app/meta" className="enlace-boton">
              Cambiar meta
            </Link>
            <span className="mas-pequeno texto-3">Lunes a domingo</span>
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

function estadoEncargo(dias: number): {
  tipo: 'alerta' | 'ok' | 'aviso';
  etiqueta: string;
  icono: typeof Clock;
} {
  if (dias < 0) return { tipo: 'alerta', etiqueta: 'Atrasado', icono: Clock };
  if (dias === 0) return { tipo: 'ok', etiqueta: 'Hoy', icono: CalendarClock };
  return { tipo: 'aviso', etiqueta: 'Próximo', icono: CalendarClock };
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
