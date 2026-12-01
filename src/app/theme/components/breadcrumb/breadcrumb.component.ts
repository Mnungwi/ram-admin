import { Component, OnDestroy, ViewEncapsulation } from '@angular/core';
import { Location } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { Subscription, filter } from 'rxjs';
import { AppSettings } from '../../../app.settings';
import { Settings } from '../../../app.settings.model';
import { verticalMenuItems } from '../menu/menu';
import { ProjectService } from '../../../core/services/domain.services';

interface Crumb {
  label: string;
  url: string;
  icon?: string;
  queryParams?: Record<string, string>;
  loading?: boolean;
  badge?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Majina na icons za sehemu za URL zisizo kwenye menu */
const SEGMENTS: Record<string, { label: string; icon?: string }> = {
  dashboard: { label: 'Dashboard', icon: 'fa-gauge-high' },
  projects: { label: 'Projects', icon: 'fa-building' },
  overview: { label: 'Overview', icon: 'fa-chart-pie' },
  activities: { label: 'Activities', icon: 'fa-list-check' },
  finance: { label: 'Finance', icon: 'fa-coins' },
  procurement: { label: 'Procurement', icon: 'fa-cart-shopping' },
  documents: { label: 'Documents', icon: 'fa-folder-open' },
  letters: { label: 'Letters', icon: 'fa-envelope' },
  gallery: { label: 'Gallery', icon: 'fa-images' },
  settings: { label: 'Settings', icon: 'fa-gear' },
  lpo: { label: 'LPO', icon: 'fa-file-signature' },
  requisitions: { label: 'Requisitions', icon: 'fa-clipboard-list' },
  safety: { label: 'Safety', icon: 'fa-helmet-safety' },
  subcontractors: { label: 'Subcontractors', icon: 'fa-people-carry-box' },
  store: { label: 'Store', icon: 'fa-warehouse' },
  items: { label: 'Items', icon: 'fa-boxes-stacked' },
  events: { label: 'Events & Calendar', icon: 'fa-calendar-days' },
  inbox: { label: 'Inbox', icon: 'fa-inbox' },
  new: { label: 'New', icon: 'fa-plus' },
  edit: { label: 'Edit', icon: 'fa-pen' },
  ledger: { label: 'Ledger', icon: 'fa-book' },
  users: { label: 'Users', icon: 'fa-users' },
  roles: { label: 'Roles', icon: 'fa-user-shield' },
  suppliers: { label: 'Suppliers', icon: 'fa-truck' },
  clients: { label: 'Clients', icon: 'fa-user-group' },
  technicians: { label: 'Technicians', icon: 'fa-helmet-safety' },
  storekeepers: { label: 'Storekeepers', icon: 'fa-warehouse' },
  'job-rates': { label: 'Job Rates', icon: 'fa-ruler-combined' },
  'audit-logs': { label: 'Audit Logs', icon: 'fa-clock-rotate-left' },
  profile: { label: 'My Profile', icon: 'fa-id-badge' },
  access: { label: 'Access & Permissions', icon: 'fa-sliders' },
};

/** Tabs za Finance (?tab=...) */
const FINANCE_TABS: Record<string, string> = {
  budget: 'Budget',
  material: 'Material Budget',
  ledger: 'Payments & Expenses',
  retention: 'Retention',
  taxes: 'Taxes',
  ipc: 'IPC',
  sitefund: 'Site Fund',
};

/**
 * Breadcrumb inayojijenga kutoka URL (bila kuhitaji `data.breadcrumb` kwenye routes):
 * majina/icons kutoka menu, jina halisi la project (badala ya id), tab za Finance,
 * kitufe cha kurudi nyuma, na title ya ukurasa.
 */
@Component({
  selector: 'app-breadcrumb',
  encapsulation: ViewEncapsulation.None,
  templateUrl: './breadcrumb.component.html',
  styleUrls: ['./breadcrumb.component.scss'],
})
export class BreadcrumbComponent implements OnDestroy {
  public settings: Settings;
  crumbs: Crumb[] = [];
  current: Crumb | null = null;
  sectionIcon = 'fa-house';
  isHome = true;
  today = new Date();

