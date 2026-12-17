import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './lib/toast';

async function bootstrap() {
  if (import.meta.env.VITE_DEMO_MODE === '1') {
    const { installDemoBackend } = await import('./demo/backend');
    installDemoBackend();
  }
  const basename = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || '/';
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter basename={basename === '/' ? undefined : basename}>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </StrictMode>,
  );
}

bootstrap();
