import { Component, ViewEncapsulation } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-not-found',
  templateUrl: './not-found.component.html',
  styleUrls: ['./not-found.component.scss'],
  encapsulation: ViewEncapsulation.None
})
export class NotFoundComponent {

  router: Router;
    
  constructor(router: Router) {
      this.router = router;
  }

  goHome(): void {
      this.router.navigate(['/dashboard']);
  }

  goBack(): void {
      if (window.history.length > 1) window.history.back();
      else this.goHome();
  }

  ngAfterViewInit(){
    const preloader = document.getElementById('preloader');
    if (preloader) {
        preloader.classList.add('hide');
    }            
  }

}
