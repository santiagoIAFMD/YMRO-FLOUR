import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Amplify } from 'aws-amplify';
import { confirmSignIn, getCurrentUser, signIn, signOut } from 'aws-amplify/auth';
import { useQueryClient } from '@tanstack/react-query';
import salidasAmplify from '../../amplify_outputs.json';
import { AUTH_MODE, api, ApiError } from './api';

// En AWS, Amplify queda configurado con los datos reales de Cognito (amplify_outputs.json).
if (AUTH_MODE === 'cognito') {
  Amplify.configure(salidasAmplify as never);
}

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
  modo: 'local' | 'cognito';
  /** Devuelve true si Cognito exige cambiar la contraseña temporal antes de entrar. */
  iniciarSesion: (email: string, password: string) => Promise<{ requiereNuevaPassword: boolean }>;
  confirmarNuevaPassword: (password: string) => Promise<void>;
  cerrarSesion: () => Promise<void>;
  recargarSesion: () => Promise<void>;
}

const ContextoAuth = createContext<ContextoAuth | null>(null);

function mensajeCognito(error: unknown): string {
  const e = error as { name?: string; message?: string };
  const nombre = e?.name ?? '';
  const mensaje = e?.message ?? '';
  if (/NotAuthorizedException|UserNotFoundException|Incorrect username or password/i.test(`${nombre} ${mensaje}`)) {
    return 'Correo o contraseña incorrectos.';
  }
  if (/UserNotConfirmedException/i.test(nombre)) {
    return 'Tu correo aún no está confirmado. Pide al administrador que active tu usuario.';
  }
  if (/PasswordResetRequiredException/i.test(nombre)) {
    return 'Debes cambiar tu contraseña temporal antes de ingresar.';
  }
  if (/LimitExceededException|TooManyRequestsException|TooManyFailedAttempts/i.test(nombre)) {
    return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.';
  }
  if (/InvalidPasswordException/i.test(nombre)) {
    return 'La contraseña no cumple los requisitos: mínimo 8 caracteres, con mayúscula, minúscula y número.';
  }
  if (/InvalidParameterException/i.test(nombre) && /password/i.test(mensaje)) {
    return 'La contraseña no cumple los requisitos: mínimo 8 caracteres, con mayúscula, minúscula y número.';
  }
  return mensaje || 'No pudimos iniciar sesión. Inténtalo de nuevo.';
}

export function ProveedorAuth({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  const limpiar = useCallback(() => {
    setUsuario(null);
    queryClient.clear();
  }, [queryClient]);

  // Sesión inicial: cookie local o token de Cognito.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        if (AUTH_MODE === 'cognito') {
          await getCurrentUser();
        }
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

  const traerUsuario = useCallback(async () => {
    try {
      const r = await api.get<{ usuario: Usuario }>('/auth/me');
      setUsuario(r.usuario);
      queryClient.clear();
    } catch (error) {
      if (AUTH_MODE === 'cognito') {
        try {
          await signOut();
        } catch {
          /* ignora */
        }
      }
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        throw new Error(
          'Tu acceso existe en Cognito, pero no está activo en YMRO-FLOUR (o tu panadería está pausada). Comunícate con el administrador.',
        );
      }
      throw error;
    }
  }, [queryClient]);

  const iniciarSesion = useCallback(
    async (email: string, password: string) => {
      if (AUTH_MODE === 'local') {
        const r = await api.post<{ usuario: Usuario }>('/auth/login', {
          email: email.trim().toLowerCase(),
          password,
        });
        queryClient.clear();
        setUsuario(r.usuario);
        return { requiereNuevaPassword: false };
      }
      try {
        const res = await signIn({ username: email.trim().toLowerCase(), password });
        if (res.nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') {
          return { requiereNuevaPassword: true };
        }
        if (!res.isSignedIn) {
          throw new Error('No pudimos completar el ingreso. Inténtalo de nuevo.');
        }
        await traerUsuario();
        return { requiereNuevaPassword: false };
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('Tu acceso existe')) throw error;
        if (error instanceof ApiError) throw error;
        throw new Error(mensajeCognito(error));
      }
    },
    [queryClient, traerUsuario],
  );

  const confirmarNuevaPassword = useCallback(
    async (password: string) => {
      try {
        const res = await confirmSignIn({ challengeResponse: password });
        if (!res.isSignedIn) {
          throw new Error('No pudimos completar el cambio de contraseña. Inténtalo de nuevo.');
        }
        await traerUsuario();
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('Tu acceso existe')) throw error;
        if (error instanceof ApiError) throw error;
        throw new Error(mensajeCognito(error));
      }
    },
    [traerUsuario],
  );

  const cerrarSesion = useCallback(async () => {
    try {
      if (AUTH_MODE === 'local') {
        await api.post('/auth/logout', {});
      } else {
        await signOut();
      }
    } catch {
      /* la sesión local se limpia igual */
    }
    limpiar();
  }, [limpiar]);

  const recargarSesion = useCallback(async () => {
    try {
      const r = await api.get<{ usuario: Usuario }>('/auth/me');
      setUsuario(r.usuario);
    } catch {
      limpiar();
    }
  }, [limpiar]);

  const valor = useMemo<ContextoAuth>(
    () => ({
      usuario,
      cargando,
      modo: AUTH_MODE,
      iniciarSesion,
      confirmarNuevaPassword,
      cerrarSesion,
      recargarSesion,
    }),
    [usuario, cargando, iniciarSesion, confirmarNuevaPassword, cerrarSesion, recargarSesion],
  );

  return <ContextoAuth.Provider value={valor}>{children}</ContextoAuth.Provider>;
}

export function useAuth(): ContextoAuth {
  const ctx = useContext(ContextoAuth);
  if (!ctx) throw new Error('useAuth debe usarse dentro de ProveedorAuth');
  return ctx;
}
