import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

type TipoToast = 'exito' | 'error' | 'info';

interface ToastItem {
  id: number;
  tipo: TipoToast;
  mensaje: string;
}

interface ContextoToast {
  exito: (mensaje: string) => void;
  error: (mensaje: string) => void;
  info: (mensaje: string) => void;
}

const Contexto = createContext<ContextoToast | null>(null);

export function ProveedorToast({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const siguienteId = useRef(1);

  const quitar = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const agregar = useCallback(
    (tipo: TipoToast, mensaje: string) => {
      const id = siguienteId.current++;
      setItems((prev) => [...prev.slice(-3), { id, tipo, mensaje }]);
      const duracion = tipo === 'error' ? 6500 : mensaje.length > 110 ? 7000 : 4500;
      window.setTimeout(() => quitar(id), duracion);
    },
    [quitar],
  );

  const valor = useMemo<ContextoToast>(
    () => ({
      exito: (m) => agregar('exito', m),
      error: (m) => agregar('error', m),
      info: (m) => agregar('info', m),
    }),
    [agregar],
  );

  return (
    <Contexto.Provider value={valor}>
      {children}
      <div className="toast-stack" aria-live="polite" role="status">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.tipo}`}>
            {t.tipo === 'exito' && <CheckCircle2 size={18} aria-hidden />}
            {t.tipo === 'error' && <AlertTriangle size={18} aria-hidden />}
            {t.tipo === 'info' && <Info size={18} aria-hidden />}
            <span className="crecer">{t.mensaje}</span>
            <button type="button" onClick={() => quitar(t.id)} aria-label="Cerrar aviso">
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export function useToast(): ContextoToast {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useToast debe usarse dentro de ProveedorToast');
  return ctx;
}
