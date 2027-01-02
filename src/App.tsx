import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { useAuth, type Rol } from './lib/auth';
import { Boton, PantallaCargando } from './componentes/ui';
import { LayoutApp } from './componentes/LayoutApp';
import { LayoutAdmin } from './componentes/LayoutAdmin';

// Las páginas se cargan bajo demanda para que el primer ingreso (sobre todo en
// datos móviles) no descargue pantallas que la persona todavía no va a usar.
const PaginaLogin = lazy(() => import('./paginas/Login').then((m) => ({ default: m.PaginaLogin })));
const PaginaPublica = lazy(() => import('./paginas/Publica').then((m) => ({ default: m.PaginaPublica })));
const PaginaPedidosPublica = lazy(() =>
  import('./paginas/PublicaPedidos').then((m) => ({ default: m.PaginaPedidosPublica })),
);
const PaginaBaja = lazy(() => import('./paginas/Baja').then((m) => ({ default: m.PaginaBaja })));
const PaginaInicio = lazy(() => import('./paginas/app/Inicio').then((m) => ({ default: m.PaginaInicio })));
const PaginaCaja = lazy(() => import('./paginas/app/Caja').then((m) => ({ default: m.PaginaCaja })));
const PaginaPedidos = lazy(() => import('./paginas/app/Pedidos').then((m) => ({ default: m.PaginaPedidos })));
const PaginaEncargos = lazy(() => import('./paginas/app/Encargos').then((m) => ({ default: m.PaginaEncargos })));
const PaginaB2B = lazy(() => import('./paginas/app/B2B').then((m) => ({ default: m.PaginaB2B })));
const PaginaClientes = lazy(() => import('./paginas/app/Clientes').then((m) => ({ default: m.PaginaClientes })));
const PaginaPromociones = lazy(() => import('./paginas/app/Promociones').then((m) => ({ default: m.PaginaPromociones })));
const PaginaPromocionDetalle = lazy(() =>
  import('./paginas/app/PromocionDetalle').then((m) => ({ default: m.PaginaPromocionDetalle })),
);
const PaginaCostos = lazy(() => import('./paginas/app/Costos').then((m) => ({ default: m.PaginaCostos })));
const PaginaProductoEditar = lazy(() =>
  import('./paginas/app/ProductoEditar').then((m) => ({ default: m.PaginaProductoEditar })),
);
const PaginaMargen = lazy(() => import('./paginas/app/Margen').then((m) => ({ default: m.PaginaMargen })));
const PaginaEstadisticas = lazy(() => import('./paginas/app/Estadisticas').then((m) => ({ default: m.PaginaEstadisticas })));
const PaginaUtilidad = lazy(() => import('./paginas/app/Utilidad').then((m) => ({ default: m.PaginaUtilidad })));
const PaginaMeta = lazy(() => import('./paginas/app/Meta').then((m) => ({ default: m.PaginaMeta })));
const PaginaMiCobro = lazy(() => import('./paginas/app/MiCobro').then((m) => ({ default: m.PaginaMiCobro })));
const PaginaEquipo = lazy(() => import('./paginas/app/Equipo').then((m) => ({ default: m.PaginaEquipo })));
const PaginaAuditoria = lazy(() => import('./paginas/app/Auditoria').then((m) => ({ default: m.PaginaAuditoria })));
const PaginaAjustes = lazy(() => import('./paginas/app/Ajustes').then((m) => ({ default: m.PaginaAjustes })));
const PaginaAdminCuentas = lazy(() =>
  import('./paginas/admin/AdminCuentas').then((m) => ({ default: m.PaginaAdminCuentas })),
);
const PaginaAdminCobro = lazy(() =>
  import('./paginas/admin/AdminCobro').then((m) => ({ default: m.PaginaAdminCobro })),
);

/** Exige sesión activa y, si se indica, uno de los roles permitidos. */
function Requiere({ roles, soloDueno, children }: { roles: Rol[]; soloDueno?: boolean; children: ReactNode }) {
  const { usuario, cargando } = useAuth();
  const location = useLocation();
  if (cargando) return <PantallaCargando texto="Revisando tu sesión…" />;
  if (!usuario) return <Navigate to="/login" replace state={{ desde: location.pathname + location.search }} />;
  if (!roles.includes(usuario.rol)) {
    const destino = usuario.rol === 'superadmin' ? '/admin' : '/app';
    return <Navigate to={destino} replace />;
  }
  if (soloDueno && usuario.rol !== 'dueno') return <Navigate to="/app" replace />;
  return <>{children}</>;
}

