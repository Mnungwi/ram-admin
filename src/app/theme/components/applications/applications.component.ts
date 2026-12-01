import { Component, ViewEncapsulation } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';

// Header "apps" grid → real shortcuts (only those the user may open).
@Component({
    selector: 'app-applications',
    encapsulation: ViewEncapsulation.None,
    styleUrls: ['./applications.component.scss'],
    templateUrl: './applications.component.html'
})
export class ApplicationsComponent {
    readonly apps = [
        { label: 'My Approvals', icon: 'fa-check-square-o', color: 'text-success', route: '/approvals', permission: null },
        { label: 'Projects', icon: 'fa-building', color: 'text-primary', route: '/projects', permission: 'project:view' },
        { label: 'Letters', icon: 'fa-envelope-o', color: 'text-info', route: '/letters', permission: 'letter:view' },
        { label: 'Calendar', icon: 'fa-calendar', color: 'text-warning', route: '/events', permission: null },
        { label: 'Store', icon: 'fa-cubes', color: 'text-danger', route: '/store', permission: 'store:view' },
        { label: 'Suppliers', icon: 'fa-truck', color: 'text-secondary', route: '/suppliers', permission: 'supplier:view' },
        { label: 'Users', icon: 'fa-users', color: 'text-primary', route: '/users', permission: 'user:view' },
        { label: 'Settings', icon: 'fa-wrench', color: 'text-secondary', route: '/settings', permission: 'settings:view' },
        { label: 'My Profile', icon: 'fa-user', color: 'text-success', route: '/profile', permission: null },
    ];

    constructor(private auth: AuthService) {}

    get visibleApps() {
        return this.apps.filter((a) => !a.permission || this.auth.hasPermission(a.permission));
    }
}
