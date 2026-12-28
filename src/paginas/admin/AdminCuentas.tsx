import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Building2,
  Check,
  ClipboardCopy,
  Eye,
  EyeOff,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  Receipt,
  Store,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { api, mensajeError, urlPublicaPanaderia } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fechaCorta } from '../../lib/fechas';
import { useTitulo, copiarTexto } from '../../lib/hooks';
import { pesos } from '../../lib/formato';
import type { CuentaAdmin } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Campo,
  Cargando,
  ErrorCaja,
  Hoja,
  Kpi,
  aNumeroTexto,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';

interface RespuestaCuentas {
  cuentas: CuentaAdmin[];
  periodo_actual: string;
  resumen: { total: number; activas: number; pausadas: number; eliminadas: number };
}

interface CredencialesCuenta {
  cuentaId: string;
  nombre: string;
  propietarioNombre: string;
  propietarioEmail: string;
  password: string;
  esNueva: boolean;
}

function tonoEstado(estado: CuentaAdmin['estado']): 'ok' | 'aviso' | 'neutro' {
  if (estado === 'activa') return 'ok';
  if (estado === 'pausada') return 'aviso';
  return 'neutro';
}

function etiquetaEstado(estado: CuentaAdmin['estado']): string {
  if (estado === 'activa') return 'Activa';
  if (estado === 'pausada') return 'Pausada';
  return 'Eliminada';
}

function etiquetaMes(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  const meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  if (!y || !m || m < 1 || m > 12) return periodo;
  return `${meses[m - 1]} de ${y}`;
}

