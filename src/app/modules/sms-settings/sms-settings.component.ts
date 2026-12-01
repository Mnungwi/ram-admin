import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import Swal from 'sweetalert2';

const PROVIDERS = [
  { id: '', label: '— SMS switched off —' },
  { id: 'beem', label: 'Beem Africa (beem.africa)' },
  { id: 'africastalking', label: "Africa's Talking (africastalking.com)" },
  { id: 'nextsms', label: 'NextSMS (nextsms.co.tz)' },
  { id: 'twilio', label: 'Twilio (twilio.com)' },
];

// Administration → SMS Settings: this client's SMS provider and keys, which
// SMS the system sends, the login code (OTP), a test SMS and the SMS log.
// Backend: routes/sms.routes.js, utils/sms.js.
@Component({
  selector: 'app-sms-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="page-header">
      <div>
        <h1 class="page-title">SMS Settings</h1>
        <p class="page-subtitle">The SMS provider for this company, which messages the system sends, and every SMS sent.</p>
      </div>
    </div>

    @if (loading()) {
      <div class="d-flex justify-content-center py-5"><div class="spinner-border text-primary"></div></div>
    } @else {
      <div class="row g-3 mb-3">
        <div class="col-md-4"><div class="sm-kpi" [class.ok]="configured()" [class.off]="!configured()">
          <span>Status</span><b>{{ configured() ? 'SMS is ON' : 'SMS is OFF' }}</b>
          <small>{{ configured() ? providerLabel(v['sms_provider']) : 'Choose a provider below' }}</small></div></div>
        <div class="col-md-4"><div class="sm-kpi"><span>Sent · last 30 days</span><b>{{ stats().sent }}</b></div></div>
        <div class="col-md-4"><div class="sm-kpi" [class.bad]="stats().failed"><span>Failed · last 30 days</span><b>{{ stats().failed }}</b></div></div>
      </div>

      <div class="row g-3">
        <div class="col-lg-7">
          <div class="card mb-3">
            <div class="card-header"><h6 class="fw-600 mb-0">1. Provider</h6></div>
            <div class="card-body">
              <div class="row g-2">
                <div class="col-md-6">
                  <label class="form-label small fw-bold">SMS provider</label>
                  <select class="form-select form-select-sm" [(ngModel)]="v['sms_provider']" [disabled]="!canEdit">
                    @for (p of providers; track p.id) { <option [value]="p.id">{{ p.label }}</option> }
                  </select>
                </div>
                <div class="col-md-3">
                  <label class="form-label small fw-bold">Sender ID</label>
                  <input class="form-control form-control-sm" [(ngModel)]="v['sms_sender_id']" placeholder="e.g. FARIDA" maxlength="11" [disabled]="!canEdit">
                </div>
                <div class="col-md-3">
                  <label class="form-label small fw-bold">Country code</label>
                  <input class="form-control form-control-sm" [(ngModel)]="v['sms_country_code']" placeholder="255" [disabled]="!canEdit">
                </div>

                @switch (v['sms_provider']) {
                  @case ('beem') {
                    <div class="col-md-6"><label class="form-label small fw-bold">API key</label><input class="form-control form-control-sm" [(ngModel)]="v['sms_beem_api_key']" autocomplete="off" [disabled]="!canEdit"></div>
                    <div class="col-md-6"><label class="form-label small fw-bold">Secret key</label><input type="password" class="form-control form-control-sm" [(ngModel)]="v['sms_beem_secret']" autocomplete="new-password" [disabled]="!canEdit"></div>
                  }
                  @case ('africastalking') {
                    <div class="col-md-6"><label class="form-label small fw-bold">Username</label><input class="form-control form-control-sm" [(ngModel)]="v['sms_at_username']" placeholder="sandbox for testing" [disabled]="!canEdit"></div>
                    <div class="col-md-6"><label class="form-label small fw-bold">API key</label><input type="password" class="form-control form-control-sm" [(ngModel)]="v['sms_at_api_key']" autocomplete="new-password" [disabled]="!canEdit"></div>
                  }
                  @case ('nextsms') {
                    <div class="col-md-6"><label class="form-label small fw-bold">Username</label><input class="form-control form-control-sm" [(ngModel)]="v['sms_nextsms_username']" [disabled]="!canEdit"></div>
                    <div class="col-md-6"><label class="form-label small fw-bold">Password</label><input type="password" class="form-control form-control-sm" [(ngModel)]="v['sms_nextsms_password']" autocomplete="new-password" [disabled]="!canEdit"></div>
                  }
                  @case ('twilio') {
                    <div class="col-md-4"><label class="form-label small fw-bold">Account SID</label><input class="form-control form-control-sm" [(ngModel)]="v['sms_twilio_sid']" [disabled]="!canEdit"></div>
                    <div class="col-md-4"><label class="form-label small fw-bold">Auth token</label><input type="password" class="form-control form-control-sm" [(ngModel)]="v['sms_twilio_token']" autocomplete="new-password" [disabled]="!canEdit"></div>
                    <div class="col-md-4"><label class="form-label small fw-bold">From number</label><input class="form-control form-control-sm" [(ngModel)]="v['sms_twilio_from']" placeholder="+1…" [disabled]="!canEdit"></div>
                  }
                }
              </div>
              <div class="small text-muted mt-2">Keys are stored on this company's server only and are shown masked (••••). Leave a masked field as it is to keep the saved key.
                The Sender ID must be approved by your provider.</div>
            </div>
          </div>

          <div class="card mb-3">
            <div class="card-header"><h6 class="fw-600 mb-0">2. Which SMS the system sends</h6></div>
            <div class="card-body">
              @for (c of categories(); track c.key) {
                <label class="sm-toggle">
                  <input type="checkbox" class="sm-check" [(ngModel)]="c.enabled" [disabled]="!canEdit">
                  <span>{{ c.label }}</span>
                </label>
              }
              <div class="small text-muted mt-2">SMS go to the phone number on the user's profile (and the technician's record for payments). Users without a phone number get the in-app notification only.</div>
              <hr>
              <label class="sm-toggle">
                <input type="checkbox" class="sm-check" [ngModel]="v['sms_otp_login'] === 'true'" (ngModelChange)="v['sms_otp_login'] = $event ? 'true' : 'false'" [disabled]="!canEdit">
                <span><b>Require a verification code at login (OTP)</b> — sent by SMS and email after the password</span>
              </label>
              @if (v['sms_otp_login'] === 'true') {
                <div class="alert alert-warning py-2 small mt-2 mb-0">Make sure SMS (or email) works first — send a test SMS — otherwise nobody can log in.</div>
              }
            </div>
          </div>

          @if (canEdit) {
            <button class="btn btn-primary" type="button" [disabled]="saving()" (click)="save()">
              @if (saving()) { <span class="spinner-border spinner-border-sm me-1"></span> } <i class="fa fa-save me-1"></i>Save SMS settings
            </button>
          }
        </div>

        <div class="col-lg-5">
          <div class="card mb-3">
            <div class="card-header"><h6 class="fw-600 mb-0">Send a test SMS</h6></div>
            <div class="card-body">
              <p class="small text-muted">Save the settings first, then send yourself a test.</p>
              <div class="input-group input-group-sm">
                <input class="form-control" [(ngModel)]="testPhone" placeholder="e.g. 0715 433 515">
                <button class="btn btn-outline-primary" type="button" [disabled]="testing() || !canEdit" (click)="sendTest()">
                  @if (testing()) { <span class="spinner-border spinner-border-sm"></span> } @else { <i class="fa fa-paper-plane me-1"></i> } Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card mt-3">
        <div class="card-header d-flex flex-wrap gap-2 align-items-center">
          <h6 class="fw-600 mb-0 me-auto">SMS log</h6>
          <select class="form-select form-select-sm w-auto" [(ngModel)]="logStatus" (ngModelChange)="loadLogs(1)">
            <option value="">All</option><option value="sent">Sent</option><option value="failed">Failed</option>
          </select>
          <input class="form-control form-control-sm w-auto" placeholder="Phone or text…" [(ngModel)]="logSearch" (keyup.enter)="loadLogs(1)">
        </div>
        <div class="table-responsive">
          <table class="table table-sm align-middle mb-0">
            <thead class="table-light"><tr><th>Time</th><th>To</th><th>Type</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>
              @for (l of logs(); track l.id) {
                <tr>
                  <td class="small text-nowrap">{{ l.createdAt | date:'dd MMM, HH:mm' }}</td>
                  <td class="small text-nowrap">+{{ l.phone }}@if (l.userName) { <div class="text-muted">{{ l.userName }}</div> }</td>
                  <td class="small">{{ l.category }}</td>
                  <td class="small" style="max-width:420px">{{ l.message }}</td>
                  <td>
                    @if (l.status === 'sent') { <span class="badge bg-success">Sent</span> }
                    @else { <span class="badge bg-danger" [title]="l.error">Failed</span><div class="small text-danger text-truncate" style="max-width:220px" [title]="l.error">{{ l.error }}</div> }
                  </td>
                </tr>
              } @empty { <tr><td colspan="5" class="text-center text-muted py-4">No SMS sent yet.</td></tr> }
            </tbody>
          </table>
        </div>
        @if (pages() > 1) {
          <div class="card-footer d-flex justify-content-between align-items-center">
            <button class="btn btn-sm btn-outline-secondary" [disabled]="page() <= 1" (click)="loadLogs(page() - 1)"><i class="fa fa-chevron-left"></i></button>
            <span class="small">Page {{ page() }} of {{ pages() }}</span>
            <button class="btn btn-sm btn-outline-secondary" [disabled]="page() >= pages()" (click)="loadLogs(page() + 1)"><i class="fa fa-chevron-right"></i></button>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    .fw-600 { font-weight: 600; }
    .sm-kpi { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; height: 100%; }
    .sm-kpi span { display: block; font-size: 12px; color: #6b7280; }
    .sm-kpi b { font-size: 20px; display: block; }
    .sm-kpi small { color: #6b7280; }
    .sm-kpi.ok { border-color: #86efac; background: #f0fdf4; } .sm-kpi.ok b { color: #15803d; }
    .sm-kpi.off { border-color: #fecaca; background: #fef2f2; } .sm-kpi.off b { color: #b91c1c; }
    .sm-kpi.bad b { color: #b91c1c; }
    .sm-toggle { display: flex; gap: 10px; align-items: flex-start; padding: 6px 0; cursor: pointer; font-size: 14px; }
    .sm-check { position: static !important; margin: 3px 0 0 !important; width: 16px; height: 16px; flex-shrink: 0; }
  `],
})
export class SmsSettingsComponent implements OnInit {
  private api = `${environment.apiUrl}/system/sms`;
  providers = PROVIDERS;
  loading = signal(true);
  saving = signal(false);
  testing = signal(false);
  configured = signal(false);
  stats = signal({ sent: 0, failed: 0 });
  categories = signal<{ key: string; label: string; enabled: boolean }[]>([]);
  v: Record<string, string> = {};
  testPhone = '';
  logs = signal<any[]>([]);
  page = signal(1);
  pages = signal(1);
  logStatus = '';
  logSearch = '';

  constructor(private http: HttpClient, public auth: AuthService) {}

  get canEdit(): boolean { return this.auth.hasPermission('settings:update'); }

  ngOnInit(): void {
    this.load();
    this.loadLogs(1);
  }

  providerLabel(id: string): string { return PROVIDERS.find((p) => p.id === id)?.label || id; }

  load(): void {
    this.http.get<any>(this.api).subscribe({
      next: (r) => {
        this.v = { ...(r?.data?.values || {}) };
        this.categories.set(r?.data?.categories || []);
        this.configured.set(!!r?.data?.configured);
        this.stats.set(r?.data?.stats || { sent: 0, failed: 0 });
        this.loading.set(false);
      },
      error: (e) => { this.loading.set(false); Swal.fire('Error', e?.error?.message || 'Could not load SMS settings', 'error'); },
    });
  }

  save(): void {
    this.saving.set(true);
    const categories = Object.fromEntries(this.categories().map((c) => [c.key, c.enabled]));
    this.http.put<any>(this.api, { values: this.v, categories }).subscribe({
      next: () => { this.saving.set(false); this.load(); Swal.fire({ icon: 'success', title: 'Saved', timer: 1300, showConfirmButton: false }); },
      error: (e) => { this.saving.set(false); Swal.fire('Error', e?.error?.message || 'Could not save', 'error'); },
    });
  }

  sendTest(): void {
    if (!this.testPhone.trim()) { Swal.fire('Phone number', 'Enter the number to send the test SMS to.', 'warning'); return; }
    this.testing.set(true);
    this.http.post<any>(`${this.api}/test`, { phone: this.testPhone }).subscribe({
      next: (r) => { this.testing.set(false); this.loadLogs(1); Swal.fire({ icon: 'success', title: 'Test SMS sent', text: r?.message }); },
      error: (e) => { this.testing.set(false); this.loadLogs(1); Swal.fire({ icon: 'error', title: 'SMS not sent', text: e?.error?.message || 'Failed' }); },
    });
  }

  loadLogs(page: number): void {
    const params: any = { page, limit: 20 };
    if (this.logStatus) params.status = this.logStatus;
    if (this.logSearch.trim()) params.search = this.logSearch.trim();
    this.http.get<any>(`${this.api}/logs`, { params }).subscribe({
      next: (r) => {
        this.logs.set(r?.data || []);
        this.page.set(r?.pagination?.page || page);
        this.pages.set(r?.pagination?.totalPages || 1);
      },
    });
  }
}
