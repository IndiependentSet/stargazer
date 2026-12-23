/* Admin entry: the level generator playground, at /playground.html. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { AdminPage } from './app/admin/AdminPage';
import { PLAYGROUND_OPEN } from './app/admin/openPlayground';
import { PlaygroundScreen } from './screens/Playground/PlaygroundScreen';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <AdminPage current="playground" open={PLAYGROUND_OPEN}><PlaygroundScreen recipes={!PLAYGROUND_OPEN} /></AdminPage>
  </StrictMode>,
);
