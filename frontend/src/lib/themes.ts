/** Light or dark base: decides text colors (see index.css). */
export type ThemeMode = 'dark' | 'light';

export interface ThemeOption {
  id: string;
  name: string;
  mode: ThemeMode;
  /** Frosted "liquid glass" panels over an animated color backdrop. */
  glass?: boolean;
  /** Preview colors for the picker: page, panel, accent. */
  swatch: [string, string, string];
  description: string;
}

export const THEMES: ThemeOption[] = [
  { id: 'classic', name: 'Cổ điển', mode: 'dark', swatch: ['#181818', '#232323', '#7FA650'], description: 'Tối, xanh lá quen thuộc' },
  { id: 'midnight', name: 'Nửa đêm', mode: 'dark', swatch: ['#0e1320', '#161d2d', '#5b9cf5'], description: 'Xanh navy dịu mắt' },
  { id: 'forest', name: 'Rừng thông', mode: 'dark', swatch: ['#0e1611', '#152019', '#6cc48a'], description: 'Xanh rêu trầm' },
  { id: 'espresso', name: 'Espresso', mode: 'dark', swatch: ['#191411', '#231c17', '#d39a5c'], description: 'Nâu cà phê ấm' },
  { id: 'royal', name: 'Hoàng gia', mode: 'dark', swatch: ['#14111e', '#1d172b', '#a78bfa'], description: 'Tím sâu sang trọng' },
  { id: 'amoled', name: 'AMOLED', mode: 'dark', swatch: ['#000000', '#0c0c0c', '#7FA650'], description: 'Đen tuyệt đối, tiết kiệm pin' },
  { id: 'light', name: 'Sáng', mode: 'light', swatch: ['#f3f5f0', '#ffffff', '#587f32'], description: 'Sáng, sạch sẽ' },
  { id: 'paper', name: 'Giấy cũ', mode: 'light', swatch: ['#f3ecdf', '#fffaf1', '#8a6236'], description: 'Kem ấm như sổ ghi cờ' },
  { id: 'glass-aurora', name: 'Kính · Cực quang', mode: 'dark', glass: true, swatch: ['#0b0d1c', '#7c3aed', '#2dd4bf'], description: 'Kính mờ trên nền tím – ngọc' },
  { id: 'glass-ocean', name: 'Kính · Đại dương', mode: 'dark', glass: true, swatch: ['#06121f', '#0ea5e9', '#38bdf8'], description: 'Kính mờ trên nền xanh biển' },
  { id: 'glass-sunset', name: 'Kính · Hoàng hôn', mode: 'dark', glass: true, swatch: ['#1a0d14', '#f97316', '#f472b6'], description: 'Kính mờ trên nền cam – hồng' },
  { id: 'glass-frost', name: 'Kính · Sương sớm', mode: 'light', glass: true, swatch: ['#e9eef8', '#c7d2fe', '#6366f1'], description: 'Kính trong trên nền pastel' },
];
