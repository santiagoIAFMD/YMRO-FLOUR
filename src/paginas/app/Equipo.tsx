import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ClipboardCopy,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Power,
  ShieldCheck,
  UserCog,
  UserRound,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react';
import { api, mensajeError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fechaCorta } from '../../lib/fechas';
import { useTitulo, copiarTexto } from '../../lib/hooks';
import { iniciales } from '../../lib/formato';
import type { UsuarioEquipo } from '../../lib/tipos';
import {
  Alerta,
  Badge,
  Boton,
  Campo,
  Cargando,
  ErrorCaja,
  Hoja,
  Truco,
  cx,
} from '../../componentes/ui';
import { useToast } from '../../componentes/Toast';
import { useConfirmar } from '../../componentes/Confirmar';

interface Credenciales {
  nombre: string;
  email: string;
  password: string;
  esNuevo: boolean;
}

export function PaginaEquipo() {
  useTitulo('Equipo');
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [credenciales, setCredenciales] = useState<Credenciales | null>(null);

  const consulta = useQuery({
    queryKey: ['equipo'],
    queryFn: () => api.get<{ usuarios: UsuarioEquipo[] }>('/app/equipo'),
  });

  const usuarios = consulta.data?.usuarios ?? [];

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div className="cabecera-pagina-titulo">
          <span className="etiqueta-seccion">Panadería</span>
          <h1>Equipo</h1>
          <p className="cabecera-pagina-sub">
            Administra a las personas que entran a tu panadería. Tú, como dueño, ves todo; los ayudantes solo ven lo del
            día a día y no pueden entrar a costos, finanzas ni ajustes.
          </p>
        </div>
        <div className="cabecera-pagina-acciones">
          <Boton variante="primario" icono={Plus} onClick={() => setNuevoAbierto(true)}>
            Nuevo ayudante
          </Boton>
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="tarjeta">
          <Cargando texto="Cargando tu equipo…" />
        </div>
      ) : consulta.error ? (
        <ErrorCaja error={consulta.error} onReintentar={() => consulta.refetch()} />
      ) : (
        <>
          <section className="grid grid-13">
            <div className="tarjeta">
              <div className="tarjeta-cabecera">
                <h3>
                  <UserCog size={19} aria-hidden /> Personas de tu panadería
                </h3>
                <Badge tipo="neutro">{usuarios.length} usuario(s)</Badge>
              </div>
              <div className="lista">
                {usuarios.map((u) => (
                  <FilaUsuario
                    key={u.id}
                    usuario={u}
                    onCredenciales={(c) => setCredenciales(c)}
                  />
                ))}
              </div>
              <div className="tarjeta-pie">
                Los ayudantes pueden usar Caja, Pedidos, Encargos, Clientes fijos y Clientes y QR. No ven costos,
                recetas, promociones, reportes financieros ni ajustes.
              </div>
            </div>

            <div className="columna gap-16">
              <div className="tarjeta">
                <div className="tarjeta-cabecera">
                  <h3>
                    <ShieldCheck size={19} aria-hidden /> Qué puede hacer cada rol
                  </h3>
                </div>
                <div className="columna gap-12">
                  <div className="flex gap-10" style={{ alignItems: 'flex-start' }}>
                    <span className="icono-circulo dorado" style={{ flex: 'none' }}>
                      <UserRoundCheck size={18} aria-hidden />
                    </span>
                    <div>
                      <strong style={{ display: 'block', fontSize: '0.93rem' }}>Dueño/a</strong>
                      <span className="mas-pequeno texto-2">
                        Todo: caja, pedidos, encargos, clientes fijos, clientes y QR, promociones, costos y precios,
                        reporte de margen, utilidad atribuible, meta semanal, mi cobro, equipo, auditoría y ajustes.
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-10" style={{ alignItems: 'flex-start' }}>
                    <span className="icono-circulo" style={{ flex: 'none' }}>
                      <UserRound size={18} aria-hidden />
                    </span>
                    <div>
                      <strong style={{ display: 'block', fontSize: '0.93rem' }}>Ayudante</strong>
                      <span className="mas-pequeno texto-2">
                        Lo del día a día: registrar ventas, gastos y fiados, manejar pedidos, encargos, entregas de
                        clientes fijos y ver clientes y QR. Ve los productos con su precio, pero no sus costos ni recetas.
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <Truco>
                <strong>Cada panadería es independiente.</strong> Los usuarios que creas aquí solo ven la información de
                tu panadería. La aplicación nunca mezcla datos entre negocios.
              </Truco>
            </div>
          </section>
        </>
      )}

      {nuevoAbierto && (
        <HojaNuevoAyudante
          onCerrar={() => setNuevoAbierto(false)}
          onCreado={(c) => {
            setNuevoAbierto(false);
            setCredenciales(c);
          }}
        />
      )}
      {credenciales && <HojaCredenciales datos={credenciales} onCerrar={() => setCredenciales(null)} />}
    </div>
  );
}

