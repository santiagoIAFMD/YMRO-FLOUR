import {
  cloneElement,
  isValidElement,
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas } from 'qrcode.react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Info,
  Lightbulb,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useBloquearScroll, copiarTexto } from '../lib/hooks';
import { sumarDias, lunesDe, hoyBogota, fechaCorta, nombreMes, desplazarPeriodo, periodoActual } from '../lib/fechas';
import { useToast } from './Toast';

export function cx(...clases: Array<string | false | null | undefined>): string {
  return clases.filter(Boolean).join(' ');
}

/* ===================== Botón ===================== */
type VarianteBoton = 'primario' | 'secundario' | 'fantasma' | 'peligro' | 'peligro-suave' | 'exito';

interface PropsBoton extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBoton;
  tamano?: 'sm' | 'md' | 'lg';
  bloque?: boolean;
  icono?: LucideIcon;
  iconoDerecha?: LucideIcon;
  cargando?: boolean;
}

export function Boton({
  variante = 'secundario',
  tamano = 'md',
  bloque,
  icono: Icono,
  iconoDerecha: IconoDer,
  cargando,
  className,
  children,
  disabled,
  type = 'button',
  ...resto
}: PropsBoton) {
  return (
    <button
      type={type}
      className={cx(
        'btn',
        `btn-${variante}`,
        tamano === 'sm' && 'btn-sm',
        tamano === 'lg' && 'btn-lg',
        bloque && 'btn-bloque',
        className,
      )}
      disabled={disabled || cargando}
      {...resto}
    >
      {cargando ? <span className="girador" style={{ width: 16, height: 16, borderWidth: 2 }} /> : Icono ? <Icono size={18} aria-hidden /> : null}
      {children}
      {IconoDer && !cargando ? <IconoDer size={17} aria-hidden /> : null}
    </button>
  );
}

/* ===================== Hoja inferior / modal ===================== */
interface PropsHoja {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
  pie?: ReactNode;
  ancho?: 'normal' | 'ancha' | 'estrecha';
  /** Permite desactivar Escape cuando hay otra hoja encima (por ejemplo, un paso de pago). */
  cerrarConEscape?: boolean;
}

