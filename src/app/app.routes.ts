import { Routes } from '@angular/router';

export const routes: Routes = [

  {
    path: '',
    loadComponent: () =>
      import('./core/components/layout/main-layout').then(m => m.MainLayoutComponent),
    children: [
      // PUBLIC ROUTES
      {
        path: 'datagrid',
        loadComponent: () =>
          import('./pages/data_grid/datagrid').then(m => m.DataGridComponent),
      },
      {
        path: 'form',
        loadComponent: () =>
          import('./pages/form/form').then(m => m.FromComponent),
      }]
  }

];
