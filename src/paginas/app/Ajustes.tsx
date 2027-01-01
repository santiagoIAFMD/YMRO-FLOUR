import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  Copy,
  Lock,
  Megaphone,
  Phone,
  Save,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Store,
  Target,
} from 'lucide-react';
import { api, mensajeError, urlPedidosPanaderia } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { copiarTexto, useTitulo } from '../../lib/hooks';
import { pesos, porcentaje } from '../../lib/formato';
import type { ConfigCuenta } from '../../lib/tipos';
import {
  Badge,
  Boton,
  Cargando,
  ErrorCaja,
  Plegable,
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
            Margen mínimo, avisos de promociones y pedidos por enlace.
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
  return `${c.margen_minimo_porcentaje}:${c.limite_campanas_dia}:${c.whatsapp_pedidos ?? ''}:${
    c.pedidos_remotos_activo ? '1' : '0'
  }`;
}

function Contenido({ config }: { config: ConfigCuenta }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { usuario } = useAuth();

  const [margen, setMargen] = useState(String(config.margen_minimo_porcentaje));
  const [limite, setLimite] = useState(String(config.limite_campanas_dia));
  const [whatsappPedidos, setWhatsappPedidos] = useState(config.whatsapp_pedidos ?? '');
  const [pedidosActivo, setPedidosActivo] = useState(config.pedidos_remotos_activo);
  const [errores, setErrores] = useState<{ margen?: string; limite?: string; whatsappPedidos?: string }>({});
  const [guardando, setGuardando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    setMargen(String(config.margen_minimo_porcentaje));
    setLimite(String(config.limite_campanas_dia));
  }, [config.margen_minimo_porcentaje, config.limite_campanas_dia]);

  const cuentaId = usuario?.cuenta?.id ?? '';
  const enlacePedidos = cuentaId ? urlPedidosPanaderia(cuentaId) : '';

  const margenNum = Number(margen.replace(',', '.'));
  const limiteNum = Number(limite);
  const margenValido = margen.trim() !== '' && Number.isFinite(margenNum) && margenNum >= 0 && margenNum <= 90;
  const limiteValido = limite.trim() !== '' && Number.isInteger(limiteNum) && limiteNum >= 0 && limiteNum <= 10;
  const cambioMargen = margenValido && margenNum !== config.margen_minimo_porcentaje;
  const cambioLimite = limiteValido && limiteNum !== config.limite_campanas_dia;
  const whatsappLimpio = whatsappPedidos.trim();
  const cambioWhatsapp = whatsappLimpio !== (config.whatsapp_pedidos ?? '');
  const cambioPedidosActivo = pedidosActivo !== config.pedidos_remotos_activo;
  const hayCambios = cambioMargen || cambioLimite || cambioWhatsapp || cambioPedidosActivo;

  const compartirEnlace = async () => {
    if (!enlacePedidos) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: usuario?.cuenta?.nombre ?? 'Pedidos para recoger',
          text: '¿Quieres apartar productos para recoger? Pide aquí:',
          url: enlacePedidos,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    const ok = await copiarTexto(enlacePedidos);
    setCopiado(ok);
    if (ok) toast.exito('Enlace de pedidos copiado.');
    else toast.error('No pudimos copiar el enlace.');
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const nuevosErrores: { margen?: string; limite?: string; whatsappPedidos?: string } = {};
    if (!margenValido) nuevosErrores.margen = 'Escribe un porcentaje entre 0 y 90.';
    if (!limiteValido) nuevosErrores.limite = 'Escribe un número entero entre 0 y 10.';
    if (pedidosActivo && !whatsappLimpio) {
      nuevosErrores.whatsappPedidos = 'Escribe el WhatsApp donde quieres recibir los pedidos.';
    } else if (
      !whatsappLimpio &&
      config.whatsapp_pedidos &&
      config.pedidos_remotos_activo &&
      !cambioPedidosActivo
    ) {
      nuevosErrores.whatsappPedidos = 'Para quitar el WhatsApp de pedidos, primero desactiva los pedidos por enlace.';
    }
    setErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) return;
    if (!hayCambios) {
      toast.info('No hay cambios para guardar.');
      return;
    }
    const body: {
      margen_minimo_porcentaje?: number;
      limite_campanas_dia?: number;
      whatsapp_pedidos?: string | null;
      pedidos_remotos_activo?: boolean;
    } = {};
    if (cambioMargen) body.margen_minimo_porcentaje = margenNum;
    if (cambioLimite) body.limite_campanas_dia = limiteNum;
    if (cambioWhatsapp) body.whatsapp_pedidos = whatsappLimpio || null;
    if (cambioPedidosActivo) body.pedidos_remotos_activo = pedidosActivo;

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
                  Un producto es “saludable” si su margen llega a este porcentaje. Hoy está en{' '}
                  <strong>{porcentaje(config.margen_minimo_porcentaje)}</strong> (puedes poner entre 0 % y 90 %).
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
                  Si creas más campañas que este número en un día, te mostramos un aviso sin bloquearte. Hoy está en{' '}
                  <strong>{config.limite_campanas_dia}</strong> (de 0 a 10; 0 avisa siempre).
                </span>
              )}
            </div>

            {/* Pedidos por enlace */}
            <div className="columna gap-12" style={{ borderTop: '1px solid var(--borde)', paddingTop: 18 }}>
              <div>
                <h3 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShoppingBag size={18} aria-hidden /> Pedidos por enlace
                </h3>
                <p className="mas-pequeno texto-2" style={{ marginTop: 4 }}>
                  Comparte tu enlace para que tus clientes pidan y recojan. Cada pedido entra como “Por confirmar” y lo
                  revisas en Pedidos. Aparece automáticamente en tus mensajes de promoción.
                </p>
              </div>

              <div className="campo">
                <label className="campo-etiqueta" htmlFor="aj-wa-pedidos">
                  <Phone size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> WhatsApp para
                  recibir pedidos
                </label>
                <input
                  id="aj-wa-pedidos"
                  className="control"
                  type="tel"
                  inputMode="tel"
                  placeholder="Ej.: 300 123 4567"
                  value={whatsappPedidos}
                  onChange={(e) => setWhatsappPedidos(e.target.value)}
                  aria-invalid={Boolean(errores.whatsappPedidos)}
                />
                {errores.whatsappPedidos ? (
                  <span className="campo-error">{errores.whatsappPedidos}</span>
                ) : (
                  <span className="campo-ayuda">
                    Es el número al que tus clientes enviarán el resumen del pedido por WhatsApp.
                  </span>
                )}
              </div>

              <label className={cx('opcion-tarjeta', pedidosActivo && 'activa')} style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={pedidosActivo}
                  onChange={(e) => setPedidosActivo(e.target.checked)}
                />
                <span>
                  <strong>Recibir pedidos por el enlace</strong>
                  <span>
                    Si lo desactivas, tu enlace muestra un aviso y no recibe pedidos nuevos. Los que ya tienes se
                    conservan.
                  </span>
                </span>
              </label>

              {enlacePedidos && (
                <div>
                  <div className="etiqueta-seccion">Tu enlace para pedir</div>
                  <div className="flex gap-8 envolver" style={{ marginTop: 6, alignItems: 'center' }}>
                    <div className="url-caja" style={{ minWidth: 180 }}>
                      <code>{enlacePedidos}</code>
                    </div>
                    <div className="flex gap-6 envolver">
                      <Boton
                        variante="secundario"
                        tamano="sm"
                        icono={Copy}
                        onClick={async () => {
                          const ok = await copiarTexto(enlacePedidos);
                          setCopiado(ok);
                          if (ok) toast.exito('Enlace de pedidos copiado.');
                          else toast.error('No pudimos copiar el enlace.');
                        }}
                      >
                        {copiado ? 'Copiado' : 'Copiar'}
                      </Boton>
                      <Boton variante="secundario" tamano="sm" icono={Share2} onClick={compartirEnlace}>
                        Compartir
                      </Boton>
                    </div>
                  </div>
                  {!pedidosActivo && (
                    <span className="campo-ayuda" style={{ display: 'block', marginTop: 6 }}>
                      Ahora está desactivado: activa “Recibir pedidos por el enlace” para que tus clientes puedan pedir.
                    </span>
                  )}
                </div>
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
        <Plegable
          titulo="Fijos del acuerdo con YMRO-FLOUR"
          resumen="Cargo variable, mantenimiento e infraestructura"
          icono={Lock}
        >
          <div className="lista">
            <FilaFija
              icono={Target}
              titulo="Cargo variable"
              valor={`${porcentaje(config.porcentaje_cargo_variable, 0)} de la utilidad positiva`}
              detalle={`Con tope de ${pesos(config.tope_cargo_variable_cop)} al mes. Solo se cobra si la utilidad del mes es positiva.`}
            />
            <FilaFija
              icono={Calculator}
              titulo="Mantenimiento"
              valor={`${pesos(config.mantenimiento_cop)} cada 4 meses`}
              detalle="Se cobra en los meses 4, 8, 12… contados desde la creación de tu panadería."
            />
            <FilaFija
              icono={Store}
              titulo="Infraestructura"
              valor="Costo real de Amplify"
              detalle="El costo real del mes se reparte en partes iguales entre las panaderías activas."
            />
          </div>
          <p className="mas-pequeno texto-2">
            Revisa los valores de tu cobro mensual en{' '}
            <Link to="/app/cobro" className="enlace-boton">
              Mi cobro
            </Link>
            . Si tienes dudas, escríbele a YMRO-FLOUR.
          </p>
        </Plegable>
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

        <Plegable
          titulo="Privacidad de tus datos"
          resumen="Tu información separada y cada movimiento en la bitácora"
          icono={ShieldCheck}
        >
          <p className="texto-2" style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
            La información de tu panadería está separada de las demás. Ningún otro negocio puede verla ni escribir en
            ella.
          </p>
          <p className="texto-2" style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
            La aplicación nunca envía mensajes de WhatsApp por ti: abre el chat con el texto listo para que tú lo envíes.
            Cada movimiento queda en la bitácora con quién lo hizo y a qué hora.
          </p>
        </Plegable>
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
