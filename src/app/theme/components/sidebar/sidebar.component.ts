import { Component, OnInit, ViewEncapsulation, HostListener } from '@angular/core';
import { AppSettings } from '../../../app.settings';
import { Settings } from '../../../app.settings.model';
import { MenuService } from '../menu/menu.service';
import { Menu } from '../menu/menu.model';
import { ThemeService } from '../../../core/services/theme.service';
import { AuthService } from '../../../core/services/auth.service';
import { resolveAvatarUrl } from '../../../core/utils/avatar.util';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.scss'],
  encapsulation: ViewEncapsulation.None,
  providers: [ MenuService ]
})
export class SidebarComponent implements OnInit {
  public settings: Settings;
  public menuItems: Array<Menu>;
  constructor(public appSettings:AppSettings, public menuService:MenuService, public themeSvc: ThemeService, public auth: AuthService) {
      this.settings = this.appSettings.settings;
      this.menuItems = this.menuService.getVerticalMenuItems();
  }

  ngOnInit() {  
    const userMenuItems = sessionStorage.getItem("userMenuItems");  
    if (!userMenuItems) {
      return;
    } 
    let ids: number[] = JSON.parse(userMenuItems);
    let newArr: Menu[] = [];
    ids.forEach((id: number) => {
      // this.menuItems is already permission-filtered (see MenuService.getVerticalMenuItems) —
      // an id saved before the user's permissions changed (or one that was
      // already filtered out) won't be found here; skip it instead of
      // pushing undefined and crashing the menu renderer.
      let newMenuItem: Menu | undefined = this.menuItems.find((menu: Menu) => menu.id == id);
      if (newMenuItem) {
        newArr.push(newMenuItem);
      }
    });
    this.menuItems = newArr;
  }

  public avatarUrl(a?: string) { return resolveAvatarUrl(a); }

  public closeSubMenus(){
    const menu = document.querySelector("#menu0");
    if (!menu) {
      return;
    }
    for (let i = 0; i < menu.children.length; i++) {
      let child = menu.children[i].children[1]; 
      if(child){
        if(child.classList.contains('show')){
          child.classList.remove('show');
          menu.children[i].children[0].classList.add('collapsed'); 
        }             
      }
    }
  } 

}
