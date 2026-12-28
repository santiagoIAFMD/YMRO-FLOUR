import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  CheckCircle2,
  Info,
  Lock,
  Megaphone,
  Save,
  Settings,
  ShieldCheck,
  Store,
  Target,
} from 'lucide-react';
import { api, mensajeError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useTitulo } from '../../lib/hooks';
import { pesos, porcentaje } from '../../lib/formato';
import type { ConfigCuenta } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Campo,
  Cargando,
  ErrorCaja,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';

const MARGENES_SUGERIDOS = [20, 30, 40, 50];

export function PaginaAjustes() {
  useTitulo('Ajustes');
  const consulta = useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<{ config: ConfigCuenta }>('/app/config'),
  });

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Panadería</span>
          <h1>Ajustes</h1>
          <p className="cabecera-pagina-sub">
            Preferencias de tu panadería para el margen mínimo saludable y los avisos de promociones. Solo el dueño puede
            cambiarlas.
          </p>
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando tus ajustes…" />
        </div>
      ) : consulta.error || !consulta.data ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <Contenido key={configKey(consulta.data.config)} config={consulta.data.config} />
      )}
    </div>
  );
}

function configKey(c: ConfigCuenta): string {
  return `${c.margen_minimo_porcentaje}:${c.limite_campanas_dia}`;
}