export function Hoja({
  abierto,
  onCerrar,
  titulo,
  subtitulo,
  children,
  pie,
  ancho = 'normal',
  cerrarConEscape = true,
}: PropsHoja) {
  useBloquearScroll(abierto);

  useEffect(() => {
    if (!abierto || !cerrarConEscape) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto, cerrarConEscape, onCerrar]);

  if (!abierto) return null;
  return createPortal(
    <div
      className="hoja-fondo"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div
        className={cx('hoja', ancho === 'ancha' && 'hoja-ancha', ancho === 'estrecha' && 'hoja-estrecha')}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
      >
        <div className="hoja-cabecera">
          <div className="crecer">
            <h2>{titulo}</h2>
            {subtitulo && <p className="hoja-sub">{subtitulo}</p>}
          </div>
          <button type="button" className="hoja-cerrar" onClick={onCerrar} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="hoja-cuerpo">{children}</div>
        {pie && <div className="hoja-pie">{pie}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ===================== Campos ===================== */
interface PropsCampo {
  etiqueta: string;
  requerido?: boolean;
  ayuda?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}

export function Campo({ etiqueta, requerido, ayuda, error, children, htmlFor }: PropsCampo) {
  const idError = error && htmlFor ? `${htmlFor}-error` : undefined;
  let control = children;
  if (error && htmlFor && isValidElement(children) && typeof children.type === 'string') {
    const props = children.props as { 'aria-describedby'?: string };
    const descrito = Array.from(
      new Set(`${props['aria-describedby'] ?? ''} ${idError ?? ''}`.split(/\s+/).filter(Boolean)),
    ).join(' ');
    control = cloneElement(children as ReactElement<Record<string, unknown>>, {
      'aria-invalid': true,
      'aria-describedby': descrito || undefined,
    });
  }
  return (
    <div className="campo">
      <label className="campo-etiqueta" htmlFor={htmlFor}>
        {etiqueta} {requerido && <span className="req">*</span>}
      </label>
      {control}
      {ayuda && !error && <span className="campo-ayuda">{ayuda}</span>}
      {error && (
        <span className="campo-error" id={idError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** "5000" → "5.000": separador de miles solo para mostrar en pantalla. */
export function formatearMiles(texto: string): string {
  const digitos = texto.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digitos) return '';
  return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Envuelve un input con el prefijo "$" y el sufijo opcional.
 * Por defecto separa miles mientras se escribe (5000 → 5.000) y entrega el texto
 * formateado; quien lo use lo convierte con `aNumeroTexto` antes de enviarlo.
 * Con `miles={false}` queda libre para cantidades con decimales (recetas).
 */
export function DineroInput({
  valor,
  onCambiar,
  sufijo,
  miles = true,
  maxDigitos = 12,
  onFocus,
  ...resto
}: {
  valor: string;
  onCambiar: (valor: string) => void;
  sufijo?: string;
  miles?: boolean;
  maxDigitos?: number;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onFocus'>) {
  // Si el estado trae "5000" sin formato, se muestra "5.000"; si ya viene formateado, se deja igual.
  const mostrado = miles && /^\d+$/.test(valor) ? formatearMiles(valor) : valor;
  return (
    <div className="prefijo">
      <span>$</span>
      <input
        className="control"
        inputMode={miles ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={mostrado}
        onFocus={(e) => {
          e.currentTarget.select();
          onFocus?.(e);
        }}
        onChange={(e) => {
          const crudo = e.target.value;
          if (miles) {
            const digitos = crudo.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigitos);
            onCambiar(digitos ? formatearMiles(digitos) : '');
          } else {
            onCambiar(crudo.replace(/[^\d.,]/g, ''));
          }
        }}
        {...resto}
      />
      {sufijo && <span className="sufijo">{sufijo}</span>}
    </div>
  );
}

/** Convierte "12.500,50", "5.000" o "12500.5" a número (acepta separador de miles). */
export function aNumeroTexto(texto: string): number {
  const limpio = texto.trim().replace(/\s/g, '');
  if (!limpio) return NaN;
  // Solo puntos con grupos de 3: es separador de miles ("5.000" → 5000).
  if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) return Number(limpio.replace(/\./g, ''));
  if (limpio.includes(',') && limpio.includes('.')) {
    // El último separador es el decimal.
    if (limpio.lastIndexOf(',') > limpio.lastIndexOf('.')) return Number(limpio.replace(/\./g, '').replace(',', '.'));
    return Number(limpio.replace(/,/g, ''));
  }
  if (limpio.includes(',')) return Number(limpio.replace(',', '.'));
  return Number(limpio);
}

/* ===================== Alertas y badges ===================== */
export function Alerta({
  tipo = 'info',
  icono: Icono,
  children,
  className,
}: {
  tipo?: 'info' | 'exito' | 'aviso' | 'error';
  icono?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  const PorDefecto = tipo === 'exito' ? Check : tipo === 'aviso' || tipo === 'error' ? AlertTriangle : Info;
  const IconoFinal = Icono ?? PorDefecto;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tipo !== 'error' || !ref.current) return;
    const cuerpo = ref.current.closest('.hoja-cuerpo');
    if (cuerpo instanceof HTMLElement) cuerpo.scrollTo({ top: 0, behavior: 'smooth' });
    else ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [tipo, children]);
  return (
    <div ref={ref} className={cx(`alerta alerta-${tipo}`, className)} role={tipo === 'error' ? 'alert' : undefined}>
      <IconoFinal size={18} aria-hidden />
      <div className="crecer">{children}</div>
    </div>
  );
}

export function Badge({
  tipo = 'neutro',
  children,
  punto,
}: {
  tipo?: 'ok' | 'aviso' | 'alerta' | 'info' | 'marca' | 'neutro' | 'oscuro';
  children: ReactNode;
  punto?: boolean;
}) {
  return <span className={cx('badge', `badge-${tipo}`, punto && 'badge-punto')}>{children}</span>;
}

/* ===================== Estados ===================== */
export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="cargando" role="status">
      <div className="girador" />
      <span>{texto}</span>
    </div>
  );
}

export function PantallaCargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="pantalla-carga">
      <div className="cargando">
        <div className="girador" />
        <span>{texto}</span>
      </div>
    </div>
  );
}

export function Vacio({
  icono: Icono,
  titulo,
  texto,
  children,
}: {
  icono: LucideIcon;
  titulo: string;
  texto?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="vacio">
      <div className="vacio-icono">
        <Icono size={26} aria-hidden />
      </div>
      <h3>{titulo}</h3>
      {texto && <p>{texto}</p>}
      {children && <div className="mt-8">{children}</div>}
    </div>
  );
}

export function ErrorCaja({ error, onReintentar }: { error: unknown; onReintentar?: () => void }) {
  const mensaje = error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
  return (
    <div className="tarjeta">
      <Vacio icono={AlertTriangle} titulo="No pudimos cargar esta información" texto={mensaje}>
        {onReintentar && (
          <Boton variante="secundario" onClick={onReintentar}>
            Reintentar
          </Boton>
        )}
      </Vacio>
    </div>
  );
}

/* ===================== Segmentado ===================== */
export function Segmentado<T extends string>({
  opciones,
  valor,
  onCambiar,
  ariaLabel,
}: {
  opciones: Array<{ valor: T; etiqueta: string; icono?: LucideIcon; conteo?: number }>;
  valor: T;
  onCambiar: (valor: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="segmentado" role="tablist" aria-label={ariaLabel}>
      {opciones.map((o) => {
        const Icono = o.icono;
        return (
          <button
            key={o.valor}
            type="button"
            role="tab"
            aria-selected={valor === o.valor}
            className={cx(valor === o.valor && 'activo')}
            onClick={() => onCambiar(o.valor)}
          >
            {Icono && <Icono size={16} aria-hidden />}
            {o.etiqueta}
            {o.conteo !== undefined && <span className="conteo">{o.conteo}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ===================== Navegadores de fecha ===================== */
export function NavegadorSemana({
  semana,
  onCambiar,
  sinFuturo,
}: {
  /** Cualquier fecha de la semana visible. */
  semana: string;
  onCambiar: (nuevaFecha: string) => void;
  /** Desactiva el botón de semana siguiente cuando ya se está en la semana actual. */
  sinFuturo?: boolean;
}) {
  const inicio = lunesDe(semana);
  const fin = sumarDias(inicio, 6);
  const inicioActual = lunesDe(hoyBogota());
  const otroAnio = inicio.slice(0, 4) !== hoyBogota().slice(0, 4);
  return (
    <div className="navegador-periodo">
      <div className="navegador-fila">
        <button type="button" className="nav-btn" onClick={() => onCambiar(sumarDias(inicio, -7))} aria-label="Semana anterior">
          <ChevronLeft size={18} />
        </button>
        <span className="nav-texto">
          {fechaCorta(inicio, otroAnio)} – {fechaCorta(fin, otroAnio)}
        </span>
        <button
          type="button"
          className="nav-btn"
          onClick={() => onCambiar(sumarDias(inicio, 7))}
          aria-label="Semana siguiente"
          disabled={Boolean(sinFuturo && inicio >= inicioActual)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      {inicio !== inicioActual && (
        <button type="button" className="nav-hoy" onClick={() => onCambiar(inicioActual)}>
          Ir a la semana actual
        </button>
      )}
    </div>
  );
}

export function NavegadorPeriodo({
  periodo,
  onCambiar,
  sinFuturo,
}: {
  /** Periodo AAAA-MM. */
  periodo: string;
  onCambiar: (nuevoPeriodo: string) => void;
  /** Desactiva el botón de mes siguiente cuando ya se está en el mes actual. */
  sinFuturo?: boolean;
}) {
  const actual = periodoActual();
  return (
    <div className="navegador-periodo">
      <div className="navegador-fila">
        <button type="button" className="nav-btn" onClick={() => onCambiar(desplazarPeriodo(periodo, -1))} aria-label="Mes anterior">
          <ChevronLeft size={18} />
        </button>
        <span className="nav-texto nav-texto-mes" style={{ padding: '0 12px' }}>
          {nombreMes(periodo)}
        </span>
        <button
          type="button"
          className="nav-btn"
          onClick={() => onCambiar(desplazarPeriodo(periodo, 1))}
          aria-label="Mes siguiente"
          disabled={Boolean(sinFuturo && periodo >= actual)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      {periodo !== actual && (
        <button type="button" className="nav-hoy" onClick={() => onCambiar(actual)}>
          Ir al mes actual
        </button>
      )}
    </div>
  );
}

/* ===================== QR ===================== */
export function descargarQR(idCanvas: string, nombreArchivo: string) {
  const fuente = document.getElementById(idCanvas) as HTMLCanvasElement | null;
  if (!fuente) return;
  const salida = document.createElement('canvas');
  salida.width = 900;
  salida.height = 900;
  const ctx = salida.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 900, 900);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(fuente, 0, 0, 900, 900);
  const a = document.createElement('a');
  a.href = salida.toDataURL('image/png');
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function CajaQR({
  url,
  nombreArchivo,
  mini,
  idCanvas = 'qr-panaderia',
  sinBotones,
}: {
  url: string;
  nombreArchivo: string;
  mini?: boolean;
  idCanvas?: string;
  sinBotones?: boolean;
}) {
  const toast = useToast();
  return (
    <div className={cx('qr-caja', mini && 'qr-caja-mini')}>
      <QRCodeCanvas
        id={idCanvas}
        value={url}
        size={mini ? 128 : 220}
        marginSize={1}
        level="M"
        fgColor="#211c18"
        bgColor="#ffffff"
      />
      {!mini && (
        <>
          {!sinBotones && (
            <div className="flex envolver" style={{ justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-secundario btn-sm"
                onClick={() => descargarQR(idCanvas, nombreArchivo)}
              >
                <Download size={15} aria-hidden /> Descargar QR
              </button>
              <button
                type="button"
                className="btn btn-secundario btn-sm"
                onClick={async () => {
                  const ok = await copiarTexto(url);
                  if (ok) toast.exito('Enlace copiado.');
                  else toast.error('No pudimos copiar el enlace. Cópialo manualmente.');
                }}
              >
                <Copy size={15} aria-hidden /> Copiar enlace
              </button>
            </div>
          )}
          <span className="mas-pequeno texto-3" style={{ textAlign: 'center' }}>
            Pégalo en el mostrador
          </span>
        </>
      )}
    </div>
  );
}

/* ===================== Ayudas visuales ===================== */
export function Kpi({
  etiqueta,
  valor,
  pie,
  tono,
  icono: Icono,
  insignia,
}: {
  etiqueta: string;
  valor: ReactNode;
  pie?: ReactNode;
  tono?: 'verde' | 'rojo' | 'azul' | 'marca';
  icono?: LucideIcon;
  /** Sello circular grande a la derecha para reforzar un estado (alerta o logro). */
  insignia?: { icono: LucideIcon; tono: 'ok' | 'alerta' };
}) {
  const Insignia = insignia?.icono;
  return (
    <div
      className={cx(
        'kpi',
        tono === 'verde' && 'kpi-verde',
        tono === 'rojo' && 'kpi-rojo',
        tono === 'azul' && 'kpi-azul',
        tono === 'marca' && 'kpi-marca',
        insignia && `kpi-con-insignia`,
      )}
    >
      <div className="kpi-cabeza">
        <div className="kpi-etiqueta">
          {Icono && <Icono size={15} aria-hidden />}
          {etiqueta}
        </div>
        {insignia && Insignia && (
          <span className={cx('kpi-insignia', `kpi-insignia-${insignia.tono}`)} aria-hidden>
            <Insignia size={19} strokeWidth={2.45} />
          </span>
        )}
      </div>
      <div className="kpi-valor cifra">{valor}</div>
      {pie && <div className="kpi-pie">{pie}</div>}
    </div>
  );
}

export function BarraProgreso({
  valor,
  verde,
  rojo,
  azul,
  claro,
  etiqueta,
}: {
  /** Porcentaje 0–100. */
  valor: number;
  verde?: boolean;
  rojo?: boolean;
  azul?: boolean;
  claro?: boolean;
  /** Nombre accesible de la barra. */
  etiqueta?: string;
}) {
  const ancho = Math.max(0, Math.min(100, valor));
  return (
    <div
      className={cx(
        'progreso',
        verde && 'progreso-verde',
        rojo && 'progreso-rojo',
        azul && 'progreso-azul',
        claro && 'progreso-claro',
      )}
      role="progressbar"
      aria-label={etiqueta}
      aria-valuenow={Math.round(ancho)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${ancho}%` }} />
    </div>
  );
}

/** Sección plegable para mostrar información secundaria sin saturar la pantalla. */
export function Plegable({
  titulo,
  resumen,
  icono: Icono,
  children,
  abierto,
  className,
}: {
  titulo: string;
  resumen?: string;
  icono: LucideIcon;
  children: ReactNode;
  abierto?: boolean;
  className?: string;
}) {
  return (
    <details className={cx('plegable', className)} open={abierto}>
      <summary>
        <span className="plegable-icono">
          <Icono size={19} aria-hidden />
        </span>
        <span className="plegable-texto">
          <span className="plegable-titulo">{titulo}</span>
          {resumen && <span className="plegable-resumen">{resumen}</span>}
        </span>
        <ChevronDown size={19} className="plegable-flecha" aria-hidden />
      </summary>
      <div className="plegable-cuerpo">{children}</div>
    </details>
  );
}

/** Consejo breve y plegable: no compite con la tarea principal. */
export function Truco({ children, titulo = 'Consejo' }: { children: ReactNode; titulo?: string }) {
  return (
    <details className="truco">
      <summary>
        <Lightbulb size={17} aria-hidden /> {titulo}
      </summary>
      <div className="truco-cuerpo">{children}</div>
    </details>
  );
}

/** Selección de un medio de pago en botones tipo pastilla. */
export function SelectorMedio({
  valor,
  onCambiar,
  opciones,
}: {
  valor: string;
  onCambiar: (valor: string) => void;
  opciones: Array<{ valor: string; etiqueta: string }>;
}) {
  return (
    <div className="chips-filtro" role="radiogroup" aria-label="Medio de pago">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          className={cx('chip-dia', valor === o.valor && 'activo')}
          style={{ padding: '0 14px', minWidth: 0 }}
          onClick={() => onCambiar(o.valor)}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}
