import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Megaphone, ShieldCheck, ShoppingBag, Wallet, Wheat } from 'lucide-react';
import { useAuth, type Usuario } from '../lib/auth';
import { mensajeError } from '../lib/api';
import { useTitulo } from '../lib/hooks';
import { Alerta, Boton, Campo, PantallaCargando } from '../componentes/ui';

interface Demo {
  quien: string;
  rol: string;
  email: string;
  password: string;
}

const DEMOS: Demo[] = [
  { quien: 'Panadería La Espiga', rol: 'Dueña · María', email: 'maria@laespiga.co', password: 'Panaderia2026!' },
  { quien: 'Panadería La Espiga', rol: 'Ayudante · Juan', email: 'ayudante@laespiga.co', password: 'Ayudante2026!' },
  { quien: 'Panadería El Trigal', rol: 'Dueño · Carlos', email: 'carlos@eltrigal.co', password: 'Panaderia2026!' },
  { quien: 'YMRO-FLOUR', rol: 'Superadmin', email: 'admin@ymroflour.co', password: 'Admin2026!' },
];

function destinoPara(usuario: Usuario, desde: unknown): string {
  const base = usuario.rol === 'superadmin' ? '/admin' : '/app';
  if (typeof desde === 'string' && (desde === base || desde.startsWith(`${base}/`))) return desde;
  return base;
}

