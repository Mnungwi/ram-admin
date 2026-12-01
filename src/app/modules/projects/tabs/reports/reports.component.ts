import { Component, OnInit, AfterViewInit, OnDestroy, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { ProjectService, PhaseService, DocumentService } from '../../../../core/services/domain.services';
import { AuthService } from '../../../../core/services/auth.service';
import { Phase } from '../../../../core/models/index';
import Swal from 'sweetalert2';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

// Reports zinasomwa kutoka Documents (category = 'Report').
// Component hii ni ya kuonyesha tu (summary, by phase, by type, gantt);
// kuongeza/kuhariri/kufuta/preview/versions hufanywa na modal za DocumentsComponent kupitia (action).
const DOC_CATEGORY = 'Report';

export type ReportAction = 'edit' | 'delete' | 'preview' | 'download' | 'versions';
export interface ReportActionEvent {
  type: ReportAction;
  doc?: any;
}

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reports.component.html',
  styleUrls: ['./reports.component.css'],
})
export class ReportsComponent implements OnInit, AfterViewInit, OnDestroy {
  /** Ikiwekwa (mfano kutoka Documents), inatumika badala ya route param. */
  @Input() projectId = '';
  /** Ombi la kitendo (add/edit/delete/preview/...) ambalo parent (Documents) hulishughulikia. */
  @Output() action = new EventEmitter<ReportActionEvent>();
  loading = false;
  activeTab = 'summary';
  reports: any[] = [];
  filteredReports: any[] = [];
  phases: Phase[] = [];
  searchTerm = '';
  filterPhase = 'All Phases';
  filterType = 'All Report Types';
  filterStatus = 'All Status';
  startDate = '';
  endDate = '';
  currentPage = 1;
  pageSize = 8;
  expandedPhases: Set<string> = new Set();
  private charts: Chart[] = [];

  allPhasesForView: any[] = [];
  pagedReports: any[] = [];
  pages: number[] = [];
  upcomingReportsList: any[] = [];
  latestReportsList: any[] = [];

  reportTypes = [
    'Progress Report',
    'Test Report',
    'RFI Report',
    'Inspection Report',
    'Completion Report',
    'Environmental Report',
  ];
  reportTypeMeta = [
    { type: 'Progress Report', name: 'Progress Reports', desc: 'Track overall project progress', color: '#3b82f6', icon: 'fa-chart-line' },
    { type: 'Test Report', name: 'Test Reports', desc: 'Quality and material test results', color: '#22c55e', icon: 'fa-flask' },
    { type: 'RFI Report', name: 'RFI Reports', desc: 'Request for Information', color: '#f59e0b', icon: 'fa-question-circle' },
    { type: 'Inspection Report', name: 'Inspection Reports', desc: 'Site inspection and compliance', color: '#a855f7', icon: 'fa-search' },
    { type: 'Completion Report', name: 'Completion Reports', desc: 'Project completion and handover', color: '#ef4444', icon: 'fa-flag-checkered' },
    { type: 'Environmental Report', name: 'Environmental Reports', desc: 'Environmental compliance and impact', color: '#0d9488', icon: 'fa-leaf' },
  ];
  statuses = ['Completed', 'In Progress', 'Pending', 'Overdue'];

  get totalReports() { return this.filteredReports.length; }
  get completedReports() { return this.filteredReports.filter(r => r.status === 'Completed').length; }
  get inProgressReports() { return this.filteredReports.filter(r => r.status === 'In Progress').length; }
  get pendingReports() { return this.filteredReports.filter(r => r.status === 'Pending').length; }
  get overdueReports() { return this.filteredReports.filter(r => r.status === 'Overdue').length; }

  pct(n: number): string {
    return this.totalReports ? ((n / this.totalReports) * 100).toFixed(2) : '0.00';
  }

  constructor(
    private route: ActivatedRoute,
    private projectSvc: ProjectService,
    private phaseSvc: PhaseService,
    private docSvc: DocumentService,
    public auth: AuthService,
  ) {}

  project: any = null;

  ngOnInit() {
    if (this.projectId) {
      this.init();
      return;
    }
    this.route.parent?.params.subscribe((params) => {
      this.projectId = params['id'];
      this.init();
    });
  }

  private init() {
    this.load();
    this.loadPhases();
    this.loadProject();
  }

