import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.isLoggedIn() ? true : router.createUrlTree(['/login']);
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return !auth.isLoggedIn() ? true : router.createUrlTree(['/']);
};

export const permissionGuard =
  (permission: string): CanActivateFn =>
  (route) => {
    const auth = inject(AuthService);
    const router = inject(Router);

    // Ndani ya /projects/:id/... → tumia ruhusa za project hiyo (grant/deny binafsi za project)
    const projectId = route.pathFromRoot
      .map((r) => (r.routeConfig?.path === 'projects/:id' ? r.paramMap.get('id') : null))
      .find(Boolean);
    if (projectId && auth.projectScopeId() !== projectId) {
      const http = inject(HttpClient);
      return http.get<any>(`${environment.apiUrl}/projects/${projectId}`).pipe(
        map((res) => {
          auth.setProjectScope(projectId, res?.data?.permissions || []);
          return auth.hasPermission(permission) ? true : router.createUrlTree(['/projects', projectId]);
        }),
        catchError(() => of(router.createUrlTree(['/projects']))),
      );
    }
    return auth.hasPermission(permission) ? true : router.createUrlTree(projectId ? ['/projects', projectId] : ['/']);
  };

// Blocks access to the app until a user with a temporary/admin-reset password
// has set a new one. `/force-change-password` itself is a sibling route
// outside this guard's scope, so it's always reachable.
export const mustChangePasswordGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.currentUser()?.mustChangePassword
    ? router.createUrlTree(['/force-change-password'])
    : true;
};

// import { inject } from '@angular/core';
// import { CanActivateFn, Router } from '@angular/router';
// import { AuthService } from '../services/auth.service';

// // Protects all pages — redirects to StartNG's /login path
// export const authGuard: CanActivateFn = () => {
//   const auth   = inject(AuthService);
//   const router = inject(Router);
//   if (auth.isLoggedIn()) return true;
//   router.navigate(['/login']);
//   return false;
// };

// // Prevents logged-in users from seeing the login page
// export const guestGuard: CanActivateFn = () => {
//   const auth   = inject(AuthService);
//   const router = inject(Router);
//   if (!auth.isLoggedIn()) return true;
//   router.navigate(['/']);
//   return false;
// };

// export const permissionGuard = (permission: string): CanActivateFn => () => {
//   const auth   = inject(AuthService);
//   const router = inject(Router);
//   if (auth.hasPermission(permission)) return true;
//   router.navigate(['/']);
//   return false;
// };
