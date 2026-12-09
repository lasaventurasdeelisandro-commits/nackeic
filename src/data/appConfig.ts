import { BusinessProduct, QuickReply, ThemeConfig } from '../types';

export const PRESET_THEMES: ThemeConfig[] = [
  {
    id: 'nakeic_cyan',
    name: 'Cyan Nórdico (Predeterminado)',
    mode: 'dark',
    primaryColor: '#00B4D8',
    secondaryColor: '#0077B6',
    bubbleSent: '#0077B6',
    bubbleReceivedDark: '#1E293B',
    bubbleReceivedLight: '#E2E8F0',
    bgDark: '#0A0F1D',
    bgLight: '#F8FAFC',
    surfaceDark: '#141B2D',
    surfaceLight: '#FFFFFF',
    oledBlack: false,
    fontSize: 'medium'
  },
  {
    id: 'nakeic_amethyst',
    name: 'Amatista Neón',
    mode: 'dark',
    primaryColor: '#8B5CF6',
    secondaryColor: '#6D28D9',
    bubbleSent: '#7C3AED',
    bubbleReceivedDark: '#1F1B2E',
    bubbleReceivedLight: '#EDE9FE',
    bgDark: '#0D0B18',
    bgLight: '#FAF5FF',
    surfaceDark: '#181427',
    surfaceLight: '#FFFFFF',
    oledBlack: false,
    fontSize: 'medium'
  },
  {
    id: 'nakeic_emerald',
    name: 'Esmeralda Cuántico',
    mode: 'dark',
    primaryColor: '#10B981',
    secondaryColor: '#059669',
    bubbleSent: '#047857',
    bubbleReceivedDark: '#132A24',
    bubbleReceivedLight: '#E6F4EA',
    bgDark: '#071612',
    bgLight: '#F0FDF4',
    surfaceDark: '#0E241E',
    surfaceLight: '#FFFFFF',
    oledBlack: false,
    fontSize: 'medium'
  },
  {
    id: 'nakeic_ruby',
    name: 'Rubí Fuego',
    mode: 'dark',
    primaryColor: '#F43F5E',
    secondaryColor: '#E11D48',
    bubbleSent: '#BE123C',
    bubbleReceivedDark: '#2C151B',
    bubbleReceivedLight: '#FFE4E6',
    bgDark: '#14080B',
    bgLight: '#FFF1F2',
    surfaceDark: '#200D13',
    surfaceLight: '#FFFFFF',
    oledBlack: false,
    fontSize: 'medium'
  },
  {
    id: 'nakeic_amber',
    name: 'Ámbar Cálido',
    mode: 'dark',
    primaryColor: '#F59E0B',
    secondaryColor: '#D97706',
    bubbleSent: '#B45309',
    bubbleReceivedDark: '#291F14',
    bubbleReceivedLight: '#FEF3C7',
    bgDark: '#130E07',
    bgLight: '#FFFBEB',
    surfaceDark: '#22190E',
    surfaceLight: '#FFFFFF',
    oledBlack: false,
    fontSize: 'medium'
  },
  {
    id: 'nakeic_oled_midnight',
    name: 'Medianoche OLED Puro',
    mode: 'dark',
    primaryColor: '#38BDF8',
    secondaryColor: '#0284C7',
    bubbleSent: '#1E293B',
    bubbleReceivedDark: '#121212',
    bubbleReceivedLight: '#F1F5F9',
    bgDark: '#000000',
    bgLight: '#FFFFFF',
    surfaceDark: '#0A0A0A',
    surfaceLight: '#F8FAFC',
    oledBlack: true,
    fontSize: 'medium'
  }
];

export const BUSINESS_LABELS: Record<string, { id: string; name: string; color: string; bgHex: string }> = {
  new_customer: { id: 'new_customer', name: 'Nuevo cliente', color: '#10B981', bgHex: 'rgba(16, 185, 129, 0.2)' },
  pending_payment: { id: 'pending_payment', name: 'Pago pendiente', color: '#F59E0B', bgHex: 'rgba(245, 158, 11, 0.2)' },
  paid: { id: 'paid', name: 'Pagado', color: '#06B6D4', bgHex: 'rgba(6, 182, 212, 0.2)' },
  completed: { id: 'completed', name: 'Finalizado', color: '#8B5CF6', bgHex: 'rgba(139, 92, 246, 0.2)' },
  vip: { id: 'vip', name: 'Cliente VIP ⭐', color: '#EC4899', bgHex: 'rgba(236, 72, 153, 0.2)' },
  lead: { id: 'lead', name: 'Prospecto', color: '#3B82F6', bgHex: 'rgba(59, 130, 246, 0.2)' }
};

export const QUICK_REPLIES: QuickReply[] = [
  { shortcut: '/gracias', title: 'Agradecimiento', text: '¡Muchas gracias por comunicarte con nosotros! ¿En qué más podemos ayudarte hoy? 😊' },
  { shortcut: '/horario', title: 'Horario comercial', text: '🕒 Nuestro horario de atención comercial es de Lunes a Sábado de 9:00 AM a 8:00 PM.' },
  { shortcut: '/catalogo', title: 'Catálogo de productos', text: '🛍️ Puedes consultar nuestro catálogo oficial actualizado en la pestaña de tienda o aquí en el chat.' },
  { shortcut: '/pago', title: 'Métodos de pago', text: '💳 Aceptamos transferencias bancarias directas y pagos protegidos.' },
  { shortcut: '/soporte', title: 'Soporte técnico', text: '🛠️ Un asesor técnico te atenderá de inmediato.' }
];

export const OFFICIAL_CATALOG: BusinessProduct[] = [
  {
    id: 'prod_1',
    title: 'NAKEIC Titan Security Phone',
    price: '$799 USD',
    category: 'Dispositivos',
    description: 'Smartphone con chip de seguridad dedicado, OS sin rastreo y cifrado cuántico.',
    imageUrl: '/nakeic_logo.jpg',
    inStock: true
  },
  {
    id: 'prod_2',
    title: 'Llave Criptográfica FIDO2 NFC',
    price: '$65 USD',
    category: 'Seguridad',
    description: 'Llave física USB-C y NFC para autenticación sin contraseña y firmas biométricas.',
    imageUrl: '/nakeic_logo.jpg',
    inStock: true
  }
];
