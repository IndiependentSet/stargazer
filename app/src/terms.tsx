import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { LegalPage } from './app/legal/LegalPage';
import { TERMS } from './app/legal/terms';

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><LegalPage doc={TERMS} /></StrictMode>);
