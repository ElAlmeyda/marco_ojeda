import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AdMob, InterstitialAdPluginEvents } from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';
import { LoadingController, NavController, ToastController } from '@ionic/angular';
import { Storage } from '@ionic/storage-angular';
import { TranslateService } from '@ngx-translate/core';
import { TiendaService } from 'src/app/backend/tienda.service';
import { UsuariosService } from 'src/app/backend/usuarios.service';
import { Cita, Horario, Tatuador, Trabajador, Usuario } from 'src/app/model';
import { FirestoreAuthService } from 'src/app/service/firestore-auth.service';
import { FirestoreService } from 'src/app/service/firestore.service';

@Component({
  selector: 'app-pedir-cita',
  templateUrl: './pedir-cita.page.html',
  styleUrls: ['./pedir-cita.page.scss'],
})
export class PedirCitaPage implements OnInit {
  @ViewChild('scrollContainer') scrollContainer!: ElementRef;

  usuario: Usuario = {
    uid: '',
    nombre: '',
    correo: '',
  };
  
  datosConsulta = {
    nombreUser: '',
    estilo: '',
    zona: '',
    tipo: '',
    color: '',
    mensaje: '',
    nombreTatuador: '',
    movil: '',
    correo: '',
    predeterminado: '',
    boceto: '',
    consentimiento: {
      firmado: false,
      fecha: Date.now(),
      fechaISO: '',
      uidFirma: ''
    }
  };

  tatuador: Tatuador = {
    nombre: '',
    nombreTienda: '',
    telefono: '',
    biografia: '',
    foto: [],
    avatar: '',
    precio: 0,
    uid: '',
  }
  duracionCita = 0;
  uid=''
  cita: Cita = {} as Cita;consultaTrue: any;
  idiomaSeleccionado = '';
  horaSeleccionada: string = '';
  aceptoTatuador = false;

  diasResumen: string = '';
  acepto= false;
  primerPaso=true;
  segundoPaso=false;
  tercerPaso=false;
  fechaMin='';
  fechaSeleccionada: string = '';
  fechasDisponibles: string[] = [];
  fechasDisponiblesBase: string[] = [];
  horasLibres: string[] = [];
  horasConsultadas = false;
  eventoActivo: any = null;
  tatuadorSeleccionado!: Trabajador;
  mensaje='';
  tipo='';
  zona='';
  alergias='';
  estilo='';
  bocetoFile: File | null = null;
  bocetoPreview: string | null = null;
  trabajadores: Trabajador[] = [];
  cargandoTrabajadores = true;
  errorTrabajadores = false;
  horasBloqueadas: string[] = [];
  eventos: any[] = [];
  diasConEventos: { [fecha: string]: any } = {};
  isPremium=false;
  conteoCitasPorMes: { [mes: string]: number } = {};
  readonly LIMITE_CITAS_MES = 10;
  piercings = [
    "LOB","HELIX","TRAGUS","ANTI_TRAGUS","DAITH","CONCH","INDUSTRIAL",
    "ROOK","SNUG","EYEBROW","NOSE","SEPTUM","LIP","MONROE","LABRET",
    "FRENUM","BELLY_BUTTON","NIPPLE"
  ];

  mapLocaleIonic: { [key: string]: string } = {
    it: 'it-IT',
    de: 'de-DE',
    en: 'en-US',
    fr: 'fr-FR',
    pt: 'pt-BR',
    es: 'es-ES',
    ca: 'ca-ES',       // Catalán
    eu: 'eu-ES',       // Euskera / Vasco
    gl: 'gl-ES'  
  };
  preferiblemente: any;
  boceto: any;

  constructor(public auth: FirestoreAuthService, public user: UsuariosService, private route: ActivatedRoute, public tiendaTatuador: TiendaService, public toast: ToastController,
      private router: Router, public navCtrl: NavController, public firestore: FirestoreService, public translate: TranslateService, public storage: Storage, public loadingCtrl: LoadingController) {
    this.auth.stateAuth().subscribe(async res => {
      if (res != null) {
        
        this.usuario.uid = res.uid;
        this.obtenerUsuario();
        
      } else {
        this.usuario.uid= '';
      }
    });
   }

