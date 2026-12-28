import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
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

const raiz = document.getElementById('root');
if (!raiz) throw new Error('No se encontró el elemento raíz de la aplicación.');

createRoot(raiz).render(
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
  </StrictMode>,
);