export function PaginaLogin() {
  useTitulo('Ingresar');
  const { usuario, cargando, iniciarSesion, confirmarNuevaPassword, modo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const desde = (location.state as { desde?: string } | null)?.desde;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const [nuevaPassword, setNuevaPassword] = useState(false);
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [errorNueva, setErrorNueva] = useState<string | null>(null);

  useEffect(() => {
    if (!cargando && usuario) {
      navigate(destinoPara(usuario, desde), { replace: true });
    }
  }, [usuario, cargando, desde, navigate]);

  if (cargando) return <PantallaCargando texto="Revisando tu sesión…" />;
  if (usuario) return <Navigate to={destinoPara(usuario, desde)} replace />;

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Escribe tu correo y tu contraseña.');
      return;
    }
    setEnviando(true);
    try {
      const r = await iniciarSesion(email, password);
      if (r.requiereNuevaPassword) {
        setNuevaPassword(true);
        setPassword('');
      }
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const guardarNueva = async (e: FormEvent) => {
    e.preventDefault();
    setErrorNueva(null);
    if (pass1.length < 8) {
      setErrorNueva('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (!/[A-ZÁÉÍÓÚÑ]/.test(pass1) || !/[a-záéíóúñ]/.test(pass1) || !/\d/.test(pass1)) {
      setErrorNueva('Usa al menos una mayúscula, una minúscula y un número.');
      return;
    }
    if (pass1 !== pass2) {
      setErrorNueva('Las dos contraseñas no coinciden.');
      return;
    }
    setEnviando(true);
    try {
      await confirmarNuevaPassword(pass1);
    } catch (err) {
      setErrorNueva(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="login-envoltura">
      <section className="login-lado">
        <div className="login-marca">
          <span className="marca-icono">
            <Wheat size={24} aria-hidden />
          </span>
          <span className="marca-texto">
            <span className="marca-nombre" style={{ fontSize: '1.28rem' }}>
              YMRO-FLOUR
            </span>
            <span className="marca-sub">Tu panadería al día</span>
          </span>
        </div>

        <div className="login-hero">
          <h1>Tu panadería al día, sin cuadernos ni enredos.</h1>
          <p>
            Ventas, gastos, pedidos, encargos, clientes del barrio y promociones de sobrantes en un solo lugar. Simple,
            claro y pensado para el mostrador.
          </p>
          <div className="login-beneficios">
            <div className="login-beneficio">
              <span className="ico">
                <Wallet size={18} aria-hidden />
              </span>
              <span>Mira cuánto tienes disponible esta semana, al instante.</span>
            </div>
            <div className="login-beneficio">
              <span className="ico">
                <ShoppingBag size={18} aria-hidden />
              </span>
              <span>Recibe pedidos para recoger, encargos y entregas fijas sin perder ninguno.</span>
            </div>
            <div className="login-beneficio">
              <span className="ico">
                <Megaphone size={18} aria-hidden />
              </span>
              <span>Vende lo que sobra con promociones por WhatsApp y cuidando el consentimiento.</span>
            </div>
          </div>
        </div>

        <p className="login-lado-pie">Hecho con cariño para las panaderías de barrio de Colombia.</p>
      </section>

      <section className="login-form-lado">
        <div className="login-caja">
          {nuevaPassword ? (
            <>
              <div>
                <span className="badge badge-marca mb-0">
                  <ShieldCheck size={14} aria-hidden /> Primer ingreso
                </span>
                <h2 className="mt-8">Crea tu contraseña</h2>
                <p className="texto-2 mt-8" style={{ fontSize: '0.94rem' }}>
                  Tu usuario tiene una contraseña temporal. Elige una nueva para entrar a <strong>YMRO-FLOUR</strong>.
                </p>
              </div>
              <form className="columna gap-16" onSubmit={guardarNueva} noValidate>
                {errorNueva && <Alerta tipo="error">{errorNueva}</Alerta>}
                <Campo etiqueta="Nueva contraseña" requerido htmlFor="pass1" ayuda="Mínimo 8 caracteres, con mayúscula, minúscula y número.">
                  <input
                    id="pass1"
                    className="control"
                    type="password"
                    autoComplete="new-password"
                    value={pass1}
                    onChange={(e) => setPass1(e.target.value)}
                    autoFocus
                  />
                </Campo>
                <Campo etiqueta="Repite la contraseña" requerido htmlFor="pass2">
                  <input
                    id="pass2"
                    className="control"
                    type="password"
                    autoComplete="new-password"
                    value={pass2}
                    onChange={(e) => setPass2(e.target.value)}
                  />
                </Campo>
                <Boton type="submit" variante="primario" tamano="lg" bloque cargando={enviando} iconoDerecha={ArrowRight}>
                  Guardar y entrar
                </Boton>
              </form>
            </>
          ) : (
            <>
              <div>
                <span className="etiqueta-seccion">Bienvenido</span>
                <h2 className="mt-4">Entra a tu panadería</h2>
                <p className="texto-2 mt-8" style={{ fontSize: '0.94rem' }}>
                  Escribe tu correo y tu contraseña para ver la caja, los pedidos y todo lo de tu negocio.
                </p>
              </div>

              <form className="columna gap-16" onSubmit={entrar} noValidate>
                {error && <Alerta tipo="error">{error}</Alerta>}
                <Campo etiqueta="Correo electrónico" requerido htmlFor="email">
                  <input
                    id="email"
                    className="control"
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    placeholder="tucorreo@ejemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoFocus
                  />
                </Campo>
                <Campo etiqueta="Contraseña" requerido htmlFor="password">
                  <div className="input-password">
                    <input
                      id="password"
                      className="control"
                      type={verPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Tu contraseña"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setVerPassword((v) => !v)}
                      aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {verPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </Campo>
                <Boton type="submit" variante="primario" tamano="lg" bloque cargando={enviando} iconoDerecha={ArrowRight}>
                  Entrar
                </Boton>
              </form>

              {modo === 'local' ? (
                <div className="login-demo">
                  <div className="login-demo-titulo">Accesos de demostración · toca uno para completar</div>
                  <div className="login-demo-grid">
                    {DEMOS.map((d) => (
                      <button
                        key={d.email}
                        type="button"
                        className="login-demo-btn"
                        onClick={() => {
                          setEmail(d.email);
                          setPassword(d.password);
                          setError(null);
                        }}
                      >
                        <strong>{d.rol}</strong>
                        <span>{d.quien}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <Alerta tipo="info">
                  Ingresa con el correo y la contraseña que te entregó el administrador de tu panadería. Si es tu primer
                  ingreso, te pediremos crear una contraseña nueva.
                </Alerta>
              )}

              <p className="mas-pequeno texto-3 centro">
                ¿Tu panadería es nueva? Pídele al administrador de YMRO-FLOUR que te cree la cuenta.
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
