import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/rye';
import '@fontsource/special-elite';
import '@fontsource-variable/inter';
import './index.css';
import { App } from './App';
import { RouteAnnouncer } from './components/RouteAnnouncer';
import { AuthProvider } from './context/AuthContext';
import { UiProvider } from './context/UiContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <UiProvider>
          <RouteAnnouncer />
          <App />
        </UiProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
