import { Component, OnInit } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { TiendaService } from 'src/app/backend/tienda.service';
import { UsuariosService } from 'src/app/backend/usuarios.service';
import { Cita, Tatuador, Usuario } from 'src/app/model';
import { FirestoreAuthService } from 'src/app/service/firestore-auth.service';

@Component({
  selector: 'app-cita',
  templateUrl: './cita.page.html',
  styleUrls: ['./cita.page.scss'],
})
export class CitaPage implements OnInit {
  uid='';
  usuario: Usuario = {
    uid: '',
    nombre: '',
    correo: '',
  };

  citas: Cita [] = [];

  tatuador: Tatuador | undefined;

  constructor(public firestroreAuth: FirestoreAuthService, public translate: TranslateService, public tiendaService: TiendaService, public user: UsuariosService, private alertController: AlertController, private toastController: ToastController, private router: Router) {
    this.firestroreAuth.stateAuth().subscribe(async res => {
      if (res != null) {
        this.usuario.uid = res.uid;
        this.obtenerCitas();
      } else {
        this.usuario.uid= '';
      }
    });
   }

  ngOnInit() {
  }

  obtenerCitas(){
    this.tiendaService.getCitasUsuario(this.usuario.uid).subscribe((citas: any) => {

      const ahora = new Date();

      this.citas = citas.filter((cita: Cita) => {
        const fechaCita = new Date(cita.dia);
        const [hora, minuto] = cita.hora.split(':').map(Number);
        fechaCita.setHours(hora, minuto, 0, 0);

        return fechaCita.getTime() >= ahora.getTime();
      });

      // Ordenar después de filtrar
      this.citas.sort((a, b) => {
        const fechaA = new Date(a.dia);
        const fechaB = new Date(b.dia);

        const [horaA, minA] = a.hora.split(':').map(Number);
        const [horaB, minB] = b.hora.split(':').map(Number);

        fechaA.setHours(horaA, minA, 0, 0);
        fechaB.setHours(horaB, minB, 0, 0);

        return fechaA.getTime() - fechaB.getTime();
      });

      this.citas.forEach(cita => {
        if (cita.uidTatuador) {
          this.tiendaService.getTatuadorById(cita.uidTatuador).subscribe(res => {
            cita.tatuador = res;
          });
        }
      });

    });
  }


  abrirWhatsapp(telefono: string) {
    if (telefono) {
      const url = `https://wa.me/${telefono}`;
      window.open(url, '_blank');
    }
  }

  tipoKey(tipo: string): string {
    const map: { [key: string]: string } = {
      'Chico': 'SIZE_SMALL',
      'Mediano': 'SIZE_MEDIUM',
      'Grande': 'SIZE_LARGE',
      'Proyecto': 'PROJECT',
      'Retoque': 'TOUCH_UP',
      'Sesion': 'SESSION',
      'Piercing': 'PIERCING'
    };
    return map[tipo] || tipo;
  }

  async eliminarCita(cita: Cita, uidCita: string) {
    console.log('Borrar cita:', cita);

    const header = await this.translate.get('DELETE_CONFIRM_HEADER').toPromise();
    const message = await this.translate.get('DELETE_CONFIRM_MESSAGE', { name: cita.nombreUser, time: cita.hora }).toPromise();
    const cancelText = await this.translate.get('CANCEL').toPromise();
    const deleteText = await this.translate.get('DELETE').toPromise();

    const alert = await this.alertController.create({
      header,
      message,
      buttons: [
        {
          text: cancelText,
          role: 'cancel',
          cssClass: 'secondary'
        },
        {
          text: deleteText,
          handler: () => {
            this.tiendaService.eliminarCita(cita, uidCita, this.usuario.uid);
          }
        }
      ]
    });

    await alert.present();
  }

  aceptarCita(cita: Cita) {
    return this.tiendaService.aceptarCita(cita.uidCita, cita.uidTatuador!, this.usuario.uid);
  }

  proponerCambio(cita: Cita) {
    this.router.navigate(['/proponer-cambio', cita.uidCita]);
  }

  async cancelarPropuestaCambio(cita: Cita) {
    const header = await this.translate.get('CANCEL_PROPOSAL_CONFIRM_HEADER').toPromise();
    const message = await this.translate.get('CANCEL_PROPOSAL_CONFIRM_MESSAGE').toPromise();
    const cancelText = await this.translate.get('CANCEL').toPromise();
    const confirmText = await this.translate.get('CANCEL_PROPOSAL').toPromise();

    const alert = await this.alertController.create({
      header,
      message,
      buttons: [
        {
          text: cancelText,
          role: 'cancel',
          cssClass: 'secondary'
        },
        {
          text: confirmText,
          handler: async () => {
            try {
              await this.tiendaService.cancelarPropuestaCambio(cita, this.usuario.uid);
              const msg = await this.translate.get('PROPOSAL_CANCELLED').toPromise();
              this.presentToast(msg);
            } catch (error) {
              console.error('Error al cancelar la propuesta:', error);
            }
          }
        }
      ]
    });

    await alert.present();
  }

  async presentToast(message: string) {
    const toast = await this.toastController.create({
      message,
      duration: 2500,
      position: 'bottom'
    });
    await toast.present();
  }

  abrirMaps(direccion: string) {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
    window.open(url, '_blank');
  }

  async cambiarBocetoCita(event: Event, cita: Cita) {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0];
    if (!file || !cita.uidTatuador) {
      return;
    }

    const loadingMsg = await this.translate.get('APPOINTMENT.SENDING').toPromise();
    const loading = await this.toastController.create({
      message: loadingMsg,
      duration: 0
    });
    await loading.present();

    try {
      const urls = await this.user.subirImagenBoceto([file], this.usuario.uid, cita.uidTatuador);
      await this.tiendaService.actualizarBocetoCita(cita, cita.uidCita, this.usuario.uid, urls[0]);
      cita.boceto = urls[0];
    } catch (error) {
      console.error('Error al actualizar el boceto de la cita', error);
    } finally {
      await loading.dismiss();
      input.value = '';
    }
  }

}
