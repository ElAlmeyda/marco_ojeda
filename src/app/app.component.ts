import { Component, ElementRef, NgZone, ViewChild } from '@angular/core';
import { UsuariosService } from './backend/usuarios.service';
import { FirestoreAuthService } from './service/firestore-auth.service';
import { FirestoreService } from './service/firestore.service';
import { Cita, Usuario } from './model';
import { NavigationEnd, Router } from '@angular/router';
import { NotificacionService } from './service/notificacion.service';
import { AlertController, MenuController, ModalController, NavController, Platform } from '@ionic/angular';
import { App, URLOpenListenerEvent } from '@capacitor/app';
import { filter, take } from 'rxjs';
import { UbicacionService } from './service/ubicacion.service';
import {
  AdMob,
  BannerAdOptions,
  BannerAdPosition,
  BannerAdSize
} from '@capacitor-community/admob';
import { TranslateService } from '@ngx-translate/core';
import { Storage } from '@ionic/storage-angular';
import { ThemeService } from './backend/theme.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
})
export class AppComponent {
  @ViewChild('mapElement', { static: true }) mapElement!: ElementRef;

  map!: google.maps.Map;

  showList = false;
  change = false;

  usuario: Usuario = {
    nombre: '',
    uid: '',
    correo: '',
    movil: '',
    avatar: ''
  };
  userName = "";
  uid = "";
  progress = true;
  isPremiun: any;
  deepLinkPath: string | null = null;
  private deepLinkHandled = false;
  bannerVisible = false;
  private bannerMargin = 8;

  toggleList() {
    this.showList = !this.showList;
  }

  constructor(
    private user: UsuariosService,
    private themeService: ThemeService,
    public auth: FirestoreAuthService,
    public firestore: FirestoreService,
    public router: Router,
    public notificacion: NotificacionService,
    private modalController: ModalController,
    private zone: NgZone,
    private menu: MenuController,
    public storage: Storage,
    public translate: TranslateService,
    private platform: Platform,
    public ubicacion: UbicacionService,
    private navController: NavController,
    public alertController: AlertController
  ) {
    this.initializeApp();
    this.themeService.init();
  }

