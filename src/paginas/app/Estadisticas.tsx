import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Minus,
  PieChart,
  Receipt,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api, qs } from '../../lib/api';
import { fechaCorta, fechaLarga, hoyBogota, lunesDe, nombreMes, periodoDe, sumarDias } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import { etiquetaCategoriaGasto, etiquetaMedio, pesos } from '../../lib/formato';
import type { EstadisticasRespuesta, VistaEstadisticas } from '../../lib/tipos';
import {
  Alerta,
  Cargando,
  ErrorCaja,
  Kpi,
  NavegadorPeriodo,
  NavegadorSemana,
  Plegable,
  Segmentado,
  cx,
} from '../../componentes/ui';
import { BarraDato, GraficaSemana } from '../../componentes/datos';
import { capitalizar } from './comunes';

export function PaginaEstadisticas() {
  useTitulo('Estadísticas');
  const hoy = hoyBogota();
  const [vista, setVista] = useState<VistaEstadisticas>('semana');
  const [fecha, setFecha] = useState(hoy);

  const consulta = useQuery({
    queryKey: ['estadisticas', vista, fecha],
    queryFn: () => api.get<EstadisticasRespuesta>(`/app/estadisticas${qs({ vista, fecha })}`),
  });
  const d = consulta.data;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Números</span>
          <h1>Estadísticas</h1>
          <p className="cabecera-pagina-sub">Ingresos, gastos y utilidad de tu panadería por día, semana o mes.</p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Link to="/app/caja" className="btn btn-secundario">
            <Receipt size={18} aria-hidden /> Ir a la caja
          </Link>
        </div>
      </header>

      <section className="tarjeta estadisticas-filtros" aria-label="Elegir periodo">
        <div className="flex entre envolver" style={{ gap: 12, alignItems: 'center' }}>
          <Segmentado
            ariaLabel="Periodo de las estadísticas"
            valor={vista}
            onCambiar={setVista}
            opciones={[
              { valor: 'dia', etiqueta: 'Día', icono: CalendarDays },
              { valor: 'semana', etiqueta: 'Semana', icono: CalendarRange },
              { valor: 'mes', etiqueta: 'Mes', icono: Calendar },
            ]}
          />
          {vista === 'dia' ? (
            <div className="navegador-periodo">
              <button
                type="button"
                className="nav-btn"
                onClick={() => setFecha(sumarDias(fecha, -1))}
                aria-label="Día anterior"
              >
                <ChevronLeft size={18} />
              </button>
              <input
                type="date"
                className="estadisticas-fecha-input"
                value={fecha}
                min="2020-01-01"
                max={hoy}
                onChange={(e) => {
                  if (e.target.value) setFecha(e.target.value);
                }}
                aria-label="Elegir día"
              />
              <button
                type="button"
                className="nav-btn"
                onClick={() => setFecha(sumarDias(fecha, 1))}
                aria-label="Día siguiente"
                disabled={fecha >= hoy}
              >
                <ChevronRight size={18} />
              </button>
              {fecha !== hoy && (
                <button type="button" className="nav-hoy" onClick={() => setFecha(hoy)}>
                  Hoy
                </button>
              )}
            </div>
          ) : vista === 'semana' ? (
            <NavegadorSemana semana={lunesDe(fecha)} onCambiar={setFecha} sinFuturo />
          ) : (
            <NavegadorPeriodo
              periodo={periodoDe(fecha)}
              onCambiar={(periodo) => setFecha(periodo >= periodoDe(hoy) ? hoy : `${periodo}-01`)}
              sinFuturo
            />
          )}
        </div>
        {d && (
          <p className="mas-pequeno texto-2" style={{ marginTop: 10 }}>
            {textoPeriodo(d)}
          </p>
        )}
      </section>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Revisando tus números…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <Contenido d={d} />
      )}
    </div>
  );
}

function textoPeriodo(d: EstadisticasRespuesta): string {
  if (d.vista === 'dia') {
    const otroAnio = d.fecha.slice(0, 4) !== d.hoy.slice(0, 4);
    return `${d.fecha === d.hoy ? 'Hoy · ' : ''}${capitalizar(fechaLarga(d.fecha))}${otroAnio ? ` de ${d.fecha.slice(0, 4)}` : ''}`;
  }
  if (d.vista === 'semana') {
    return `Semana del ${fechaCorta(d.desde, true)} al ${fechaCorta(d.hasta, true)}`;
  }
  return `Mes de ${nombreMes(d.periodo)}`;
}