function FilaUsuario({
  usuario: u,
  onCredenciales,
}: {
  usuario: UsuarioEquipo;
  onCredenciales: (c: Credenciales) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState(false);
  const esDueno = u.rol === 'dueno';
  const inactivo = !u.activo;

  const alternar = async () => {
    const activar = !u.activo;
    if (!activar) {
      const ok = await confirmar({
        titulo: `¿Desactivar a ${u.nombre}?`,
        texto:
          'No podrá iniciar sesión hasta que lo reactives. Las ventas, gastos y pedidos que ya registró se conservan.',
        textoConfirmar: 'Sí, desactivar',
        textoCancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(true);
    try {
      await api.patch(`/app/equipo/${u.id}`, { activo: activar });
      toast.exito(activar ? `${u.nombre} fue reactivado y ya puede entrar.` : `${u.nombre} fue desactivado.`);
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(mensajeError(err));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="lista-item" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 10, opacity: inactivo ? 0.72 : 1 }}>
      <span className={cx('avatar', esDueno && 'avatar-dueno')} style={{ flex: 'none' }}>
        {iniciales(u.nombre)}
      </span>
      <div className="crecer" style={{ minWidth: 170 }}>
        <div className="flex gap-8 envolver" style={{ alignItems: 'center' }}>
          <span className="lista-titulo">{u.nombre}</span>
          <Badge tipo={esDueno ? 'marca' : 'neutro'}>{esDueno ? 'Dueño/a' : 'Ayudante'}</Badge>
          <Badge tipo={u.activo ? 'ok' : 'alerta'}>{u.activo ? 'Activo' : 'Desactivado'}</Badge>
        </div>
        <div className="lista-sub">{u.email}</div>
        <div className="mas-pequeno texto-3">
          {u.creado_en ? `En el equipo desde el ${fechaCorta(u.creado_en.slice(0, 10), true)}` : 'Usuario de la panadería'}
        </div>
      </div>
      <div className="flex gap-8 envolver" style={{ justifyContent: 'flex-end' }}>
        {!esDueno && (
          <Boton
            variante={u.activo ? 'peligro-suave' : 'secundario'}
            tamano="sm"
            icono={u.activo ? UserRoundX : UserRoundCheck}
            cargando={ocupado}
            onClick={alternar}
          >
            {u.activo ? 'Desactivar' : 'Reactivar'}
          </Boton>
        )}
        {esDueno && (
          <span className="mas-pequeno texto-3">El dueño no se puede desactivar desde aquí.</span>
        )}
      </div>
    </div>
  );
}

/* ===================== Hoja: nuevo ayudante ===================== */
function HojaNuevoAyudante({
  onCerrar,
  onCreado,
}: {
  onCerrar: () => void;
  onCreado: (c: Credenciales) => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const { modo } = useAuth();
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nombre.trim().length < 2) {
      setError('Escribe el nombre del ayudante.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Escribe un correo electrónico válido.');
      return;
    }
    if (password.trim() !== '' && password.length < 8) {
      setError('La contraseña temporal debe tener al menos 8 caracteres (o déjala vacía para generarla automáticamente).');
      return;
    }
    setEnviando(true);
    try {
      const r = await api.post<{ usuario: UsuarioEquipo; password_temporal: string }>('/app/equipo', {
        nombre: nombre.trim(),
        email: email.trim().toLowerCase(),
        ...(password.trim() !== '' ? { password_temporal: password } : {}),
      });
      toast.exito(`Ayudante ${r.usuario.nombre} creado.`);
      await qc.invalidateQueries();
      onCreado({
        nombre: r.usuario.nombre,
        email: r.usuario.email,
        password: r.password_temporal,
        esNuevo: true,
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
      titulo="Nuevo ayudante"
      subtitulo="Crea el usuario de una persona que te ayuda en el mostrador o en la cocina."
      pie={
        <>
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" type="submit" form="form-ayudante" cargando={enviando} icono={Plus}>
            Crear ayudante
          </Boton>
        </>
      }
    >
      <form id="form-ayudante" className="columna gap-16" onSubmit={guardar} noValidate>
        {error && <Alerta tipo="error">{error}</Alerta>}

        <Campo etiqueta="Nombre completo" requerido htmlFor="ay-nombre">
          <input
            id="ay-nombre"
            className="control"
            maxLength={80}
            placeholder="Ej.: Laura Gómez"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoFocus
          />
        </Campo>

        <Campo etiqueta="Correo electrónico" requerido htmlFor="ay-email" ayuda="Con este correo entrará a la aplicación.">
          <input
            id="ay-email"
            className="control"
            type="email"
            inputMode="email"
            autoComplete="off"
            maxLength={120}
            placeholder="Ej.: laura@laespiga.co"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Campo>

        <Campo
          etiqueta="Contraseña temporal"
          htmlFor="ay-password"
          ayuda="Opcional. Si la dejas vacía, la generamos por ti. Mínimo 8 caracteres."
        >
          <div className="flex gap-8" style={{ alignItems: 'stretch' }}>
            <input
              id="ay-password"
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
          {modo === 'cognito'
            ? 'Al primer ingreso, el ayudante deberá cambiar su contraseña temporal. Verás la contraseña una sola vez al crearlo, así que cópiala y compártela.'
            : 'Verás la contraseña una sola vez al crear el ayudante, así que cópiala y compártela. Podrás desactivarlo cuando quieras.'}
        </Alerta>
      </form>
    </Hoja>
  );
}

/* ===================== Hoja: credenciales del ayudante ===================== */
function HojaCredenciales({ datos, onCerrar }: { datos: Credenciales; onCerrar: () => void }) {
  const toast = useToast();
  const { modo } = useAuth();

  const copiar = async () => {
    const texto = `Correo: ${datos.email}\nContraseña: ${datos.password}`;
    const ok = await copiarTexto(texto);
    if (ok) toast.exito('Credenciales copiadas.');
    else toast.error('No pudimos copiar. Selecciona y copia los datos manualmente.');
  };

  return (
    <Hoja
      abierto
      onCerrar={onCerrar}
      titulo="Ayudante creado"
      subtitulo={`Comparte estas credenciales con ${datos.nombre}.`}
      ancho="estrecha"
      pie={
        <>
          <Boton variante="secundario" icono={ClipboardCopy} onClick={copiar}>
            Copiar credenciales
          </Boton>
          <Boton variante="primario" icono={Check} onClick={onCerrar}>
            Listo
          </Boton>
        </>
      }
    >
      <Alerta tipo="exito">
        <strong>{datos.nombre}</strong> ya puede entrar a tu panadería como ayudante.
      </Alerta>

      <div className="columna gap-12">
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px' }}>
          <div className="etiqueta-seccion" style={{ marginBottom: 4 }}>
            Correo electrónico
          </div>
          <code style={{ fontSize: '0.95rem', wordBreak: 'break-all' }}>{datos.email}</code>
        </div>
        <div style={{ background: 'var(--superficie-2)', border: '1px solid var(--borde)', borderRadius: 12, padding: '11px 13px' }}>
          <div className="etiqueta-seccion" style={{ marginBottom: 4 }}>
            <KeyRound size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Contraseña temporal
          </div>
          <code style={{ fontSize: '1.1rem', fontWeight: 700, letterSpacing: '0.03em', wordBreak: 'break-all' }}>
            {datos.password}
          </code>
        </div>
      </div>

      <Alerta tipo="aviso">
        Esta contraseña no se volverá a mostrar. Cópiala ahora y mándasela al ayudante por un medio seguro.{' '}
        {modo === 'cognito'
          ? 'La primera vez que entre, la aplicación le pedirá cambiarla.'
          : 'Si la olvida, puedes crearle un usuario nuevo o pedirle a YMRO-FLOUR que la restablezca.'}
      </Alerta>
    </Hoja>
  );
}
