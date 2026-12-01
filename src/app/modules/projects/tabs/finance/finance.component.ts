import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FinanceService } from '../../../../core/services/domain.services'; // rekebisha idadi ya '../'

import { BudgetTabComponent } from './budget-tab/budget-tab.component';
import { LedgerTabComponent } from './ledger-tab/ledger-tab.component';
import { MaterialBudgetTabComponent } from './material-budget-tab/material-budget-tab.component';
import { RetentionTabComponent } from './retention-tab/retention-tab.component';
import { TaxesTabComponent } from './taxes-tab/taxes-tab.component';
import { IpcTabComponent } from './ipc-tab/ipc-tab.component';
import { SiteFundTabComponent } from './site-fund-tab/site-fund-tab.component';

type FinanceTab = 'budget' | 'material' | 'ledger' | 'retention' | 'taxes' | 'ipc' | 'sitefund';

@Component({
  selector: 'app-finance',
  standalone: true,
  imports: [
    CommonModule,
    BudgetTabComponent,
    LedgerTabComponent,
    MaterialBudgetTabComponent,
    RetentionTabComponent,
    TaxesTabComponent,
    IpcTabComponent,
    SiteFundTabComponent,
  ],
  templateUrl: './finance.component.html',
  styleUrls: ['./finance.component.css'],
})
export class FinanceComponent implements OnInit {
  projectId = '';

  activeTab: FinanceTab = 'budget';
  overview: any = {};
  loadingOverview = false;

  constructor(
    private route: ActivatedRoute,
    private financeSvc: FinanceService,
  ) {}

  ngOnInit(): void {
    // Finance ni routed child component (router-outlet), sio [projectId]
    // binding — hivyo :id inatoka kwenye parent route (project-detail).
    const parent = this.route.parent;
    if (!parent) {
      console.error('FinanceComponent: hakuna parent route — hakiwezi kupata projectId');
      return;
    }
    // ?tab=sitefund (k.m. kutoka kwenye alert ya dashboard)
    const tab = this.route.snapshot.queryParamMap.get('tab') as FinanceTab | null;
    if (tab && ['budget', 'material', 'ledger', 'retention', 'taxes', 'ipc', 'sitefund'].includes(tab)) this.activeTab = tab;
    parent.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.projectId = id;
        this.loadOverview();
      }
    });
  }

  setTab(tab: FinanceTab): void {
    this.activeTab = tab;
  }

  loadOverview(): void {
    this.loadingOverview = true;
    this.financeSvc.getOverview(this.projectId).subscribe({
      next: (res: any) => {
        this.overview = res?.data?.overview || res?.data || {};
        this.loadingOverview = false;
      },
      error: () => { this.loadingOverview = false; },
    });
  }

  fmt(n: number): string {
    const v = +n || 0;
    if (v >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M TZS';
    return v.toLocaleString() + ' TZS';
  }

  pct(part: number, whole: number): string {
    if (!whole) return '0%';
    return ((+part / +whole) * 100).toFixed(2) + '%';
  }
}