function Contenido({ d }: { d: EstadisticasRespuesta }) {
  const medios = [...d.ventas_por_medio].filter((m) => m.total > 0).sort((a, b) => b.total - a.total);
  const categorias = [...d.gastos_por_categoria].filter((g) => g.total > 0).sort((a, b) => b.total - a.total);

  return (
    <>
      <section className="columna gap-12" aria-label="Resumen del periodo">
        <div className="grid grid-3">
          <Kpi
            etiqueta="Ingresos"
            valor={pesos(d.ingresos)}
            tono="verde"
            icono={ArrowUpRight}
            pie={`${d.ventas_registradas} venta(s) registrada(s)`}
          />
          <Kpi
            etiqueta="Gastos"
            valor={pesos(d.gastos)}
            tono="rojo"
            icono={ArrowDownLeft}
            pie={`${d.gastos_registrados} gasto(s) registrado(s)`}
          />
          <Kpi
            etiqueta={d.en_rojo ? 'Utilidad negativa' : 'Utilidad'}
            valor={pesos(d.utilidad)}
            tono={d.en_rojo ? 'rojo' : 'azul'}
            icono={Wallet}
            pie={d.en_rojo ? 'Los gastos superan los ingresos' : 'Ingresos menos gastos'}
          />
        </div>
        {d.en_rojo && (
          <Alerta tipo="aviso">
            Los gastos superan los ingresos por <strong className="cifra">{pesos(Math.abs(d.utilidad))}</strong>.
          </Alerta>
        )}
      </section>

      {d.vista === 'dia' ? (
        <section className="tarjeta" aria-label="Resumen del día">
          <div className="tarjeta-cabecera">
            <h3>
              <CalendarDays size={19} aria-hidden /> Resumen del día
            </h3>
            {d.ventas_registradas > 0 && (
              <span className="mas-pequeno texto-3">Ticket promedio: {pesos(d.ticket_promedio)}</span>
            )}
          </div>
          <div className="dia-resumen">
            <div className="dia-fila dia-fila-ventas">
              <span className="dia-icono">
                <ArrowUpRight size={18} aria-hidden />
              </span>
              <div className="crecer">
                <div className="dia-etiqueta">Ingresos</div>
                <div className="mas-pequeno texto-2">Lo que vendiste ese día</div>
              </div>
              <div className="dia-valor cifra texto-verde">{pesos(d.ingresos)}</div>
            </div>
            <div className="dia-fila dia-fila-gastos">
              <span className="dia-icono">
                <ArrowDownLeft size={18} aria-hidden />
              </span>
              <div className="crecer">
                <div className="dia-etiqueta">Gastos</div>
                <div className="mas-pequeno texto-2">Lo que gastaste ese día</div>
              </div>
              <div className="dia-valor cifra texto-rojo">{pesos(d.gastos)}</div>
            </div>
            <div
              className={cx(
                'dia-resultado',
                `dia-resultado-${d.en_rojo ? 'alerta' : d.utilidad > 0 ? 'ok' : 'neutro'}`,
              )}
              role="status"
            >
              {d.en_rojo ? (
                <AlertTriangle size={20} aria-hidden />
              ) : d.utilidad > 0 ? (
                <CheckCircle2 size={20} aria-hidden />
              ) : (
                <Minus size={20} aria-hidden />
              )}
              <div>
                <div className="dia-resultado-titulo">
                  {d.en_rojo
                    ? `Faltante: ${pesos(Math.abs(d.utilidad))}`
                    : d.utilidad > 0
                      ? `Utilidad: ${pesos(d.utilidad)}`
                      : 'Quedó en cero'}
                </div>
                <div className="mas-pequeno">
                  {d.en_rojo
                    ? 'Los gastos superaron los ingresos.'
                    : d.utilidad > 0
                      ? 'Los ingresos superaron los gastos.'
                      : 'Los ingresos y los gastos fueron iguales.'}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="tarjeta" aria-label="Ingresos y gastos por día">
          <div className="tarjeta-cabecera">
            <h3>
              <TrendingUp size={19} aria-hidden /> Ingresos y gastos por día
            </h3>
            <span className="mas-pequeno texto-3">Toca un día para ver el detalle</span>
          </div>
          <GraficaSemana
            dias={d.ventas_por_dia}
            densa={d.vista === 'mes'}
            etiquetaDia={d.vista === 'mes' ? (f) => String(Number(f.slice(8))) : undefined}
            cadaEtiquetas={d.vista === 'mes' ? 5 : undefined}
          />
          {d.ingresos === 0 && d.gastos === 0 && (
            <div className="tarjeta-pie">No hubo movimientos en este periodo.</div>
          )}
        </section>
      )}

      <section className="grid grid-2">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <PieChart size={19} aria-hidden /> Ingresos por medio de pago
            </h3>
          </div>
          {medios.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.9rem' }}>
              Sin ventas en este periodo.
            </p>
          ) : (
            <div className="columna gap-12">
              {medios.map((m) => (
                <BarraDato
                  key={m.medio}
                  etiqueta={etiquetaMedio(m.medio)}
                  valor={m.total}
                  total={d.ingresos}
                  tono="verde"
                />
              ))}
            </div>
          )}
        </div>
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <BarChart3 size={19} aria-hidden /> Gastos por categoría
            </h3>
          </div>
          {categorias.length === 0 ? (
            <p className="texto-2" style={{ fontSize: '0.9rem' }}>
              Sin gastos en este periodo.
            </p>
          ) : (
            <div className="columna gap-12">
              {categorias.map((g) => (
                <BarraDato
                  key={g.categoria}
                  etiqueta={etiquetaCategoriaGasto(g.categoria)}
                  valor={g.total}
                  total={d.gastos}
                  tono="rojo"
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <Plegable
        titulo="Cómo leer estas estadísticas"
        resumen="Qué entra en ingresos, gastos y utilidad"
        icono={Info}
      >
        <div className="columna gap-10 mas-pequeno texto-2" style={{ lineHeight: 1.55 }}>
          <p>
            <strong>Ingresos:</strong> todas las ventas registradas en el periodo (mostrador, pedidos entregados,
            clientes fijos, encargos y abonos de fiado).
          </p>
          <p>
            <strong>Gastos:</strong> los gastos registrados en Caja (insumos, gas, arriendo, sueldos y otros).
          </p>
          <p>
            <strong>Utilidad:</strong> ingresos menos gastos del periodo. Si los gastos son mayores, la utilidad es
            negativa.
          </p>
          <p>
            La{' '}
            <Link to="/app/utilidad" className="enlace-boton">
              utilidad atribuible
            </Link>{' '}
            es otra cosa: es la base del acuerdo con YMRO-FLOUR y solo cuenta cinco rubros.
          </p>
        </div>
      </Plegable>
    </>
  );
}
