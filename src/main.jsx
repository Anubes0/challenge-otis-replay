import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Bootstrap entra só como CSS (grid, formulários, utilitários). As interações ficam com o React,
// sem os plugins JS do Bootstrap disputando o mesmo DOM.
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.min.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import './estilos/replay.css';

import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