  ngOnInit() {
    const hoy = new Date();
    this.fechaMin = hoy.toISOString().split('T')[0];
    this.fechaSeleccionada = this.fechaMin;       
    this.uid = this.route.snapshot.paramMap.get('uid') || '';
    this.obtenerTatuador();
    this.route.queryParams.subscribe(params => {
      this.consultaTrue = params['consulta'];
      console.log('Query Params:', params);
      if (params['boceto']) {
        try {
          this.boceto = JSON.parse(params['boceto']);
          this.estilo = this.boceto.estilo || null;
          this.mensaje = this.boceto.descripcion || null;
          console.log('Boceto recibido:', this.boceto);
          console.log('Boceto recibido:', this.estilo);
          console.log('Boceto recibido:', this.mensaje);
        } catch (error) {
          console.error('Error al parsear el boceto:', error);
        }
      }
    });
    this.cargarIdioma();
  }


  async cargarIdioma() {
    const lang = await this.storage.get('app_language'); // 'it', 'de', 'en', etc.
    if (lang) {
      // Para ngx-translate
      this.translate.use(lang);

      // Para ion-datetime
      this.idiomaSeleccionado = this.mapLocaleIonic[lang] || 'es-ES'; // fallback a español
    }
  }


  async obtenerUsuario() {
    await this.user.getUsuarios().subscribe(async () => {
      const usuario = this.user.getUsuarioConcreto(this.usuario.uid);
      if (usuario) {
        this.usuario = usuario;
        this.isPremium = await this.user.isPremium(this.usuario.uid);
      }
    });
  }

  async obtenerTatuador() {
    this.tiendaTatuador.getTatuadorById(this.uid).subscribe(async data => {
      if (data) {
        this.tatuador = data;
        console.log(this.tatuador);

        if (!this.tatuador.isPremium) {
          this.tiendaTatuador.getConteoCitasPorMes(this.tatuador.uid).subscribe(conteo => {
            this.conteoCitasPorMes = conteo;
            // Reaplicar el filtro de meses agotados sin resetear el formulario
            this.fechasDisponibles = this.filtrarMesesAgotados(this.fechasDisponiblesBase);

            // Si la fecha que ya tenía elegida se quedó sin cupo mientras
            // estaba en esta pantalla (otro cliente agotó el mes), se limpia
            // la selección y se avisa, en vez de dejarla puesta.
            if (this.fechaSeleccionada && !this.fechasDisponibles.includes(this.fechaSeleccionada.split('T')[0])) {
              this.fechaSeleccionada = this.fechaMin;
              this.horaSeleccionada = '';
              this.horasLibres = [];
              this.horasConsultadas = false;
            }
          });
        }

        this.tiendaTatuador.getTrabajadores(this.tatuador.uid).subscribe({
          next: trabajadores => {
          this.trabajadores = trabajadores;
          this.cargandoTrabajadores = false;
          this.errorTrabajadores = trabajadores.length === 0;

          // Si solo hay un trabajador, lo seleccionamos automáticamente
          if (trabajadores.length === 1) {
            this.tatuadorSeleccionado = trabajadores[0].nombre;
            this.seleccionarTrabajador(this.trabajadores[0]);
          }

          // Determinar fecha mínima a mostrar en el calendario
          const hoy = new Date();
          let fechaDisponibleDesde = hoy;

          if (this.tatuador.fechaDisponibleDesde) {
            const fechaTatuador = new Date(this.tatuador.fechaDisponibleDesde);
            // Tomamos la fecha más tardía entre hoy y la del tatuador
            fechaDisponibleDesde = fechaTatuador > hoy ? fechaTatuador : hoy;
          }

          // Convertimos a ISO para usar en ion-datetime
          this.fechaMin = fechaDisponibleDesde.toISOString();
          let fechaTatuador: Date;
          // Generar fechas disponibles a partir de esa fecha
          if (this.tatuador.fecha && this.tatuador.fecha.length > 0) {
            fechaTatuador = new Date(this.tatuador.fecha[0]); // tomamos la primera fecha
          } else {
            fechaTatuador = fechaDisponibleDesde; // fallback si no hay fecha
          }
          },
          error: (err) => {
            console.error('Error al obtener los trabajadores', err);
            this.cargandoTrabajadores = false;
            this.errorTrabajadores = true;
          }
        });

      } else {
        console.warn('No se encontró el tatuador');
        this.cargandoTrabajadores = false;
        this.errorTrabajadores = true;
      }
    });
  }

