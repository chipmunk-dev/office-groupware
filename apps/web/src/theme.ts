import { createTheme } from '@mui/material';

export const theme = createTheme({
  palette: {
    primary: { main: '#16624d', dark: '#104a3b', light: '#e6f2ec', contrastText: '#fff' },
    background: { default: '#f4f6f3', paper: '#fff' },
    text: { primary: '#172a23', secondary: '#53665d' },
    divider: '#dce5de',
    success: { main: '#246946' },
    warning: { main: '#87580d' },
    error: { main: '#ab332f' },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Noto Sans KR Variable", "Malgun Gothic", system-ui, sans-serif',
    h4: { fontSize: 'clamp(1.75rem, 3vw, 2.25rem)', fontWeight: 750, letterSpacing: '-0.055em', lineHeight: 1.3 },
    h6: { fontWeight: 700, letterSpacing: '-0.034em' },
    body1: { lineHeight: 1.65 },
    body2: { lineHeight: 1.6 },
    button: { fontWeight: 650, letterSpacing: '-0.018em', textTransform: 'none' },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        'a:focus-visible, button:focus-visible': { outline: '2px solid #33876e', outlineOffset: 3 },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 9, paddingInline: 15, minHeight: 40 },
        outlined: { borderColor: '#b7cec0' },
      },
    },
    MuiPaper: {
      styleOverrides: {
        outlined: { borderColor: '#dce5de' },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        notchedOutline: { borderColor: '#c8d6cd' },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: '#e5ebe6' },
        head: { backgroundColor: '#f4f7f4', color: '#4c6056', fontWeight: 700 },
      },
    },
    MuiTableRow: {
      styleOverrides: { root: { '&:last-child td, &:last-child th': { borderBottom: 0 } } },
    },
    MuiAlert: {
      styleOverrides: { root: { alignItems: 'center' } },
    },
  },
});
