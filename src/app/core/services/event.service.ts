import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiService } from './api.service';

export type EventType = 'meeting' | 'site_visit' | 'inspection' | 'delivery' | 'deadline' | 'task' | 'reminder' | 'other';
export type EventStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type EventPriority = 'low' | 'normal' | 'high' | 'urgent';
export type LogKind = 'instruction' | 'comment' | 'action' | 'status' | 'system';

/** Rangi + icon za kila aina ya event (kalenda, chips, detail) */
export const EVENT_TYPE_META: Record<EventType, { label: string; icon: string; color: string; soft: string }> = {
  meeting: { label: 'Meeting', icon: 'fa-people-group', color: '#6366f1', soft: '#eef2ff' },
  site_visit: { label: 'Site visit', icon: 'fa-person-walking', color: '#0ea5e9', soft: '#e0f2fe' },
  inspection: { label: 'Inspection', icon: 'fa-clipboard-check', color: '#14b8a6', soft: '#ccfbf1' },
  delivery: { label: 'Delivery', icon: 'fa-truck', color: '#f59e0b', soft: '#fef3c7' },
  deadline: { label: 'Deadline', icon: 'fa-flag-checkered', color: '#ef4444', soft: '#fee2e2' },
  task: { label: 'Task', icon: 'fa-list-check', color: '#8b5cf6', soft: '#ede9fe' },
  reminder: { label: 'Reminder', icon: 'fa-bell', color: '#ec4899', soft: '#fce7f3' },
  other: { label: 'Other', icon: 'fa-circle-dot', color: '#64748b', soft: '#f1f5f9' },
};

export const EVENT_STATUS_META: Record<EventStatus, { label: string; color: string; icon: string }> = {
  scheduled: { label: 'Scheduled', color: '#3b82f6', icon: 'fa-calendar' },
  in_progress: { label: 'In progress', color: '#f59e0b', icon: 'fa-spinner' },
  completed: { label: 'Completed', color: '#16a34a', icon: 'fa-circle-check' },
  cancelled: { label: 'Cancelled', color: '#94a3b8', icon: 'fa-ban' },
};

export const EVENT_PRIORITY_META: Record<EventPriority, { label: string; color: string }> = {
  low: { label: 'Low', color: '#94a3b8' },
  normal: { label: 'Normal', color: '#3b82f6' },
  high: { label: 'High', color: '#f97316' },
  urgent: { label: 'Urgent', color: '#dc2626' },
};

@Injectable({ providedIn: 'root' })
export class EventService extends ApiService {
  constructor(http: HttpClient) {
    super(http);
  }

  list(params?: any) {
    return this.get<any>('/events', params);
  }
  getOne(id: string) {
    return this.get<any>(`/events/${id}`);
  }
  create(data: any) {
    return this.post<any>('/events', data);
  }
  update(id: string, data: any) {
    return this.put<any>(`/events/${id}`, data);
  }
  delete(id: string) {
    return this.remove<any>(`/events/${id}`);
  }
  setStatus(id: string, status: EventStatus, note?: string) {
    return this.patch<any>(`/events/${id}/status`, { status, note });
  }
  respond(id: string, status: 'pending' | 'acknowledged' | 'done') {
    return this.post<any>(`/events/${id}/respond`, { status });
  }
  addLog(id: string, data: { kind: LogKind; body?: string; parentId?: string | null; attachmentIds?: string[]; hasFiles?: boolean }) {
    return this.post<any>(`/events/${id}/logs`, data);
  }
  updateLog(id: string, logId: string, body: string) {
    return this.put<any>(`/events/${id}/logs/${logId}`, { body });
  }
  deleteLog(id: string, logId: string) {
    return this.remove<any>(`/events/${id}/logs/${logId}`);
  }
  attachmentPicker(params: { eventId?: string; projectId?: string; search?: string }) {
    return this.get<any>('/events/attachment-picker', params);
  }
  /** Watumiaji wote; ukipitisha projectId, kila mmoja ana inTeam/teamRole */
  users(projectId?: string) {
    return this.get<any>('/events/users', { projectId });
  }
}
