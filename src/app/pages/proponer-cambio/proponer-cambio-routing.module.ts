import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

import { ProponerCambioPage } from './proponer-cambio.page';

const routes: Routes = [
  {
    path: '',
    component: ProponerCambioPage
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ProponerCambioPageRoutingModule {}
