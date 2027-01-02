// Formas de respuesta de la API usadas por las pantallas.

export type EstadoMargen = 'ok' | 'bajo' | 'perdida' | 'sin_receta';

export interface Producto {
  id: string;
  nombre: string;
  categoria: string;
  precio_venta: number;
  activo: boolean;
  rendimiento?: number;
  costo_gas_estimado?: number;
  costo_receta?: number;
  num_insumos?: number;
  costo_unitario?: number;
  margen_pesos?: number;
  margen_porcentaje?: number;
  estado_margen?: EstadoMargen;
}

export interface RecetaLinea {
  id: string;
  insumo_id: string;
  insumo_nombre: string;
  unidad_base: 'g' | 'ml' | 'unidad';
  precio_base: number;
  cantidad: number;
  costo: number;
}

export interface ProductoDetalle extends Producto {
  rendimiento: number;
  costo_gas_estimado: number;
  costo_receta: number;
  num_insumos: number;
  costo_unitario: number;
  margen_pesos: number;
  margen_porcentaje: number;
  estado_margen: EstadoMargen;
  receta: RecetaLinea[];
}

export interface Insumo {
  id: string;
  nombre: string;
  unidad_base: 'g' | 'ml' | 'unidad';
  precio_base: number;
  precio_presentacion: number;
  usados_en: number;
}

export interface ConfigCuenta {
  cuenta_id: string;
  margen_minimo_porcentaje: number;
  limite_campanas_dia: number;
  porcentaje_cargo_variable: number;
  tope_cargo_variable_cop: number;
  mantenimiento_cop: number;
  whatsapp_pedidos: string | null;
  pedidos_remotos_activo: boolean;
}

export interface ProductoPublico {
  id: string;
  nombre: string;
  categoria: string;
  precio_venta: number;
  foto: string;
}

export interface CatalogoPublicoRespuesta {
  cuenta: { id: string; nombre: string; activa: boolean };
  pedidos_remotos_activo: boolean;
  whatsapp_pedidos: string | null;
  fecha_min: string;
  fecha_max: string;
  productos: ProductoPublico[];
}

export interface PedidoPublicoCreado {
  id: string;
  codigo: string;
  estado: 'por_confirmar';
  cliente_nombre: string;
  fecha_recogida: string;
  hora_recogida: string | null;
  nota: string | null;
  total: number;
  items: Array<{
    nombre_producto: string;
    cantidad: number;
    precio_unitario: number;
    subtotal: number;
  }>;
}

export interface ProductoSimple {
  id: string;
  nombre: string;
  categoria: string;
  precio_venta: number;
  activo: boolean;
}

export interface ItemPedido {
  id: string;
  producto_id: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number;
  subtotal?: number;
}

export interface Pedido {
  id: string;
  codigo: string;
  cliente_nombre: string;
  cliente_whatsapp: string | null;
  fecha_recogida: string;
  hora_recogida: string | null;
  pago_estado: 'al_recoger' | 'pagado';
  medio_pago: string;
  estado: 'por_confirmar' | 'pendiente' | 'listo' | 'entregado' | 'cancelado';
  nota: string | null;
  total: number;
  origen: 'publico' | 'mostrador';
  venta_id: string | null;
  creado_en: string | null;
  entregado_en: string | null;
  items: ItemPedido[];
}

export interface PedidosRespuesta {
  pedidos: Pedido[];
  contadores: {
    por_confirmar: number;
    pendiente: number;
    listo: number;
    entregado: number;
    cancelado: number;
    activos: number;
  };
  hoy: string;
}

export interface Encargo {
  id: string;
  cliente_nombre: string;
  cliente_whatsapp: string | null;
  descripcion: string;
  fecha_entrega: string;
  hora_entrega: string | null;
  valor: number;
  abono: number;
  saldo: number;
  costo_estimado: number;
  utilidad_estimada: number;
  estado: 'pendiente' | 'listo' | 'entregado' | 'cancelado';
  nota: string | null;
  creado_en: string | null;
  entregado_en: string | null;
  dias_para_entrega: number;
  atrasado: boolean;
}

export interface EncargosRespuesta {
  encargos: Encargo[];
  contadores: Record<string, number>;
  hoy: string;
}

