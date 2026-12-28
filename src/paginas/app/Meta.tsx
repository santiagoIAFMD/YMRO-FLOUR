import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarRange,
  CircleDollarSign,
  Save,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api, mensajeError, qs } from '../../lib/api';
import { hoyBogota, lunesDe } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import { pesos, porcentaje } from '../../lib/formato';
import type { MetaSemana } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  BarraProgreso,
  Boton,
  Campo,
  Cargando,
  DineroInput,
  ErrorCaja,
  NavegadorSemana,
  Segmentado,
  Truco,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';

type TipoMeta = 'ventas' | 'utilidad';

function etiquetaTipo(tipo: TipoMeta): string {
  return tipo === 'utilidad' ? 'utilidad disponible (ventas menos gastos)' : 'ventas';
}

export function PaginaMeta() {
  useTitulo('Meta semanal');
  const semanaActual = lunesDe(hoyBogota());
  const [semana, setSemana] = useState(semanaActual);
  const esActual = semana === semanaActual;

  const consulta = useQuery({
    queryKey: ['meta', semana],
    queryFn: () => api.get<MetaSemana>(`/app/meta${qs({ semana })}`),
  });

  const d = consulta.data;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Números</span>
          <h1>Meta semanal</h1>
          <p className="cabecera-pagina-sub">
            Define cuánto quieres vender o cuánta utilidad de caja quieres que te quede esta semana. Verás tu avance
            todos los días en Inicio y aquí.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <NavegadorSemana semana={semana} onCambiar={setSemana} />
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Revisando la meta de la semana…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <ContenidoSemana
          key={`${d.semana_inicio}:${d.meta?.monto ?? 'sin'}:${d.meta?.tipo ?? ''}:${d.meta?.actualizado_en ?? ''}`}
          d={d}
          esActual={esActual}
          onIrSemanaActual={() => setSemana(semanaActual)}
        />
      )}
    </div>
  );
}

