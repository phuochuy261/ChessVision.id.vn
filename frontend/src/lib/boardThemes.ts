/**
 * Board color themes. Every board reads the colors from CSS variables
 * (--board-light / --board-dark), so switching a theme recolors all boards at
 * once, mini boards included. The palettes are our own plain color pairs.
 */
export interface BoardTheme { id: string; name: string; light: string; dark: string }

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'moss', name: 'Rêu xanh', light: '#eeeed2', dark: '#769656' },
  { id: 'oak', name: 'Gỗ sồi', light: '#f0d9b5', dark: '#b58863' },
  { id: 'walnut', name: 'Gỗ óc chó', light: '#e9cfa8', dark: '#8f5e3e' },
  { id: 'sea', name: 'Biển lặng', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'ice', name: 'Băng giá', light: '#e9eff6', dark: '#7f9cc0' },
  { id: 'jade', name: 'Ngọc bích', light: '#e4f1e6', dark: '#5b9c82' },
  { id: 'sand', name: 'Cát vàng', light: '#f3e7c8', dark: '#c7a46a' },
  { id: 'sunset', name: 'Hoàng hôn', light: '#fbe3c6', dark: '#d9805f' },
  { id: 'sakura', name: 'Anh đào', light: '#fbe6ec', dark: '#d593a8' },
  { id: 'lavender', name: 'Oải hương', light: '#ede6f6', dark: '#9c88c4' },
  { id: 'marble', name: 'Cẩm thạch', light: '#ececec', dark: '#a3a3a3' },
  { id: 'slate', name: 'Đá phiến', light: '#b9bfc8', dark: '#5f6675' },
  { id: 'coral', name: 'San hô', light: '#f4ead9', dark: '#5f9ea0' },
  { id: 'print', name: 'Sách in', light: '#ffffff', dark: '#c9c9c9' },
];

export const DEFAULT_BOARD_THEME = 'moss';
export const boardThemeById = (id: string) => BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];

/** Paint the chosen theme into the CSS variables the boards use. */
export function applyBoardTheme(id: string) {
  if (typeof document === 'undefined') return;
  const theme = boardThemeById(id);
  const root = document.documentElement.style;
  root.setProperty('--board-light', theme.light);
  root.setProperty('--board-dark', theme.dark);
}

/** Square and coordinate colors for react-chessboard, following the theme. */
export const BOARD_SQUARE_STYLES = {
  darkSquareStyle: { backgroundColor: 'var(--board-dark)' },
  lightSquareStyle: { backgroundColor: 'var(--board-light)' },
  darkSquareNotationStyle: { color: 'var(--board-light)' },
  lightSquareNotationStyle: { color: 'var(--board-dark)' },
};
