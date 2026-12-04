'use strict';
// Listas de opciones usadas en formularios y reportes.

const ESTADOS_AUTO = {
  taller: 'En taller / reparación',
  tramite: 'En trámite de papeles',
  venta: 'A la venta',
  reservado: 'Reservado',
  vendido: 'Vendido',
};

const TIPOS = {
  sedan: 'Sedán',
  hatchback: 'Hatchback',
  vagoneta: 'Vagoneta / SUV',
  camioneta: 'Camioneta',
  minibus: 'Minibús',
  furgon: 'Furgón',
  otro: 'Otro',
};

const COMBUSTIBLES = {
  gasolina: 'Gasolina',
  gnv: 'Gas (GNV)',
  gasolina_gnv: 'Gasolina + GNV',
  diesel: 'Diésel',
  hibrido: 'Híbrido',
  electrico: 'Eléctrico',
};

const TRANSMISIONES = {
  mecanica: 'Mecánica',
  automatica: 'Automática',
};

const CATEGORIAS_GASTO = {
  mecanica: 'Mecánica',
  chaperia_pintura: 'Chapería y pintura',
  repuestos: 'Repuestos',
  llantas: 'Llantas',
  electricidad: 'Electricidad',
  lavado: 'Lavado / limpieza',
  tramites: 'Trámites y papeles',
  impuestos: 'Impuestos',
  transporte: 'Grúa / transporte',
  otro: 'Otro',
};

const CATEGORIAS_MOVIMIENTO = {
  aporte: 'Aporte de capital',
  retiro: 'Retiro del dueño',
  alquiler: 'Alquiler del local',
  publicidad: 'Publicidad',
  sueldos: 'Sueldos / comisiones',
  servicios: 'Servicios (luz, agua, internet)',
  feria: 'Sitio en la feria',
  otro: 'Otro',
};

const CANALES = {
  marketplace: 'Facebook Marketplace',
  facebook: 'Facebook (página o grupos)',
  tiktok: 'TikTok',
  whatsapp: 'WhatsApp',
  feria: 'Feria 16 de Julio',
  radio: 'Radio',
  recomendacion: 'Recomendación',
  google: 'Google / Maps',
  local: 'Pasó por el local',
  web: 'Página web',
  otro: 'Otro',
};

const ESTADOS_SOLICITUD = {
  nueva: 'Nueva',
  contactado: 'Contactado',
  ofertado: 'Oferta enviada',
  comprado: 'Comprado',
  descartado: 'Descartado',
};

const ESTADOS_AUTO_CLIENTE = {
  bueno: 'Buen estado',
  detalles: 'Con detalles',
  chocado: 'Chocado',
  no_arranca: 'No arranca / fallas',
};

const FUENTES_PRECIO = {
  feria: 'Feria 16 de Julio',
  marketplace: 'Facebook Marketplace',
  grupo: 'Grupo de Facebook',
  tiktok: 'TikTok',
  otro: 'Otro',
};

// Documentos que se revisan antes de comprar o vender.
const DOCUMENTOS = {
  doc_ruat: 'RUAT a nombre del vendedor y datos coinciden (placa, chasis, motor)',
  doc_gravamenes: 'Sin gravámenes ni prendas (verificado)',
  doc_robo: 'Sin denuncia de robo (Diprove / FELCC)',
  doc_infracciones: 'Sin infracciones de tránsito pendientes',
  doc_impuestos: 'Impuestos municipales al día',
  doc_transferencia: 'Transferencia a nombre del negocio realizada',
};

// Los que deben estar en orden para mostrar el sello "Papeles verificados".
const DOCS_SELLO = ['doc_ruat', 'doc_gravamenes', 'doc_robo', 'doc_infracciones', 'doc_impuestos'];

const ESTADOS_PUBLICOS = ['venta', 'reservado'];

const ESTADOS_COMPRADOR = {
  activo: 'Esperando',
  atendido: 'Ya compró',
  cancelado: 'Ya no busca',
};

module.exports = {
  ESTADOS_AUTO, TIPOS, COMBUSTIBLES, TRANSMISIONES, CATEGORIAS_GASTO,
  CATEGORIAS_MOVIMIENTO, CANALES, ESTADOS_SOLICITUD, ESTADOS_AUTO_CLIENTE,
  FUENTES_PRECIO, DOCUMENTOS, DOCS_SELLO, ESTADOS_PUBLICOS, ESTADOS_COMPRADOR,
};
