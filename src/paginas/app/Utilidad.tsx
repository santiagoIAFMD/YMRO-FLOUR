import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpenCheck,
  Cake,
  Calculator,
  Megaphone,
  Receipt,
  ShoppingBag,
  Store,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useTitulo } from '../../lib/hooks';
import { pesos, porcentaje } from '../../lib/formato';
import type { UtilidadRespuesta } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  BarraProgreso,
  Cargando,
  ErrorCaja,
  Kpi,
  NavegadorPeriodo,
  cx,
} from '../../componentes/ui';
import { BarraDato } from '../../componentes/datos';

const COMPONENTES: Array<{
  clave: 'sobrantes' | 'pedidos' | 'b2b' | 'encargos' | 'margen_corregido';
  etiqueta: string;
  detalle: string;
  icono: typeof Megaphone;
}> = [
  {
    clave: 'sobrantes',
    etiqueta: 'Sobrantes vendidos por promoción',
    detalle: 'Unidades vendidas × (precio promocional por unidad − costo unitario).',
    icono: Megaphone,
  },
  {
    clave: 'pedidos',
    etiqueta: 'Pedidos para recoger entregados',
    detalle: 'Total del pedido − costo de sus productos.',
    icono: ShoppingBag,
  },
  {
    clave: 'b2b',
    etiqueta: 'Entregas de clientes fijos',
    detalle: 'Total de la entrega − costo de sus productos.',
    icono: Store,
  },
  {
    clave: 'encargos',
    etiqueta: 'Encargos entregados',
    detalle: 'Valor del encargo − costo estimado.',
    icono: Cake,
  },
  {
    clave: 'margen_corregido',
    etiqueta: 'Corrección de margen',
    detalle: 'Diferencia de margen por unidades vendidas después del cambio de precio.',
    icono: TrendingUp,
  },
];

export function PaginaUtilidad() {
  useTitulo('Utilidad atribuible');
  const [periodo, setPeriodo] = useState(() => {
    const ahora = new Date();
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
    })
      .format(ahora)
      .slice(0, 7);
  });

  const consulta = useQuery({
    queryKey: ['utilidad', periodo],
    queryFn: () => api.get<UtilidadRespuesta>(`/app/utilidad?periodo=${periodo}`),
  });

  const d = consulta.data;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Números</span>
          <h1>Utilidad atribuible</h1>
          <p className="cabecera-pagina-sub">
            Es la ganancia que tu panadería genera con los cinco rubros del acuerdo con YMRO-FLOUR. Sobre esa utilidad
            positiva se calcula el cargo variable mensual del 20 %.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <NavegadorPeriodo periodo={periodo} onCambiar={setPeriodo} />
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Calculando la utilidad del mes…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <Contenido d={d} />
      )}
    </div>
  );
}