function Contenido({ config }: { config: ConfigCuenta }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { usuario } = useAuth();

  const [margen, setMargen] = useState(String(config.margen_minimo_porcentaje));
  const [limite, setLimite] = useState(String(config.limite_campanas_dia));
  const [errores, setErrores] = useState<{ margen?: string; limite?: string }>({});
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    setMargen(String(config.margen_minimo_porcentaje));
    setLimite(String(config.limite_campanas_dia));
  }, [config.margen_minimo_porcentaje, config.limite_campanas_dia]);

  const margenNum = Number(margen.replace(',', '.'));
  const limiteNum = Number(limite);
  const margenValido = margen.trim() !== '' && Number.isFinite(margenNum) && margenNum >= 0 && margenNum <= 90;
  const limiteValido = limite.trim() !== '' && Number.isInteger(limiteNum) && limiteNum >= 0 && limiteNum <= 10;
  const cambioMargen = margenValido && margenNum !== config.margen_minimo_porcentaje;
  const cambioLimite = limiteValido && limiteNum !== config.limite_campanas_dia;
  const hayCambios = cambioMargen || cambioLimite;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const nuevosErrores: { margen?: string; limite?: string } = {};
    if (!margenValido) nuevosErrores.margen = 'Escribe un porcentaje entre 0 y 90.';
    if (!limiteValido) nuevosErrores.limite = 'Escribe un número entero entre 0 y 10.';
    setErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) return;
    if (!hayCambios) {
      toast.info('No hay cambios para guardar.');
      return;
    }
    const body: { margen_minimo_porcentaje?: number; limite_campanas_dia?: number } = {};
    if (cambioMargen) body.margen_minimo_porcentaje = margenNum;
    if (cambioLimite) body.limite_campanas_dia = limiteNum;

    setGuardando(true);
    try {
      const r = await api.patch<{ config: ConfigCuenta }>('/app/config', body);
      qc.setQueryData(['config'], r);
      await qc.invalidateQueries({ queryKey: ['config'] });
      await qc.invalidateQueries({ queryKey: ['productos-costos'] });
      await qc.invalidateQueries({ queryKey: ['margen'] });
      await qc.invalidateQueries({ queryKey: ['inicio'] });
      await qc.invalidateQueries({ queryKey: ['campanas'] });
      toast.exito('Ajustes guardados.');
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="grid grid-13">
      {/* ===== Formulario ===== */}
      <div className="columna gap-16">
        <form className="tarjeta" onSubmit={guardar} noValidate>
          <div className="tarjeta-cabecera">
            <h3>
              <Settings size={19} aria-hidden /> Preferencias de tu panadería
            </h3>
            <Badge tipo={hayCambios ? 'marca' : 'neutro'}>{hayCambios ? 'Cambios sin guardar' : 'Al día'}</Badge>
          </div>

          <div className="columna gap-20">
            {/* Margen mínimo */}
            <div className="campo">
              <label className="campo-etiqueta" htmlFor="aj-margen">
                <Calculator size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Margen mínimo
                saludable <span className="req">*</span>
              </label>
              <div className="flex gap-8 envolver" style={{ alignItems: 'stretch' }}>
                <div className="prefijo" style={{ width: 140 }}>
                  <input
                    id="aj-margen"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={90}
                    step={0.5}
                    value={margen}
                    onChange={(e) => setMargen(e.target.value)}
                    aria-invalid={Boolean(errores.margen)}
                  />
                  <span className="sufijo">%</span>
                </div>
                <div className="flex gap-6 envolver" style={{ alignItems: 'center' }}>
                  {MARGENES_SUGERIDOS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={cx('chip-dia', margenValido && margenNum === m && 'activo')}
                      style={{ padding: '0 12px', minWidth: 0 }}
                      onClick={() => setMargen(String(m))}
                    >
                      {m} %
                    </button>
                  ))}
                </div>
              </div>
              {errores.margen ? (
                <span className="campo-error">{errores.margen}</span>
              ) : (
                <span className="campo-ayuda">
                  Un producto está “saludable” si su margen es igual o mayor a este porcentaje. Se usa en el reporte de
                  margen, en Inicio y en las fichas de producto. Hoy está en <strong>{porcentaje(config.margen_minimo_porcentaje)}</strong>;
                  puedes poner entre 0 % y 90 %.
                </span>
              )}
              {margenValido && margenNum !== config.margen_minimo_porcentaje && (
                <span className="mas-pequeno texto-marca" style={{ fontWeight: 600 }}>
                  Cambiará de {porcentaje(config.margen_minimo_porcentaje)} a {porcentaje(margenNum)}. Al guardar se
                  actualizará qué productos aparecen como “margen bajo”.
                </span>
              )}
            </div>

            {/* Límite de campañas */}
            <div className="campo">
              <label className="campo-etiqueta" htmlFor="aj-limite">
                <Megaphone size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Campañas de
                sobrantes recomendadas al día <span className="req">*</span>
              </label>
              <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
                <div className="prefijo" style={{ width: 140 }}>
                  <input
                    id="aj-limite"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={10}
                    step={1}
                    value={limite}
                    onChange={(e) => setLimite(e.target.value)}
                    aria-invalid={Boolean(errores.limite)}
                  />
                  <span className="sufijo">al día</span>
                </div>
                <div className="flex gap-6">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={cx('chip-dia', limiteValido && limiteNum === n && 'activo')}
                      style={{ padding: '0 12px', minWidth: 0 }}
                      onClick={() => setLimite(String(n))}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              {errores.limite ? (
                <span className="campo-error">{errores.limite}</span>
              ) : (
                <span className="campo-ayuda">
                  Es una recomendación para no cansar a tus clientes con demasiados mensajes de WhatsApp: si creas más
                  campañas que este número en un día, la aplicación te muestra un aviso, pero no te bloquea. Puedes poner
                  de 0 a 10. Con 0 te avisamos en cada campaña del día. Hoy está en <strong>{config.limite_campanas_dia}</strong>.
                </span>
              )}
            </div>
          </div>

          <div className="tarjeta-pie flex entre envolver" style={{ gap: 10 }}>
            <span className="mas-pequeno texto-3">
              {hayCambios
                ? 'Recuerda guardar para aplicar los cambios.'
                : 'Tus preferencias están guardadas.'}
            </span>
            <Boton variante="primario" type="submit" icono={Save} cargando={guardando} disabled={!hayCambios}>
              Guardar cambios
            </Boton>
          </div>
        </form>

        {/* ===== Reglas fijas ===== */}
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Lock size={19} aria-hidden /> Fijos del acuerdo con YMRO-FLOUR
            </h3>
            <span className="mas-pequeno texto-3">No se editan desde aquí</span>
          </div>
          <div className="lista">
            <FilaFija
              icono={Target}
              titulo="Cargo variable"
              valor={`${porcentaje(config.porcentaje_cargo_variable, 0)} de la utilidad atribuible positiva`}
              detalle={`Con tope de ${pesos(config.tope_cargo_variable_cop)} al mes. Solo se cobra si la utilidad del mes es positiva.`}
            />
            <FilaFija
              icono={Calculator}
              titulo="Mantenimiento"
              valor={`${pesos(config.mantenimiento_cop)} cada 4 meses`}
              detalle="Se cobra en los meses 4, 8, 12… contados desde el mes en que se creó tu panadería. El resto de meses no tiene costo de mantenimiento."
            />
            <FilaFija
              icono={Store}
              titulo="Infraestructura"
              valor="Costo real de Amplify"
              detalle="El costo real del mes se reparte en partes iguales entre las panaderías activas. Lo ves en Mi cobro."
            />
          </div>
          <div className="tarjeta-pie flex entre envolver">
            <span>Los valores de tu cobro mensual los puedes revisar cuando quieras.</span>
            <Link to="/app/cobro" className="enlace-boton mas-pequeno">
              Ver mi cobro
            </Link>
          </div>
        </div>
      </div>

      {/* ===== Columna lateral ===== */}
      <div className="columna gap-16">
        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <Store size={19} aria-hidden /> Tu panadería
            </h3>
          </div>
          <div className="columna gap-12">
            <div>
              <div className="etiqueta-seccion">Nombre</div>
              <div className="negrita">{usuario?.cuenta?.nombre ?? 'Mi panadería'}</div>
            </div>
            <div>
              <div className="etiqueta-seccion">Código de tu panadería</div>
              <code className="mono">{usuario?.cuenta?.id ?? '—'}</code>
            </div>
            <div>
              <div className="etiqueta-seccion">Entras como</div>
              <div className="negrita">{usuario?.nombre}</div>
              <div className="mas-pequeno texto-2">{usuario?.email}</div>
            </div>
          </div>
          <div className="tarjeta-pie">
            <Link to="/app/equipo" className="enlace-boton mas-pequeno">
              Administrar equipo
            </Link>
            {' · '}
            <Link to="/app/auditoria" className="enlace-boton mas-pequeno">
              Ver bitácora
            </Link>
          </div>
        </div>

        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <ShieldCheck size={19} aria-hidden /> Privacidad de tus datos
            </h3>
          </div>
          <div className="columna gap-10">
            <p className="texto-2" style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
              Toda la información de tu panadería —ventas, gastos, clientes, pedidos, recetas y usuarios— está separada de
              las demás panaderías. Nadie de otro negocio puede verla ni escribir en ella.
            </p>
            <p className="texto-2" style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
              La aplicación nunca envía mensajes de WhatsApp por ti: solo abre el chat con el texto listo para que tú lo
              envíes.
            </p>
            <p className="texto-2" style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
              Cada movimiento queda registrado en la bitácora con la persona que lo hizo y la hora.
            </p>
          </div>
        </div>

        <Alerta tipo="info" icono={Info}>
          <strong>¿Necesitas cambiar algo que no está aquí?</strong> La infraestructura, el mantenimiento y el cargo
          variable hacen parte del acuerdo con YMRO-FLOUR. Escríbele a YMRO-FLOUR si tienes dudas sobre tu cobro.
        </Alerta>

        <div className="tarjeta">
          <div className="tarjeta-cabecera">
            <h3>
              <CheckCircle2 size={19} aria-hidden /> Atajos útiles
            </h3>
          </div>
          <div className="columna gap-6">
            <Link to="/app/costos" className="ficha-producto">
              <span className="icono-circulo">
                <Calculator size={18} aria-hidden />
              </span>
              <span className="crecer">
                <span className="ficha-producto-nombre" style={{ display: 'block' }}>
                  Costos y precios
                </span>
                <span className="mas-pequeno texto-2">Insumos, recetas y márgenes por producto</span>
              </span>
            </Link>
            <Link to="/app/promociones" className="ficha-producto">
              <span className="icono-circulo dorado">
                <Megaphone size={18} aria-hidden />
              </span>
              <span className="crecer">
                <span className="ficha-producto-nombre" style={{ display: 'block' }}>
                  Promociones de sobrantes
                </span>
                <span className="mas-pequeno texto-2">Campañas por WhatsApp con enlace de baja</span>
              </span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function FilaFija({
  icono: Icono,
  titulo,
  valor,
  detalle,
}: {
  icono: typeof Target;
  titulo: string;
  valor: string;
  detalle: string;
}) {
  return (
    <div className="lista-item" style={{ alignItems: 'flex-start', gap: 12 }}>
      <span className="icono-circulo neutro" style={{ flex: 'none' }}>
        <Icono size={17} aria-hidden />
      </span>
      <div className="crecer">
        <div className="flex entre envolver" style={{ gap: 6, alignItems: 'baseline' }}>
          <strong style={{ fontSize: '0.93rem' }}>{titulo}</strong>
          <span className="negrita texto-marca" style={{ fontSize: '0.9rem' }}>
            {valor}
          </span>
        </div>
        <span className="mas-pequeno texto-2" style={{ lineHeight: 1.45 }}>
          {detalle}
        </span>
      </div>
    </div>
  );
}