  get sinHorarioConfigurado(): boolean {
    const horario = this.tatuador?.horario;
    if (!horario || horario.length === 0) return true;
    return !horario.some(h => h.turnos?.length > 0);
  }

  // true si el mes de hoy tendría días laborables pero el límite de citas del
  // estudio (no premium) ya los ha dejado todos fuera de fechasDisponibles.
  get mesActualAgotado(): boolean {
    if (this.tatuador.isPremium) return false;
    const mesHoy = new Date().toISOString().substring(0, 7);
    const habiaDiasEsteMes = this.fechasDisponiblesBase.some(f => f.substring(0, 7) === mesHoy);
    const quedanDiasEsteMes = this.fechasDisponibles.some(f => f.substring(0, 7) === mesHoy);
    return habiaDiasEsteMes && !quedanDiasEsteMes;
  }

  // Primera fecha libre a partir de ahora (ya tiene en cuenta el filtro de
  // meses agotados), para mostrarla en el aviso de "este mes no hay citas".
  get proximaFechaDisponible(): string {
    return this.fechasDisponibles[0] || '';
  }

  get highlightedDates() {
    return this.fechasDisponibles.map(fecha => {
      if (this.diasConEventos[fecha]) {
        const tipo = this.diasConEventos[fecha].tipo;
        return {
          date: fecha,
          textColor: '#fff',
          backgroundColor: '#ff9800' , // naranja o rojo
          border: '1px solid #000'
        };
      } else {
        return {
          date: fecha,
          textColor: '#ffffff',
          backgroundColor: '#28a745',
          border: '1px solid #1e7e34',
        };
      }
    });
  }

  seleccionarTrabajador(trabajador: any) {
    this.tatuadorSeleccionado = trabajador;
    console.log('Trabajador seleccionado:', this.tatuadorSeleccionado);

    // Reset solo los datos de la cita que no afectan al cálculo de horas
    this.estilo = '';
    this.tipo = '';
    this.zona = '';
    this.mensaje = '';
    this.alergias = '';
    this.bocetoFile = null;
    this.bocetoPreview = null;

    // NO resetear: fechaSeleccionada, horasLibres, etc.
    // Solo si quieres, puedes mantener horaSeleccionada vacía:
    this.horaSeleccionada = '';
    this.horasLibres = [];
    this.horasConsultadas = false;
    this.eventoActivo = null;

    // Generar fechas disponibles según el trabajador
    if (this.tatuador.horario) {
      this.fechasDisponiblesBase = this.generarFechasSegunHorario(
        this.tatuador.horario,   // el horario del tatuador
        this.tatuadorSeleccionado.diasLibres,
        180
      );
      this.fechasDisponibles = this.filtrarMesesAgotados(this.fechasDisponiblesBase);
    }

    // Recalcular horas disponibles del trabajador
    this.obtenerHoraDisponibles();
    this.obtenerEventosDelTrabajador();
  }

  // 🔧 Normaliza texto para quitar acentos y pasar a minúsculas
  normalizarTexto(texto: string): string {
    return texto
      ? texto.toLowerCase()
          .normalize("NFD") // separa letras y acentos
          .replace(/[\u0300-\u036f]/g, "") // elimina acentos
          .trim()
      : '';
  }

  generarFechasSegunHorario(
      horarioEstudio: Horario[], // horario del estudio
      diasLibresTatuador: string[], // días que el tatuador no trabaja
      diasAdelante: number
    ): string[] {
      const diasSemanaArray = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
      
      // solo días del estudio que tengan inicio y fin
      const diasTrabaja = horarioEstudio
        .filter(h => h.turnos?.length > 0)  // <-- cambio aquí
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
      console.log("Fechas",fechas);
      return fechas;
    }


  // Quita de las fechas disponibles los días cuyo mes ya alcanzó el límite de
  // citas (solo aplica a tatuadores no premium). El mes siguiente queda libre.
  filtrarMesesAgotados(fechas: string[]): string[] {
    if (this.tatuador.isPremium) return fechas;
    return fechas.filter(f => {
      const mes = f.substring(0, 7); // 'YYYY-MM'
      return (this.conteoCitasPorMes[mes] || 0) < this.LIMITE_CITAS_MES;
    });
  }