  loadProject() {
    if (!this.projectId) return;
    this.projectSvc.getOne(this.projectId).subscribe({
      next: (res: any) => {
        this.project = res.data?.project || res.data;
      }
    });
  }

  get projectDaysRemaining(): number {
    if (!this.project?.endDate) return 0;
    const end = new Date(this.project.endDate).getTime();
    const now = new Date().getTime();
    const diff = Math.ceil((end - now) / (1000 * 3600 * 24));
    return diff > 0 ? diff : 0;
  }

  /** Pakua documents zote za category 'Report' (backend ina limit ya 100 kwa page). */
  private fetchReportDocs() {
    const params = { category: DOC_CATEGORY, limit: 100 };
    const extract = (res: any) => res?.data?.rows || res?.data?.documents || res?.data || [];
    return this.docSvc.getAll(this.projectId, { ...params, page: 1 }).pipe(
      switchMap((first: any) => {
        const totalPages = first?.pagination?.totalPages || 1;
        if (totalPages <= 1) return of(extract(first));
        const rest = Array.from({ length: totalPages - 1 }, (_, i) =>
          this.docSvc.getAll(this.projectId, { ...params, page: i + 2 }).pipe(map(extract)),
        );
        return forkJoin(rest).pipe(map((pages: any[]) => [...extract(first), ...pages.flat()]));
      }),
      catchError(() => of([])),
    );
  }

  private progressFor(status: string): number {
    const m: any = { Completed: 100, 'In Progress': 50, Pending: 0, Overdue: 0 };
    return m[status] ?? 0;
  }

  private stripHtml(html: string): string {
    if (!html) return '';
    const div = document.createElement('div');
    div.innerHTML = html;
    return (div.textContent || '').trim();
  }

  private mapDoc(d: any) {
    const status = d.status || 'Completed';
    const submittedOn = d.submittedOn ? String(d.submittedOn).split('T')[0] : '';
    return {
      id: d.id,
      reportNo: `REP-${d.id.substring(0, 6).toUpperCase()}`,
      title: d.title || d.fileName,
      type: d.reportType ? `${d.reportType} Report` : 'Progress Report',
      reportType: d.reportType || '',
      subject: this.stripHtml(d.description) || d.title || 'Project Report',
      description: d.description || '',
      submittedBy: d.submittedBy || (d.uploadedBy?.firstName ? `${d.uploadedBy.firstName} ${d.uploadedBy.lastName}` : 'System User'),
      submittedOn: submittedOn || (d.createdAt ? d.createdAt.split('T')[0] : ''),
      rawSubmittedBy: d.submittedBy || '',
      rawSubmittedOn: submittedOn,
      status,
      progress: this.progressFor(status),
      phaseId: d.phaseId || '',
      fileName: d.fileName,
      fileSize: d.fileSize,
      version: d.version,
      uploadedBy: d.uploadedBy,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      raw: d,
    };
  }

  load() {
    this.loading = true;
    this.fetchReportDocs().subscribe((docs: any[]) => {
      this.reports = docs.filter((d) => d.category === DOC_CATEGORY).map((d) => this.mapDoc(d));
      this.loading = false;
      this.applyFilters();
    });
  }

  loadPhases() {
    this.phaseSvc.getAll().subscribe({
      next: (res: any) => {
        this.phases = res.data?.phases || res.data || [];
        this.updateViewData();
      },
      error: () => {
        this.phases = [];
        this.updateViewData();
      }
    });
  }

  ngAfterViewInit() {
    if (this.activeTab === 'summary') {
      setTimeout(() => this.initCharts(), 100);
    }
  }

  setTab(t: string) {
    this.activeTab = t;
    if (t === 'summary') {
      setTimeout(() => this.initCharts(), 100);
    } else {
      this.destroyCharts();
    }
  }

  togglePhase(phaseId: string) {
    if (this.expandedPhases.has(phaseId)) this.expandedPhases.delete(phaseId);
    else this.expandedPhases.add(phaseId);
  }

  isExpanded(phaseId: string) {
    return this.expandedPhases.has(phaseId);
  }

