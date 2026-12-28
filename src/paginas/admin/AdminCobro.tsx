import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calculator,
  CalendarCheck,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Info,
  Percent,
  Receipt,
  RefreshCw,
  Save,
  Server,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { api, mensajeError, qs } from '../../lib/api';
import { fechaCorta, hoyBogota, periodoActual } from '../../lib/fechas';
import { useTitulo } from '../../lib/hooks';
import { pesos, porcentaje } from '../../lib/formato';
import type { CobroAdmin, CobroAdminRespuesta } from '../../lib/tipos';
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
  NavegadorPeriodo,
  Segmentado,
  Truco,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';

type RespuestaCobro = CobroAdminRespuesta & { periodo_nombre: string };

export function PaginaAdminCobro() {
  useTitulo('Cobro e infraestructura');
  const [periodo, setPeriodo] = useState(() => periodoActual());

  const consulta = useQuery({
    queryKey: ['admin-cobro', periodo],
    queryFn: () => api.get<RespuestaCobro>(`/superadmin/cobro${qs({ periodo })}`),
  });

  const d = consulta.data;
  const [pagoAbierto, setPagoAbierto] = useState<CobroAdmin | null>(null);

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Administración YMRO-FLOUR</span>
          <h1>Cobro e infraestructura</h1>
          <p className="cabecera-pagina-sub">
            Registra el costo real mensual de Amplify y la base de datos, repártelo entre las panaderías activas y
            genera los cobros del mes. Aquí también marcas quién ya pagó y quién debe.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <NavegadorPeriodo periodo={periodo} onCambiar={setPeriodo} />
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando el cobro del mes…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <Contenido
          key={d.periodo}
          d={d}
          onEditarPago={(c) => setPagoAbierto(c)}
        />
      )}

      {pagoAbierto && d && (
        <HojaPago
          cobro={pagoAbierto}
          periodo={d.periodo}
          periodoNombre={d.periodo_nombre}
          onCerrar={() => setPagoAbierto(null)}
        />
      )}
    </div>
  );
}

