import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Hoja } from './ui';

interface OpcionesConfirmar {
  titulo: string;
  texto?: ReactNode;
  textoConfirmar?: string;
  textoCancelar?: string;
  peligro?: boolean;
}

type FuncionConfirmar = (opciones: OpcionesConfirmar) => Promise<boolean>;

const Contexto = createContext<FuncionConfirmar | null>(null);

export function ProveedorConfirmar({ children }: { children: ReactNode }) {
  const [opciones, setOpciones] = useState<OpcionesConfirmar | null>(null);
  const resolver = useRef<((valor: boolean) => void) | null>(null);

  const confirmar = useCallback<FuncionConfirmar>((nuevas) => {
    setOpciones(nuevas);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const cerrar = (valor: boolean) => {
    setOpciones(null);
    resolver.current?.(valor);
    resolver.current = null;
  };

  const valor = useMemo(() => confirmar, [confirmar]);

  return (
    <Contexto.Provider value={valor}>
      {children}
      <Hoja
        abierto={Boolean(opciones)}
        onCerrar={() => cerrar(false)}
        titulo={opciones?.titulo ?? ''}
        ancho="estrecha"
        pie={
          <>
            <button type="button" className="btn btn-fantasma" onClick={() => cerrar(false)}>
              {opciones?.textoCancelar ?? 'Cancelar'}
            </button>
            <button
              type="button"
              className={`btn ${opciones?.peligro ? 'btn-peligro' : 'btn-primario'}`}
              onClick={() => cerrar(true)}
            >
              {opciones?.textoConfirmar ?? 'Confirmar'}
            </button>
          </>
        }
      >
        <p className="texto-2" style={{ lineHeight: 1.55 }}>
          {opciones?.texto}
        </p>
      </Hoja>
    </Contexto.Provider>
  );
}

export function useConfirmar(): FuncionConfirmar {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useConfirmar debe usarse dentro de ProveedorConfirmar');
  return ctx;
}
