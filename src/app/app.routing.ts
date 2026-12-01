import { NgModule } from '@angular/core';
import { Routes, RouterModule, PreloadAllModules } from '@angular/router';
import { PagesComponent } from './pages/pages.component';
import { BlankComponent } from './pages/blank/blank.component';
import { SearchComponent } from './pages/search/search.component';
import { NotFoundComponent } from './pages/errors/not-found/not-found.component';
import { authGuard, guestGuard, mustChangePasswordGuard, permissionGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    component: PagesComponent,
    canActivate: [authGuard, mustChangePasswordGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./modules/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent,
          ),
      },
      {
        path: 'clients',
        canActivate: [permissionGuard('client:view')],
        loadComponent: () =>
          import('./modules/clients/clients.component').then(
            (m) => m.ClientsComponent,
          ),
      },
      {
        path: 'projects',
        loadComponent: () =>
          import('./modules/projects/project-list/project-list.component').then(
            (m) => m.ProjectListComponent,
          ),
      },
      {
        // "New Project" in the menu → the project list with the create form open
        path: 'projects/new',
        canActivate: [permissionGuard('project:create')],
        data: { openNew: true },
        loadComponent: () =>
          import('./modules/projects/project-list/project-list.component').then(
            (m) => m.ProjectListComponent,
          ),
      },
      {
        // everything waiting for MY review / approval / signature
        path: 'approvals',
        loadComponent: () =>
          import('./modules/approvals/my-approvals.component').then(
            (m) => m.MyApprovalsComponent,
          ),
      },
      {
        path: 'store',
        canActivate: [permissionGuard('store:view')],
        loadComponent: () =>
          import('./modules/store/store-overview.component').then(
            (m) => m.StoreOverviewComponent,
          ),
      },
      {
        path: 'store/:tab',
        canActivate: [permissionGuard('store:view')],
        loadComponent: () =>
          import('./modules/store/store-overview.component').then(
            (m) => m.StoreOverviewComponent,
          ),
      },
      {
        path: 'projects/:id',
        loadComponent: () =>
          import(
            './modules/projects/project-detail/project-detail.component'
          ).then((m) => m.ProjectDetailComponent),
        children: [
          { path: '', redirectTo: 'overview', pathMatch: 'full' },
          {
            path: 'overview',
            loadComponent: () =>
              import(
                './modules/projects/tabs/overview/overview.component'
              ).then((m) => m.OverviewComponent),
          },
          {
            path: 'activities',
            canActivate: [permissionGuard('activity:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/activities/activities.component'
              ).then((m) => m.ActivitiesComponent),
          },
          {
            path: 'procurement',
            canActivate: [permissionGuard('procurement:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/procurement/procurement.component'
              ).then((m) => m.ProcurementComponent),
          },
          {
            path: 'finance',
            canActivate: [permissionGuard('finance:view')],
            loadComponent: () =>
              import('./modules/projects/tabs/finance/finance.component').then(
                (m) => m.FinanceComponent,
              ),
          },
          // Reports sasa ni sub-tab ndani ya Documents
          { path: 'reports', redirectTo: 'documents?category=Report', pathMatch: 'full' },
          {
            path: 'documents',
            canActivate: [permissionGuard('document:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/documents/documents.component'
              ).then((m) => m.DocumentsComponent),
          },
          {
            path: 'letters',
            canActivate: [permissionGuard('letter:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/letters/letters.component'
              ).then((m) => m.LettersComponent),
          },
          {
            path: 'gallery',
            loadComponent: () =>
              import(
                './modules/projects/tabs/gallery/gallery.component'
              ).then((m) => m.GalleryComponent),
          },
          // Team sasa ni sehemu ndani ya Settings
          { path: 'team', redirectTo: 'settings?section=team', pathMatch: 'full' },
          {
            path: 'project-technicians',
            canActivate: [permissionGuard('technician:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/project-technicians/project-technicians.component'
              ).then((m) => m.ProjectTechniciansComponent),
          },
          // Storekeepers sasa ni sehemu ndani ya Settings
          { path: 'project-storekeepers', redirectTo: 'settings?section=storekeepers', pathMatch: 'full' },
          {
            path: 'subcontractors',
            canActivate: [permissionGuard('subcontractor:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/subcontractors/subcontractors.component'
              ).then((m) => m.SubcontractorsComponent),
          },
          {
            path: 'safety',
            canActivate: [permissionGuard('safety:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/safety/safety.component'
              ).then((m) => m.SafetyComponent),
          },

          {
            path: 'settings',
            canActivate: [permissionGuard('project:update')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/settings/settings.component'
              ).then((m) => m.SettingsComponent),
          },
          {
            path: 'requisitions',
            canActivate: [permissionGuard('requisition:view')],
            loadComponent: () =>
              import(
                './modules/projects/tabs/requisitions/requisitions.component'
              ).then((m) => m.RequisitionsComponent),
          },
          {
            path: 'lpo',
            canActivate: [permissionGuard('lpo:view')],
            loadComponent: () =>
              import('./modules/projects/tabs/lpo/lpo.component').then(
                (m) => m.LpoComponent,
              ),
          },
        ],
      },
      {
        path: 'letters',
        canActivate: [permissionGuard('letter:view')],
        loadChildren: () =>
          import('./modules/letters/letters.routes').then(
            (m) => m.letterRoutes,
          ),
      },
      {
        path: 'letter-template',
        canActivate: [permissionGuard('settings:update')],
        loadComponent: () =>
          import('./modules/letter-template/letter-template.component').then(
            (m) => m.LetterTemplateComponent,
          ),
      },
      {
        path: 'users/:id/access',
        canActivate: [permissionGuard('user:view')],
        loadComponent: () => import('./modules/users/user-access.component').then((m) => m.UserAccessComponent),
      },
      {
        path: 'users',
        canActivate: [permissionGuard('user:view')],
        loadComponent: () =>
          import('./modules/users/users-list.component').then(
            (m) => m.UsersListComponent,
          ),
      },
      {
        path: 'storekeepers',
        canActivate: [permissionGuard('project:view')],
        loadComponent: () =>
          import('./modules/storekeepers/storekeepers.component').then(
            (m) => m.StorekeepersComponent,
          ),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./modules/profile-page/profile-page.component').then(
            (m) => m.ProfilePageComponent,
          ),
      },
      {
        path: 'phase',
        canActivate: [permissionGuard('project:view')],
        loadComponent: () =>
          import('./modules/phase/phases.component').then(
            (m) => m.PhasesComponent,
          ),
      },
      {
        path: 'activity-types',
        canActivate: [permissionGuard('activity_type:view')],
        loadComponent: () =>
          import('./modules/activity-types/activity-types.component').then(
            (m) => m.ActivityTypesComponent,
          ),
      },
      {
        path: 'workflow-settings',
        canActivate: [permissionGuard('role:view')],
        loadComponent: () =>
          import('./modules/workflow-settings/workflow-settings.component').then(
            (m) => m.WorkflowSettingsComponent,
          ),
      },
      {
        path: 'sms-settings',
        canActivate: [permissionGuard('settings:view')],
        loadComponent: () =>
          import('./modules/sms-settings/sms-settings.component').then(
            (m) => m.SmsSettingsComponent,
          ),
      },
      {
        path: 'stakeholders',
        canActivate: [permissionGuard('stakeholder:view')],
        loadComponent: () =>
          import('./modules/stakeholders/stakeholders.component').then(
            (m) => m.StakeholdersComponent,
          ),
      },
      {
        path: 'roles',
        canActivate: [permissionGuard('role:view')],
        loadComponent: () =>
          import('./modules/roles/roles.component').then(
            (m) => m.RolesComponent,
          ),
      },
      {
        path: 'suppliers',
        canActivate: [permissionGuard('supplier:view')],
        loadComponent: () =>
          import('./modules/suppliers/suppliers.component').then(
            (m) => m.SuppliersComponent,
          ),
      },
      {
        path: 'suppliers/:id/ledger',
        canActivate: [permissionGuard('supplier:view')],
        loadComponent: () =>
          import('./modules/suppliers/supplier-ledger/supplier-ledger.component').then(
            (m) => m.SupplierLedgerComponent,
          ),
      },
      {
        path: 'products',
        canActivate: [permissionGuard('product:view')],
        loadComponent: () =>
          import('./modules/products/products.component').then(
            (m) => m.ProductsComponent,
          ),
      },
      {
        path: 'technicians',
        canActivate: [permissionGuard('technician:view')],
        loadComponent: () =>
          import('./modules/technicians/technicians.component').then(
            (m) => m.TechniciansComponent,
          ),
      },
      {
        path: 'events',
        loadComponent: () =>
          import('./modules/events/events.component').then((m) => m.EventsComponent),
      },
      {
        path: 'job-rates',
        canActivate: [permissionGuard('finance:view')],
        loadComponent: () =>
          import('./modules/job-rates/job-rates.component').then(
            (m) => m.JobRatesComponent,
          ),
      },
      {
        path: 'expense-categories',
        loadComponent: () =>
          import(
            './modules/expense-categories/expense-categories.component'
          ).then((m) => m.ExpenseCategoriesComponent),
      },
      {
        path: 'website-projects',
        canActivate: [permissionGuard('website:view')],
        loadComponent: () =>
          import('./modules/website-projects/website-projects.component').then(
            (m) => m.WebsiteProjectsComponent,
          ),
      },
      {
        path: 'website-gallery',
        canActivate: [permissionGuard('website:view')],
        loadComponent: () =>
          import('./modules/website-gallery/website-gallery.component').then(
            (m) => m.WebsiteGalleryComponent,
          ),
      },
      {
        path: 'website-seo',
        canActivate: [permissionGuard('website:view')],
        loadComponent: () =>
          import('./modules/website-seo/website-seo.component').then(
            (m) => m.WebsiteSeoComponent,
          ),
      },
      {
        path: 'website-content',
        canActivate: [permissionGuard('website:view')],
        loadComponent: () =>
          import('./modules/website-content/website-content.component').then(
            (m) => m.WebsiteContentComponent,
          ),
      },
      {
        path: 'contact-inbox',
        canActivate: [permissionGuard('inquiry:view')],
        loadComponent: () =>
          import('./modules/contact-inbox/contact-inbox.component').then(
            (m) => m.ContactInboxComponent,
          ),
      },
      {
        path: 'audit-logs',
        canActivate: [permissionGuard('audit:view')],
        loadComponent: () =>
          import('./modules/audit-logs/audit-logs.component').then(
            (m) => m.AuditLogsComponent,
          ),
      },
      {
        path: 'appearance',
        canActivate: [permissionGuard('settings:update')],
        loadComponent: () =>
          import('./modules/appearance/appearance.component').then(
            (m) => m.AppearanceComponent,
          ),
      },
      {
        path: 'blank',
        component: BlankComponent,
        data: { breadcrumb: 'Blank page' },
      },
      {
        path: 'search',
        component: SearchComponent,
        data: { breadcrumb: 'Search' },
      },
    ],
  },
  // Auth routes stay OUTSIDE PagesComponent (no sidebar/header on login screen)
  {
    path: 'login',
    loadChildren: () =>
      import('./pages/login/login.module').then((m) => m.LoginModule),
  },
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./modules/auth-pages/forgot-password.component').then(
        (m) => m.ForgotPasswordComponent,
      ),
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./modules/auth-pages/reset-password.component').then(
        (m) => m.ResetPasswordComponent,
      ),
  },
  {
    path: 'force-change-password',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./modules/auth-pages/force-change-password.component').then(
        (m) => m.ForceChangePasswordComponent,
      ),
  },
  { path: '**', component: NotFoundComponent },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      preloadingStrategy: PreloadAllModules,
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}