export function PaginaAdminCuentas() {
  useTitulo('Panaderías');
  const [nuevaAbierta, setNuevaAbierta] = useState(false);
  const [credenciales, setCredenciales] = useState<CredencialesCuenta | null>(null);

  const consulta = useQuery({
    queryKey: ['admin-cuentas'],
    queryFn: () => api.get<RespuestaCuentas>('/superadmin/cuentas'),
  });

  const d = consulta.data;

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Administración YMRO-FLOUR</span>
          <h1>Panaderías</h1>
          <p className="cabecera-pagina-sub">
            Crea, pausa o elimina las panaderías que usan la aplicación. Cada panadería tiene su propio espacio aislado
            dentro de la misma base de datos.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton variante="primario" icono={Plus} onClick={() => setNuevaAbierta(true)}>
            Nueva panadería
          </Boton>
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando las panaderías…" />
        </div>
      ) : consulta.error || !d ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <>
          <section className="grid grid-kpi">
            <Kpi etiqueta="Panaderías en total" valor={d.resumen.total} icono={Store} />
            <Kpi etiqueta="Activas" valor={d.resumen.activas} tono="verde" icono={Check} />
            <Kpi etiqueta="Pausadas" valor={d.resumen.pausadas} tono={d.resumen.pausadas > 0 ? 'marca' : undefined} icono={PauseCircle} />
            <Kpi etiqueta="Eliminadas" valor={d.resumen.eliminadas} icono={Ban} pie="No se pueden reactivar" />
          </section>

          <Alerta tipo="info">
            <strong>Periodo actual: {etiquetaMes(d.periodo_actual)}.</strong> El estado de pago de cada panadería
            corresponde a este mes. Para registrar la infraestructura, generar cobros o marcar pagos, entra a{' '}
            <a href="/admin/cobro" onClick={(e) => { e.preventDefault(); window.history.pushState({}, '', '/admin/cobro'); window.dispatchEvent(new PopStateEvent('popstate')); }} className="enlace-boton">
              Cobro e infraestructura
            </a>
            . Solo las panaderías activas reciben cobro nuevo.
          </Alerta>

          {d.cuentas.length === 0 ? (
            <div className="tarjeta">
              <div className="vacio">
                <div className="vacio-icono">
                  <Building2 size={26} aria-hidden />
                </div>
                <h3>Aún no hay panaderías registradas</h3>
                <p>
                  Crea la primera panadería con los datos de su dueño. La aplicación le genera un usuario propietario y
                  su enlace público con código QR.
                </p>
                <Boton variante="primario" icono={Plus} onClick={() => setNuevaAbierta(true)}>
                  Nueva panadería
                </Boton>
              </div>
            </div>
          ) : (
            <div className="grid grid-2">
              {d.cuentas.map((c) => (
                <TarjetaCuenta
                  key={c.id}
                  cuenta={c}
                  periodo={d.periodo_actual}
                  onCredenciales={(cred) => setCredenciales(cred)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {nuevaAbierta && (
        <HojaNuevaCuenta
          onCerrar={() => setNuevaAbierta(false)}
          onCreada={(cred) => {
            setNuevaAbierta(false);
            setCredenciales(cred);
          }}
        />
      )}
      {credenciales && <HojaCredencialesCuenta datos={credenciales} onCerrar={() => setCredenciales(null)} />}
    </div>
  );
}

/* ===================== Tarjeta de cuenta ===================== */
function TarjetaCuenta({
  cuenta: c,
  periodo,
  onCredenciales,
}: {
  cuenta: CuentaAdmin;
  periodo: string;
  onCredenciales: (c: CredencialesCuenta) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<'pausar' | 'reactivar' | 'eliminar' | 'clave' | null>(null);
  const eliminada = c.estado === 'eliminada';

  const cambiarEstado = async (estado: 'activa' | 'pausada' | 'eliminada') => {
    if (estado === 'pausada') {
      const ok = await confirmar({
        titulo: `¿Pausar ${c.nombre}?`,
        texto:
          'Sus usuarios no podrán iniciar sesión y no se le generarán cobros nuevos. Los datos se conservan y puedes reactivarla cuando quieras.',
        textoConfirmar: 'Sí, pausar',
        textoCancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
    }
    if (estado === 'eliminada') {
      const ok = await confirmar({
        titulo: `¿Eliminar ${c.nombre}?`,
        texto: (
          <>
            <strong>Esta acción no se puede deshacer.</strong> La cuenta y su enlace público quedan inactivos, sus
            usuarios no podrán entrar y no se puede reactivar. Los datos se conservan solo para consulta histórica y
            cobros.
          </>
        ),
        textoConfirmar: 'Sí, eliminar definitivamente',
        textoCancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(estado === 'pausada' ? 'pausar' : estado === 'activa' ? 'reactivar' : 'eliminar');
    try {
      await api.patch(`/superadmin/cuentas/${c.id}/estado`, { estado });
      toast.exito(
        estado === 'pausada'
          ? `${c.nombre} fue pausada.`
          : estado === 'eliminada'
            ? `${c.nombre} fue eliminada.`
            : `${c.nombre} fue reactivada.`,
      );
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  const restablecerClave = async () => {
    const ok = await confirmar({
      titulo: `¿Generar nueva contraseña temporal para el dueño de ${c.nombre}?`,
      texto: (
        <>
          Se generará una contraseña temporal nueva para <strong>{c.propietario_email ?? 'el dueño'}</strong> y la
          anterior dejará de servir. Cópiala y compártela con el dueño; se mostrará una sola vez.
        </>
      ),
      textoConfirmar: 'Sí, generar nueva',
      textoCancelar: 'Volver',
    });
    if (!ok) return;
    setOcupado('clave');
    try {
      const r = await api.post<{ password_temporal: string }>(`/superadmin/cuentas/${c.id}/password-temporal`, {});
      onCredenciales({
        cuentaId: c.id,
        nombre: c.nombre,
        propietarioNombre: c.propietario_nombre ?? 'Dueño/a',
        propietarioEmail: c.propietario_email ?? '',
        password: r.password_temporal,
        esNueva: false,
      });
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(null);
    }
  };

  const pago = c.pago_periodo_actual;

  return (
    <article className="tarjeta" style={eliminada ? { opacity: 0.78 } : undefined}>
      <div className="tarjeta-cabecera" style={{ alignItems: 'flex-start' }}>
        <div className="crecer" style={{ minWidth: 0 }}>
          <h3 style={{ marginBottom: 6 }}>
            <Store size={19} aria-hidden /> {c.nombre}
          </h3>
          <div className="flex gap-6 envolver">
            <Badge tipo={tonoEstado(c.estado)}>{etiquetaEstado(c.estado)}</Badge>
            <Badge tipo="neutro">
              <code>{c.id}</code>
            </Badge>
            {c.ciudad && (
              <Badge tipo="neutro">
                <MapPin size={12} aria-hidden /> {c.ciudad}
              </Badge>
            )}
          </div>
        </div>
        {c.cobro_periodo_actual !== null && (
          <div className="derecha">
            <div className="cifra negrita" style={{ fontSize: '1.15rem' }}>
              {pesos(c.cobro_periodo_actual)}
            </div>
            <div className="mas-pequeno texto-3">cobro del mes</div>
          </div>
        )}
      </div>

      <div className="columna gap-10">
        <div className="flex gap-10" style={{ alignItems: 'flex-start' }}>
          <span className="icono-circulo" style={{ flex: 'none' }}>
            <UserRound size={17} aria-hidden />
          </span>
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: 'block', fontSize: '0.92rem' }}>
              {c.propietario_nombre ?? 'Sin dueño registrado'}
            </strong>
            <span className="mas-pequeno texto-2 romper">{c.propietario_email ?? '—'}</span>
          </div>
        </div>

        <div className="grid grid-3" style={{ gap: 8 }}>
          <DatoMini etiqueta="Usuarios" valor={String(c.usuarios)} />
          <DatoMini etiqueta="Clientes" valor={String(c.clientes)} />
          <DatoMini
            etiqueta="Desde"
            valor={fechaCorta(c.creada_en.slice(0, 10), true)}
          />
        </div>

        <div
          className="flex entre envolver"
          style={{
            background: 'var(--superficie-2)',
            border: '1px solid var(--borde)',
            borderRadius: 12,
            padding: '10px 12px',
            gap: 8,
          }}
        >
          <span className="mas-pequeno texto-2 flex gap-6">
            <Receipt size={15} aria-hidden /> Pago de {etiquetaMes(periodo)}
          </span>
          {pago === 'pagado' ? (
            <Badge tipo="ok">Pagado</Badge>
          ) : pago === 'debe' ? (
            <Badge tipo="alerta">Debe</Badge>
          ) : (
            <Badge tipo="neutro">Sin cobro generado</Badge>
          )}
        </div>

        {eliminada && (
          <Alerta tipo="info">
            Cuenta eliminada{c.eliminada_en ? ` el ${fechaCorta(c.eliminada_en.slice(0, 10), true)}` : ''}. No se puede
            reactivar; el enlace público y el ingreso de sus usuarios quedan inactivos.
          </Alerta>
        )}
      </div>

      {!eliminada && (
        <div className="tarjeta-pie flex envolver" style={{ gap: 8, flexWrap: 'wrap' }}>
          {c.estado === 'activa' && (
            <Boton
              variante="secundario"
              tamano="sm"
              icono={PauseCircle}
              cargando={ocupado === 'pausar'}
              disabled={ocupado !== null}
              onClick={() => cambiarEstado('pausada')}
            >
              Pausar
            </Boton>
          )}
          {c.estado === 'pausada' && (
            <Boton
              variante="exito"
              tamano="sm"
              icono={PlayCircle}
              cargando={ocupado === 'reactivar'}
              disabled={ocupado !== null}
              onClick={() => cambiarEstado('activa')}
            >
              Reactivar
            </Boton>
          )}
          <Boton
            variante="secundario"
            tamano="sm"
            icono={ClipboardCopy}
            cargando={ocupado === 'clave'}
            disabled={ocupado !== null || !c.propietario_email}
            onClick={restablecerClave}
          >
            Nueva contraseña
          </Boton>
          <Boton
            variante="peligro-suave"
            tamano="sm"
            icono={Trash2}
            cargando={ocupado === 'eliminar'}
            disabled={ocupado !== null}
            onClick={() => cambiarEstado('eliminada')}
            style={{ marginLeft: 'auto' }}
          >
            Eliminar
          </Boton>
        </div>
      )}
    </article>
  );
}

function DatoMini({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
      <div className="mas-pequeno texto-3" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 800 }}>
        {etiqueta}
      </div>
      <div className="negrita cifra" style={{ fontSize: '0.9rem' }}>
        {valor}
      </div>
    </div>
  );
}

/* ===================== Hoja: nueva panadería ===================== */
function HojaNuevaCuenta({
  onCerrar,
  onCreada,
}: {
  onCerrar: () => void;
  onCreada: (c: CredencialesCuenta) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const [nombre, setNombre] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [propietarioNombre, setPropietarioNombre] = useState('');
  const [propietarioEmail, setPropietarioEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nombre.trim().length < 2) {
      setError('Escribe el nombre de la panadería.');
      return;
    }
    if (propietarioNombre.trim().length < 2) {
      setError('Escribe el nombre del dueño o dueña.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(propietarioEmail.trim())) {
      setError('Escribe un correo electrónico válido para el dueño.');
      return;
    }
    if (password.trim() !== '' && password.length < 8) {
      setError('La contraseña temporal debe tener al menos 8 caracteres (o déjala vacía para generarla automáticamente).');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{
        cuenta: CuentaAdmin;
        propietario: { id: string; nombre: string; email: string };
        password_temporal: string;
      }>('/superadmin/cuentas', {
        nombre: nombre.trim(),
        ciudad: ciudad.trim() || undefined,
        propietario_nombre: propietarioNombre.trim(),
        propietario_email: propietarioEmail.trim().toLowerCase(),
        ...(password.trim() !== '' ? { password_temporal: password } : {}),
      });
      toast.exito(`Panadería ${r.cuenta.nombre} creada.`);
      await qc.invalidateQueries();
      onCreada({
        cuentaId: r.cuenta.id,
        nombre: r.cuenta.nombre,
        propietarioNombre: r.propietario.nombre,
        propietarioEmail: r.propietario.email,
        password: r.password_temporal,
        esNueva: true,
      });
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Nueva panadería"
      subtitulo="Crea la cuenta de una panadería y el usuario de su dueño o dueña."
      ancho="ancha"
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-cuenta" cargando={enviando} icono={Plus}>
            Crear panadería
          </Boton>
        </>
      }
    >
      <form id="form-cuenta" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <div className="campo-fila">
          <Campo etiqueta="Nombre de la panadería" requerido htmlFor="cta-nombre">
            <input
              id="cta-nombre"
              className="control"
              maxLength={100}
              placeholder="Ej.: Panadería La Espiga"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              autoFocus
            />
          </Campo>
          <Campo etiqueta="Ciudad" htmlFor="cta-ciudad" ayuda="Opcional">
            <input
              id="cta-ciudad"
              className="control"
              maxLength={80}
              placeholder="Ej.: Bogotá"
              value={ciudad}
              onChange={(e) => setCiudad(e.target.value)}
            />
          </Campo>
        </div>

        <div className="campo-fila">
          <Campo etiqueta="Nombre del dueño o dueña" requerido htmlFor="cta-dueno">
            <input
              id="cta-dueno"
              className="control"
              maxLength={80}
              placeholder="Ej.: María Rodríguez"
              value={propietarioNombre}
              onChange={(e) => setPropietarioNombre(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Correo del dueño o dueña" requerido htmlFor="cta-email" ayuda="Con este correo entrará a la aplicación.">
            <input
              id="cta-email"
              className="control"
              type="email"
              inputMode="email"
              autoComplete="off"
              maxLength={120}
              placeholder="Ej.: maria@laespiga.co"
              value={propietarioEmail}
              onChange={(e) => setPropietarioEmail(e.target.value)}
            />
          </Campo>
        </div>

        <Campo
          etiqueta="Contraseña temporal del dueño"
          htmlFor="cta-password"
          ayuda="Opcional. Si la dejas vacía, la generamos por ti. Mínimo 8 caracteres."
        >
          <div className="flex gap-8" style={{ alignItems: 'stretch' }}>
            <input
              id="cta-password"
              className="control crecer"
              type={verPassword ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={72}
              placeholder="Déjala vacía para generarla"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Boton
              variante="secundario"
              icono={verPassword ? EyeOff : Eye}
              onClick={() => setVerPassword((v) => !v)}
              aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              title={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            />
          </div>
        </Campo>

        <Alerta tipo="info">
          Al crearla se genera automáticamente su código de panadería, su enlace público y el usuario del dueño con rol
          de propietario. La cuenta queda activa y empieza a contar para el reparto de infraestructura y el mantenimiento
          cada 4 meses desde este mes.
        </Alerta>

        <div className="lista-chequeo" style={{ gap: 6 }}>
          <span className="mas-pequeno texto-2 flex gap-8">
            <Check size={15} aria-hidden className="texto-verde" /> La dueña o dueño ve todas las secciones de su
            panadería (caja, pedidos, costos, promociones, finanzas, equipo y ajustes).
          </span>
          <span className="mas-pequeno texto-2 flex gap-8">
            <Check size={15} aria-hidden className="texto-verde" /> La panadería solo puede ver y modificar su propia
            información.
          </span>
          <span className="mas-pequeno texto-2 flex gap-8">
            <Check size={15} aria-hidden className="texto-verde" /> Podrás pausarla o eliminarla cuando quieras desde
            esta misma pantalla.
          </span>
        </div>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: credenciales de la cuenta ===================== */
function HojaCredencialesCuenta({ datos, onCerrar }: { datos: CredencialesCuenta; onCerrar: () => void }) {
  const toast = useToast();
  const { modo } = useAuth();
  const url = urlPublicaPanaderia(datos.cuentaId);

  const copiar = async () => {
    const texto = [
      `Panadería: ${datos.nombre}`,
      `Código: ${datos.cuentaId}`,
      `Enlace público: ${url}`,
      `Dueño/a: ${datos.propietarioNombre}`,
      `Correo: ${datos.propietarioEmail}`,
      `Contraseña temporal: ${datos.password}`,
    ].join('\n');
    const ok = await copiarTexto(texto);
    if (ok) toast.exito('Credenciales copiadas.');
    else toast.error('No pudimos copiar. Selecciona y copia los datos manualmente.');
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo={datos.esNueva ? 'Panadería creada' : 'Nueva contraseña temporal'}
      subtitulo={
        datos.esNueva
          ? `Comparte estos datos con ${datos.propietarioNombre}, dueño/a de ${datos.nombre}.`
          : `Comparte la nueva contraseña con ${datos.propietarioNombre}, dueño/a de ${datos.nombre}.`
      }
      ancho="ancha"
      pie={
        <>
          <Boton variante="secundario" icono={ClipboardCopy} onClick={copiar}>
            Copiar todo
          </Boton>
          <Boton variante="primario" icono={Check} onClick={onCerrar}>
            Listo
          </Boton>
        </>
      }
    >
      <Alerta tipo="exito">
        <strong>{datos.nombre}</strong>{' '}
        {datos.esNueva ? 'ya está activa y lista para usarse.' : 'tiene una nueva contraseña temporal.'}
      </Alerta>

      <div className="grid grid-2" style={{ gap: 10 }}>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px', minWidth: 0 }}>
          <div className="etiqueta-seccion" style={{ marginBottom: 4 }}>
            Código de la panadería
          </div>
          <code style={{ fontSize: '0.95rem', fontWeight: 700 }}>{datos.cuentaId}</code>
        </div>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px', minWidth: 0 }}>
          <div className="etiqueta-seccion" style={{ marginBottom: 4 }}>
            Enlace público para clientes
          </div>
          <code style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>{url}</code>
        </div>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px', minWidth: 0 }}>
          <div className="etiqueta-seccion" style={{ marginBottom: 4 }}>
            Correo del dueño/a
          </div>
          <code style={{ fontSize: '0.95rem', wordBreak: 'break-all' }}>{datos.propietarioEmail}</code>
        </div>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px', minWidth: 0 }}>
          <div className="etiqueta-seccion" style={{ marginBottom: 4 }}>
            Contraseña temporal
          </div>
          <code style={{ fontSize: '1.05rem', fontWeight: 700, letterSpacing: '0.03em', wordBreak: 'break-all' }}>
            {datos.password}
          </code>
        </div>
      </div>

      <Alerta tipo="aviso">
        Esta contraseña no se volverá a mostrar. Cópiala ahora y mándasela al dueño/a por un medio seguro.{' '}
        {modo === 'cognito'
          ? 'La primera vez que entre, la aplicación le pedirá cambiarla.'
          : 'Si la olvida, puedes generar una nueva desde esta misma pantalla.'}
      </Alerta>

      <div className="mas-pequeno texto-2" style={{ lineHeight: 1.5 }}>
        <strong>Primeros pasos para la panadería:</strong> entrar con su correo y contraseña, registrar sus insumos y
        productos en Costos y precios, imprimir su QR en Clientes y QR y empezar a registrar ventas en Caja.
      </div>
    </Hoja>
  );
}
