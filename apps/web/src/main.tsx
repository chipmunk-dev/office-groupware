import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import { App } from './App';

const theme = createTheme({
  palette: {
    primary: { main: '#174866' },
    background: { default: '#f3f6f8', paper: '#fff' },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Malgun Gothic", "Noto Sans CJK KR", system-ui, sans-serif',
    h4: { fontWeight: 700 },
    h6: { fontWeight: 650 },
  },
});

const queryClient = new QueryClient();
const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing.');

createRoot(root).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </ThemeProvider>,
);