  updateViewData() {
    const list: any[] = (this.phases || []).map(p => {
      const pReports = this.filteredReports.filter(r => r.phaseId === p.id);
      return {
        ...p,
        reports: pReports,
        stats: {
          completed: pReports.filter(r => r.status === 'Completed').length,
          inProgress: pReports.filter(r => r.status === 'In Progress').length,
          pending: pReports.filter(r => r.status === 'Pending').length,
          overdue: pReports.filter(r => r.status === 'Overdue').length,
          total: pReports.length,
        }
      };
    });

    const generalReports = this.filteredReports.filter(r => !r.phaseId);
    if (generalReports.length > 0 || list.length === 0) {
      list.push({
        id: 'general',
        projectId: this.projectId,
        name: 'General Project Reports',
        startDate: 'N/A',
        endDate: 'N/A',
        duration: 0,
        status: 'Active',
        progress: 100,
        color: '#3b82f6',
        activities: [],
        totalActivities: generalReports.length,
        reports: generalReports,
        stats: {
          completed: generalReports.filter(r => r.status === 'Completed').length,
          inProgress: generalReports.filter(r => r.status === 'In Progress').length,
          pending: generalReports.filter(r => r.status === 'Pending').length,
          overdue: generalReports.filter(r => r.status === 'Overdue').length,
          total: generalReports.length,
        }
      });
    }
    this.allPhasesForView = list;

    this.updatePage();

    this.upcomingReportsList = this.reports
      .filter(r => r.status === 'Pending' || r.status === 'In Progress')
      .slice(0, 5)
      .map(r => ({ title: r.title, date: r.submittedOn }));

    this.latestReportsList = this.reports
      .slice(0, 5)
      .map(r => ({ title: r.title, status: r.status }));
  }

  updatePage() {
    const s = (this.currentPage - 1) * this.pageSize;
    this.pagedReports = this.filteredReports.slice(s, s + this.pageSize);
    const totalP = Math.ceil(this.filteredReports.length / this.pageSize) || 1;
    this.pages = Array.from({ length: totalP }, (_, i) => i + 1);
  }

  goToPage(p: number) {
    if (p < 1 || p > this.totalPages) return;
    this.currentPage = p;
    this.updatePage();
  }

  getPhaseStatusClass(status: string) {
    const map: any = {
      Active: 'badge-active',
      'In Progress': 'badge-in-progress',
      Pending: 'badge-pending',
      Completed: 'badge-completed',
    };
    return map[status] || 'badge-pending';
  }

  getPhaseColor(i: number) {
    const colors = ['#3b82f6', '#f59e0b', '#a855f7', '#22c55e'];
    return colors[i % colors.length];
  }

  applyFilters() {
    let r = [...this.reports];
    if (this.searchTerm) {
      const term = this.searchTerm.toLowerCase();
      r = r.filter(
        (x) =>
          (x.title || '').toLowerCase().includes(term) ||
          (x.reportNo || '').toLowerCase().includes(term) ||
          (x.submittedBy || '').toLowerCase().includes(term)
      );
    }
    if (this.filterPhase && this.filterPhase !== 'All Phases') {
      r = r.filter((x) => x.phaseId === this.filterPhase);
    }
    if (this.filterType && this.filterType !== 'All Report Types') {
      r = r.filter((x) => x.type === this.filterType);
    }
    if (this.filterStatus && this.filterStatus !== 'All Status') {
      r = r.filter((x) => x.status === this.filterStatus);
    }
    if (this.startDate) {
      r = r.filter((x) => x.submittedOn ? x.submittedOn >= this.startDate : false);
    }
    if (this.endDate) {
      r = r.filter((x) => x.submittedOn ? x.submittedOn <= this.endDate : false);
    }
    this.filteredReports = r;
    this.currentPage = 1;
    this.updateViewData();
    if (this.activeTab === 'summary') {
      this.initCharts();
    }
  }

  get totalPages() {
    return Math.ceil(this.filteredReports.length / this.pageSize) || 1;
  }

  initCharts() {
    this.destroyCharts();
    if (this.activeTab === 'summary') {
      setTimeout(() => {
        this.initTypeDonut();
        this.initStatusDonut();
        this.initTrendChart();
      }, 50);
    }
  }

  destroyCharts() {
    this.charts.forEach((c) => {
      try { c.destroy(); } catch (e) {}
    });
    this.charts = [];
  }

  ngOnDestroy() {
    this.destroyCharts();
  }

