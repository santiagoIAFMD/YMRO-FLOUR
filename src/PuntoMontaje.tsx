import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/manrope';
import './styles/global.css';
import { App } from './App';
import { ProveedorAuth } from './lib/auth';
import { ProveedorToast } from './componentes/Toast';
import { ProveedorConfirmar } from './componentes/Confirmar';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 10_000,
    },
  },
});

/**
 * Monta la SPA de React (React Router + TanStack Query) dentro de la página SSR de Astro.
 * Se renderiza solo en el cliente (`client:only="react"`) porque toda la app usa APIs del navegador.
 */
export default function PuntoMontaje() {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ProveedorToast>
            <ProveedorAuth>
              <ProveedorConfirmar>
                <App />
              </ProveedorConfirmar>
            </ProveedorAuth>
          </ProveedorToast>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>
  );
}