  private sub: Subscription;
  private projectNames = new Map<string, { name: string; code?: string; restricted?: boolean }>();
  private menuByRoute = new Map<string, { title: string; icon: string }>();

  constructor(
    public appSettings: AppSettings,
    public router: Router,
    private location: Location,
    private title: Title,
    private projectSvc: ProjectService,
  ) {
    this.settings = this.appSettings.settings;
    for (const m of verticalMenuItems) if (m.routerLink) this.menuByRoute.set(m.routerLink, { title: m.title, icon: `fa-${m.icon}` });
    this.sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.build());
    this.build();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  back(): void {
    this.location.back();
  }

  private titleCase(s: string): string {
    return s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  private build(): void {
    const tree = this.router.parseUrl(this.router.url);
    const segments = tree.root.children['primary']?.segments.map((s) => s.path) || [];
    const query = tree.queryParams || {};
    this.isHome = !segments.length || (segments.length === 1 && segments[0] === 'dashboard');

    const crumbs: Crumb[] = [];
    let url = '';
    segments.forEach((seg, i) => {
      url += '/' + seg;
      const menu = this.menuByRoute.get(url);
      const known = SEGMENTS[seg];
      if (UUID_RE.test(seg)) {
        const prev = segments[i - 1];
        if (prev === 'projects') {
          const cached = this.projectNames.get(seg);
          crumbs.push({
            label: cached ? (cached.code ? `${cached.code} · ${cached.name}` : cached.name) : 'Loading project…',
            url,
            icon: 'fa-building',
            loading: !cached,
            badge: cached?.restricted ? 'Summary only' : undefined,
          });
          if (!cached) this.loadProject(seg);
        } else if (prev === 'users') {
          crumbs.push({ label: 'User', url: '/users', icon: 'fa-user' });
        } else {
          crumbs.push({ label: 'Details', url, icon: 'fa-file-lines' });
        }
        return;
      }
      crumbs.push({ label: menu?.title || known?.label || this.titleCase(seg), url, icon: known?.icon || menu?.icon });
    });

    // ?tab=… kwenye Finance → ongeza jina la tab
    if (segments[segments.length - 1] === 'finance' && query['tab'] && FINANCE_TABS[query['tab']]) {
      crumbs.push({ label: FINANCE_TABS[query['tab']], url, queryParams: { tab: query['tab'] }, icon: 'fa-angle-right' });
    }
    // ?event=… kwenye Events
    if (segments[0] === 'events' && query['event']) {
      crumbs.push({ label: 'Event details', url: '/events', queryParams: { event: query['event'] }, icon: 'fa-calendar-check' });
    }

    this.crumbs = crumbs;
    this.current = crumbs[crumbs.length - 1] || null;
    this.sectionIcon = crumbs.find((c) => c.icon && c.icon !== 'fa-angle-right')?.icon || 'fa-house';
    this.title.setTitle(`${this.settings.name}${crumbs.length ? ' · ' + crumbs.map((c) => c.label).join(' › ') : ''}`);
  }

  private loadProject(id: string): void {
    this.projectNames.set(id, { name: '…' });
    this.projectSvc.getOne(id).subscribe({
      next: (res: any) => {
        const p = res?.data?.project || res?.data;
        this.projectNames.set(id, { name: p?.name || 'Project', code: p?.projectCode, restricted: !!p?.restricted });
        this.build();
      },
      error: () => {
        this.projectNames.set(id, { name: 'Project' });
        this.build();
      },
    });
  }

  public closeSubMenus(): void {
    const menu = document.querySelector('#menu0');
    if (!menu) return;
    for (let i = 0; i < menu.children.length; i++) {
      const child = menu.children[i].children[1];
      if (child?.classList.contains('show')) {
        child.classList.remove('show');
        menu.children[i].children[0].classList.add('collapsed');
      }
    }
  }
}
