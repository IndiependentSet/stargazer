/* Admin entry: the handles and pictures players have reported, at /reports.html. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { AdminPage } from './app/admin/AdminPage';
import { ReportsScreen } from './screens/Reports/ReportsScreen';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <AdminPage current="reports"><ReportsScreen /></AdminPage>
  </StrictMode>,
);
