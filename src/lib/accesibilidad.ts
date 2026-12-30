import { useCallback, useEffect, useSyncExternalStore } from 'react';

export type Tema = 'claro' | 'oscuro';

/** Escalas de texto disponibles para los botones A− / A+ (100 % = tamaño normal). */
export const ESCALAS = [0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5] as const;
export type Escala = (typeof ESCALAS)[number];

export interface Preferencias {
  tema: Tema;
  escala: Escala;
}

const CLAVE_TEMA = 'ymro_tema';
const CLAVE_ZOOM = 'ymro_zoom';
const COLOR_BARRA: Record<Tema, string> = { claro: '#f6f5f1', oscuro: '#15110e' };

let estado: Preferencias = { tema: 'claro', escala: 1 };
let leido = false;
const oyentes = new Set<() => void>();

function esEscala(n: number): n is Escala {
  return (ESCALAS as readonly number[]).includes(n);
}

function leer(): Preferencias {
  if (leido || typeof window === 'undefined') return estado;
  leido = true;
  try {
    const tema = window.localStorage.getItem(CLAVE_TEMA);
    const zoom = Number(window.localStorage.getItem(CLAVE_ZOOM));
    estado = {
      tema: tema === 'oscuro' ? 'oscuro' : 'claro',
      escala: esEscala(zoom) ? zoom : 1,
    };
  } catch {
    // Navegador sin almacenamiento local: se usan los valores por defecto.
  }
  return estado;
}

function notificar() {
  for (const oyente of oyentes) oyente();
}

/** Aplica el tema y la escala al documento (variables CSS de <html>). */
export function aplicarPreferencias(p: Preferencias) {
  if (typeof document === 'undefined') return;
  const raiz = document.documentElement;
  if (p.tema === 'oscuro') raiz.dataset.tema = 'oscuro';
  else delete raiz.dataset.tema;
  raiz.style.setProperty('--escala', String(p.escala));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLOR_BARRA[p.tema]);
}

function guardar(p: Preferencias) {
  estado = p;
  try {
    window.localStorage.setItem(CLAVE_TEMA, p.tema);
    window.localStorage.setItem(CLAVE_ZOOM, String(p.escala));
  } catch {
    // Si el navegador bloquea el almacenamiento, la preferencia dura la sesión.
  }
  aplicarPreferencias(p);
  notificar();
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

function instantanea(): Preferencias {
  return leer();
}

function instantaneaServidor(): Preferencias {
  return estado;
}

if (typeof window !== 'undefined') {
  // Mantiene sincronizadas varias pestañas abiertas.
  window.addEventListener('storage', (e) => {
    if (e.key === CLAVE_TEMA || e.key === CLAVE_ZOOM) {
      leido = false;
      aplicarPreferencias(leer());
      notificar();
    }
  });
}

/** Preferencias de accesibilidad (contraste claro/oscuro y tamaño de texto). */
export function useAccesibilidad() {
  const prefs = useSyncExternalStore(suscribir, instantanea, instantaneaServidor);

  useEffect(() => {
    aplicarPreferencias(prefs);
  }, [prefs]);

  const alternarTema = useCallback(() => {
    const actual = leer();
    guardar({ ...actual, tema: actual.tema === 'oscuro' ? 'claro' : 'oscuro' });
  }, []);

  const cambiarEscala = useCallback((pasos: number) => {
    const actual = leer();
    const i = ESCALAS.indexOf(actual.escala);
    const siguiente = ESCALAS[Math.min(ESCALAS.length - 1, Math.max(0, i + pasos))];
    if (siguiente !== actual.escala) guardar({ ...actual, escala: siguiente });
  }, []);

  const restablecerEscala = useCallback(() => {
    const actual = leer();
    if (actual.escala !== 1) guardar({ ...actual, escala: 1 });
  }, []);

  return { ...prefs, alternarTema, cambiarEscala, restablecerEscala };
}
