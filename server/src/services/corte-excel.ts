import { CATEGORIAS_GASTO, MEDIOS_PAGO } from './caja';

interface CorteExportable {
  desde: string;
  hasta: string;
  totales: {
    ventas_total: number;
    gastos_total: number;
    disponible: number;
    fiados_por_cobrar: number;
  };
  ventas_por_medio: Array<{ medio: string; total: number }>;
  gastos_por_categoria: Array<{ categoria: string; total: number }>;
  movimientos: Array<{
    tipo: 'venta' | 'gasto';
    fecha: string;
    descripcion: string;
    monto: number;
    medio_pago: string;
    categoria: string | null;
    origen: string | null;
    registrado_por_nombre: string | null;
  }>;
  fiados_pendientes: Array<{
    cliente_nombre: string;
    whatsapp: string | null;
    monto: number;
    abonado: number;
    saldo: number;
    fecha: string;
    dias_desde: number;
  }>;
}

const ETIQUETA_MEDIO: Record<string, string> = {
  efectivo: 'Efectivo',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  transferencia: 'Transferencia',
};

const ETIQUETA_CATEGORIA: Record<string, string> = {
  insumos: 'Insumos',
  gas: 'Servicios',
  servicios: 'Servicios',
  arriendo: 'Arriendo',
  sueldos: 'Sueldos',
  otros: 'Otros',
};

const ETIQUETA_ORIGEN: Record<string, string> = {
  caja: 'Venta de mostrador',
  pedido: 'Pedido para recoger',
  b2b: 'Cliente fijo',
  encargo: 'Saldo de encargo',
  encargo_abono: 'Abono de encargo',
  fiado_pago: 'Abono de fiado',
};

function etiquetaMedio(valor: string | null | undefined): string {
  return ETIQUETA_MEDIO[valor ?? ''] ?? valor ?? '';
}

function etiquetaCategoria(valor: string | null | undefined): string {
  return ETIQUETA_CATEGORIA[valor ?? ''] ?? valor ?? '';
}

function etiquetaOrigen(valor: string | null | undefined): string {
  return ETIQUETA_ORIGEN[valor ?? ''] ?? valor ?? '';
}

function fechaLegible(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function fechaHoraLegible(instante: Date): string {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instante);
}