function ContenidoSemana({
  d,
  esActual,
  onIrSemanaActual,
}: {
  d: MetaSemana;
  esActual: boolean;
  onIrSemanaActual: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<TipoMeta>(d.meta?.tipo === 'utilidad' ? 'utilidad' : 'ventas');
  const [monto, setMonto] = useState(d.meta ? String(d.meta.monto) : '');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const montoNum = aNumeroTexto(monto);
  const cambio = d.meta ? montoNum !== d.meta.monto || tipo !== d.meta.tipo : true;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!esActual) {
      setError('Solo puedes definir o cambiar la meta de la semana actual.');
      return;
    }
    if (!Number.isFinite(montoNum) || montoNum < 1) {
      setError('Escribe la meta semanal (un valor mayor que cero).');
      return;
    }
    setGuardando(true);
    try {
      const r = await api.put<MetaSemana>('/app/meta', { monto: montoNum, tipo });
      qc.setQueryData(['meta', r.semana_inicio], r);
      await qc.invalidateQueries({ queryKey: ['meta'] });
      await qc.invalidateQueries({ queryKey: ['inicio'] });
      toast.exito(
        d.meta
          ? `Meta actualizada: ${pesos(r.meta?.monto ?? montoNum)} en ${etiquetaTipo(tipo)}.`
          : `Meta definida: ${pesos(r.meta?.monto ?? montoNum)} en ${etiquetaTipo(tipo)}.`,
      );
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  const tipoActual: TipoMeta = d.meta?.tipo === 'utilidad' ? 'utilidad' : 'ventas';
  const actualTipo = tipoActual === 'utilidad' ? d.actuales.disponible : d.actuales.ventas_total;
  const faltante = d.meta ? Math.max(0, d.meta.monto - actualTipo) : 0;
  const excedido = d.meta && d.meta.tipo === 'utilidad' ? d.actuales.disponible < 0 : false;

  return (
    <>
      {/* ===== Avance de la semana ===== */}
      <section className="tarjeta tarjeta-oscura">
        <div className="entre entre-arriba" style={{ gap: 16 }}>
          <div className="crecer" style={{ minWidth: 220 }}>
            <div className="etiqueta-seccion" style={{ color: '#e0bf98' }}>
              Semana del {d.semana_inicio} al {d.semana_fin}
            </div>
            {d.meta ? (
              <>
                <div className="flex" style={{ alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                  <span
                    className="cifra"
                    style={{
                      fontFamily: 'var(--fuente-titulo)',
                      fontWeight: 700,
                      fontSize: 'clamp(2rem, 1.7rem + 2vw, 2.9rem)',
                      lineHeight: 1.05,
                      color: '#fff7ea',
                    }}
                  >
                    {pesos(actualTipo)}
                  </span>
                  <span style={{ color: '#ecd2b2', fontWeight: 600 }}>
                    de {pesos(d.meta.monto)} en {etiquetaTipo(tipoActual)}
                  </span>
                </div>
                <p style={{ color: '#e6cdb0', marginTop: 6, fontSize: '0.9rem' }}>
                  {d.cumplida
                    ? '¡Meta cumplida! Ya llegaste o superaste lo que te propusiste para esta semana.'
                    : `Te faltan ${pesos(faltante)} para cumplir tu meta.${excedido ? ' Ojo: esta semana tus gastos superan tus ventas, así que la utilidad disponible está en rojo.' : ''}`}
                </p>
              </>
            ) : (
              <>
                <div
                  style={{
                    fontFamily: 'var(--fuente-titulo)',
                    fontWeight: 700,
                    fontSize: 'clamp(1.7rem, 1.5rem + 1.4vw, 2.3rem)',
                    lineHeight: 1.1,
                    color: '#fff7ea',
                    marginTop: 6,
                  }}
                >
                  Esta semana no tiene meta
                </div>
                <p style={{ color: '#e6cdb0', marginTop: 6, fontSize: '0.9rem' }}>
                  {esActual
                    ? 'Define una meta a la derecha para medir tu avance. Puedes cambiarla cuando quieras.'
                    : 'Cuando definas la meta de esta semana, aquí verás cómo te fue.'}
                </p>
              </>
            )}
          </div>
          {d.meta && (
            <div style={{ textAlign: 'right', flex: 'none' }}>
              <Badge tipo={d.cumplida ? 'ok' : 'marca'}>{d.cumplida ? '¡Cumplida!' : `${porcentaje(d.progreso_porcentaje)}`}</Badge>
            </div>
          )}
        </div>

        {d.meta && (
          <div className="mt-16">
            <BarraProgreso valor={d.progreso_porcentaje} verde={d.cumplida} claro />
          </div>
        )}

        <div className="grid grid-3 mt-16" style={{ gap: 10 }}>
          <MiniDatoOscuro etiqueta="Vendido" valor={pesos(d.actuales.ventas_total)} />
          <MiniDatoOscuro etiqueta="Gastado" valor={pesos(d.actuales.gastos_total)} />
          <MiniDatoOscuro
            etiqueta="Disponible (ventas − gastos)"
            valor={pesos(d.actuales.disponible)}
            rojo={d.actuales.disponible < 0}
          />
        </div>
      </section>

      <section className="grid grid-13">
        {/* ===== Resumen de la meta ===== */}
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Target size={19} aria-hidden /> Avance de la meta
            </h3>
            {d.meta && (
              <Badge tipo={d.cumplida ? 'ok' : 'aviso'}>
                {d.cumplida ? 'Cumplida' : `Falta ${pesos(d.restante)}`}
              </Badge>
            )}
          </div>

          {d.meta ? (
            <>
              <div className="grid grid-2" style={{ gap: 10 }}>
                <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px' }}>
                  <div className="mas-pequeno texto-3">Meta de la semana</div>
                  <div className="titulo-display cifra" style={{ fontSize: '1.45rem', fontWeight: 700 }}>
                    {pesos(d.meta.monto)}
                  </div>
                  <div className="mas-pequeno texto-2">en {etiquetaTipo(tipoActual)}</div>
                </div>
                <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px' }}>
                  <div className="mas-pequeno texto-3">Llevas esta semana</div>
                  <div className={cx('titulo-display cifra', actualTipo < 0 ? 'texto-rojo' : d.cumplida ? 'texto-verde' : '')} style={{ fontSize: '1.45rem', fontWeight: 700 }}>
                    {pesos(actualTipo)}
                  </div>
                  <div className="mas-pequeno texto-2">{porcentaje(d.progreso_porcentaje)} de la meta</div>
                </div>
              </div>

              <div className="mt-12">
                <BarraProgreso valor={d.progreso_porcentaje} verde={d.cumplida} />
              </div>

              <Alerta tipo={d.cumplida ? 'exito' : 'info'} className="mt-12">
                {d.cumplida ? (
                  <>
                    <strong>¡Lo lograste!</strong> Superaste la meta de {etiquetaTipo(tipoActual)} por {pesos(Math.max(0, actualTipo - d.meta.monto))}.
                  </>
                ) : (
                  <>
                    Vas en <strong>{porcentaje(d.progreso_porcentaje)}</strong> de tu meta. Te faltan{' '}
                    <strong>{pesos(d.restante)}</strong> en {etiquetaTipo(tipoActual)} para cumplirla esta semana.
                  </>
                )}
              </Alerta>

              {tipoActual === 'ventas' && (
                <p className="mas-pequeno texto-3 mt-12" style={{ lineHeight: 1.5 }}>
                  La meta de ventas cuenta todo lo que entra a la caja en la semana: mostrador, pedidos, clientes fijos,
                  encargos, abonos de fiados y sobrantes.
                </p>
              )}
              {tipoActual === 'utilidad' && (
                <p className="mas-pequeno texto-3 mt-12" style={{ lineHeight: 1.5 }}>
                  La meta de utilidad disponible es lo que queda de las ventas después de restar los gastos de la semana.
                  No es la utilidad atribuible del mes.
                </p>
              )}
            </>
          ) : (
            <div className="vacio">
              <div className="vacio-icono">
                <Target size={26} aria-hidden />
              </div>
              <h3>Aún no hay meta para esta semana</h3>
              <p>
                {esActual
                  ? 'Elige si quieres medirte por ventas o por utilidad disponible (ventas menos gastos) y escribe el monto.'
                  : 'No se definió una meta para esta semana. Puedes volver a la semana actual para definir la de ahora.'}
              </p>
              {!esActual && (
                <Boton variante="secundario" icono={CalendarRange} onClick={onIrSemanaActual}>
                  Ir a la semana actual
                </Boton>
              )}
            </div>
          )}
        </div>

        {/* ===== Formulario ===== */}
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <CircleDollarSign size={19} aria-hidden /> {d.meta ? 'Cambiar la meta' : 'Definir la meta'}
            </h3>
            <span className="mas-pequeno texto-3">Semana actual</span>
          </div>

          {!esActual ? (
            <>
              <Alerta tipo="aviso">
                Estás viendo una semana diferente a la actual. Solo la semana en curso se puede modificar.
              </Alerta>
              <Boton variante="secundario" icono={CalendarRange} onClick={onIrSemanaActual} className="mt-12">
                Ir a la semana actual
              </Boton>
            </>
          ) : (
            <form className="columna gap-16" onSubmit={guardar} noValidate>
              {error && <Alerta tipo="error">{error}</Alerta>}

              <div className="campo">
                <span className="campo-etiqueta">
                  ¿Qué quieres medir? <span className="req">*</span>
                </span>
                <Segmentado<TipoMeta>
                  ariaLabel="Tipo de meta semanal"
                  valor={tipo}
                  onCambiar={setTipo}
                  opciones={[
                    { valor: 'ventas', etiqueta: 'Ventas', icono: TrendingUp },
                    { valor: 'utilidad', etiqueta: 'Utilidad disponible', icono: Wallet },
                  ]}
                />
                <span className="campo-ayuda">
                  {tipo === 'ventas'
                    ? 'Suma todo lo vendido en la semana. Es la meta más fácil de seguir.'
                    : 'Ventas menos gastos de la semana. Es lo que realmente te queda en la caja.'}
                </span>
              </div>

              <Campo
                etiqueta={tipo === 'ventas' ? 'Meta de ventas de la semana' : 'Meta de utilidad disponible de la semana'}
                requerido
                htmlFor="meta-monto"
                ayuda={
                  tipo === 'ventas'
                    ? 'Ej.: si quieres vender $ 3.500.000 entre lunes y domingo, escribe 3500000.'
                    : 'Ej.: si quieres que te queden $ 1.200.000 libres después de gastos, escribe 1200000.'
                }
              >
                <DineroInput id="meta-monto" valor={monto} onCambiar={setMonto} placeholder="0" />
              </Campo>

              <div className="flex gap-8 envolver">
                {d.actuales.ventas_total > 0 && tipo === 'ventas' && (
                  <Boton
                    variante="secundario"
                    tamano="sm"
                    onClick={() => setMonto(String(Math.ceil((d.actuales.ventas_total * 1.1) / 1000) * 1000))}
                  >
                    10 % más de lo vendido ({pesos(d.actuales.ventas_total)})
                  </Boton>
                )}
                {d.actuales.disponible > 0 && tipo === 'utilidad' && (
                  <Boton
                    variante="secundario"
                    tamano="sm"
                    onClick={() => setMonto(String(Math.ceil((d.actuales.disponible * 1.1) / 1000) * 1000))}
                  >
                    10 % más de lo disponible ({pesos(d.actuales.disponible)})
                  </Boton>
                )}
              </div>

              <Boton
                variante="primario"
                type="submit"
                icono={Save}
                cargando={guardando}
                disabled={!cambio}
              >
                {d.meta ? 'Guardar nueva meta' : 'Guardar meta'}
              </Boton>

              <Alerta tipo="info">
                La meta se guarda para la semana actual (lunes a domingo). Si cambias de semana, verás el historial de
                metas anteriores.
              </Alerta>
            </form>
          )}
        </div>
      </section>

      <Truco>
        <strong>La semana corre de lunes a domingo.</strong> Si aún no termina, usa los días que quedan para ajustar el
        ritmo. La meta se guarda solo para la semana en curso; las semanas anteriores quedan como historial.
      </Truco>
    </>
  );
}

function MiniDatoOscuro({ etiqueta, valor, rojo }: { etiqueta: string; valor: string; rojo?: boolean }) {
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
        style={{ fontSize: '1.3rem', fontWeight: 700, color: rojo ? '#ffb4a2' : '#fff7ea', marginTop: 3 }}
      >
        {valor}
      </div>
    </div>
  );
}
