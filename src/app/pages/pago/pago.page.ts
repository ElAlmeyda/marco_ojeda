import { Component, OnInit } from '@angular/core';
import { NavController, Platform, ToastController } from '@ionic/angular';
import { Usuario } from 'src/app/model';
import { FirestoreAuthService } from 'src/app/service/firestore-auth.service';
import { FirestoreService } from 'src/app/service/firestore.service';
import { CustomerInfo, LOG_LEVEL, Purchases } from '@revenuecat/purchases-capacitor';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom, take } from 'rxjs';

@Component({
  selector: 'app-pago',
  templateUrl: './pago.page.html',
  styleUrls: ['./pago.page.scss'],
})
export class PagoPage implements OnInit {

  planes: any[] = [];
  usuarioActual: Usuario = {
    uid: '',
    nombre: '',
    correo: '',
    token: ''
  };
  selectedPlan: any = null;
  selectedPrice: number | null = null;
  selectedPlanId: string | null = null;
  buyText = '';
  selectedPackage: any = null;

  productos: Array<{id: string, nombre: string, precio: string, package?: any}> = [];
  cargandoOfertas = true;
  errorCargaOfertas = false;

  constructor(
    public navCtrl: NavController,
    private platform: Platform,
    public toast: ToastController,
    public firestore: FirestoreService,
    public auth: FirestoreAuthService, public translate: TranslateService
  ) {
     this.auth.stateAuth().subscribe(async res => {
      if (res != null) {
        this.usuarioActual.uid = res.uid;
      } else {
        this.usuarioActual.uid= '';
      }
    });
   }

  async ngOnInit() {
    this.buyText = this.translate.instant('CONTINUE');
    await this.platform.ready();
    await this.cargarOfertas();
  }

  async cargarOfertas() {
    this.cargandoOfertas = true;
    this.errorCargaOfertas = false;
    try {
      await Purchases.setLogLevel({ level: LOG_LEVEL.DEBUG });

      const apiKey = this.platform.is('ios')
        ? 'appl_JTYmAafcZkHsWBSWCPjfmMRdcPA'    // Cambia por tu clave pública de iOS
        : 'goog_BKQFgSYBqZxAEaOedanxRnpUSNu';  // Clave pública de Android

      await Purchases.configure({ apiKey });

      const offerings = await Purchases.getOfferings();

      const premiumOffering = offerings.all['sin_anuncios'];

      this.productos = [];

      if (premiumOffering && premiumOffering.availablePackages.length > 0) {
        const pkg = premiumOffering.availablePackages[0];
        console.log(pkg);
        this.productos.push({
          id: pkg.product.identifier,
          nombre: 'Plan Sin Anuncios',
          precio: pkg.product.priceString,
          package: pkg
        });
      }

      if (this.productos.length === 0) {
        this.errorCargaOfertas = true;
      }
    } catch (error) {
      console.error('Error inicializando compras o cargando offerings:', error);
      this.errorCargaOfertas = true;
    } finally {
      this.cargandoOfertas = false;
    }
  }

  volver() {
    this.navCtrl.back();
  }

  selectPlan(plan: any) {
    this.selectedPackage = plan.package;
    this.selectedPlanId = plan.id;
    this.buyText = this.translate.instant('PAYMENT.PAY_BUTTON', { price: plan.precio });
    console.log("Plan completo:", JSON.stringify(plan, null, 2));
  }

  
  async pagar() {
      if (!this.usuarioActual.uid) {
        this.presentToast(this.translate.instant('PAYMENT.LOGIN_REQUIRED'), 'warning');
        return;
      }

      if (!this.selectedPackage) {
        this.presentToast(this.translate.instant('PAYMENT.SELECT_PLAN_FIRST'), 'warning');
        return;
      }

      await this.vincularRevenueCat();

      try {
        const { customerInfo }: { customerInfo: CustomerInfo } = await Purchases.purchasePackage({
          aPackage: this.selectedPackage
        });

        console.log('Compra exitosa:', customerInfo);

        const userId = this.usuarioActual.uid; // Asumiendo que tienes el uid
        const fechaCompra = new Date();
        const fechaExpiracion = new Date(fechaCompra);
        fechaExpiracion.setFullYear(fechaExpiracion.getFullYear() + 1);

        await this.firestore.updatePremium(userId, {
          planId: this.selectedPackage.product.identifier,
          entitlementId: customerInfo.entitlements.active,
          fechaCompra: fechaCompra.toISOString(),
          fechaExpiracion: fechaExpiracion.toISOString(),
          activo: true,
        });

        this.presentToast(this.translate.instant('PAYMENT.SUCCESS_PURCHASE'), 'success');
        // Aquí puedes guardar el estado de la suscripción en tu backend
        this.navCtrl.navigateForward(['/tabs/folder', this.usuarioActual.uid]);
      } catch (error: any) {
        if (error.userCancelled) {
          console.log('🟡 El usuario canceló manualmente la compra.');
        } else {
          console.error('❌ Error durante el proceso de compra:', error);
          if (error.code === 'NetworkError') {
            this.presentToast(this.translate.instant('PAYMENT.NETWORK_ERROR'), 'danger');
          } else if (error.code === 'PurchaseInvalidError') {
            this.presentToast(this.translate.instant('PAYMENT.INVALID_PURCHASE'), 'danger');
          } else {
            this.presentToast(this.translate.instant('PAYMENT.GENERIC_ERROR'), 'danger');
          }
        }
      }
  }

  /**
   * Une la compra al usuario de la app (uid) y le pasa a RevenueCat su código de embajador,
   * para que el webhook de Meowth sepa a qué código va cada pago. Si falla, se compra igual.
   */
  private async vincularRevenueCat() {
    const uid = this.usuarioActual.uid;
    if (!uid) return;
    try {
      await Purchases.logIn({ appUserID: uid });
      const usuario = await firstValueFrom(this.firestore.getDoc<Usuario>('Usuarios', uid).pipe(take(1)));
      const codigo = usuario?.codigoSorteo?.trim().toUpperCase();
      if (codigo) await Purchases.setAttributes({ codigo_embajador: codigo });
    } catch (e) {
      console.error('No se ha podido vincular RevenueCat con el usuario:', e);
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

}