  // Función para ion-datetime → habilitar solo las fechas en el array
  habilitarFecha = (fechaIso: string) => {
    const fecha = new Date(fechaIso);

    // Comparamos solo la fecha sin la hora
    return this.fechasDisponibles.some(f => {
      const fDate = new Date(f);
      return fDate.toDateString() === fecha.toDateString();
    });
  };

  async guardarCita() {
    console.log("📌 guardarCita() iniciada");
    console.log("✅ Usuario:", this.usuario);
    console.log("✅ Fecha seleccionada:", this.fechaSeleccionada);
    console.log("✅ Hora seleccionada:", this.horaSeleccionada);
    console.log("✅ Boceto file:", this.bocetoFile);

    if (!this.cita) this.cita = {} as Cita;

    if(!this.acepto){
      this.presentToast(this.translate.instant('APPOINTMENT.ACCEPT_CONDITIONS'), "danger");
      console.warn("⚠️ No aceptó las condiciones");
      return;
    }

    if(this.usuario.movil && this.horaSeleccionada && this.tipo){
      // Rellenar la cita
      this.cita.correo = this.usuario.correo;
      this.cita.nombreUser = this.usuario.nombre;
      this.cita.movil = this.usuario.movil;
      this.cita.dia = this.fechaSeleccionada.split('T')[0];
      this.cita.hora = this.horaSeleccionada;
      this.cita.nombreTatuador = this.tatuadorSeleccionado.nombre;
      this.cita.estilo = this.estilo;
      this.cita.mensaje = this.mensaje;
      this.cita.tipo = this.tipo;
      this.cita.zona = this.zona;
      this.cita.alergia = this.alergias;

      const loading = await this.loadingCtrl.create({
        message: this.translate.instant('APPOINTMENT.SENDING') || 'Generando la cita...',
        spinner: 'crescent'
      });
      await loading.present();

      try {
        if (this.bocetoFile) {
          console.log("📤 Subiendo boceto:", this.bocetoFile.name);
          const urls = await this.user.subirImagenBoceto([this.bocetoFile], this.usuario.uid, this.tatuador.uid);
          console.log("✅ Boceto subido con URL:", urls);
          this.cita.boceto = urls[0];
        }

        console.log("📝 Guardando cita en Firestore:", this.cita);
        await this.tiendaTatuador.guardarCita(this.cita, this.usuario.uid, this.tatuador.uid);
        console.log("✅ Cita guardada con éxito");

        await loading.dismiss();

        await this.presentToast(this.translate.instant('APPOINTMENT.SAVED_SUCCESS'), "success");

        try {
          if (!this.isPremium) {
            console.log("📺 Mostrando interstitial");
            await this.mostrarInterstitial();
          }
        } catch (err) {
          console.warn("⚠️ Interstitial no se pudo mostrar:", err);
        }

        // Resetear campos
        console.log("🔄 Reseteando formulario");
        this.cita = {} as Cita;
        this.horaSeleccionada = '';
        this.estilo = '';
        this.mensaje = '';
        this.tipo = '';
        this.tatuadorSeleccionado.nombre = '';
        this.fechaSeleccionada = this.fechaMin;
        this.bocetoFile = null;
        this.bocetoPreview = null;

        this.router.navigate(['/tabs/cita']);
      } catch (err: any) {
        console.error("❌ Error al guardar cita:", err);
        await loading.dismiss();
        if (err?.message !== 'LIMITE_MES_ALCANZADO') {
          this.presentToast(this.translate.instant('APPOINTMENT.MISSING_FIELDS'), "danger");
        }
      }
    } else {
      console.warn("⚠️ Faltan campos obligatorios para guardar la cita");
      this.presentToast(this.translate.instant('APPOINTMENT.MISSING_FIELDS'), "danger");
    }
  }