/* ===================== Contenido del periodo ===================== */
function Contenido({ d, onEditarPago }: { d: RespuestaCobro; onEditarPago: (c: CobroAdmin) => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [generando, setGenerando] = useState(false);

  const infra = d.infraestructura;
  const hayInfra = Boolean(infra);
  const hayCobros = d.cobros.length > 0;
  const pagadas = d.cobros.filter((c) => c.estado_pago === 'pagado').length;
  const pendientes = d.cobros.length - pagadas;

  const generar = async () => {
    if (!hayInfra) {
      toast.error('Primero registra el costo real de infraestructura del mes.');
      return;
    }
    const ok = await confirmar({
      titulo: d.generado
        ? `¿Recalcular los cobros de ${d.periodo_nombre}?`
        : `¿Generar los cobros de ${d.periodo_nombre}?`,
      texto: d.generado ? (
        <>
          Se volverán a calcular los cobros de las <strong>{d.cuentas_activas} panadería(s) activa(s)</strong> con los
          datos actuales de infraestructura, utilidad y mantenimiento. Se conserva el estado de pago (pagado / debe) y
          las notas que ya registraste.
        </>
      ) : (
        <>
          Se crearán los cobros de las <strong>{d.cuentas_activas} panadería(s) activa(s)</strong>: parte igual de la
          infraestructura, mantenimiento si les corresponde y cargo variable sobre su utilidad atribuible. Después podrás
          marcar cada pago como pagado o pendiente.
        </>
      ),
      textoConfirmar: d.generado ? 'Sí, recalcular' : 'Sí, generar cobros',
      textoCancelar: 'Volver',
    });
    if (!ok) return;

    setGenerando(true);
    try {
      const r = await api.post<RespuestaCobro>('/superadmin/cobro/generar', { periodo: d.periodo });
      qc.setQueryData(['admin-cobro', d.periodo], r);
      await qc.invalidateQueries({ queryKey: ['admin-cobro'] });
      await qc.invalidateQueries({ queryKey: ['admin-cuentas'] });
      toast.exito(
        d.generado
          ? `Cobros de ${r.periodo_nombre} recalculados.`
          : `Cobros de ${r.periodo_nombre} generados: ${r.cobros.length} cuenta(s).`,
      );
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setGenerando(false);
    }
  };

  return (
    <>
      {/* ===== Totales del periodo ===== */}
      <section className="grid grid-kpi">
        <Kpi
          etiqueta="Facturado en el mes"
          valor={pesos(d.totales.facturado)}
          pie={d.generado ? `${d.cobros.length} cobro(s) generado(s)` : 'Aún sin cobros generados'}
          icono={Receipt}
          tono={d.generado ? 'marca' : undefined}
        />
        <Kpi
          etiqueta="Recaudado"
          valor={pesos(d.totales.recaudado)}
          pie={`${pagadas} panadería(s) al día`}
          icono={CheckCircle2}
          tono="verde"
        />
        <Kpi
          etiqueta="Por cobrar"
          valor={pesos(d.totales.por_cobrar)}
          pie={`${pendientes} panadería(s) pendiente(s)`}
          icono={Clock}
          tono={d.totales.por_cobrar > 0 && d.generado ? 'rojo' : undefined}
        />
        <Kpi
          etiqueta="Infraestructura del mes"
          valor={hayInfra ? pesos(infra!.monto_cop) : 'Sin registrar'}
          pie={
            hayInfra
              ? `${d.cuentas_activas} activa(s) · ${pesos(d.reparto_infraestructura_cop)} cada una`
              : 'Regístrala abajo para poder generar cobros'
          }
          icono={Server}
        />
      </section>

      <section className="grid grid-13">
        {/* ===== Costo de infraestructura ===== */}
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <div>
              <h3>
                <Server size={19} aria-hidden /> Costo real de Amplify del mes
              </h3>
              <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                Lo que realmente te facturó AWS por la aplicación y la base de datos en {d.periodo_nombre}.
              </p>
            </div>
            {hayInfra ? <Badge tipo="ok">Registrado</Badge> : <Badge tipo="aviso">Falta registrarlo</Badge>}
          </div>

          <FormularioInfra key={d.periodo} d={d} />

          <div className="tarjeta-pie">
            El costo registrado se reparte en partes iguales entre las panaderías activas ({d.cuentas_activas}). Si
            cambias a una panadería de activa a pausada, vuelve a generar los cobros para actualizar el reparto.
          </div>
        </div>

        {/* ===== Generar cobros ===== */}
        <div className="columna gap-16">
          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <Calculator size={19} aria-hidden /> Cobros de {d.periodo_nombre}
              </h3>
              {d.generado ? <Badge tipo="ok">Generados</Badge> : <Badge tipo="neutro">Sin generar</Badge>}
            </div>

            {!hayInfra ? (
              <Alerta tipo="aviso">
                <strong>Primero registra el costo real de infraestructura.</strong> Sin ese dato no se puede repartir el
                costo de Amplify entre las panaderías.
              </Alerta>
            ) : d.generado ? (
              <Alerta tipo="exito">
                Los cobros de {d.periodo_nombre} ya están generados para <strong>{d.cobros.length} panadería(s)</strong>.
                Si registraste pagos, ventas o cambios de estado, puedes recalcularlos sin perder lo que ya marcaste.
              </Alerta>
            ) : (
              <Alerta tipo="info">
                <strong>Todo listo para generar.</strong> El reparto de infraestructura es de{' '}
                <strong>{pesos(d.reparto_infraestructura_cop)}</strong> por cada una de las {d.cuentas_activas}{' '}
                panadería(s) activa(s). A eso se suman el mantenimiento (si les corresponde) y el cargo variable.
              </Alerta>
            )}

            <div className="columna gap-10 mt-12">
              <FilaRegla icono={Server} texto="Parte igual de la infraestructura real del mes entre las activas." />
              <FilaRegla icono={Wrench} texto="Mantenimiento cada 4 meses desde el alta (meses 4, 8, 12…)." />
              <FilaRegla icono={Percent} texto="20 % de la utilidad atribuible positiva, con tope de $ 200.000." />
            </div>

            <div className="mt-16">
              <Boton
                variante="primario"
                icono={d.generado ? RefreshCw : Receipt}
                cargando={generando}
                disabled={!hayInfra || d.cuentas_activas === 0}
                onClick={generar}
                bloque
              >
                {d.generado ? `Recalcular cobros de ${d.periodo_nombre}` : `Generar cobros de ${d.periodo_nombre}`}
              </Boton>
              {d.cuentas_activas === 0 && hayInfra && (
                <span className="mas-pequeno texto-3" style={{ display: 'block', marginTop: 6 }}>
                  No hay panaderías activas en este momento.
                </span>
              )}
            </div>
          </div>

          <div className="tarjeta">
            <div className="tarjeta-cabecera">
              <h3>
                <CircleDollarSign size={19} aria-hidden /> Cómo se compone el cobro
              </h3>
            </div>
            <div className="lista">
              <DatoLinea etiqueta="Mantenimiento facturado" valor={pesos(d.totales.mantenimiento)} />
              <DatoLinea etiqueta="Cargo variable facturado" valor={pesos(d.totales.cargo_variable)} />
              <DatoLinea
                etiqueta="Infraestructura repartida entre activas"
                valor={pesos(d.reparto_infraestructura_cop * d.cuentas_activas)}
              />
            </div>
            <div className="tarjeta-pie">
              El estado de pago es manual: márcalo cuando confirmes que la panadería te pagó.{' '}
              <Link to="/admin" className="enlace-boton">
                Ver panaderías
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Cobros por panadería ===== */}
      <section className="tarjeta">
        <div className="tarjeta-cabecera">
          <div>
            <h3>
              <Building2 size={19} aria-hidden /> Cobros por panadería · {d.periodo_nombre}
            </h3>
            <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
              {hayCobros
                ? `${d.cobros.length} panadería(s): ${pagadas} pagada(s) y ${pendientes} pendiente(s).`
                : 'Cuando generes los cobros del mes, aparecerán aquí una por una con su desglose y estado de pago.'}
            </p>
          </div>
          {hayCobros && (
            <div className="flex gap-6 envolver">
              <Badge tipo="ok">{pagadas} pagada(s)</Badge>
              <Badge tipo={pendientes > 0 ? 'alerta' : 'neutro'}>{pendientes} pendiente(s)</Badge>
            </div>
          )}
        </div>

        {!d.generado || !hayCobros ? (
          <div className="vacio">
            <div className="vacio-icono">
              {hayInfra ? <Receipt size={26} aria-hidden /> : <AlertTriangle size={26} aria-hidden />}
            </div>
            <h3>
              {hayInfra
                ? `Aún no has generado los cobros de ${d.periodo_nombre}`
                : `Falta el costo de infraestructura de ${d.periodo_nombre}`}
            </h3>
            <p>
              {hayInfra
                ? 'Usa el botón “Generar cobros” de arriba. Se crearán los cobros de las panaderías activas con su parte de infraestructura, mantenimiento y cargo variable.'
                : 'Registra arriba el costo real de Amplify y la base de datos del mes. Después podrás generar los cobros y marcar los pagos.'}
            </p>
          </div>
        ) : (
          <div className="lista">
            {d.cobros.map((c) => (
              <FilaCobro key={c.id} cobro={c} onEditar={() => onEditarPago(c)} />
            ))}
          </div>
        )}
        <div className="tarjeta-pie">
          Solo se generan cobros para panaderías activas. Las pausadas o eliminadas no reciben cobro nuevo; sus cobros
          anteriores se conservan para el histórico.
        </div>
      </section>

      <Truco>
        <strong>Orden sugerido cada mes:</strong> entras a AWS Cost Explorer y miras cuánto costó Amplify y la base de
        datos → registras ese valor arriba (en pesos, o en dólares con la tasa del día) → generas los cobros → a medida
        que cada panadería pague, la marcas como pagada con su fecha y una nota si hace falta.
      </Truco>
    </>
  );
}

