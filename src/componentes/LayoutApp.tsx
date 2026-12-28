import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Cake,
  Calculator,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MoreHorizontal,
  PieChart,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  Target,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { iniciales } from '../lib/formato';
import { Hoja, PantallaCargando, cx } from './ui';

interface ItemNav {
  a: string;
  etiqueta: string;
  icono: LucideIcon;
  soloDueno?: boolean;
  fin?: boolean;
  grupo: string;
  descripcion: string;
}

const NAVEGACION: ItemNav[] = [
  { a: '/app', etiqueta: 'Inicio', icono: LayoutDashboard, fin: true, grupo: 'Día a día', descripcion: 'Resumen de tu panadería' },
  { a: '/app/caja', etiqueta: 'Caja', icono: Wallet, grupo: 'Día a día', descripcion: 'Ventas, gastos y fiados de la semana' },
  { a: '/app/pedidos', etiqueta: 'Pedidos', icono: ShoppingBag, grupo: 'Día a día', descripcion: 'Pedidos para recoger' },
  { a: '/app/encargos', etiqueta: 'Encargos', icono: Cake, grupo: 'Día a día', descripcion: 'Tortas, roscones y pedidos especiales' },
  { a: '/app/b2b', etiqueta: 'Clientes fijos', icono: Store, grupo: 'Día a día', descripcion: 'Entregas recurrentes (B2B)' },
  { a: '/app/clientes', etiqueta: 'Clientes y QR', icono: Users, grupo: 'Día a día', descripcion: 'Clientes del barrio, QR y enlace público' },
  { a: '/app/promociones', etiqueta: 'Promociones', icono: Megaphone, soloDueno: true, grupo: 'Crecimiento', descripcion: 'Campañas de sobrantes por WhatsApp' },
  { a: '/app/costos', etiqueta: 'Costos y precios', icono: Calculator, soloDueno: true, grupo: 'Números', descripcion: 'Productos, recetas e insumos' },
  { a: '/app/margen', etiqueta: 'Reporte de margen', icono: TrendingUp, soloDueno: true, grupo: 'Números', descripcion: 'Qué productos dejan más y cuáles vigilar' },
  { a: '/app/utilidad', etiqueta: 'Utilidad atribuible', icono: PieChart, soloDueno: true, grupo: 'Números', descripcion: 'Lo que genera tu panadería cada mes' },
  { a: '/app/meta', etiqueta: 'Meta semanal', icono: Target, soloDueno: true, grupo: 'Números', descripcion: 'Tu meta de ventas o de utilidad de caja' },
  { a: '/app/cobro', etiqueta: 'Mi cobro', icono: Receipt, soloDueno: true, grupo: 'Panadería', descripcion: 'Tu factura mensual de YMRO-FLOUR' },
  { a: '/app/equipo', etiqueta: 'Equipo', icono: UserCog, soloDueno: true, grupo: 'Panadería', descripcion: 'Usuarios de tu panadería' },
  { a: '/app/auditoria', etiqueta: 'Turnos y auditoría', icono: History, soloDueno: true, grupo: 'Panadería', descripcion: 'Quién hizo qué y cuándo' },
  { a: '/app/ajustes', etiqueta: 'Ajustes', icono: Settings, soloDueno: true, grupo: 'Panadería', descripcion: 'Margen mínimo y límite de campañas' },
];

const GRUPOS = ['Día a día', 'Crecimiento', 'Números', 'Panadería'];

const ITEMS_MOVIL = ['/app', '/app/caja', '/app/pedidos', '/app/clientes'];

function esActivo(item: ItemNav, pathname: string): boolean {
  if (item.fin) return pathname === item.a;
  return pathname === item.a || pathname.startsWith(`${item.a}/`);
}

function Marca({ chica }: { chica?: boolean }) {
  return (
    <Link to="/app" className={chica ? 'flex gap-8' : 'sidebar-marca'} style={chica ? { color: 'var(--tinta)', textDecoration: 'none' } : undefined}>
      <span className="marca-icono" style={chica ? { width: 34, height: 34, borderRadius: 10 } : undefined}>
        <Wheat size={chica ? 19 : 22} aria-hidden />
      </span>
      <span className="marca-texto">
        <span className="marca-nombre" style={chica ? { color: 'var(--tinta)', fontSize: '1.02rem' } : undefined}>
          YMRO-FLOUR
        </span>
        {!chica && <span className="marca-sub">Tu panadería al día</span>}
      </span>
    </Link>
  );
}

