import { Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

// Lista de estilos con traducción disponible en src/assets/i18n/*.json (clave STYLE.*)
const ESTILOS_CANONICOS = [
  'Realismo', 'Tradicional', 'Neotradicional', 'Blackwork', 'Fineline',
  'Geométrico', 'Dotwork', 'Lettering', 'Trash Polka', 'Watercolor',
  'Japanese', 'Tribal', 'Surrealismo', 'Biomecánico', 'Anime', 'Sketch',
  'Oriental', 'Microrealismo', 'Mahori', 'Chicano'
];

function normalizar(texto: string): string {
  return texto
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

const ESTILOS_NORMALIZADOS = ESTILOS_CANONICOS.map(e => ({ clave: e, normalizado: normalizar(e) }));

// Traduce el nombre de un estilo de tatuaje aunque venga con distinta
// capitalización o acentos a los definidos en STYLE.* (por ejemplo,
// estilos guardados por el tatuador fuera de esta app). Si no se
// reconoce ningún estilo, se muestra el texto tal cual en vez de la
// clave de traducción rota (p. ej. "STYLE.Biomecanico").
@Pipe({ name: 'styleLabel', pure: false })
export class StyleLabelPipe implements PipeTransform {
  constructor(private translate: TranslateService) {}

  transform(estilo: string | null | undefined): string {
    if (!estilo) {
      return '';
    }
    const normalizado = normalizar(estilo);
    const encontrado = ESTILOS_NORMALIZADOS.find(e => e.normalizado === normalizado);
    return encontrado
      ? this.translate.instant('STYLE.' + encontrado.clave)
      : estilo;
  }
}