  initTypeDonut() {
    const el = document.getElementById('reportTypeChart') as HTMLCanvasElement;
    if (!el) return;
    try {
      const existing = Chart.getChart(el);
      if (existing) existing.destroy();
    } catch (e) {}

    const types = this.reportTypes;
    const typeCounts = types.map(t => this.filteredReports.filter(r => r.type === t).length);
    try {
      const c = new Chart(el, {
        type: 'doughnut',
        data: {
          labels: types,
          datasets: [
            {
              data: typeCounts,
              backgroundColor: [
                '#3b82f6',
                '#22c55e',
                '#f59e0b',
                '#a855f7',
                '#ef4444',
                '#0d9488',
              ],
              borderWidth: 0,
            },
          ],
        },
        options: {
          cutout: '65%',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
        },
      });
      this.charts.push(c);
    } catch (e) {
      console.error('Error creating reportTypeChart', e);
    }
  }

  initStatusDonut() {
    const el = document.getElementById('reportStatusChart') as HTMLCanvasElement;
    if (!el) return;
    try {
      const existing = Chart.getChart(el);
      if (existing) existing.destroy();
    } catch (e) {}

    const statuses = ['Completed', 'In Progress', 'Pending', 'Overdue'];
    const statusCounts = statuses.map(s => this.filteredReports.filter(r => r.status === s).length);
    try {
      const c = new Chart(el, {
        type: 'doughnut',
        data: {
          labels: statuses,
          datasets: [
            {
              data: statusCounts,
              backgroundColor: ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          cutout: '65%',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
        },
      });
      this.charts.push(c);
    } catch (e) {
      console.error('Error creating reportStatusChart', e);
    }
  }

  initTrendChart() {
    const el = document.getElementById('reportTrendChart') as HTMLCanvasElement;
    if (!el) return;
    try {
      const existing = Chart.getChart(el);
      if (existing) existing.destroy();
    } catch (e) {}

    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const completedData = Array(12).fill(0);
    const inProgressData = Array(12).fill(0);
    const totalData = Array(12).fill(0);

    this.filteredReports.forEach(r => {
      const dateStr = r.submittedOn || r.createdAt;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) {
          const m = d.getMonth();
          if (m >= 0 && m < 12) {
            if (r.status === 'Completed') completedData[m]++;
            else if (r.status === 'In Progress') inProgressData[m]++;
            totalData[m]++;
          }
        }
      }
    });

    try {
      const c = new Chart(el, {
        type: 'line',
        data: {
          labels: months,
          datasets: [
            {
              label: 'Total Reports',
              data: totalData,
              borderColor: '#3b82f6',
              backgroundColor: 'rgba(59, 130, 246, 0.1)',
              fill: true,
              tension: 0.3,
            },
            {
              label: 'Completed',
              data: completedData,
              borderColor: '#22c55e',
              backgroundColor: 'transparent',
              tension: 0.3,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'top' } },
          scales: {
            y: { beginAtZero: true, ticks: { precision: 0 } }
          }
        },
      });
      this.charts.push(c);
    } catch (e) {
      console.error('Error creating reportTrendChart', e);
    }
  }

  // ══════════════════════════════════════════════════════════
  // ACTIONS → hushughulikiwa na modal za Documents
  // ══════════════════════════════════════════════════════════

  private emit(type: ReportAction, r?: any) {
    this.action.emit({ type, doc: r?.raw });
  }

  openEditModal(r: any) { this.emit('edit', r); }
  deleteReport(r: any) { this.emit('delete', r); }
  openPreview(r: any) { this.emit('preview', r); }
  download(r: any) { this.emit('download', r); }
  openVersionsModal(r: any) { this.emit('versions', r); }

  getTypeClass(t: string) {
    const m: any = {
      'Progress Report': 'type-progress',
      'Test Report': 'type-test',
      'RFI Report': 'type-rfi',
      'Inspection Report': 'type-inspection',
      'Completion Report': 'type-completion',
      'Environmental Report': 'type-env',
    };
    return m[t] || 'type-progress';
  }

  getStatusClass(s: string) {
    const m: any = {
      Completed: 'status-completed',
      'In Progress': 'status-in-progress',
      Pending: 'status-pending',
      Overdue: 'status-overdue',
    };
    return m[s] || 'status-pending';
  }

  getReportsByType(t: string) {
    return this.filteredReports.filter((r) => r.type === t);
  }

  get Math() {
    return Math;
  }
}
