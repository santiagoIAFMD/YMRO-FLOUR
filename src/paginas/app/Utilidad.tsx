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
  Plegable,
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
    detalle: 'Unidades vendidas × (precio promo − costo).',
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
    detalle: 'Diferencia por cambios de precio.',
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
            Ganancia de tu panadería en el mes según el acuerdo con YMRO-FLOUR.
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
      {/* ===== Resumen del mes ===== */}
      <section className="columna gap-12">
        <div className="entre">
          <div>
            <div className="etiqueta-seccion">Utilidad atribuible de {d.periodo_nombre}</div>
            <p className="mas-pequeno texto-2 mt-4">
              {positivo
                ? `Cargo variable: ${porcentaje(d.porcentaje_cargo_variable, 0)} de la utilidad, con tope de ${pesos(d.tope_cargo_variable_cop)}.`
                : 'Sin cargo variable: la utilidad del mes no es positiva.'}
            </p>
          </div>
          <Link to="/app/cobro" className="btn btn-secundario btn-sm">
            Ver mi cobro <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
        <div className="grid grid-3">
          <Kpi
            etiqueta="Utilidad del mes"
            valor={pesos(total)}
            tono={total < 0 ? 'rojo' : 'azul'}
            icono={TrendingUp}
            pie={positivo ? 'Utilidad positiva' : total < 0 ? 'Utilidad negativa' : 'Sin utilidad este mes'}
          />
          <Kpi
            etiqueta="Cargo variable"
            valor={pesos(d.cargo_variable)}
            icono={Receipt}
            pie={`${d.porcentaje_cargo_variable} % de la utilidad`}
          />
          <Kpi
            etiqueta="Tope del cargo variable"
            valor={pesos(d.tope_cargo_variable_cop)}
            icono={Calculator}
            pie="Máximo mensual"
          />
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
                Cinco rubros del acuerdo, con los datos que registras.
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
                      <span className={cx('icono-circulo', valor < 0 ? 'rojo' : valor > 0 ? 'azul' : 'neutro')} style={{ width: 32, height: 32 }}>
                        <Icono size={16} aria-hidden />
                      </span>
                      <span>
                        <strong style={{ display: 'block', fontSize: '0.93rem' }}>{c.etiqueta}</strong>
                        <span className="mas-pequeno texto-3">{c.detalle}</span>
                      </span>
                    </span>
                    <strong className={cx('cifra', valor < 0 ? 'texto-rojo' : valor > 0 ? 'texto-azul' : 'texto-3')} style={{ fontSize: '1.05rem' }}>
                      {pesos(valor)}
                    </strong>
                  </div>
                  <div className="progreso" style={{ height: 7 }}>
                    <span
                      style={{
                        width: `${Math.max(0, Math.min(100, (Math.abs(valor) / mayor) * 100))}%`,
                        background: valor < 0 ? 'var(--rojo)' : 'var(--azul)',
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
            <strong className={cx('cifra titulo-display', total < 0 ? 'texto-rojo' : total > 0 ? 'texto-azul' : '')} style={{ fontSize: '1.5rem' }}>
              {pesos(total)}
            </strong>
          </div>

          {!huboMovimiento && (
            <Alerta tipo="info" className="mt-12">
              En {d.periodo_nombre} aún no hay movimientos que sumen a la utilidad.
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
                    rojo
                  />
                </div>
                <p className="mas-pequeno texto-2 mt-8">
                  {d.cargo_variable >= d.tope_cargo_variable_cop
                    ? `Llegaste al tope de ${pesos(d.tope_cargo_variable_cop)}.`
                    : `${porcentaje(d.porcentaje_cargo_variable, 0)} de ${pesos(total)}. Tope mensual: ${pesos(d.tope_cargo_variable_cop)}.`}
                </p>
              </>
            ) : (
              <Alerta tipo="info">
                <strong>Sin cargo variable este mes.</strong> El cargo solo aplica cuando la utilidad atribuible es
                positiva. {total < 0 ? 'Tu utilidad del mes es negativa.' : 'Tu utilidad del mes es $ 0.'}
              </Alerta>
            )}
            <div className="tarjeta-pie">Se suma a tu cobro mensual junto con infraestructura y mantenimiento.</div>
          </div>

          {/* Detalle de lo contado */}
          <Plegable titulo="Qué se contó este mes" resumen="Campañas, pedidos, entregas, encargos y cambios de precio" icono={BookOpenCheck}>
            <div className="lista">
              <FilaDetalle etiqueta="Campañas de sobrantes" valor={d.detalle.campanas} />
              <FilaDetalle etiqueta="Pedidos entregados" valor={d.detalle.pedidos_entregados} />
              <FilaDetalle etiqueta="Entregas de clientes fijos" valor={d.detalle.entregas_b2b} />
              <FilaDetalle etiqueta="Encargos entregados" valor={d.detalle.encargos_entregados} />
              <FilaDetalle etiqueta="Cambios de precio por corrección de margen" valor={d.detalle.cambios_precio_margen} />
              <FilaDetalle etiqueta="Unidades vendidas después del cambio" valor={d.detalle.unidades_margen_corregido} />
            </div>
          </Plegable>
        </div>
      </section>

      {/* ===== Reglas del acuerdo, plegadas ===== */}
      <Plegable
        titulo="Cómo se calcula la utilidad atribuible"
        resumen="Reglas del acuerdo comercial YMRO-FLOUR"
        icono={BookOpenCheck}
      >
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
        <p className="mas-pequeno texto-2">
          La utilidad atribuible <strong>no</strong> es la utilidad contable completa: no descuenta arriendo, sueldos ni
          otros gastos. Es la base acordada para el cargo variable.{' '}
          <Link to="/app/margen" className="enlace-boton">
            Ver reporte de margen
          </Link>
        </p>
      </Plegable>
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