export interface PlanB2BItem {
  id: string;
  producto_id: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

export interface PlanB2B {
  id: string;
  cliente_nombre: string;
  tipo: string;
  contacto: string | null;
  whatsapp: string | null;
  nota: string | null;
  dias_semana: number[];
  hora_entrega: string;
  activo: boolean;
  total_por_entrega: number;
  items: PlanB2BItem[];
}

export interface EntregaB2B {
  id: string;
  pedido_b2b_id: string;
  fecha: string;
  hora_entrega: string;
  cliente_nombre: string;
  tipo: string;
  contacto: string | null;
  whatsapp: string | null;
  estado: 'programada' | 'entregada' | 'omitida';
  pago_estado: 'pendiente' | 'pagada';
  total: number;
  venta_id: string | null;
  entregado_en: string | null;
  items: ItemPedido[];
}

export interface EntregasB2BRespuesta {
  semana_inicio: string;
  semana_fin: string;
  entregas: EntregaB2B[];
  resumen: {
    total_semana: number;
    cobrado: number;
    por_cobrar: number;
    entregadas: number;
    pendientes: number;
    omitidas: number;
  };
  hoy: string;
}

export interface Cliente {
  id: string;
  nombre: string;
  whatsapp: string;
  acepta_promociones: boolean;
  destacado?: boolean;
  fecha_consentimiento: string | null;
  fecha_baja: string | null;
  creado_en: string | null;
}

export interface Fiado {
  id: string;
  cliente_nombre: string;
  whatsapp: string | null;
  monto: number;
  abonado: number;
  saldo: number;
  fecha: string;
  estado: 'pendiente' | 'pagado';
  nota: string | null;
  dias_desde: number;
  registrado_por_nombre?: string | null;
  abonos?: Array<{ id: string; monto: number; medio_pago: string; fecha: string; creado_en: string | null }>;
}

export interface MovimientoCaja {
  id: string;
  tipo: 'venta' | 'gasto';
  fecha: string;
  creado_en: string | null;
  descripcion: string;
  monto: number;
  medio_pago: string;
  categoria: string | null;
  origen: string | null;
  registrado_por_nombre: string | null;
}

export interface CajaResumen {
  semana_inicio: string;
  semana_fin: string;
  ventas_total: number;
  gastos_total: number;
  disponible: number;
  faltante: number;
  en_rojo: boolean;
  ventas_por_medio: Array<{ medio: string; total: number }>;
  ventas_por_dia: Array<{ fecha: string; ventas: number; gastos: number }>;
  gastos_por_categoria: Array<{ categoria: string; total: number }>;
  fiados_por_cobrar: number;
  fiados_nuevos_semana: number;
  fiados: Fiado[];
  movimientos: MovimientoCaja[];
}

export interface ProductoVentaCaja {
  id: string;
  nombre: string;
  categoria: string;
  precio_venta: number;
}

export type VistaEstadisticas = 'dia' | 'semana' | 'mes';

export interface EstadisticasRespuesta {
  vista: VistaEstadisticas;
  fecha: string;
  hoy: string;
  desde: string;
  hasta: string;
  periodo: string;
  ingresos: number;
  gastos: number;
  utilidad: number;
  en_rojo: boolean;
  ventas_registradas: number;
  gastos_registrados: number;
  ticket_promedio: number;
  ventas_por_dia: Array<{ fecha: string; ventas: number; gastos: number }>;
  ventas_por_medio: Array<{ medio: string; total: number }>;
  gastos_por_categoria: Array<{ categoria: string; total: number }>;
}

export interface CorteCaja {
  cuenta_nombre: string;
  generado_en: string;
  desde: string;
  hasta: string;
  totales: { ventas_total: number; gastos_total: number; disponible: number; fiados_por_cobrar: number };
  ventas_por_medio: Array<{ medio: string; total: number }>;
  gastos_por_categoria: Array<{ categoria: string; total: number }>;
  movimientos: MovimientoCaja[];
  fiados_pendientes: Fiado[];
}

export interface MetaSemana {
  semana_inicio: string;
  semana_fin: string;
  meta: { id: string; tipo: 'ventas' | 'utilidad'; monto: number; actualizado_en: string | null } | null;
  actuales: { ventas_total: number; gastos_total: number; disponible: number };
  actual: number;
  progreso_porcentaje: number;
  restante: number;
  cumplida: boolean;
}

export interface UtilidadAtribuible {
  periodo: string;
  desde: string;
  hasta: string;
  componentes: { sobrantes: number; pedidos: number; b2b: number; encargos: number; margen_corregido: number };
  total: number;
  porcentaje_cargo_variable: number;
  tope_cargo_variable_cop: number;
  cargo_variable: number;
  detalle: {
    campanas: number;
    pedidos_entregados: number;
    entregas_b2b: number;
    encargos_entregados: number;
    cambios_precio_margen: number;
    unidades_margen_corregido: number;
  };
}

export interface UtilidadRespuesta extends UtilidadAtribuible {
  periodo_nombre: string;
  reglas: Record<string, string>;
}

export interface Campana {
  id: string;
  producto_id: string;
  producto_nombre: string;
  texto: string;
  precio_promocional_unidad: number;
  unidades_ofrecidas: number;
  unidades_vendidas: number;
  costo_unitario: number;
  utilidad_sobrante: number;
  total_destinatarios: number;
  enviados: number;
  creado_en: string | null;
}

export interface DestinatarioCampana {
  id: string;
  cliente_id: string;
  cliente_nombre: string;
  whatsapp: string;
  token_baja: string;
  ya_enviado: boolean;
  enviado_en: string | null;
}

export interface DetalleCampana {
  campana: {
    id: string;
    producto_id: string;
    producto_nombre: string;
    texto: string;
    unidades_ofrecidas: number;
    cupos: number;
    cantidad_por_paquete: number;
    precio_paquete: number;
    precio_promocional_unidad: number;
    unidades_vendidas: number;
    creado_en: string | null;
  };
  destinatarios: DestinatarioCampana[];
  costo_unitario: number;
  utilidad_sobrante: number;
  total_destinatarios: number;
  enviados: number;
  campanas_hoy: number;
  limite_campanas_dia: number;
  aviso_muchos_chats: boolean;
  aviso_limite?: boolean;
}

export interface MiCobroRespuesta {
  periodo: string;
  generado: boolean;
  cobro: {
    id: string | null;
    periodo: string;
    infraestructura_cop: number;
    mantenimiento_aplica: boolean;
    mantenimiento_cop: number;
    utilidad_atribuible_cop: number;
    porcentaje_variable: number;
    tope_variable_cop: number;
    cargo_variable_cop: number;
    total_cop: number;
    estado_pago: 'pagado' | 'debe' | null;
    fecha_pago: string | null;
    notas: string | null;
  };
  estimado: {
    infraestructura_cop: number;
    mantenimiento_cop: number;
    cargo_variable_cop: number;
    total_cop: number;
    cuentas_activas: number;
    infraestructura_registrada: boolean;
    infraestructura_notas: string | null;
  };
  utilidad: UtilidadAtribuible;
  historial: Array<{
    id: string;
    periodo: string;
    infraestructura_cop: number;
    mantenimiento_aplica: boolean;
    mantenimiento_cop: number;
    utilidad_atribuible_cop: number;
    porcentaje_variable: number;
    tope_variable_cop: number;
    cargo_variable_cop: number;
    total_cop: number;
    estado_pago: 'pagado' | 'debe' | null;
    fecha_pago: string | null;
    notas: string | null;
    actualizado_en: string | null;
  }>;
  periodo_nombre: string;
  cuenta_nombre: string;
}

export interface UsuarioEquipo {
  id: string;
  nombre: string;
  email: string;
  rol: string;
  activo: boolean;
  creado_en: string | null;
}

export interface RegistroAuditoria {
  id: string;
  usuario_nombre: string;
  usuario_rol: string;
  categoria: string;
  accion: string;
  entidad: string | null;
  entidad_id: string | null;
  descripcion: string;
  datos: unknown;
  creado_en: string | null;
}

export interface CuentaAdmin {
  id: string;
  nombre: string;
  ciudad: string | null;
  estado: 'activa' | 'pausada' | 'eliminada';
  creada_en: string;
  actualizada_en: string;
  eliminada_en: string | null;
  propietario_nombre: string | null;
  propietario_email: string | null;
  usuarios: number;
  clientes: number;
  pago_periodo_actual: 'pagado' | 'debe' | null;
  cobro_periodo_actual: number | null;
}

export interface CobroAdmin {
  id: string;
  cuenta_id: string;
  cuenta_nombre: string | null;
  cuenta_estado: string | null;
  propietario_email: string | null;
  periodo: string;
  infraestructura_cop: number;
  mantenimiento_aplica: boolean;
  mantenimiento_cop: number;
  utilidad_atribuible_cop: number;
  porcentaje_variable: number;
  tope_variable_cop: number;
  cargo_variable_cop: number;
  total_cop: number;
  estado_pago: 'pagado' | 'debe';
  fecha_pago: string | null;
  notas: string | null;
  actualizado_en: string | null;
}

export interface CobroAdminRespuesta {
  periodo: string;
  infraestructura: {
    periodo: string;
    monto_cop: number;
    monto_usd: number | null;
    tasa_cambio: number | null;
    notas: string | null;
    actualizado_en: string | null;
  } | null;
  cuentas_activas: number;
  reparto_infraestructura_cop: number;
  cobros: CobroAdmin[];
  totales: { facturado: number; recaudado: number; por_cobrar: number; mantenimiento: number; cargo_variable: number };
  generado: boolean;
  periodo_nombre: string;
}
