import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { LegalPage } from './app/legal/LegalPage';
import { PRIVACY } from './app/legal/privacy';

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><LegalPage doc={PRIVACY} /></StrictMode>);
