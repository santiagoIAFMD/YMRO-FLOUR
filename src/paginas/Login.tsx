import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth, type Usuario } from '../lib/auth';
import { ApiError, mensajeError } from '../lib/api';
import { useTitulo } from '../lib/hooks';
import { Alerta, Boton, Campo, PantallaCargando } from '../componentes/ui';
import { LogoSimbolo } from '../componentes/Logo';
import { ControlesAccesibilidad } from '../componentes/Accesibilidad';

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function destinoPara(usuario: Usuario, desde: unknown): string {
  const base = usuario.rol === 'superadmin' ? '/admin' : '/app';
  if (typeof desde === 'string' && (desde === base || desde.startsWith(`${base}/`))) return desde;
  return base;
}

function mensajeDeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.codigo === 'SIN_CONEXION' || err.status === 0) {
      return 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.';
    }
    if (err.status === 401 || err.codigo === 'CREDENCIALES_INVALIDAS') {
      return 'El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo.';
    }
  }
  return mensajeError(err);
}

export function PaginaLogin() {
  useTitulo('Ingresar');
  const { usuario, cargando, iniciarSesion } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const desde = (location.state as { desde?: string } | null)?.desde;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null);
  const [errorPassword, setErrorPassword] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const refCorreo = useRef<HTMLInputElement>(null);
  const refPassword = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!cargando && usuario) {
      navigate(destinoPara(usuario, desde), { replace: true });
    }
  }, [usuario, cargando, desde, navigate]);

  if (cargando) return <PantallaCargando texto="Revisando tu sesión…" />;
  if (usuario) return <Navigate to={destinoPara(usuario, desde)} replace />;

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErrorGeneral(null);
    setErrorCorreo(null);
    setErrorPassword(null);

    const correo = email.trim();
    let correoInvalido = false;
    let passwordInvalida = false;

    if (!correo) {
      setErrorCorreo('Escribe tu correo para continuar.');
      correoInvalido = true;
    } else if (!CORREO_VALIDO.test(correo)) {
      setErrorCorreo('Escribe un correo válido, por ejemplo nombre@correo.com.');
      correoInvalido = true;
    }
    if (!password) {
      setErrorPassword('Escribe tu contraseña para continuar.');
      passwordInvalida = true;
    }

    if (correoInvalido || passwordInvalida) {
      if (correoInvalido) refCorreo.current?.focus();
      else refPassword.current?.focus();
      return;
    }

    setEnviando(true);
    try {
      await iniciarSesion(correo, password);
    } catch (err) {
      setErrorGeneral(mensajeDeError(err));
      refCorreo.current?.focus();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="login-envoltura">
      <div className="login-superior">
        <ControlesAccesibilidad />
      </div>

      <section className="login-caja" aria-labelledby="login-titulo">
        <div className="login-panel" aria-hidden="true">
          <div className="login-panel-agua">
            <LogoSimbolo size={390} />
          </div>
          <div className="login-marca">
            <span className="login-sello">
              <LogoSimbolo size={86} />
            </span>
            <span className="login-marca-nombre">YMRO-FLOUR</span>
          </div>
        </div>

        <div className="login-formulario">
          <div className="columna gap-6">
            <h1 id="login-titulo">Entra a tu panadería</h1>
            <p className="login-sub">Escribe tu correo y tu contraseña.</p>
          </div>

          <form className="columna gap-16" onSubmit={entrar} noValidate aria-busy={enviando}>
            {errorGeneral && <Alerta tipo="error">{errorGeneral}</Alerta>}

            <Campo etiqueta="Correo electrónico" requerido htmlFor="email" error={errorCorreo}>
              <input
                ref={refCorreo}
                id="email"
                name="email"
                className="control"
                type="email"
                inputMode="email"
                autoComplete="username"
                placeholder="tucorreo@ejemplo.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorCorreo) setErrorCorreo(null);
                  if (errorGeneral) setErrorGeneral(null);
                }}
                autoFocus
              />
            </Campo>

            <Campo etiqueta="Contraseña" requerido htmlFor="password" error={errorPassword}>
              <div className="input-password">
                <input
                  ref={refPassword}
                  id="password"
                  name="password"
                  className="control"
                  type={verPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorPassword) setErrorPassword(null);
                    if (errorGeneral) setErrorGeneral(null);
                  }}
                  aria-invalid={errorPassword ? true : undefined}
                  aria-describedby={errorPassword ? 'password-error' : undefined}
                />
                <button
                  type="button"
                  onClick={() => setVerPassword((v) => !v)}
                  aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={verPassword}
                >
                  {verPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </Campo>

            <Boton type="submit" variante="primario" tamano="lg" bloque cargando={enviando} iconoDerecha={ArrowRight}>
              {enviando ? 'Entrando…' : 'Entrar'}
            </Boton>
          </form>
        </div>
      </section>
    </main>
  );
}
