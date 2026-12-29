import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';

export type Rol = 'superadmin' | 'dueno' | 'ayudante';

export interface Usuario {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
  cuenta: { id: string; nombre: string | null } | null;
}

interface ContextoAuth {
  usuario: Usuario | null;
  cargando: boolean;
  iniciarSesion: (email: string, password: string) => Promise<void>;
  cerrarSesion: () => Promise<void>;
  recargarSesion: () => Promise<void>;
}

const ContextoAuth = createContext<ContextoAuth | null>(null);

export function ProveedorAuth({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  const limpiar = useCallback(() => {
    setUsuario(null);
    queryClient.clear();
  }, [queryClient]);

  // Sesión inicial: cookie httpOnly emitida por /api/auth/login.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await api.get<{ usuario: Usuario }>('/auth/me');
        if (vivo) setUsuario(r.usuario);
      } catch {
        if (vivo) setUsuario(null);
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  // Cualquier respuesta 401 de la API cierra la sesión en el cliente.
  useEffect(() => {
    const alExpirar = () => limpiar();
    window.addEventListener('ymro:sin-sesion', alExpirar);
    return () => window.removeEventListener('ymro:sin-sesion', alExpirar);
  }, [limpiar]);

  const iniciarSesion = useCallback(
    async (email: string, password: string) => {
      const r = await api.post<{ usuario: Usuario }>('/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      });
      queryClient.clear();
      setUsuario(r.usuario);
    },
    [queryClient],
  );

  const cerrarSesion = useCallback(async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      /* la sesión local se limpia igual */
    }
    limpiar();
  }, [limpiar]);

  const recargarSesion = useCallback(async () => {
    try {
      const r = await api.get<{ usuario: Usuario }>('/auth/me');
      setUsuario(r.usuario);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) limpiar();
    }
  }, [limpiar]);

  const valor = useMemo<ContextoAuth>(
    () => ({
      usuario,
      cargando,
      iniciarSesion,
      cerrarSesion,
      recargarSesion,
    }),
    [usuario, cargando, iniciarSesion, cerrarSesion, recargarSesion],
  );

  return <ContextoAuth.Provider value={valor}>{children}</ContextoAuth.Provider>;
}

export function useAuth(): ContextoAuth {
  const ctx = useContext(ContextoAuth);
  if (!ctx) throw new Error('useAuth debe usarse dentro de ProveedorAuth');
  return ctx;
}
