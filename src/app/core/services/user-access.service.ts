import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiService } from './api.service';

export type ProjectLevel = 'full' | 'summary' | 'none' | 'inherit';
export type OverrideType = 'grant' | 'deny' | null;

/** Ruhusa binafsi za mtumiaji (juu ya role yake) — za jumla au kwa project moja */
@Injectable({ providedIn: 'root' })
export class UserAccessService extends ApiService {
  constructor(http: HttpClient) {
    super(http);
  }

  getAccess(userId: string) {
    return this.get<any>(`/users/${userId}/access`);
  }
  getPermissions(userId: string, projectId?: string | null) {
    return this.get<any>(`/users/${userId}/access/permissions`, { projectId: projectId || undefined });
  }
  setPermission(userId: string, permissions: string[], type: OverrideType, projectId?: string | null) {
    return this.put<any>(`/users/${userId}/access/permissions`, { permissions, type, projectId: projectId || null });
  }
  setProjectLevel(userId: string, projectId: string, level: ProjectLevel) {
    return this.put<any>(`/users/${userId}/access/projects/${projectId}`, { level });
  }
  resetOverrides(userId: string, scope?: { projectId?: string; global?: boolean }) {
    const q = scope?.global ? '?scope=global' : scope?.projectId ? `?projectId=${scope.projectId}` : '';
    return this.remove<any>(`/users/${userId}/access/overrides${q}`);
  }
}
