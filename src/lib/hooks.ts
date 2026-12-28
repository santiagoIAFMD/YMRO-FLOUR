import { useEffect, useState } from 'react';

/** Ajusta el título de la pestaña: "Caja · YMRO-FLOUR". */
export function useTitulo(titulo: string) {
  useEffect(() => {
    document.title = `${titulo} · YMRO-FLOUR`;
  }, [titulo]);
}

/** Valor con retraso (para búsquedas). */
export function useDebounce<T>(valor: T, ms = 250): T {
  const [diferido, setDiferido] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setDiferido(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return diferido;
}

/** Bloquea el desplazamiento del fondo mientras hay una hoja/modal abierta. */
export function useBloquearScroll(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previo;
    };
  }, [activo]);
}

/** Contador simple para animar/forzar refrescos locales. */
export function useToggle(inicial = false) {
  const [valor, setValor] = useState(inicial);
  return {
    valor,
    abrir: () => setValor(true),
    cerrar: () => setValor(false),
    alternar: () => setValor((v) => !v),
    set: setValor,
  };
}

/** Copia texto al portapapeles con un fallback para navegadores antiguos. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* usa el fallback */
  }
  try {
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