function xml(valor: unknown): string {
  let s = valor == null ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function celda(valor: unknown, estilo?: string, merge?: number): string {
  const style = estilo ? ` ss:StyleID="${estilo}"` : '';
  const span = merge && merge > 0 ? ` ss:MergeAcross="${merge}"` : '';
  return `<Cell${style}${span}><Data ss:Type="String">${xml(valor)}</Data></Cell>`;
}

function numero(valor: number, estilo = 'dinero'): string {
  const n = Number.isFinite(valor) ? Math.round(valor * 100) / 100 : 0;
  return `<Cell ss:StyleID="${estilo}"><Data ss:Type="Number">${n}</Data></Cell>`;
}

function fila(celdas: string[], alto?: number): string {
  const h = alto ? ` ss:Height="${alto}"` : '';
  return `<Row${h}>${celdas.join('')}</Row>`;
}

function vacia(): string {
  return '<Row/>';
}

function sumaMedio(corte: CorteExportable, medio: string, tipo: 'venta' | 'gasto'): number {
  return corte.movimientos
    .filter((m) => m.tipo === tipo && m.medio_pago === medio)
    .reduce((s, m) => s + m.monto, 0);
}

function hoja(nombre: string, columnas: number[], filas: string[]): string {
  const cols = columnas.map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`).join('');
  return `<Worksheet ss:Name="${xml(nombre)}"><Table>${cols}${filas.join('')}</Table>
<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
  <PageSetup><Layout x:Orientation="Landscape"/></PageSetup>
  <FitToPage/>
  <Print><FitWidth>1</FitWidth><FitHeight>0</FitHeight><ValidPrinterInfo/></Print>
  <Selected/>
</WorksheetOptions>
</Worksheet>`;
}

export function armarCorteExcel(opciones: {
  cuentaNombre: string;
  generadoEn: Date;
  corte: CorteExportable;
}): string {
  const { cuentaNombre, generadoEn, corte } = opciones;
  const faltante = corte.totales.disponible < 0;
  const estiloResultado = faltante ? 'rojo' : 'azul';
  const etiquetaResultado = faltante ? 'Faltante' : 'Disponible';
  const valorResultado = faltante ? Math.abs(corte.totales.disponible) : corte.totales.disponible;

  const resumen: string[] = [
    fila([celda('CORTE DE CAJA', 'banda', 5)], 30),
    fila([celda(cuentaNombre, 'subtitulo', 5)], 22),
    vacia(),
    fila([celda('Periodo', 'etiqueta'), celda(`${fechaLegible(corte.desde)} al ${fechaLegible(corte.hasta)}`, 'texto', 4)]),
    fila([celda('Generado', 'etiqueta'), celda(fechaHoraLegible(generadoEn), 'texto', 4)]),
    vacia(),
    fila([celda('RESUMEN', 'seccion', 5)], 22),
    fila([celda('Concepto', 'encabezado'), celda('Valor', 'encabezado')]),
    fila([celda('Vendido', 'texto'), numero(corte.totales.ventas_total, 'verde')]),
    fila([celda('Gastado', 'texto'), numero(corte.totales.gastos_total, 'rojo')]),
    fila([celda(etiquetaResultado, 'texto'), numero(valorResultado, estiloResultado)]),
    fila([celda('Fiados por cobrar', 'texto'), numero(corte.totales.fiados_por_cobrar, 'dinero')]),
    fila([celda('Disponible es lo vendido menos lo gastado. No incluye los fiados que todavía no se han cobrado.', 'nota', 5)]),
    vacia(),
    fila([celda('VENTAS POR MEDIO DE PAGO', 'seccion', 5)], 22),
    fila([celda('Medio', 'encabezado'), celda('Total', 'encabezado')]),
    ...MEDIOS_PAGO.map((medio) =>
      fila([
        celda(etiquetaMedio(medio), 'texto'),
        numero(corte.ventas_por_medio.find((m) => m.medio === medio)?.total ?? 0, 'verdeSuave'),
      ]),
    ),
    fila([celda('Total vendido', 'total'), numero(corte.totales.ventas_total, 'verde')]),
    vacia(),
    fila([celda('GASTOS POR CATEGORÍA', 'seccion', 5)], 22),
    fila([celda('Categoría', 'encabezado'), celda('Total', 'encabezado')]),
    ...CATEGORIAS_GASTO.map((categoria) =>
      fila([
        celda(etiquetaCategoria(categoria), 'texto'),
        numero(corte.gastos_por_categoria.find((g) => g.categoria === categoria)?.total ?? 0, 'rojoSuave'),
      ]),
    ),
    fila([celda('Total gastado', 'total'), numero(corte.totales.gastos_total, 'rojo')]),
    vacia(),
    fila([celda('DE DÓNDE SALIÓ EL DINERO', 'seccion', 5)], 22),
    fila([
      celda(
        'Las ventas en efectivo entran a la caja. Los gastos pagados en efectivo salen de la caja. Nequi, Daviplata y transferencia no mueven el efectivo del cajón.',
        'nota',
        5,
      ),
    ]),
    fila([
      celda('Medio', 'encabezado'),
      celda('Entró por ventas', 'encabezado'),
      celda('Salió por gastos', 'encabezado'),
      celda('Diferencia', 'encabezado'),
    ]),
    ...MEDIOS_PAGO.map((medio) => {
      const entro = sumaMedio(corte, medio, 'venta');
      const salio = sumaMedio(corte, medio, 'gasto');
      return fila([
        celda(etiquetaMedio(medio), 'texto'),
        numero(entro, 'verdeSuave'),
        numero(salio, 'rojoSuave'),
        numero(entro - salio, medio === 'efectivo' ? 'azul' : 'dinero'),
      ]);
    }),
    vacia(),
    fila([celda('FIRMAS', 'seccion', 5)], 22),
    fila([celda('Quien entrega', 'etiqueta'), celda('', 'firma', 1), celda('Quien recibe', 'etiqueta'), celda('', 'firma', 1)]),
    fila([celda('Fecha', 'etiqueta'), celda('', 'firma', 1)]),
  ];

  const movimientos: string[] = [
    fila(
      [
        'Fecha',
        'Tipo',
        'Descripción',
        'Medio de pago',
        'Categoría',
        'Origen',
        'Monto',
        'Registrado por',
      ].map((h) => celda(h, 'encabezado')),
      20,
    ),
  ];
  if (corte.movimientos.length === 0) {
    movimientos.push(fila([celda('No hubo movimientos en estas fechas.', 'nota', 7)]));
  } else {
    for (const m of corte.movimientos) {
      const esVenta = m.tipo === 'venta';
      movimientos.push(
        fila([
          celda(fechaLegible(m.fecha), 'texto'),
          celda(esVenta ? 'Venta' : 'Gasto', 'texto'),
          celda(m.descripcion, 'texto'),
          celda(etiquetaMedio(m.medio_pago), 'texto'),
          celda(esVenta ? '' : etiquetaCategoria(m.categoria), 'texto'),
          celda(esVenta ? etiquetaOrigen(m.origen) : '', 'texto'),
          numero(esVenta ? m.monto : -m.monto, esVenta ? 'verdeSuave' : 'rojoSuave'),
          celda(m.registrado_por_nombre ?? '', 'texto'),
        ]),
      );
    }
    movimientos.push(
      fila([
        celda('Total vendido', 'total', 5),
        numero(corte.totales.ventas_total, 'verde'),
        celda('', 'total'),
      ]),
    );
    movimientos.push(
      fila([
        celda('Total gastado', 'total', 5),
        numero(-corte.totales.gastos_total, 'rojo'),
        celda('', 'total'),
      ]),
    );
  }

  const fiados: string[] = [
    fila(
      ['Cliente', 'WhatsApp', 'Monto', 'Abonado', 'Saldo', 'Desde', 'Días'].map((h) => celda(h, 'encabezado')),
      20,
    ),
  ];
  if (corte.fiados_pendientes.length === 0) {
    fiados.push(fila([celda('No hay fiados por cobrar.', 'nota', 6)]));
  } else {
    for (const f of corte.fiados_pendientes) {
      fiados.push(
        fila([
          celda(f.cliente_nombre, 'texto'),
          celda(f.whatsapp ?? '', 'texto'),
          numero(f.monto, 'dinero'),
          numero(f.abonado, 'dinero'),
          numero(f.saldo, 'rojoSuave'),
          celda(fechaLegible(f.fecha), 'texto'),
          numero(f.dias_desde, 'entero'),
        ]),
      );
    }
    fiados.push(
      fila([
        celda('Total por cobrar', 'total', 3),
        numero(corte.totales.fiados_por_cobrar, 'rojo'),
        celda('', 'total'),
        celda('', 'total'),
      ]),
    );
  }

  const estilos = `
<Styles>
  <Style ss:ID="Default"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#2C241F"/></Style>
  <Style ss:ID="banda"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="18" ss:Color="#FFFFFF"/><Interior ss:Color="#B04A1F" ss:Pattern="Solid"/></Style>
  <Style ss:ID="subtitulo"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="14" ss:Color="#6B2E12"/><Interior ss:Color="#F6E7DF" ss:Pattern="Solid"/></Style>
  <Style ss:ID="seccion"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="12" ss:Color="#FFFFFF"/><Interior ss:Color="#6B2E12" ss:Pattern="Solid"/></Style>
  <Style ss:ID="encabezado"><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="11" ss:Color="#FFFFFF"/><Interior ss:Color="#3D332C" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#3D332C"/></Borders></Style>
  <Style ss:ID="etiqueta"><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="11" ss:Color="#6B5346"/></Style>
  <Style ss:ID="texto"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#2C241F"/></Style>
  <Style ss:ID="nota"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="#6B5346"/></Style>
  <Style ss:ID="total"><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="11" ss:Color="#2C241F"/><Borders><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#C4B8AE"/></Borders></Style>
  <Style ss:ID="firma"><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#8A7568"/></Borders></Style>
  <Style ss:ID="dinero"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#2C241F"/><NumberFormat ss:Format="&quot;$ &quot;#,##0"/></Style>
  <Style ss:ID="verde"><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="11" ss:Color="#146C43"/><Interior ss:Color="#E5F4EA" ss:Pattern="Solid"/><NumberFormat ss:Format="&quot;$ &quot;#,##0"/></Style>
  <Style ss:ID="verdeSuave"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#146C43"/><NumberFormat ss:Format="&quot;$ &quot;#,##0"/></Style>
  <Style ss:ID="rojo"><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="11" ss:Color="#B42318"/><Interior ss:Color="#FDECEC" ss:Pattern="Solid"/><NumberFormat ss:Format="&quot;$ &quot;#,##0"/></Style>
  <Style ss:ID="rojoSuave"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#B42318"/><NumberFormat ss:Format="&quot;$ &quot;#,##0"/></Style>
  <Style ss:ID="azul"><Font ss:FontName="Calibri" ss:Bold="1" ss:Size="11" ss:Color="#1D4E89"/><Interior ss:Color="#E8F1FB" ss:Pattern="Solid"/><NumberFormat ss:Format="&quot;$ &quot;#,##0"/></Style>
  <Style ss:ID="entero"><Font ss:FontName="Calibri" ss:Size="11" ss:Color="#2C241F"/><NumberFormat ss:Format="0"/></Style>
</Styles>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:html="http://www.w3.org/TR/REC-html40">
${estilos}
${hoja('Resumen', [170, 130, 150, 140, 120, 80], resumen)}
${hoja('Movimientos', [130, 80, 220, 120, 110, 150, 110, 140], movimientos)}
${hoja('Fiados', [160, 130, 110, 110, 110, 140, 60], fiados)}
</Workbook>`;
}