/** La raíz lleva a cada persona a su tablero. */
function InicioRedireccion() {
  const { usuario, cargando } = useAuth();
  if (cargando) return <PantallaCargando texto="Revisando tu sesión…" />;
  if (!usuario) return <Navigate to="/login" replace />;
  return <Navigate to={usuario.rol === 'superadmin' ? '/admin' : '/app'} replace />;
}

function NoEncontrada() {
  const navigate = useNavigate();
  return (
    <div className="pantalla-carga">
      <div className="vacio" style={{ maxWidth: 420 }}>
        <div className="vacio-icono">
          <Compass size={26} aria-hidden />
        </div>
        <h2>No encontramos esta página</h2>
        <p>Puede que el enlace haya cambiado o que la página ya no exista.</p>
        <Boton variante="primario" icono={Home} onClick={() => navigate('/')}>
          Ir al inicio
        </Boton>
      </div>
    </div>
  );
}

export function App() {
  return (
    <Suspense fallback={<PantallaCargando texto="Cargando…" />}>
      <Routes>
        {/* Públicas */}
        <Route path="/" element={<InicioRedireccion />} />
        <Route path="/login" element={<PaginaLogin />} />
        <Route path="/r/:cuentaId" element={<PaginaPublica />} />
        <Route path="/p/:cuentaId" element={<PaginaPedidosPublica />} />
        <Route path="/baja/:token" element={<PaginaBaja />} />

        {/* Panadería */}
        <Route
          path="/app"
          element={
            <Requiere roles={['dueno', 'ayudante']}>
              <LayoutApp />
            </Requiere>
          }
        >
          <Route index element={<PaginaInicio />} />
          <Route path="caja" element={<PaginaCaja />} />
          <Route path="pedidos" element={<PaginaPedidos />} />
          <Route path="encargos" element={<PaginaEncargos />} />
          <Route path="b2b" element={<PaginaB2B />} />
          <Route path="clientes" element={<PaginaClientes />} />

          <Route path="promociones" element={<Requiere roles={['dueno', 'ayudante']}><PaginaPromociones /></Requiere>} />
          <Route path="promociones/:id" element={<Requiere roles={['dueno', 'ayudante']}><PaginaPromocionDetalle /></Requiere>} />

          <Route path="costos" element={<Requiere roles={['dueno']} soloDueno><PaginaCostos /></Requiere>} />
          <Route path="costos/producto/nuevo" element={<Requiere roles={['dueno']} soloDueno><PaginaProductoEditar /></Requiere>} />
          <Route path="costos/producto/:id" element={<Requiere roles={['dueno']} soloDueno><PaginaProductoEditar /></Requiere>} />

          <Route path="margen" element={<Requiere roles={['dueno']} soloDueno><PaginaMargen /></Requiere>} />
          <Route path="estadisticas" element={<Requiere roles={['dueno']} soloDueno><PaginaEstadisticas /></Requiere>} />
          <Route path="utilidad" element={<Requiere roles={['dueno']} soloDueno><PaginaUtilidad /></Requiere>} />
          <Route path="meta" element={<Requiere roles={['dueno']} soloDueno><PaginaMeta /></Requiere>} />
          <Route path="cobro" element={<Requiere roles={['dueno']} soloDueno><PaginaMiCobro /></Requiere>} />
          <Route path="equipo" element={<Requiere roles={['dueno']} soloDueno><PaginaEquipo /></Requiere>} />
          <Route path="auditoria" element={<Requiere roles={['dueno']} soloDueno><PaginaAuditoria /></Requiere>} />
          <Route path="ajustes" element={<Requiere roles={['dueno']} soloDueno><PaginaAjustes /></Requiere>} />
        </Route>

        {/* Superadmin */}
        <Route
          path="/admin"
          element={
            <Requiere roles={['superadmin']}>
              <LayoutAdmin />
            </Requiere>
          }
        >
          <Route index element={<PaginaAdminCuentas />} />
          <Route path="cobro" element={<PaginaAdminCobro />} />
        </Route>

        <Route path="*" element={<NoEncontrada />} />
      </Routes>
    </Suspense>
  );
}
