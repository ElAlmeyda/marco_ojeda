import { NgModule } from '@angular/core';
import { StyleLabelPipe } from './style-label.pipe';

@NgModule({
  declarations: [StyleLabelPipe],
  exports: [StyleLabelPipe]
})
export class SharedModule {}