/* ===================== Formulario de infraestructura ===================== */
function FormularioInfra({ d }: { d: RespuestaCobro }) {
  const toast = useToast();
  const qc = useQueryClient();
  const infra = d.infraestructura;

  const [montoCop, setMontoCop] = useState(infra ? String(Math.round(infra.monto_cop)) : '');
  const [montoUsd, setMontoUsd] = useState(infra?.monto_usd != null ? String(infra.monto_usd).replace('.', ',') : '');
  const [tasa, setTasa] = useState(infra?.tasa_cambio != null ? String(infra.tasa_cambio).replace('.', ',') : '');
  const [notas, setNotas] = useState(infra?.notas ?? '');
  const [errores, setErrores] = useState<{ cop?: string; usd?: string; tasa?: string }>({});
  const [guardando, setGuardando] = useState(false);

  const usdNum = montoUsd.trim() === '' ? null : aNumeroTexto(montoUsd);
  const tasaNum = tasa.trim() === '' ? null : aNumeroTexto(tasa);
  const conversion =
    usdNum !== null && tasaNum !== null && Number.isFinite(usdNum) && Number.isFinite(tasaNum) && usdNum > 0 && tasaNum > 0
      ? Math.round(usdNum * tasaNum)
      : null;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const nuevos: { cop?: string; usd?: string; tasa?: string } = {};
    const copNum = aNumeroTexto(montoCop);
    if (montoCop.trim() === '' || !Number.isFinite(copNum)) {
      nuevos.cop = 'Escribe el costo real en pesos colombianos.';
    } else if (copNum < 0) {
      nuevos.cop = 'El costo no puede ser negativo.';
    }
    if (montoUsd.trim() !== '' && (usdNum === null || !Number.isFinite(usdNum) || usdNum < 0)) {
      nuevos.usd = 'Escribe un valor en dólares válido o deja el campo vacío.';
    }
    if (tasa.trim() !== '' && (tasaNum === null || !Number.isFinite(tasaNum) || tasaNum <= 0)) {
      nuevos.tasa = 'Escribe una tasa de cambio válida o deja el campo vacío.';
    }
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;

    setGuardando(true);
    try {
      const r = await api.put<RespuestaCobro>('/superadmin/cobro/infraestructura', {
        periodo: d.periodo,
        monto_cop: copNum,
        monto_usd: montoUsd.trim() === '' ? null : usdNum,
        tasa_cambio: tasa.trim() === '' ? null : tasaNum,
        notas: notas.trim() === '' ? null : notas.trim(),
      });
      qc.setQueryData(['admin-cobro', d.periodo], r);
      await qc.invalidateQueries({ queryKey: ['admin-cobro'] });
      await qc.invalidateQueries({ queryKey: ['admin-cuentas'] });
      toast.exito(
        infra
          ? `Costo de infraestructura de ${d.periodo_nombre} actualizado.`
          : `Costo de infraestructura de ${d.periodo_nombre} registrado.`,
      );
      if (d.generado) {
        toast.info('Recuerda recalcular los cobros del mes para aplicar el nuevo reparto.');
      }
    } catch (err) {
      setErrores({ cop: mensajeError(err) });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="columna gap-16" onSubmit={guardar} noValidate>
      <Campo
        etiqueta={`Costo real de Amplify + base de datos de ${d.periodo_nombre} (COP)`}
        requerido
        htmlFor="infra-cop"
        ayuda="Mira el costo real del mes en AWS Cost Explorer o en tu factura. Es el valor total antes de repartirlo."
        error={errores.cop}
      >
        <DineroInput
          id="infra-cop"
          valor={montoCop}
          onCambiar={setMontoCop}
          sufijo="COP"
          placeholder="0"
          inputMode="numeric"
          aria-invalid={Boolean(errores.cop)}
        />
      </Campo>

      <div className="campo-fila-3">
        <Campo etiqueta="En dólares (opcional)" htmlFor="infra-usd" error={errores.usd}>
          <div className="prefijo">
            <span>US$</span>
            <input
              id="infra-usd"
              className="control"
              inputMode="decimal"
              placeholder="0,00"
              value={montoUsd}
              onChange={(e) => setMontoUsd(e.target.value)}
              aria-invalid={Boolean(errores.usd)}
            />
          </div>
        </Campo>
        <Campo etiqueta="Tasa de cambio (opcional)" htmlFor="infra-tasa" error={errores.tasa}>
          <div className="prefijo">
            <span>$</span>
            <input
              id="infra-tasa"
              className="control"
              inputMode="decimal"
              placeholder="Ej.: 4050"
              value={tasa}
              onChange={(e) => setTasa(e.target.value)}
              aria-invalid={Boolean(errores.tasa)}
            />
          </div>
        </Campo>
        <div className="campo">
          <span className="campo-etiqueta">Conversión</span>
          <div
            style={{
              background: 'var(--superficie-2)',
              border: '1px dashed var(--borde-fuerte)',
              borderRadius: 12,
              padding: '9px 11px',
              minHeight: 46,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span className="mas-pequeno texto-2 cifra">
              {conversion !== null ? `US$ ${montoUsd} × $ ${tasa} = ${pesos(conversion)}` : 'Llena dólares y tasa para calcular'}
            </span>
            {conversion !== null && (
              <Boton variante="secundario" tamano="sm" onClick={() => setMontoCop(String(conversion))}>
                Usar
              </Boton>
            )}
          </div>
        </div>
      </div>

      <Campo
        etiqueta="Notas del mes (opcional)"
        htmlFor="infra-notas"
        ayuda="Ej.: incluye impuesto, o “mes con migración a PostgreSQL”. Se ven solo en administración."
      >
        <textarea
          id="infra-notas"
          className="control"
          maxLength={300}
          rows={2}
          placeholder="Opcional"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
        />
      </Campo>

      {infra && (
        <div className="mas-pequeno texto-3">
          Última actualización: {infra.actualizado_en ? fechaCorta(infra.actualizado_en.slice(0, 10), true) : '—'} ·
          Reparto entre {d.cuentas_activas} activa(s): <strong>{pesos(d.reparto_infraestructura_cop)}</strong> cada una.
        </div>
      )}

      <div className="flex envolver" style={{ justifyContent: 'flex-end' }}>
        <Boton variante="primario" type="submit" icono={Save} cargando={guardando}>
          {infra ? 'Actualizar costo de infraestructura' : 'Guardar costo de infraestructura'}
        </Boton>
      </div>
    </form>
  );
}

/* ===================== Fila de cobro ===================== */
function FilaCobro({ cobro: c, onEditar }: { cobro: CobroAdmin; onEditar: () => void }) {
  const pagado = c.estado_pago === 'pagado';
  const inactiva = c.cuenta_estado !== 'activa';

  return (
    <div className="lista-item" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, padding: '14px 0' }}>
      <div className="crecer" style={{ minWidth: 230, flex: '1 1 280px' }}>
        <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
          <span className="lista-titulo">{c.cuenta_nombre ?? 'Panadería'}</span>
          <Badge tipo="neutro">
            <code>{c.cuenta_id}</code>
          </Badge>
          {inactiva && (
            <Badge tipo="aviso">
              {c.cuenta_estado === 'pausada' ? 'Pausada' : c.cuenta_estado === 'eliminada' ? 'Eliminada' : c.cuenta_estado}
            </Badge>
          )}
          <Badge tipo={pagado ? 'ok' : 'alerta'}>
            {pagado ? <CheckCircle2 size={13} aria-hidden /> : <Clock size={13} aria-hidden />}{' '}
            {pagado ? 'Pagado' : 'Debe'}
          </Badge>
        </div>
        <div className="lista-sub">
          {c.propietario_email ?? 'Sin correo de dueño'}
          {pagado && c.fecha_pago ? ` · Pagado el ${fechaCorta(c.fecha_pago.slice(0, 10), true)}` : ''}
        </div>

        <div className="flex gap-12 envolver" style={{ marginTop: 8, alignItems: 'stretch' }}>
          <DesgloseChip icono={Server} etiqueta="Infraestructura" valor={pesos(c.infraestructura_cop)} />
          <DesgloseChip
            icono={Wrench}
            etiqueta="Mantenimiento"
            valor={c.mantenimiento_aplica ? pesos(c.mantenimiento_cop) : 'No aplica'}
            atenuado={!c.mantenimiento_aplica}
          />
          <DesgloseChip
            icono={CircleDollarSign}
            etiqueta="Cargo variable"
            valor={pesos(c.cargo_variable_cop)}
            detalle={
              c.utilidad_atribuible_cop > 0
                ? `${porcentaje(c.porcentaje_variable, 0)} de ${pesos(c.utilidad_atribuible_cop)}`
                : 'Utilidad no positiva'
            }
            atenuado={c.cargo_variable_cop === 0}
          />
        </div>

        {c.notas && (
          <div
            className="mas-pequeno texto-2"
            style={{
              marginTop: 8,
              background: 'var(--superficie-2)',
              border: '1px solid var(--borde)',
              borderRadius: 10,
              padding: '7px 10px',
            }}
          >
            <strong>Nota:</strong> {c.notas}
          </div>
        )}
      </div>

      <div className="derecha" style={{ flex: 'none', minWidth: 140 }}>
        <div className="etiqueta-seccion" style={{ marginBottom: 2 }}>
          Total del mes
        </div>
        <div className="titulo-display cifra" style={{ fontSize: '1.45rem', fontWeight: 700 }}>
          {pesos(c.total_cop)}
        </div>
        <div className="mas-pequeno texto-3" style={{ marginBottom: 8 }}>
          Utilidad base: {pesos(c.utilidad_atribuible_cop)}
        </div>
        <Boton
          variante={pagado ? 'secundario' : 'exito'}
          tamano="sm"
          icono={pagado ? CalendarCheck : Banknote}
          onClick={onEditar}
        >
          {pagado ? 'Editar pago' : 'Registrar pago'}
        </Boton>
      </div>
    </div>
  );
}