export function LayoutApp() {
  const { usuario, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [masAbierto, setMasAbierto] = useState(false);

  useEffect(() => {
    setMasAbierto(false);
  }, [pathname]);

  if (!usuario) return null;
  const esDueno = usuario.rol === 'dueno';
  const items = NAVEGACION.filter((i) => esDueno || !i.soloDueno);
  const nombreCuenta = usuario.cuenta?.nombre ?? 'Mi panadería';
  const rolTexto = esDueno ? 'Dueño/a' : 'Ayudante';

  const salir = async () => {
    await cerrarSesion();
    navigate('/login', { replace: true });
  };

  const enMovilPrincipal = ITEMS_MOVIL.some((base) => (base === '/app' ? pathname === '/app' : pathname === base || pathname.startsWith(`${base}/`)));
  const itemsMas = items.filter((i) => !ITEMS_MOVIL.includes(i.a));

  return (
    <div className="app-envoltura">
      <aside className="sidebar" aria-label="Menú principal">
        <Marca />
        <div className="sidebar-panaderia">
          <span className="avatar">{iniciales(nombreCuenta)}</span>
          <div style={{ minWidth: 0 }}>
            <div className="sidebar-panaderia-nombre truncar">{nombreCuenta}</div>
            <div className="sidebar-panaderia-rol">{rolTexto}</div>
          </div>
        </div>
        <nav className="sidebar-nav">
          {GRUPOS.map((grupo) => {
            const delGrupo = items.filter((i) => i.grupo === grupo);
            if (delGrupo.length === 0) return null;
            return (
              <div key={grupo}>
                <div className="sidebar-grupo">{grupo}</div>
                {delGrupo.map((item) => {
                  const Icono = item.icono;
                  return (
                    <NavLink
                      key={item.a}
                      to={item.a}
                      end={item.fin}
                      className={({ isActive }) => cx('sidebar-enlace', isActive && 'activo')}
                    >
                      <Icono size={18} aria-hidden />
                      <span>{item.etiqueta}</span>
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-pie">
          <span className="avatar">{iniciales(usuario.nombre)}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="sidebar-pie-nombre truncar">{usuario.nombre}</div>
            <div className="sidebar-pie-email truncar">{usuario.email}</div>
          </div>
          <button type="button" className="btn-salir" onClick={salir} title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <div className="contenido-app">
        <header className="barra-movil">
          <Marca chica />
          <span className="barra-movil-panaderia">
            <span className="truncar">{nombreCuenta}</span>
          </span>
        </header>

        <Suspense fallback={<PantallaCargando />}>
          <Outlet />
        </Suspense>

        <nav className="barra-inferior" aria-label="Navegación principal">
          <nav>
            <NavLink to="/app" end className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <LayoutDashboard size={21} aria-hidden />
              Inicio
            </NavLink>
            <NavLink to="/app/caja" className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <Wallet size={21} aria-hidden />
              Caja
            </NavLink>
            <NavLink to="/app/pedidos" className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <ShoppingBag size={21} aria-hidden />
              Pedidos
            </NavLink>
            <NavLink to="/app/clientes" className={({ isActive }) => cx('barra-item', isActive && 'activo')}>
              <Users size={21} aria-hidden />
              Clientes
            </NavLink>
            <button type="button" className={cx('barra-item', !enMovilPrincipal && 'activo')} onClick={() => setMasAbierto(true)}>
              <MoreHorizontal size={21} aria-hidden />
              Más
            </button>
          </nav>
        </nav>
      </div>

      <Hoja
        abierto={masAbierto}
        onCerrar={() => setMasAbierto(false)}
        titulo="Más módulos"
        subtitulo={esDueno ? 'Todo lo que necesitas para tu panadería.' : 'Lo que puedes usar como ayudante.'}
      >
        {GRUPOS.map((grupo) => {
          const delGrupo = itemsMas.filter((i) => i.grupo === grupo);
          if (delGrupo.length === 0) return null;
          return (
            <div key={grupo} className="columna gap-6">
              <div className="etiqueta-seccion">{grupo}</div>
              {delGrupo.map((item) => {
                const Icono = item.icono;
                const activo = esActivo(item, pathname);
                return (
                  <Link
                    key={item.a}
                    to={item.a}
                    className="ficha-producto"
                    style={activo ? { borderColor: 'var(--marca)', background: '#fdf3ea' } : undefined}
                    onClick={() => setMasAbierto(false)}
                  >
                    <span className="icono-circulo">
                      <Icono size={19} aria-hidden />
                    </span>
                    <span className="crecer">
                      <span className="ficha-producto-nombre" style={{ display: 'block' }}>
                        {item.etiqueta}
                      </span>
                      <span className="mas-pequeno texto-2">{item.descripcion}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          );
        })}
        <button type="button" className="btn btn-secundario btn-bloque" onClick={salir}>
          <LogOut size={17} aria-hidden /> Cerrar sesión
        </button>
      </Hoja>
    </div>
  );
}
