import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { NavController, ToastController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { TiendaService } from 'src/app/backend/tienda.service';
import { UsuariosService } from 'src/app/backend/usuarios.service';
import { Cita, Horario, Tatuador, Trabajador, Usuario } from 'src/app/model';
import { FirestoreAuthService } from 'src/app/service/firestore-auth.service';
import { FirestoreService } from 'src/app/service/firestore.service';

@Component({
  selector: 'app-proponer-cambio',
  templateUrl: './proponer-cambio.page.html',
  styleUrls: ['./proponer-cambio.page.scss'],
})
export class ProponerCambioPage implements OnInit {

  usuario: Usuario = {
    uid: '',
    nombre: '',
    correo: '',
  };

  uidCita = '';
  cita: Cita | undefined;
  citaEncontrada = false;
  cargandoCita = true;
  errorCargaCita = false;

  tatuador: Tatuador = {
    nombre: '',
    nombreTienda: '',
    telefono: '',
    biografia: '',
    foto: [],
    avatar: '',
    precio: 0,
    uid: '',
  };

  trabajadores: Trabajador[] = [];
  tatuadorSeleccionado!: Trabajador;
  duracionCita = 0;

  fechaMin = '';
  fechaSeleccionada = '';
  fechasDisponibles: string[] = [];
  horasLibres: string[] = [];
  horaSeleccionada = '';
  horasConsultadas = false;
  horasBloqueadas: string[] = [];
  eventoActivo: any = null;
  diasConEventos: { [fecha: string]: any } = {};
  motivo = '';
  enviando = false;

  constructor(
    public auth: FirestoreAuthService,
    public user: UsuariosService,
    private route: ActivatedRoute,
    public tiendaService: TiendaService,
    public toast: ToastController,
    private router: Router,
    public navCtrl: NavController,
    public firestore: FirestoreService,
    public translate: TranslateService
  ) {
    this.auth.stateAuth().subscribe(res => {
      if (res != null) {
        this.usuario.uid = res.uid;
        this.obtenerUsuarioYCita();
      } else {
        this.usuario.uid = '';
        this.cargandoCita = false;
      }
    });
  }

  ngOnInit() {
    const hoy = new Date();
    this.fechaMin = hoy.toISOString().split('T')[0];
    this.fechaSeleccionada = this.fechaMin;
    this.uidCita = this.route.snapshot.paramMap.get('uidCita') || '';
  }

  obtenerUsuarioYCita() {
    this.user.getUsuarios().subscribe({
      next: () => {
        const usuario = this.user.getUsuarioConcreto(this.usuario.uid);
        if (usuario) {
          this.usuario = usuario;
        }

        this.tiendaService.getCitasUsuario(this.usuario.uid).subscribe({
          next: (citas: any) => {
            const encontrada = (citas as Cita[]).find(c => c.uidCita === this.uidCita);
            if (encontrada) {
              this.cita = encontrada;
              this.citaEncontrada = true;
              this.duracionCita = encontrada.duracion;
              this.cargarTatuadorYTrabajador(encontrada);
            }
            this.cargandoCita = false;
          },
          error: (err) => {
            console.error('Error al obtener las citas del usuario', err);
            this.errorCargaCita = true;
            this.cargandoCita = false;
          }
        });
      },
      error: (err) => {
        console.error('Error al obtener el usuario', err);
        this.errorCargaCita = true;
        this.cargandoCita = false;
      }
    });
  }

  cargarTatuadorYTrabajador(cita: Cita) {
    if (!cita.uidTatuador) return;

    this.tiendaService.getTatuadorById(cita.uidTatuador).subscribe(data => {
      if (!data) return;
      this.tatuador = data;

      this.tiendaService.getTrabajadores(this.tatuador.uid).subscribe(trabajadores => {
        this.trabajadores = trabajadores;
        const trabajador = trabajadores.find(t => t.nombre === cita.nombreTatuador);
        if (trabajador) {
          this.tatuadorSeleccionado = trabajador;

          if (this.tatuador.horario) {
            this.fechasDisponibles = this.generarFechasSegunHorario(
              this.tatuador.horario,
              this.tatuadorSeleccionado.diasLibres,
              180
            );
          }

          this.obtenerEventosDelTrabajador();
          this.obtenerHoraDisponibles();
        }
      });
    });
  }

  normalizarTexto(texto: string): string {
    return texto
      ? texto.toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .trim()
      : '';
  }

  generarFechasSegunHorario(
      horarioEstudio: Horario[],
      diasLibresTatuador: string[],
      diasAdelante: number
    ): string[] {
      const diasSemanaArray = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];

      const diasTrabaja = horarioEstudio
        .filter(h => h.turnos?.length > 0)
        .map(h => h.dia.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

      const hoy = new Date();
      const fechas: string[] = [];

      for (let i = 0; i <= diasAdelante; i++) {
        const fecha = new Date();
        fecha.setDate(hoy.getDate() + i);

        const nombreDia = diasSemanaArray[fecha.getDay()];
        const fechaStr = `${fecha.getFullYear()}-${(fecha.getMonth()+1).toString().padStart(2,'0')}-${fecha.getDate().toString().padStart(2,'0')}`;

        if (diasTrabaja.includes(nombreDia) && !diasLibresTatuador.includes(fechaStr)) {
          fechas.push(fechaStr);
        }
      }
      return fechas;
    }

  habilitarFecha = (fechaIso: string) => {
    const fecha = new Date(fechaIso);
    return this.fechasDisponibles.some(f => {
      const fDate = new Date(f);
      return fDate.toDateString() === fecha.toDateString();
    });
  };

  onDateSelected() {
    const fecha = this.fechaSeleccionada.split('T')[0];
    const evento = this.diasConEventos[fecha];
    this.eventoActivo = evento || null;
    this.horaSeleccionada = '';
    this.obtenerHoraDisponibles();
  }

  async obtenerHoraDisponibles() {
    if (!this.tatuadorSeleccionado?.uid || !this.duracionCita) return;

    const estudioId = this.tatuador.uid;
    const trabajadorId = this.tatuadorSeleccionado.uid;
    const fecha = this.fechaSeleccionada.split('T')[0];

    this.horasConsultadas = false;

    const diasSemanaArray = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
    const fechaObj = new Date(this.fechaSeleccionada);
    const nombreDia = diasSemanaArray[fechaObj.getDay()];

    const horarioDelDia = this.tatuador?.horario?.find(
      h => this.normalizarTexto(h.dia) === this.normalizarTexto(nombreDia)
    );

    let horarioBase: string[] = [];
    (horarioDelDia?.turnos ?? []).forEach(turno => {
      horarioBase = horarioBase.concat(this.generarHorasEntre(turno.inicio, turno.fin));
    });

    this.firestore.getHorasBloqueadas(estudioId, trabajadorId, fecha)
      .subscribe({
      next: horasBloqueadas => {
        this.horasBloqueadas = horasBloqueadas;

        this.firestore.getCitasDelDia(estudioId, this.tatuadorSeleccionado.nombre, fecha)
          .subscribe({
          next: (citasDelDia: any[]) => {

            const rangosOcupados: { inicio: Date, fin: Date }[] = citasDelDia
              .filter(c => c.uidCita !== this.uidCita)
              .map(c => {
                const [h, m] = c.hora.split(':').map(Number);
                const inicio = new Date(fecha);
                inicio.setHours(h, m);
                const duracion = c.duracion ?? 80;
                const buffer = 15;
                const fin = new Date(inicio.getTime() + (duracion + buffer) * 60000);
                return { inicio, fin };
              });

            this.firestore.getHorasDisponibles(
              estudioId, fecha, this.tatuadorSeleccionado.nombre, horarioBase ?? []
            ).subscribe({
            next: horasDisponibles => {
              const fechaSeleccionadaDate = new Date(fecha);

              let horasFiltradas = horasDisponibles
                .slice(0, horasDisponibles.length - 1)
                .filter(hora => {
                  const [h, m] = hora.split(':').map(Number);
                  return fechaSeleccionadaDate > new Date() ||
                        (h > new Date().getHours() || (h === new Date().getHours() && m > new Date().getMinutes()));
                });

              this.horasLibres = horasFiltradas.filter(hora => {
                const [h, m] = hora.split(':').map(Number);
                const inicio = new Date(fechaSeleccionadaDate);
                inicio.setHours(h, m);

                const finNuevaCita = new Date(inicio.getTime() + (this.duracionCita + 15) * 60000);

                const seSolapa = rangosOcupados.some(rango =>
                  inicio < rango.fin && finNuevaCita > rango.inicio
                );

                return !this.horasBloqueadas.some(hBloq => {
                  const [hB, mB] = hBloq.split(':').map(Number);
                  const inicioBloq = new Date(fechaSeleccionadaDate);
                  inicioBloq.setHours(hB, mB);

                  const finBloq = new Date(inicioBloq.getTime() + 60 * 60000);

                  return inicio >= inicioBloq && inicio < finBloq;
                }) && !seSolapa;
              });

              this.horasLibres.sort((a, b) => {
                const [ah, am] = a.split(':').map(Number);
                const [bh, bm] = b.split(':').map(Number);
                return ah * 60 + am - (bh * 60 + bm);
              });

              this.horasConsultadas = true;
            },
            error: (err) => {
              console.error('Error al obtener horas disponibles', err);
              this.horasLibres = [];
              this.horasConsultadas = true;
              this.presentToast(this.translate.instant('APPOINTMENT.AVAILABILITY_ERROR'), 'danger');
            }
            });
          },
          error: (err) => {
            console.error('Error al obtener citas del día', err);
            this.horasLibres = [];
            this.horasConsultadas = true;
            this.presentToast(this.translate.instant('APPOINTMENT.AVAILABILITY_ERROR'), 'danger');
          }
          });
      },
      error: (err) => {
        console.error('Error al obtener horas bloqueadas', err);
        this.horasLibres = [];
        this.horasConsultadas = true;
        this.presentToast(this.translate.instant('APPOINTMENT.AVAILABILITY_ERROR'), 'danger');
      }
      });
  }

  generarHorasEntre(inicio: string, fin: string): string[] {
    const horas: string[] = [];
    let [hInicio, mInicio] = inicio.split(':').map(Number);
    const [hFin, mFin] = fin.split(':').map(Number);

    while (hInicio < hFin || (hInicio === hFin && mInicio < mFin)) {
      horas.push(`${hInicio.toString().padStart(2,'0')}:${mInicio.toString().padStart(2,'0')}`);
      mInicio += 15;
      if (mInicio >= 60) {
        mInicio = 0;
        hInicio++;
      }
    }

    return horas;
  }

  obtenerEventosDelTrabajador() {
    if (!this.tatuadorSeleccionado?.uid) return;
    this.firestore.getEventos(this.tatuadorSeleccionado.uid, this.tatuador.uid)
      .subscribe(eventos => {
        this.diasConEventos = {};
        (eventos || []).forEach((evento: any) => {
          const inicio = new Date(evento.fechaInicio.seconds * 1000);
          const fin = new Date(evento.fechaFin.seconds * 1000);
          for (let d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
            const fechaStr = d.toISOString().split('T')[0];
            this.diasConEventos[fechaStr] = evento;
          }
        });
      });
  }

  async enviarPropuesta() {
    if (!this.cita || !this.horaSeleccionada || !this.motivo.trim()) {
      this.presentToast(this.translate.instant('RESCHEDULE_REASON_REQUIRED'), 'danger');
      return;
    }

    this.enviando = true;
    try {
      await this.tiendaService.proponerCambioCita(
        this.cita,
        this.usuario.uid,
        this.fechaSeleccionada.split('T')[0],
        this.horaSeleccionada,
        this.motivo.trim()
      );
      await this.presentToast(this.translate.instant('PROPOSAL_SENT_SUCCESS'), 'success');
      this.router.navigate(['/tabs/cita']);
    } catch (error) {
      console.error('Error al enviar la propuesta de cambio:', error);
      this.presentToast(this.translate.instant('APPOINTMENT.MISSING_FIELDS'), 'danger');
    } finally {
      this.enviando = false;
    }
  }

  async presentToast(msg: string, color: string) {
    const toast = await this.toast.create({
      message: msg,
      duration: 3000,
      position: 'bottom',
      color: color
    });
    await toast.present();
  }

  volver() {
    this.navCtrl.back();
  }
}