function Contenido({ d }: { d: UtilidadRespuesta }) {
  const total = d.total;
  const positivo = total > 0;
  const mayor = Math.max(1, ...COMPONENTES.map((c) => Math.abs(d.componentes[c.clave])));
  const huboMovimiento =
    d.detalle.campanas + d.detalle.pedidos_entregados + d.detalle.entregas_b2b + d.detalle.encargos_entregados > 0 ||
    d.componentes.margen_corregido !== 0;

  return (
    <>
      {/* ===== Total del mes ===== */}
      <section className="tarjeta tarjeta-oscura">
        <div className="entre entre-arriba">
          <div>
            <div className="etiqueta-seccion" style={{ color: '#e0bf98', textTransform: 'capitalize' }}>
              Utilidad atribuible de {d.periodo_nombre}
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
                {pesos(total)}
              </span>
              <span style={{ color: '#ecd2b2', fontWeight: 600 }}>
                {positivo ? 'utilidad positiva en el mes' : total < 0 ? 'utilidad negativa en el mes' : 'sin utilidad este mes'}
              </span>
            </div>
            <p style={{ color: '#e6cdb0', marginTop: 6, fontSize: '0.9rem' }}>
              {positivo
                ? `Cargo variable (${porcentaje(d.porcentaje_cargo_variable, 0)} con tope de ${pesos(d.tope_cargo_variable_cop)}): ${pesos(d.cargo_variable)}.`
                : 'Cuando la utilidad no es positiva no hay cargo variable. Solo pagas infraestructura y, si te corresponde, mantenimiento.'}
            </p>
          </div>
          <Link
            to="/app/cobro"
            className="btn btn-sm"
            style={{
              background: 'rgba(255,240,220,0.14)',
              color: '#fff3e2',
              border: '1px solid rgba(255,240,220,0.2)',
            }}
          >
            Ver mi cobro <ArrowRight size={15} aria-hidden />
          </Link>
        </div>

        <div className="grid grid-3 mt-16" style={{ gap: 10 }}>
          <MiniDatoOscuro etiqueta="Utilidad del mes" valor={pesos(total)} />
          <MiniDatoOscuro
            etiqueta={`Cargo variable (${d.porcentaje_cargo_variable} %)`}
            valor={pesos(d.cargo_variable)}
          />
          <MiniDatoOscuro etiqueta="Tope del cargo variable" valor={pesos(d.tope_cargo_variable_cop)} />
        </div>
      </section>

      {/* ===== Componentes ===== */}
      <section className="grid grid-13">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <div>
              <h3>
                <Calculator size={19} aria-hidden /> De dónde sale tu utilidad
              </h3>
              <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                Solo se cuentan estos cinco rubros, con la información que registras en la aplicación.
              </p>
            </div>
            <Badge tipo={positivo ? 'ok' : 'neutro'}>Total {pesos(total)}</Badge>
          </div>

          <div className="columna gap-16">
            {COMPONENTES.map((c) => {
              const Icono = c.icono;
              const valor = d.componentes[c.clave];
              return (
                <div key={c.clave} className="columna gap-4">
                  <div className="flex entre envolver" style={{ gap: 8, alignItems: 'baseline' }}>
                    <span className="flex gap-8" style={{ alignItems: 'center' }}>
                      <span className={cx('icono-circulo', valor < 0 ? 'rojo' : valor > 0 ? 'verde' : 'neutro')} style={{ width: 32, height: 32 }}>
                        <Icono size={16} aria-hidden />
                      </span>
                      <span>
                        <strong style={{ display: 'block', fontSize: '0.93rem' }}>{c.etiqueta}</strong>
                        <span className="mas-pequeno texto-3">{c.detalle}</span>
                      </span>
                    </span>
                    <strong className={cx('cifra', valor < 0 ? 'texto-rojo' : valor > 0 ? 'texto-verde' : 'texto-3')} style={{ fontSize: '1.05rem' }}>
                      {pesos(valor)}
                    </strong>
                  </div>
                  <div className="progreso" style={{ height: 7 }}>
                    <span
                      style={{
                        width: `${Math.max(0, Math.min(100, (Math.abs(valor) / mayor) * 100))}%`,
                        background: valor < 0 ? 'var(--rojo)' : 'var(--marca)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className="flex entre mt-16"
            style={{
              borderTop: '2px solid var(--borde-fuerte)',
              paddingTop: 12,
              alignItems: 'baseline',
            }}
          >
            <strong>Utilidad atribuible del mes</strong>
            <strong className={cx('cifra titulo-display', total < 0 ? 'texto-rojo' : total > 0 ? 'texto-verde' : '')} style={{ fontSize: '1.5rem' }}>
              {pesos(total)}
            </strong>
          </div>

          {!huboMovimiento && (
            <Alerta tipo="info" className="mt-12">
              En {d.periodo_nombre} no hay sobrantes vendidos, pedidos, entregas fijas ni encargos entregados. La utilidad
              atribuible se calcula con la información registrada en la aplicación.
            </Alerta>
          )}
        </div>

        <div className="columna gap-16">
          {/* Cargo variable */}
          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <Receipt size={19} aria-hidden /> Cargo variable del mes
              </h3>
            </div>
            {positivo ? (
              <>
                <div className="flex gap-8" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <span className="titulo-display cifra" style={{ fontSize: '1.9rem', fontWeight: 700 }}>
                    {pesos(d.cargo_variable)}
                  </span>
                  <span className="mas-pequeno texto-2">a pagar este mes</span>
                </div>
                <div className="mt-12">
                  <BarraProgreso
                    valor={d.tope_cargo_variable_cop > 0 ? (d.cargo_variable / d.tope_cargo_variable_cop) * 100 : 0}
                    verde={d.cargo_variable >= d.tope_cargo_variable_cop}
                  />
                </div>
                <p className="mas-pequeno texto-2 mt-8">
                  {d.cargo_variable >= d.tope_cargo_variable_cop
                    ? `Tu utilidad es lo bastante alta para llegar al tope de ${pesos(d.tope_cargo_variable_cop)}. Ese es el máximo que pagas por cargo variable.`
                    : `Es el ${porcentaje(d.porcentaje_cargo_variable, 0)} de ${pesos(total)}. El tope mensual es ${pesos(d.tope_cargo_variable_cop)}; aún no lo alcanzas.`}
                </p>
              </>
            ) : (
              <Alerta tipo="info">
                <strong>Sin cargo variable este mes.</strong> El cargo solo aplica cuando la utilidad atribuible es
                positiva. {total < 0 ? 'Tu utilidad del mes es negativa.' : 'Tu utilidad del mes es $ 0.'}
              </Alerta>
            )}
            <div className="tarjeta-pie">
              Este valor se suma a tu cobro mensual junto con tu parte de la infraestructura y el mantenimiento (cuando
              te corresponde).
            </div>
          </div>

          {/* Detalle de lo contado */}
          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <BookOpenCheck size={19} aria-hidden /> Qué se contó este mes
              </h3>
            </div>
            <div className="lista">
              <FilaDetalle etiqueta="Campañas de sobrantes" valor={d.detalle.campanas} />
              <FilaDetalle etiqueta="Pedidos entregados" valor={d.detalle.pedidos_entregados} />
              <FilaDetalle etiqueta="Entregas de clientes fijos" valor={d.detalle.entregas_b2b} />
              <FilaDetalle etiqueta="Encargos entregados" valor={d.detalle.encargos_entregados} />
              <FilaDetalle etiqueta="Cambios de precio por corrección de margen" valor={d.detalle.cambios_precio_margen} />
              <FilaDetalle etiqueta="Unidades vendidas después del cambio" valor={d.detalle.unidades_margen_corregido} />
            </div>
          </div>
        </div>
      </section>

      {/* ===== Reglas ===== */}
      <section className="tarjeta">
        <div className="tarjeta-cabecera">
          <h3>
            <BookOpenCheck size={19} aria-hidden /> Cómo se calcula la utilidad atribuible
          </h3>
          <span className="mas-pequeno texto-3">Acuerdo comercial YMRO-FLOUR</span>
        </div>
        <div className="grid grid-2" style={{ gap: 12 }}>
          {(
            [
              ['Sobrantes', d.reglas.sobrantes],
              ['Pedidos para recoger', d.reglas.pedidos],
              ['Clientes fijos', d.reglas.b2b],
              ['Encargos', d.reglas.encargos],
              ['Corrección de margen', d.reglas.margen_corregido],
              ['Cargo variable', d.reglas.cargo_variable],
            ] as Array<[string, string]>
          ).map(([titulo, texto]) => (
            <div
              key={titulo}
              style={{
                background: 'var(--superficie-2)',
                border: '1px solid var(--borde)',
                borderRadius: 12,
                padding: '11px 13px',
              }}
            >
              <strong style={{ display: 'block', fontSize: '0.9rem', marginBottom: 3 }}>{titulo}</strong>
              <span className="mas-pequeno texto-2" style={{ lineHeight: 1.5 }}>
                {texto}
              </span>
            </div>
          ))}
        </div>
        <div className="tarjeta-pie">
          La utilidad atribuible <strong>no</strong> es la utilidad contable completa de tu panadería: no descuenta
          arriendo, sueldos ni otros gastos. Es la base acordada para calcular el cargo variable.{' '}
          <Link to="/app/margen" className="enlace-boton">
            Ver reporte de margen
          </Link>
        </div>
      </section>
    </>
  );
}

function FilaDetalle({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  return (
    <div className="lista-item" style={{ padding: '8px 0' }}>
      <span className="texto-2" style={{ fontSize: '0.88rem' }}>
        {etiqueta}
      </span>
      <strong className="cifra">{valor}</strong>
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
      <div
        className="titulo-display cifra"
        style={{ fontSize: '1.3rem', fontWeight: 700, color: '#fff7ea', marginTop: 3 }}
      >
        {valor}
      </div>
    </div>
  );
}
