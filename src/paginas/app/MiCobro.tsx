import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Info,
  Receipt,
  Server,
  Wrench,
} from 'lucide-react';
import { api } from '../../lib/api';
import { fechaCorta, periodoActual } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import { pesos, porcentaje } from '../../lib/formato';
import type { MiCobroRespuesta } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Cargando,
  ErrorCaja,
  Kpi,
  NavegadorPeriodo,
  cx,
} from '../../componentes/ui';

function etiquetaEstado(estado: 'pagado' | 'debe' | null): { texto: string; tipo: 'ok' | 'alerta' | 'neutro' } {
  if (estado === 'pagado') return { texto: 'Pagado', tipo: 'ok' };
  if (estado === 'debe') return { texto: 'Pendiente de pago', tipo: 'alerta' };
  return { texto: 'Estimado', tipo: 'neutro' };
}

export function PaginaMiCobro() {
  useTitulo('Mi cobro');
  const [periodo, setPeriodo] = useState(() => periodoActual());

  const consulta = useQuery({
    queryKey: ['cobro', periodo],
    queryFn: () => api.get<MiCobroRespuesta>(`/app/cobro?periodo=${periodo}`),
  });

  const d = consulta.data;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Panadería</span>
          <h1>Mi cobro</h1>
          <p className="cabecera-pagina-sub">
            Esto es lo que le corresponde pagar a tu panadería por el servicio de YMRO-FLOUR en el mes: tu parte del
            costo real de la infraestructura, el mantenimiento cuando aplica y el cargo variable sobre tu utilidad
            atribuible.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <NavegadorPeriodo periodo={periodo} onCambiar={setPeriodo} />
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Calculando tu cobro del mes…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <Contenido d={d} />
      )}
    </div>
  );
}