  async guardarConsulta() {
    console.log(this.acepto);
    if (!this.cita) this.cita = {} as Cita;

    if(!this.acepto){
      this.presentToast(this.translate.instant('APPOINTMENT.ACCEPT_CONDITIONS'), "danger");
      return; // salir si no acepta
    }

    if(this.usuario.movil){
      // Rellenar la cita
      this.datosConsulta.nombreUser = this.usuario.nombre
      this.datosConsulta.movil = this.usuario.movil
      this.datosConsulta.correo = this.usuario.correo
      this.datosConsulta.estilo = this.estilo
      this.datosConsulta.mensaje = this.mensaje 
      this.datosConsulta.tipo = this.tipo
      this.datosConsulta.nombreTatuador = this.tatuadorSeleccionado.nombre
      this.datosConsulta.zona = this.zona
      this.datosConsulta.predeterminado = this.preferiblemente

      this.datosConsulta.consentimiento = {
        firmado: true,
        fecha: Date.now(),               // timestamp (ms)
        fechaISO: new Date().toISOString(),
        uidFirma: this.usuario.uid
      };

      const loading = await this.loadingCtrl.create({
        message: this.translate.instant('APPOINTMENT.SENDING') || 'Generando la consulta...',
        spinner: 'crescent'
      });
      await loading.present();

      try {
        // Subir boceto si existe
        if (this.bocetoFile) {
          console.log("📤 Subiendo boceto de consulta:", this.bocetoFile.name);
          const urls = await this.user.subirImagenBoceto([this.bocetoFile], this.usuario.uid, this.tatuador.uid);
          this.datosConsulta.boceto = urls[0];
        }

        // Guardar consulta
        await this.tiendaTatuador.guardarConsulta(this.datosConsulta, this.usuario.uid, this.tatuador.uid);

        await loading.dismiss();

        if (!this.isPremium) {
          await this.mostrarInterstitial();
        }

        await this.presentToast(this.translate.instant('APPOINTMENT.SAVED_SUCCESS'), "success");

        this.bocetoFile = null;
        this.bocetoPreview = null;

        this.router.navigate(['/tabs/folder/' + this.usuario.uid]);
      } catch (err) {
        console.error(err);
        await loading.dismiss();
        this.presentToast(this.translate.instant('APPOINTMENT.MISSING_FIELDS'), "danger");
      }
    } else {
      this.presentToast(this.translate.instant('APPOINTMENT.MISSING_FIELDS'), "danger");
    }
  }

