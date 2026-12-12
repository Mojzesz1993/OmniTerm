export interface TerminalThemeColors {
  background: string;
  foreground: string;
  cursor: string;
  cursorAccent: string;
  selectionBackground: string;
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
}

export interface AppTheme {
  id: string;
  name: string;
  isLight?: boolean;
  ui: {
    bgPrimary: string;
    bgSecondary: string;
    bgTertiary: string;
    bgElevated: string;
    bgHover: string;
    border: string;
    borderStrong: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentHover: string;
    accentSoft: string;
    success: string;
    warning: string;
    danger: string;
  };
  terminal: TerminalThemeColors;
}

export const THEMES: AppTheme[] = [
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    ui: {
      bgPrimary: '#13151f',
      bgSecondary: '#1a1d2b',
      bgTertiary: '#212536',
      bgElevated: '#272c42',
      bgHover: '#2d334c',
      border: '#2c324a',
      borderStrong: '#3d4566',
      textPrimary: '#e4e8fb',
      textSecondary: '#a9b1d6',
      textMuted: '#687199',
      accent: '#7aa2f7',
      accentHover: '#8db3ff',
      accentSoft: 'rgba(122, 162, 247, 0.16)',
      success: '#9ece6a',
      warning: '#e0af68',
      danger: '#f7768e',
    },
    terminal: {
      background: '#13151f',
      foreground: '#c0caf5',
      cursor: '#7aa2f7',
      cursorAccent: '#13151f',
      selectionBackground: 'rgba(122, 162, 247, 0.30)',
      black: '#15161e',
      red: '#f7768e',
      green: '#9ece6a',
      yellow: '#e0af68',
      blue: '#7aa2f7',
      magenta: '#bb9af7',
      cyan: '#7dcfff',
      white: '#a9b1d6',
      brightBlack: '#414868',
      brightRed: '#ff899d',
      brightGreen: '#b9f27c',
      brightYellow: '#f5c378',
      brightBlue: '#8db3ff',
      brightMagenta: '#d0b5ff',
      brightCyan: '#99dcff',
      brightWhite: '#e4e8fb',
    },
  },
  {
    id: 'dracula',
    name: 'Dracula',
    ui: {
      bgPrimary: '#1e1f29',
      bgSecondary: '#252734',
      bgTertiary: '#2d3040',
      bgElevated: '#36394d',
      bgHover: '#41455c',
      border: '#3b3f54',
      borderStrong: '#525773',
      textPrimary: '#f8f8f2',
      textSecondary: '#c7cadb',
      textMuted: '#7c82a3',
      accent: '#bd93f9',
      accentHover: '#cca8ff',
      accentSoft: 'rgba(189, 147, 249, 0.16)',
      success: '#50fa7b',
      warning: '#ffb86c',
      danger: '#ff5555',
    },
    terminal: {
      background: '#1e1f29',
      foreground: '#f8f8f2',
      cursor: '#bd93f9',
      cursorAccent: '#1e1f29',
      selectionBackground: 'rgba(189, 147, 249, 0.32)',
      black: '#21222c',
      red: '#ff5555',
      green: '#50fa7b',
      yellow: '#f1fa8c',
      blue: '#bd93f9',
      magenta: '#ff79c6',
      cyan: '#8be9fd',
      white: '#f8f8f2',
      brightBlack: '#6272a4',
      brightRed: '#ff6e6e',
      brightGreen: '#69ff94',
      brightYellow: '#ffffa5',
      brightBlue: '#d6acff',
      brightMagenta: '#ff92df',
      brightCyan: '#a4ffff',
      brightWhite: '#ffffff',
    },
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    ui: {
      bgPrimary: '#181825',
      bgSecondary: '#1e1e2e',
      bgTertiary: '#26263a',
      bgElevated: '#313244',
      bgHover: '#3b3d54',
      border: '#34364a',
      borderStrong: '#494c66',
      textPrimary: '#cdd6f4',
      textSecondary: '#a6adc8',
      textMuted: '#6c7086',
      accent: '#89b4fa',
      accentHover: '#a2c5ff',
      accentSoft: 'rgba(137, 180, 250, 0.16)',
      success: '#a6e3a1',
      warning: '#f9e2af',
      danger: '#f38ba8',
    },
    terminal: {
      background: '#181825',
      foreground: '#cdd6f4',
      cursor: '#f5e0dc',
      cursorAccent: '#181825',
      selectionBackground: 'rgba(137, 180, 250, 0.28)',
      black: '#45475a',
      red: '#f38ba8',
      green: '#a6e3a1',
      yellow: '#f9e2af',
      blue: '#89b4fa',
      magenta: '#cba6f7',
      cyan: '#94e2d5',
      white: '#bac2de',
      brightBlack: '#585b70',
      brightRed: '#f38ba8',
      brightGreen: '#a6e3a1',
      brightYellow: '#f9e2af',
      brightBlue: '#89b4fa',
      brightMagenta: '#cba6f7',
      brightCyan: '#94e2d5',
      brightWhite: '#cdd6f4',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    ui: {
      bgPrimary: '#242933',
      bgSecondary: '#2e3440',
      bgTertiary: '#353c4a',
      bgElevated: '#3b4252',
      bgHover: '#434c5e',
      border: '#3e4656',
      borderStrong: '#4c566a',
      textPrimary: '#eceff4',
      textSecondary: '#d8dee9',
      textMuted: '#8892a4',
      accent: '#88c0d0',
      accentHover: '#9fd0de',
      accentSoft: 'rgba(136, 192, 208, 0.16)',
      success: '#a3be8c',
      warning: '#ebcb8b',
      danger: '#bf616a',
    },
    terminal: {
      background: '#242933',
      foreground: '#d8dee9',
      cursor: '#88c0d0',
      cursorAccent: '#242933',
      selectionBackground: 'rgba(136, 192, 208, 0.30)',
      black: '#3b4252',
      red: '#bf616a',
      green: '#a3be8c',
      yellow: '#ebcb8b',
      blue: '#81a1c1',
      magenta: '#b48ead',
      cyan: '#88c0d0',
      white: '#e5e9f0',
      brightBlack: '#4c566a',
      brightRed: '#d0747d',
      brightGreen: '#b5d09e',
      brightYellow: '#f3d89f',
      brightBlue: '#93b3d3',
      brightMagenta: '#c7a0c0',
      brightCyan: '#8fbcbb',
      brightWhite: '#eceff4',
    },
  },
  {
    id: 'omni-light',
    name: 'Omni Light',
    isLight: true,
    ui: {
      bgPrimary: '#f6f8fc',
      bgSecondary: '#ffffff',
      bgTertiary: '#edf1f7',
      bgElevated: '#e4eaf3',
      bgHover: '#dce4f0',
      border: '#d5deec',
      borderStrong: '#b9c6db',
      textPrimary: '#1a202c',
      textSecondary: '#4a5568',
      textMuted: '#718096',
      accent: '#2563eb',
      accentHover: '#1d4ed8',
      accentSoft: 'rgba(37, 99, 235, 0.12)',
      success: '#15803d',
      warning: '#b45309',
      danger: '#dc2626',
    },
    terminal: {
      background: '#ffffff',
      foreground: '#1e293b',
      cursor: '#2563eb',
      cursorAccent: '#ffffff',
      selectionBackground: 'rgba(37, 99, 235, 0.22)',
      black: '#1e293b',
      red: '#dc2626',
      green: '#16a34a',
      yellow: '#ca8a04',
      blue: '#2563eb',
      magenta: '#9333ea',
      cyan: '#0891b2',
      white: '#cbd5e1',
      brightBlack: '#64748b',
      brightRed: '#ef4444',
      brightGreen: '#22c55e',
      brightYellow: '#eab308',
      brightBlue: '#3b82f6',
      brightMagenta: '#a855f7',
      brightCyan: '#06b6d4',
      brightWhite: '#f8fafc',
    },
  },
];

export const TAB_COLORS = [
  '#7aa2f7',
  '#9ece6a',
  '#bb9af7',
  '#e0af68',
  '#f7768e',
  '#7dcfff',
  '#ff9e64',
  '#2ac3de',
];

export function getThemeById(id: string): AppTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