function Contenido({ d }: { d: MiCobroRespuesta }) {
  const { cobro, estimado, utilidad, historial, generado } = d;
  const estado = etiquetaEstado(cobro.estado_pago);
  const esPagado = cobro.estado_pago === 'pagado';
  const esDeuda = cobro.estado_pago === 'debe';
  const infraRegistrada = estimado.infraestructura_registrada;
  const totalMantenimiento = cobro.mantenimiento_aplica ? cobro.mantenimiento_cop : 0;

  return (
    <>
      {/* ===== Total del mes ===== */}
      <section className="tarjeta tarjeta-oscura">
        <div className="entre entre-arriba" style={{ gap: 16 }}>
          <div className="crecer" style={{ minWidth: 220 }}>
            <div className="etiqueta-seccion" style={{ color: '#e0bf98', textTransform: 'capitalize' }}>
              Cobro de {d.periodo_nombre} · {d.cuenta_nombre}
            </div>
            <div className="flex" style={{ alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
              <span
                className="cifra"
                style={{
                  fontFamily: 'var(--fuente-titulo)',
                  fontWeight: 700,
                  fontSize: 'clamp(2.3rem, 1.9rem + 2.4vw, 3.3rem)',
                  lineHeight: 1.05,
                  color: '#fff7ea',
                }}
              >
                {pesos(cobro.total_cop)}
              </span>
              <span style={{ color: '#ecd2b2', fontWeight: 600 }}>total del mes</span>
            </div>
            <p style={{ color: '#e6cdb0', marginTop: 6, fontSize: '0.9rem' }}>
              {esPagado
                ? `Marcado como pagado${cobro.fecha_pago ? ` el ${fechaCorta(cobro.fecha_pago, true)}` : ''}.`
                : esDeuda
                  ? 'Este cobro ya fue generado y está pendiente de pago.'
                  : generado
                    ? 'Cobro generado. Pronto verás aquí su estado de pago.'
                    : 'Todavía es una estimación calculada con tus datos del mes. Cuando se genere el cobro oficial verás aquí el estado de pago.'}
            </p>
          </div>
          <div style={{ flex: 'none' }}>
            <Badge tipo={esPagado ? 'ok' : esDeuda ? 'alerta' : 'neutro'}>
              {esPagado ? <CheckCircle2 size={13} aria-hidden /> : esDeuda ? <Clock size={13} aria-hidden /> : <Info size={13} aria-hidden />}{' '}
              {estado.texto}
            </Badge>
          </div>
        </div>

        <div className="grid grid-3 mt-16" style={{ gap: 10 }}>
          <MiniDatoOscuro etiqueta="Infraestructura" valor={pesos(cobro.infraestructura_cop)} />
          <MiniDatoOscuro etiqueta="Mantenimiento" valor={cobro.mantenimiento_aplica ? pesos(cobro.mantenimiento_cop) : 'No aplica'} />
          <MiniDatoOscuro etiqueta="Cargo variable" valor={pesos(cobro.cargo_variable_cop)} />
        </div>
      </section>

      {cobro.notas && (
        <Alerta tipo="info">
          <strong>Nota de YMRO-FLOUR:</strong> {cobro.notas}
        </Alerta>
      )}

      <section className="grid grid-13">
        {/* ===== Desglose ===== */}
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Receipt size={19} aria-hidden /> Desglose de tu cobro
            </h3>
            <span className="mas-pequeno texto-3">{generado ? 'Cobro generado' : 'Estimación'}</span>
          </div>

          <div className="columna gap-12">
            <FilaCobro
              icono={Server}
              titulo="Tu parte de la infraestructura"
              descripcion={
                infraRegistrada
                  ? `Costo real de Amplify y base de datos del mes repartido entre las ${estimado.cuentas_activas} panadería(s) activa(s).`
                  : 'Aún no se ha registrado el costo real de infraestructura del mes. Por ahora tu parte aparece en $ 0 y se actualizará cuando YMRO-FLOUR lo registre.'
              }
              valor={cobro.infraestructura_cop}
              atenuado={!infraRegistrada}
            />

            <FilaCobro
              icono={Wrench}
              titulo="Mantenimiento"
              descripcion={
                cobro.mantenimiento_aplica
                  ? 'Este mes te corresponde mantenimiento: se cobra cada 4 meses contados desde el mes en que se creó tu panadería (meses 4, 8, 12…).'
                  : 'Este mes no te corresponde mantenimiento. Se cobra cada 4 meses contados desde el mes en que se creó tu panadería (meses 4, 8, 12…).'
              }
              valor={totalMantenimiento}
              sufijo={!cobro.mantenimiento_aplica ? 'No aplica' : undefined}
            />

            <FilaCobro
              icono={CircleDollarSign}
              titulo="Cargo variable"
              descripcion={
                utilidad.total > 0
                  ? `${porcentaje(cobro.porcentaje_variable, 0)} de tu utilidad atribuible del mes (${pesos(cobro.utilidad_atribuible_cop)}), con tope de ${pesos(cobro.tope_variable_cop)}.`
                  : 'Tu utilidad atribuible del mes no es positiva, así que este mes no hay cargo variable.'
              }
              valor={cobro.cargo_variable_cop}
              sufijo={cobro.cargo_variable_cop >= cobro.tope_variable_cop && cobro.cargo_variable_cop > 0 ? 'Tope alcanzado' : undefined}
            />
          </div>

          <div
            className="flex entre mt-16"
            style={{ borderTop: '2px solid var(--borde-fuerte)', paddingTop: 12, alignItems: 'baseline' }}
          >
            <strong>Total del mes</strong>
            <strong className="cifra titulo-display" style={{ fontSize: '1.6rem' }}>
              {pesos(cobro.total_cop)}
            </strong>
          </div>

          <div className="tarjeta-pie">
            {generado && cobro.id
              ? 'Este es tu cobro oficial del mes. Si tienes dudas sobre un valor, escríbele a YMRO-FLOUR antes de pagar.'
              : 'Este valor es una estimación con la misma fórmula del cobro oficial. Puede cambiar si se registran más ventas, gastos o el costo real de infraestructura del mes.'}
          </div>
        </div>

        {/* ===== Utilidad y estado ===== */}
        <div className="columna gap-16">
          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <CircleDollarSign size={19} aria-hidden /> Base del cargo variable
              </h3>
              <Badge tipo={utilidad.total > 0 ? 'ok' : 'neutro'}>
                {utilidad.total > 0 ? 'Utilidad positiva' : 'Sin utilidad positiva'}
              </Badge>
            </div>
            <div className="flex gap-8" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span className={cx('titulo-display cifra', utilidad.total < 0 && 'texto-rojo')} style={{ fontSize: '1.9rem', fontWeight: 700 }}>
                {pesos(cobro.utilidad_atribuible_cop)}
              </span>
              <span className="mas-pequeno texto-2">utilidad atribuible</span>
            </div>
            <div className="lista mt-12">
              <FilaSimple etiqueta="Sobrantes vendidos" valor={utilidad.componentes.sobrantes} />
              <FilaSimple etiqueta="Pedidos entregados" valor={utilidad.componentes.pedidos} />
              <FilaSimple etiqueta="Clientes fijos" valor={utilidad.componentes.b2b} />
              <FilaSimple etiqueta="Encargos entregados" valor={utilidad.componentes.encargos} />
              <FilaSimple etiqueta="Corrección de margen" valor={utilidad.componentes.margen_corregido} />
            </div>
            <div className="tarjeta-pie">
              <Link to="/app/utilidad" className="enlace-boton">
                Ver cómo se calculó <ArrowRight size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} />
              </Link>
            </div>
          </div>

          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <CalendarClock size={19} aria-hidden /> Bueno saber
              </h3>
            </div>
            <ul className="lista-chequeo">
              <li>
                <strong>Infraestructura:</strong> es el costo real de Amplify y la base de datos del mes, dividido en partes
                iguales entre las panaderías activas.
              </li>
              <li>
                <strong>Mantenimiento:</strong> se cobra cada 4 meses desde la creación de tu cuenta (meses 4, 8, 12…).
                Las mejoras y soporte del mes a mes no tienen costo adicional.
              </li>
              <li>
                <strong>Cargo variable:</strong> solo se cobra si tu utilidad atribuible del mes es positiva. Es el{' '}
                {porcentaje(cobro.porcentaje_variable, 0)} de esa utilidad, con un tope de {pesos(cobro.tope_variable_cop)} al mes.
              </li>
              <li>
                <strong>Utilidad atribuible:</strong> sobrantes, pedidos, clientes fijos, encargos y corrección de margen.
                No incluye arriendo, sueldos ni otros gastos de tu negocio.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ===== Historial ===== */}
      <section className="tarjeta">
        <div className="tarjeta-cabecera">
          <div>
            <h3>
              <Receipt size={19} aria-hidden /> Historial de cobros generados
            </h3>
            <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
              Los últimos 12 cobros oficiales de tu panadería, del más reciente al más antiguo.
            </p>
          </div>
        </div>
        {historial.length === 0 ? (
          <Alerta tipo="info">
            Todavía no tienes cobros oficiales generados. Mientras tanto, arriba ves la estimación del mes que elijas.
          </Alerta>
        ) : (
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Mes</th>
                  <th className="num">Infraestructura</th>
                  <th className="num">Mantenimiento</th>
                  <th className="num">Cargo variable</th>
                  <th className="num">Total</th>
                  <th>Estado</th>
                  <th>Fecha de pago</th>
                </tr>
              </thead>
              <tbody>
                {historial.map((h) => (
                  <tr key={`${h.periodo}-${h.id}`}>
                    <td>
                      <strong>{h.periodo}</strong>
                    </td>
                    <td className="num">{pesos(h.infraestructura_cop)}</td>
                    <td className="num">{h.mantenimiento_aplica ? pesos(h.mantenimiento_cop) : '—'}</td>
                    <td className="num">{pesos(h.cargo_variable_cop)}</td>
                    <td className="num">
                      <strong>{pesos(h.total_cop)}</strong>
                    </td>
                    <td>
                      <Badge tipo={h.estado_pago === 'pagado' ? 'ok' : 'alerta'}>
                        {h.estado_pago === 'pagado' ? 'Pagado' : 'Pendiente'}
                      </Badge>
                    </td>
                    <td>{h.fecha_pago ? fechaCorta(h.fecha_pago, true) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function FilaCobro({
  icono: Icono,
  titulo,
  descripcion,
  valor,
  sufijo,
  atenuado,
}: {
  icono: typeof Server;
  titulo: string;
  descripcion: string;
  valor: number;
  sufijo?: string;
  atenuado?: boolean;
}) {
  return (
    <div className="flex gap-12" style={{ alignItems: 'flex-start', paddingBottom: 12, borderBottom: '1px solid var(--borde)' }}>
      <span className={cx('icono-circulo', atenuado && 'neutro')} style={{ flex: 'none' }}>
        <Icono size={18} aria-hidden />
      </span>
      <div className="crecer">
        <strong style={{ display: 'block', fontSize: '0.94rem' }}>{titulo}</strong>
        <span className="mas-pequeno texto-2" style={{ lineHeight: 1.45 }}>
          {descripcion}
        </span>
      </div>
      <div className="derecha" style={{ flex: 'none' }}>
        <div className="negrita cifra" style={{ fontSize: '1.05rem' }}>
          {pesos(valor)}
        </div>
        {sufijo && <div className="mas-pequeno texto-3">{sufijo}</div>}
      </div>
    </div>
  );
}

function FilaSimple({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  return (
    <div className="lista-item" style={{ padding: '7px 0' }}>
      <span className="texto-2" style={{ fontSize: '0.86rem' }}>
        {etiqueta}
      </span>
      <strong className={cx('cifra', valor < 0 && 'texto-rojo')}>{pesos(valor)}</strong>
    </div>
  );
}

function MiniDatoOscuro({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div
      style={{
        background: 'rgba(255, 240, 220, 0.09)',
        border: '1px solid rgba(255, 240, 220, 0.13)',
        borderRadius: 13,
        padding: '11px 13px',
      }}
    >
      <div
        style={{
          fontSize: '0.72rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: '#dcbf9c',
        }}
      >
        {etiqueta}
      </div>
      <div className="titulo-display cifra" style={{ fontSize: '1.3rem', fontWeight: 700, color: '#fff7ea', marginTop: 3 }}>
        {valor}
      </div>
    </div>
  );
}
