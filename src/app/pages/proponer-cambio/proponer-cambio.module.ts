import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular';

import { ProponerCambioPageRoutingModule } from './proponer-cambio-routing.module';

import { ProponerCambioPage } from './proponer-cambio.page';
import { TranslateModule } from '@ngx-translate/core';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    TranslateModule,
    ProponerCambioPageRoutingModule
  ],
  declarations: [ProponerCambioPage]
})
export class ProponerCambioPageModule {}