function DesgloseChip({
  icono: Icono,
  etiqueta,
  valor,
  detalle,
  atenuado,
}: {
  icono: LucideIcon;
  etiqueta: string;
  valor: string;
  detalle?: string;
  atenuado?: boolean;
}) {
  return (
    <div
      style={{
        background: 'var(--superficie-2)',
        border: '1px solid var(--borde)',
        borderRadius: 11,
        padding: '7px 10px',
        minWidth: 132,
        flex: '1 1 132px',
        opacity: atenuado ? 0.72 : 1,
      }}
    >
      <div className="mas-pequeno texto-3 flex gap-6" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
        <Icono size={13} aria-hidden /> {etiqueta}
      </div>
      <div className={cx('negrita cifra', atenuado && 'texto-3')} style={{ fontSize: '0.92rem' }}>
        {valor}
      </div>
      {detalle && <div className="mas-pequeno texto-3" style={{ fontSize: '0.7rem' }}>{detalle}</div>}
    </div>
  );
}

/* ===================== Hoja: registrar / editar pago ===================== */
function HojaPago({
  cobro: c,
  periodo,
  periodoNombre,
  onCerrar,
}: {
  cobro: CobroAdmin;
  periodo: string;
  periodoNombre: string;
  onCerrar: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const [estado, setEstado] = useState<'pagado' | 'debe'>(c.estado_pago);
  const [fechaPago, setFechaPago] = useState(c.fecha_pago ? c.fecha_pago.slice(0, 10) : hoyBogota());
  const [notas, setNotas] = useState(c.notas ?? '');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (estado === 'pagado' && fechaPago && !/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) {
      setError('La fecha de pago no es válida.');
      return;
    }
    if (notas.length > 300) {
      setError('La nota puede tener máximo 300 caracteres.');
      return;
    }
    setGuardando(true);
    try {
      const r = await api.patch<RespuestaCobro>(`/superadmin/cobro/${c.cuenta_id}/${periodo}`, {
        estado_pago: estado,
        ...(estado === 'pagado' ? { fecha_pago: fechaPago || undefined } : {}),
        notas: notas.trim(),
      });
      qc.setQueryData(['admin-cobro', periodo], r);
      await qc.invalidateQueries({ queryKey: ['admin-cobro'] });
      await qc.invalidateQueries({ queryKey: ['admin-cuentas'] });
      toast.exito(
        estado === 'pagado'
          ? `Pago de ${c.cuenta_nombre ?? 'la panadería'} registrado como pagado.`
          : `Cobro de ${c.cuenta_nombre ?? 'la panadería'} marcado como pendiente (debe).`,
      );
      onCerrar();
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Estado de pago del cobro"
      subtitulo={`${c.cuenta_nombre ?? 'Panadería'} · ${periodoNombre}`}
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton
            variante="primario"
            type="submit"
            form="form-pago-cobro"
            icono={estado === 'pagado' ? CheckCircle2 : Clock}
            cargando={guardando}
          >
            {estado === 'pagado' ? 'Guardar pago' : 'Guardar como pendiente'}
          </Boton>
        </>
      }
    >
      <form id="form-pago-cobro" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <div
          className="flex entre envolver"
          style={{
            background: 'var(--superficie-2)',
            border: '1px solid var(--borde)',
            borderRadius: 12,
            padding: '11px 13px',
            gap: 8,
          }}
        >
          <div>
            <div className="etiqueta-seccion">Total del cobro</div>
            <div className="titulo-display cifra" style={{ fontSize: '1.5rem', fontWeight: 700 }}>
              {pesos(c.total_cop)}
            </div>
            <div className="mas-pequeno texto-2">
              Infraestructura {pesos(c.infraestructura_cop)} · Mantenimiento{' '}
              {c.mantenimiento_aplica ? pesos(c.mantenimiento_cop) : 'no aplica'} · Cargo variable{' '}
              {pesos(c.cargo_variable_cop)}
            </div>
          </div>
          <div className="derecha">
            <div className="etiqueta-seccion">Correo del dueño</div>
            <div className="mas-pequeno texto-2 romper">{c.propietario_email ?? '—'}</div>
          </div>
        </div>

        <div className="campo">
          <span className="campo-etiqueta">Estado del pago</span>
          <Segmentado<'pagado' | 'debe'>
            ariaLabel="Estado de pago del cobro"
            valor={estado}
            onCambiar={setEstado}
            opciones={[
              { valor: 'pagado', etiqueta: 'Pagado', icono: CheckCircle2 },
              { valor: 'debe', etiqueta: 'Debe (pendiente)', icono: Clock },
            ]}
          />
          <span className="campo-ayuda">
            {estado === 'pagado'
              ? 'La panadería ya pagó este cobro. Se suma a lo recaudado del mes.'
              : 'El cobro sigue pendiente. Aparece en “por cobrar” y la panadería lo ve como pendiente en Mi cobro.'}
          </span>
        </div>

        {estado === 'pagado' && (
          <Campo
            etiqueta="Fecha de pago"
            htmlFor="pago-fecha"
            ayuda="Si la dejas vacía se usa la fecha de hoy en Colombia."
          >
            <input
              id="pago-fecha"
              className="control"
              type="date"
              max={hoyBogota()}
              value={fechaPago}
              onChange={(e) => setFechaPago(e.target.value)}
            />
          </Campo>
        )}

        <Campo
          etiqueta="Nota (opcional)"
          htmlFor="pago-notas"
          ayuda="Ej.: “transferencia Bancolombia”, “pagó en efectivo”, “acordó pagar el viernes”. La ve la panadería en Mi cobro."
        >
          <textarea
            id="pago-notas"
            className="control"
            maxLength={300}
            rows={3}
            placeholder="Opcional"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
          />
        </Campo>

        <Alerta tipo="info" icono={Info}>
          El estado de pago es manual. La aplicación no cobra automáticamente: solo registra lo que tú marques aquí.
        </Alerta>
      </form>
    </Hoja>
  );
}

/* ===================== Piezas pequeñas ===================== */
function FilaRegla({ icono: Icono, texto }: { icono: LucideIcon; texto: string }) {
  return (
    <div className="flex gap-8" style={{ alignItems: 'flex-start' }}>
      <span className="icono-circulo neutro" style={{ width: 30, height: 30, flex: 'none' }}>
        <Icono size={15} aria-hidden />
      </span>
      <span className="mas-pequeno texto-2" style={{ lineHeight: 1.45, paddingTop: 5 }}>
        {texto}
      </span>
    </div>
  );
}

function DatoLinea({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="lista-item" style={{ padding: '7px 0' }}>
      <span className="mas-pequeno texto-2">{etiqueta}</span>
      <strong className="cifra">{valor}</strong>
    </div>
  );
}