  async mostrarInterstitial() {
    try {
        const adId = Capacitor.getPlatform() === 'ios' 
          ? 'ca-app-pub-1532953644939730/3954231769' 
          : 'ca-app-pub-1532953644939730/4820289551';

        await AdMob.prepareInterstitial({ adId });
        await AdMob.showInterstitial();

        const listener = await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => {
          listener.remove();
        });

      } catch (error) {
        console.error('Error mostrando anuncio:', error);
      }
    }


  siguiente(){
    this.primerPaso = false;
    this.segundoPaso =true;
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

  volver(){
    if(this.primerPaso){
      this.navCtrl.back();
    } else {
      this.primerPaso = true;
      this.segundoPaso = false;
    }
  }

  async obtenerHoraDisponibles() {
    
    if (!this.tatuadorSeleccionado?.uid || !this.duracionCita) return;

    const estudioId = this.tatuador.uid;
    const trabajadorId = this.tatuadorSeleccionado.uid;
    const fecha = this.fechaSeleccionada.split('T')[0];

    // Revisar si hay eventos del día
    const evento = this.diasConEventos[fecha];
    this.cita.direccion = evento ? evento.ciudad : this.tatuador.ciudad;
    this.eventoActivo = evento || null;
    if (evento) {
      const msg = this.translate.instant('TATTOOIST.EVENT_WARNING', { ciudad: evento.ciudad });
      this.presentToast(msg, 'warning');
    }

    this.horasConsultadas = false;

    const diasSemanaArray = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];

    // Aseguramos que sea Date
    const fechas = new Date(this.fechaSeleccionada);

    // Ahora sí funciona getDay()
    const nombreDia = diasSemanaArray[fechas.getDay()];


    // Obtener el horario de ese día
    const horarioDelDia = this.tatuador?.horario?.find(
      h => this.normalizarTexto(h.dia) === this.normalizarTexto(nombreDia)
    );

    let horarioBase: string[] = [];

    (horarioDelDia?.turnos ?? []).forEach(turno => {
      horarioBase = horarioBase.concat(this.generarHorasEntre(turno.inicio, turno.fin));
    });
      
    // 1️⃣ Traer horas bloqueadas
    this.firestore.getHorasBloqueadas(estudioId, trabajadorId, fecha)
      .subscribe({
      next: horasBloqueadas => {
        this.horasBloqueadas = horasBloqueadas;
        console.log(this.horasBloqueadas);

        // 2️⃣ Traer todas las citas del día
        this.firestore.getCitasDelDia(estudioId, this.tatuadorSeleccionado.nombre, fecha)
          .subscribe({
          next: (citasDelDia: any[]) => {

            // 3️⃣ Calcular rangos ocupados
            const rangosOcupados: { inicio: Date, fin: Date }[] = citasDelDia.map(c => {
              const [h, m] = c.hora.split(':').map(Number);
              const inicio = new Date(fecha);
              inicio.setHours(h, m);
              const duracion = c.duracion ?? 80;
              const buffer = 15;
              const fin = new Date(inicio.getTime() + (duracion + buffer) * 60000);
              return { inicio, fin };
            });

            // 4️⃣ Obtener horas base del tatuador
            this.firestore.getHorasDisponibles(
              estudioId, fecha, this.tatuadorSeleccionado.nombre, horarioBase ?? []
            ).subscribe({
            next: horasDisponibles => {
              const fechaSeleccionadaDate = new Date(fecha);

              // Filtrar horas pasadas y quitar la última (cierre)
              let horasFiltradas = horasDisponibles
                .slice(0, horasDisponibles.length - 1)
                .filter(hora => {
                  const [h, m] = hora.split(':').map(Number);
                  return fechaSeleccionadaDate > new Date() ||
                        (h > new Date().getHours() || (h === new Date().getHours() && m > new Date().getMinutes()));
                });

              // 5️⃣ Filtrar según duración, bloqueadas y citas previas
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

              // Ordenar cronológicamente
              this.horasLibres.sort((a, b) => {
                const [ah, am] = a.split(':').map(Number);
                const [bh, bm] = b.split(':').map(Number);
                return ah * 60 + am - (bh * 60 + bm);
              });

              this.horasConsultadas = true;
              console.log("Horas libres considerando duración y citas previas:", this.horasLibres);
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
      mInicio += 15; // aumentar cada hora, puedes cambiar si quieres intervalos menores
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
        this.eventos = eventos || [];
        console.log("Eventos", this.eventos);
        this.marcarFechasOcupadas();
      });
  }

  marcarFechasOcupadas() {
    this.diasConEventos = {}; // inicializamos

    this.eventos.forEach(evento => {
      const inicio = new Date(evento.fechaInicio.seconds * 1000);
      const fin = new Date(evento.fechaFin.seconds * 1000);

      // Generamos todos los días entre fechaInicio y fechaFin
      for (let d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
        const fechaStr = d.toISOString().split('T')[0];
        this.diasConEventos[fechaStr] = evento;
      }
    });
  }

  onDateSelected(fecha: string) {
    this.fechaSeleccionada = fecha;

    const evento = this.diasConEventos[fecha];
    this.eventoActivo = evento || null;
    if (evento) {
      // Mostrar alerta de ciudad temporal
      const msg = this.translate.instant('TATTOOIST.EVENT_WARNING', { ciudad: evento.ciudad });
      this.presentToast(msg, 'warning');

      // Actualizar dirección de la cita
      this.cita.direccion = evento.ciudad;
    } else {
      // Dirección normal
      this.cita.direccion = this.tatuador.ciudad;
    }

    // Actualizar horas disponibles según trabajador y fecha
    this.obtenerHoraDisponibles();
  }

  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      this.bocetoFile = file;

      // Crear preview
      const reader = new FileReader();
      reader.onload = (e: any) => {
        this.bocetoPreview = e.target.result;
      };
      reader.readAsDataURL(file);
    }
  }

  actualizarDuracionHoras() {
    switch (this.tipo) {
      case 'Chico': this.cita.duracion = 80; break;
      case 'Mediano': this.cita.duracion = 180; break;
      case 'Grande': this.cita.duracion = 420; break;
      case 'Proyecto': this.cita.duracion = 480; break;
      case 'Retoque': this.cita.duracion = 60; break;
      case 'Sesion': this.cita.duracion = 240; break;
      default: this.cita.duracion = 60;
    }

    this.duracionCita = this.cita.duracion; // Guardamos duración seleccionada

    // Recalcular horas disponibles solo si hay fecha y trabajador seleccionados
    if (this.fechaSeleccionada && this.tatuadorSeleccionado?.uid) {
      this.obtenerHoraDisponibles();
    }
  }

  abrirPDF() {
    console.log("Consentimiento", this.tatuador.consentimientoUrl);
    window.open(this.tatuador.consentimientoUrl, '_blank');
  }
  
}