  // Altura real de la barra de estado del dispositivo (notch incluido).
  // Si no se puede medir (p. ej. en web), usamos un valor medio razonable.
  private getSafeAreaTop(): number {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top);visibility:hidden;pointer-events:none;';
    document.body.appendChild(probe);
    const height = probe.getBoundingClientRect().height;
    document.body.removeChild(probe);
    return height;
  }

  initializeApp() {
    this.platform.ready().then(async () => {
      const safeAreaTop = this.getSafeAreaTop();
      // Rango de seguridad: en varios Android con notch/punch-hole la barra
      // de estado mide más de 24dp, y si env(safe-area-inset-top) no llega
      // (Android 15 edge-to-edge) o devuelve 0, el anuncio terminaba quedando
      // tapado por la barra de estado (de ahí el mínimo). Pero en otros
      // dispositivos esa misma medición puede devolver un valor exagerado,
      // dejando un hueco enorme en negro debajo del anuncio (de ahí el
      // máximo: suficiente para cualquier status bar real). Subido un poco
      // respecto al rango anterior (32–48) para que el anuncio quede un
      // poco más separado de la barra de estado en todas las pantallas.
      this.bannerMargin = Math.min(Math.max(Math.round(safeAreaTop), 44), 60);

      // En Android (edge-to-edge forzado desde Android 15) env(safe-area-inset-top)
      // no siempre llega al WebView, así que --ion-safe-area-top puede quedar en 0.
      // Forzamos aquí el mismo valor medido (o el fallback) para que el margen superior
      // se respete también cuando el banner de anuncios no llega a mostrarse.
      document.documentElement.style.setProperty('--ion-safe-area-top', `${this.bannerMargin}px`);

      await AdMob.initialize();
      await AdMob.requestTrackingAuthorization();

      // Solo reaccionamos al final de cada navegación
      this.router.events
        .pipe(filter(e => e instanceof NavigationEnd))
        .subscribe(() => {
          if (this.isPremiun) return;
          if (this.isInsideTabs(this.router.url)) {
            this.showBanner();
          } else {
            this.hideBanner();
          }
        });

      this.handleBackButton();

      // Escucha deep links
      App.addListener('appUrlOpen', (event: URLOpenListenerEvent) => {
        console.log('Deep link recibido:', event.url);
        try {
          const url = new URL(event.url);
          this.deepLinkPath = url.pathname;
        } catch (e) {
          console.error('Error procesando deep link', e);
        }
      });

      // Suscripción a Firebase Auth
      this.auth.stateAuth().subscribe(async res => {
        if (res) {
          this.uid = res.uid;
          await this.obtenerUsuario();
          this.isPremiun = await this.user.isPremium(this.uid);

          // Si es premium, quitamos el banner
          if (this.isPremiun) {
            await this.hideBanner();
          }

          // Intentamos navegar a deep link si existe
          this.tryNavigateDeepLink();

          // Solo navegar al folder si no hay deep link
          if (!this.deepLinkHandled) {
            this.router.navigate(['/tabs/folder', this.uid]);
          }
        } else {
          this.uid = '';
          this.isPremiun = false;
          this.user.changeUserLogin(false);
          this.change = this.user.usuarioLogin;
          if (!this.deepLinkHandled) {
            this.router.navigate(['/tabs/folder', this.uid]);
          }
        }
      });
    });
  }

  private tryNavigateDeepLink() {
    if (this.deepLinkPath && !this.deepLinkHandled) {
      this.zone.run(() => this.router.navigateByUrl(this.deepLinkPath!));
      this.deepLinkHandled = true;
      this.deepLinkPath = null;
    }
  }

  async showBanner() {
    if (this.bannerVisible) return;
    this.bannerVisible = true;
    const options: BannerAdOptions = {
      adId: 'ca-app-pub-1532953644939730/7244903225', // reemplaza con tu ID real
      adSize: BannerAdSize.BANNER,
      position: BannerAdPosition.TOP_CENTER,
      margin: this.bannerMargin
    };
    try {
      await AdMob.showBanner(options);
    } catch (e) {
      console.error('Error mostrando banner', e);
      this.bannerVisible = false;
    }
  }

  async hideBanner() {
    if (!this.bannerVisible) return;
    this.bannerVisible = false;
    try {
      await AdMob.removeBanner();
    } catch (e) {
      console.error('Error quitando banner', e);
    }
  }

  async ngOnInit() {
    await this.storage.create();
    const savedLang = await this.storage.get('app_language');
    if (savedLang) {
      // Set default lang solo una vez
      this.translate.setDefaultLang('es');
      // Usar el idioma guardado
      this.translate.use(savedLang);
    } else {
      const defaultLang = 'es';
      this.translate.setDefaultLang(defaultLang);
      this.translate.use(defaultLang);
      await this.storage.set('app_language', defaultLang);
    }
  }

  obtenerUsuario() {
    this.user.getUsuarios().subscribe(() => {
      const usuario = this.user.getUsuarioConcreto(this.uid);
      if (usuario) {
        this.usuario = usuario;
        this.userName = this.usuario.nombre;
        this.user.changeUserLogin(true);
        this.change = this.user.usuarioLogin;
      } else {
        console.log('Usuario no encontrado');
      }
    });
  }

  logout() {
    this.auth.logout();
    this.user.changeUserLogin(false);
    this.change = this.user.usuarioLogin;
  }

  async checkConnectivityAndAuth() {
    const isOnline = navigator.onLine;

    if (!isOnline) {
      this.progress = false;
      return;
    }

    this.auth.stateAuth().pipe(take(1)).subscribe(async res => {
      console.log(res?.uid);
      if (res != null) {
        // RevenueCat
        this.usuario.uid = res.uid;

        // Establece la ubicación
        await this.ubicacion.obtenerUbicacionPrimero();

        // Navegación
        await this.router.navigate(['/tabs/folder', res.uid]);
        this.ocultarSplashScreen();

      } else {
        this.usuario.uid = '';
        await this.router.navigate(['/tabs/folder', this.usuario.uid]);
        this.ocultarSplashScreen();
      }
    });
  }

  ocultarSplashScreen() {
    const splashScreen = document.getElementById('splash-screen');
    if (splashScreen) {
      splashScreen.style.display = 'none';
    }
  }

  handleBackButton() {
    this.platform.backButton.subscribeWithPriority(10, async () => {
      const currentRoute = this.router.url; // Obtén la ruta actual
      const modal = await this.modalController.getTop();

      // Si hay un modal abierto, ciérralo
      if (modal) {
        modal.dismiss();
        return; // Sal de la función para evitar que se ejecute el resto
      }

      if (currentRoute === '/inicio-sesion') {
        App.exitApp(); // Cierra la aplicación sin mostrar alerta
        return;
      }

      if (currentRoute.startsWith('/tatuador/')) {
        this.navController.navigateForward(['/tabs/folder', this.uid]);
        return;
      }

      // Verifica si la ruta es una de las rutas de tabs
      if (this.isInsideTabs(currentRoute)) {
        const alert = await this.alertController.create({
          header: 'Salir de la aplicación',
          message: '¿Estás seguro de que deseas salir?',
          buttons: [
            {
              text: 'Cancelar',
              role: 'cancel'
            },
            {
              text: 'Salir',
              handler: () => {
                App.exitApp(); // Cierra la aplicación
              }
            }
          ]
        });
        await alert.present();
      } else {
        // Si no está dentro de tabs, navegar hacia atrás
        this.navController.back(); // Regresar a la pestaña anterior
      }
    });
  }

  // Función para verificar si la ruta actual está dentro de las pestañas
  isInsideTabs(route: string): boolean {
    return route.startsWith('/tabs');
  }
}