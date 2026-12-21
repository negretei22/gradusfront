import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgxMaskDirective } from 'ngx-mask';
import { FinanzasService } from '../services/finanzas.service';
import { AlertsService } from '../core/alerts.service';
import * as XLSX from 'xlsx-js-style';
import { saveAs } from 'file-saver';
import JSZip from "jszip";
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { ConciliacionService } from '../services/conciliacion.service';
import { finalize } from 'rxjs/operators';

import {
  CdkDragDrop,
  moveItemInArray
} from '@angular/cdk/drag-drop';
import { HostListener } from '@angular/core';
import { Subject, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { PDFDocument } from 'pdf-lib';
import { AuthService } from '../core/services/auth.service';
import { Router } from '@angular/router';




@Component({
  selector: 'app-finanzas',
  imports: [CommonModule, FormsModule, NgxMaskDirective, DragDropModule],
  templateUrl: './finanzas.component.html',
  styleUrl: './finanzas.component.css'
})



export class FinanzasComponent implements OnInit {

  puedeVer = false;
  puedeEditar = false;
  puedeEliminar = false;
  cargandoConciliacion = false;
  mostrarSubida = false;


  private busquedaRazonSocial$ = new Subject<string>();
  private busquedaConcepto$ = new Subject<string>();
  resultadosBusqueda: any[] = [];
  resultadosConceptos: any[] = [];



  @HostListener('document:keydown.escape')
  onEscapePress() {
    this.mostrarMenuArchivos = null;
    if (this.showModal) {
      this.closeModal();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.mostrarMenuArchivos === null && !this.filtroAbierto) return;

    const target = event.target as HTMLElement;

    if (this.mostrarMenuArchivos !== null && !target.closest('.archivos-indicador')) {
      this.mostrarMenuArchivos = null;
    }

    if (this.filtroAbierto && !target.closest('.filter-row') && !target.closest('.th-filter')) {
      this.filtroAbierto = null;
    }
  }

  constructor(
    private finanzasService: FinanzasService,
    private alert: AlertsService,
    private authService: AuthService,
    private conciliacionService: ConciliacionService,
    private router: Router
  ) { }


  movimientos: any[] = []
  titulo: string = 'Nuevo Movimento Financiero'
  id: number = 0;
  textoBoton: string = 'Guardar'
  razon_social: string = ''
  rfc: string = ''
  folio_fiscal: string = ''
  editing: boolean = false
  filtroMovimiento: string = ''
  movimientosFiltrados: any[] = []
  showModal = false
  tipo_movimiento_id: number = 0
  fecha_pago: string = '0000-00-00'
  fecha_factura: string = '0000-00-00'
  sin_factura: boolean = false;
  concepto: string = ''
  importe_sin_iva: number | null = null;
  iva_acreditable: number | null = null;
  iva_traslado: number = 0;
  isr_retenido: number | null = null;
  iva_retenido: number | null = null;
  granTotal: number | null = null;
  filtroAnio: number = 2026;
  filtroMes: number = new Date().getMonth() + 1;
  categoria_id: any = '';
  categorias: any[] = []
  metodo_pago_id: any = '';
  metodosPago: any[] = []
  ingresos = 0;
  egresos = 0;
  inversiones = 0;
  saldo = 0;
  iva: number = 16; // default
  tab = 'todos';
  cargandoFormulario = false;
  guardando = false;
  mesesVisibles: any[] = [];
  metodoPagoFiltro: number = 0;
  expandidoKey: string | null = null;
  donde_aplica: number | null = null;
  opcionesDondeAplicaCatalogo: any[] = [];
  pago_dividido = false;
  pagos: { metodo_pago_id: number; importe: any }[] = [];
  // ===== FILTROS DE ENCABEZADO =====
  filtroAbierto: string | null = null;
  filtroMovimientoConciliacion: 'todos' | 'comentario' | 'unido' = 'todos';

  filtroFechaPagoDesde: string = '';
  filtroFechaPagoHasta: string = '';
  filtroFechaFacturaDesde: string = '';
  filtroFechaFacturaHasta: string = '';
  filtroRazonSocial: string = '';
  filtroConcepto: string = '';
  filtroMonto: string = '';
  showConciliar = false;
  archivoPdf: File | null = null;
  conciliando = false;
  conciliacion: any = null;
  errorConciliar = '';
  usuarioActual: string = '';
  cargandoFinanzas = true;

  activo_maquinaria_id: number | null = null;
  numero_pago: number | null = null;
  textoActivo = '';
  activoSel: any = null;
  resultadosActivos: any[] = [];
  private busquedaActivo$ = new Subject<string>();

  filtroTipoConciliacion: 'todos' | 'ingreso' | 'egreso' = 'todos';

  filtroEstadoConciliacion: 'todos' | 'ok' | 'pendiente' = 'todos';

  filtroDiferenciaConciliacion: 'todos' | 'centavos' = 'todos';

  selBanco = new Set<number>();
  selSistema = new Set<number>();
  seleccion = { sumB: 0, sumSin: 0, sumCon: 0, cuadra: false };





  tiposArchivo = [
    { key: 'factura', label: 'Factura' },
    { key: 'pago', label: 'Comprobante de Pago' },
  ];

  private mapaCampos: Record<string, string> = {
    factura: 'archivo_factura',
    pago: 'archivo_pago'
  };

  // "Dónde se aplica" es un catálogo de MySQL (tabla donde_aplica) que se carga
  // del endpoint GET /finanzas/donde-aplica, ordenado por nombre (alfabético).
  // El código se guarda en donde_aplica (tinyint). Solo aplica a la categoría 17:
  // 1 = Puerto Peñasco y 2 = Hermosillo son fijos (los datos ya guardados y el
  // módulo obra-puerto-penasco los interpreta así).

  get mostrarDondeAplica(): boolean {
    return +this.tipo_movimiento_id === 2 && +this.categoria_id === 17;
  }

  get opcionesDondeAplica(): { codigo: number; etiqueta: string }[] {
    return (this.opcionesDondeAplicaCatalogo || []).map(o => ({
      codigo: +o.id_donde_aplica,
      etiqueta: o.nombre,
    }));
  }


  get totalImporte(): number {
    return Number(String(this.importe_sin_iva ?? '').replace(/,/g, '')) || 0;
  }

  get mostrarActivo(): boolean {
    return +this.tipo_movimiento_id === 2 && +this.categoria_id === 19;
  }

  private grupoTieneComentario(g: any): boolean {
    if (g.manual && g.comentario) return true;
    const hayNota = (arr: any[]) => (arr || []).some(x => x.notas?.length);
    return hayNota(g.banco) || hayNota(g.sistema);
  }

  detallesExpandidos = new Set<string>();

  toggleDetalle(key: string): void {
    if (this.detallesExpandidos.has(key)) {
      this.detallesExpandidos.delete(key);
    } else {
      this.detallesExpandidos.add(key);
    }
  }

  toggleBanco(id: number) {
    this.selBanco.has(id) ? this.selBanco.delete(id) : this.selBanco.add(id);
    this.recalcSeleccion();
  }

  toggleSistema(id: number) {
    this.selSistema.has(id) ? this.selSistema.delete(id) : this.selSistema.add(id);
    this.recalcSeleccion();
  }

  limpiarSeleccion() {
    this.selBanco.clear();
    this.selSistema.clear();
    this.recalcSeleccion();
  }

  recalcSeleccion() {
    let sumB = 0, sumSin = 0, sumCon = 0;

    for (const g of (this.conciliacion?.grupos ?? [])) {
      if (g.manual) continue;
      for (const b of g.banco) if (this.selBanco.has(b.id)) sumB += Number(b.monto);
      for (const s of g.sistema) {
        if (this.selSistema.has(Number(s.id))) {
          sumSin += Number(s.monto);
          sumCon += Number(s.monto_con_iva);
        }
      }
    }

    const r = (n: number) => Math.round(n * 100);
    this.seleccion = {
      sumB, sumSin, sumCon,
      cuadra: this.selBanco.size > 0 && this.selSistema.size > 0 &&
        (Math.abs(r(sumB) - r(sumSin)) <= 5 || Math.abs(r(sumB) - r(sumCon)) <= 5)
    };
  }

  private actualizarConciliacion(res: any) {
    this.conciliacion = res;
    this.limpiarSeleccion();
  }

  async unirSeleccion() {
    if (!this.seleccion.cuadra) return;

    const r = await Swal.fire({
      title: 'Unir registros',
      text: `${this.selBanco.size} del PDF ↔ ${this.selSistema.size} del sistema`,
      input: 'textarea',
      inputLabel: 'Comentario (puedes editarlo)',
      inputValue: this.textoUnionAutomatico(this.selBanco.size, this.selSistema.size),
      showCancelButton: true,
      confirmButtonText: 'Unir',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0f7a5c',
      cancelButtonColor: '#8a959e',
      customClass: {
        title: 'swal-titulo-sistema',
        input: 'swal-input-sistema'
      }
    });
    if (!r.isConfirmed) return;

    this.conciliacionService.unir(
      this.conciliacion.conciliacion.id,
      Array.from(this.selBanco),
      Array.from(this.selSistema),
      (r.value || '').trim()
    ).subscribe({
      next: (res: any) => this.actualizarConciliacion(res),
      error: (err: any) => Swal.fire('No se pudo unir', err.error?.message || 'Error', 'error')
    });
  }

  quitarUnion(grupoId: number) {
    Swal.fire({
      title: '¿Deshacer la unión?',
      text: 'Los renglones volverán a emparejarse automáticamente.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, deshacer',
      cancelButtonText: 'Cancelar'
    }).then(r => {
      if (!r.isConfirmed) return;
      this.conciliacionService.quitarUnion(grupoId).subscribe({
        next: (res: any) => this.actualizarConciliacion(res)
      });
    });
  }

  async comentar(lado: 'banco' | 'sistema', refId: number) {
    const r = await Swal.fire({
      title: 'Agregar comentario',
      input: 'textarea',
      inputPlaceholder: 'Ej: Pago pendiente de reflejar, se captura el lunes...',
      showCancelButton: true,
      confirmButtonText: 'Guardar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0f7a5c',
      cancelButtonColor: '#8a959e',
      customClass: {
        title: 'swal-titulo-sistema',
        input: 'swal-input-sistema'
      },
      inputValidator: v => (!v?.trim() ? 'Escribe un comentario' : null)
    });
    if (!r.isConfirmed) return;

    this.conciliacionService.agregarNota(
      this.conciliacion.conciliacion.id, lado, refId, r.value
    ).subscribe({
      next: (res: any) => this.actualizarConciliacion(res)
    });
  }

  quitarNota(notaId: number) {
    this.conciliacionService.quitarNota(notaId).subscribe({
      next: (res: any) => this.actualizarConciliacion(res)
    });
  }


  getGruposConciliacion(): any[] {
    const grupos = this.conciliacion?.grupos || [];

    return grupos.filter((g: any) => {

      const coincideTipo =
        this.filtroTipoConciliacion === 'todos' ||
        g.tipo === this.filtroTipoConciliacion;

      const coincideEstado =
        this.filtroEstadoConciliacion === 'todos' ||
        (this.filtroEstadoConciliacion === 'ok'
          ? g.estado === 'ok'
          : g.estado !== 'ok');

      const coincideDiferencia =
        this.filtroDiferenciaConciliacion === 'todos' ||
        (g.estado === 'ok' && g.tolerancia === true);

      if (this.filtroMovimientoConciliacion === 'comentario' && !this.grupoTieneComentario(g)) return false;
      if (this.filtroMovimientoConciliacion === 'unido' && !g.manual) return false;

      return coincideTipo && coincideEstado && coincideDiferencia;
    });
  }


  limpiarFiltrosConciliacion(): void {
    this.filtroTipoConciliacion = 'todos';
    this.filtroEstadoConciliacion = 'todos';
    this.filtroDiferenciaConciliacion = 'todos';
    this.filtroMovimientoConciliacion = 'todos';
  }

  estaExpandido(key: string): boolean {
    return this.detallesExpandidos.has(key);
  }

  limpiarDescripcionConciliacion(texto: string): string {
    return (texto || '')
      .replace(
        /^\s*(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}|\d{2}-[A-Z]{3}-\d{2,4})\s*[·:|\-]\s*/i,
        ''
      )
      .trim();
  }

  onPdfSeleccionado(ev: any) {
    this.archivoPdf = ev.target.files?.[0] ?? null;
    this.conciliacion = null;
  }
  abrirConciliar() {
    this.archivoPdf = null;
    this.conciliacion = null;
    this.errorConciliar = '';
    this.mostrarSubida = false;
    this.showConciliar = true;
    this.cargandoConciliacion = true;

    this.conciliacionService.cargar(this.filtroAnio, this.filtroMes).subscribe({
      next: (res: any) => {
        this.conciliacion = res;
        this.mostrarSubida = !res;       // si no hay guardada, pide el PDF
        this.cargandoConciliacion = false;
      },
      error: () => {
        this.mostrarSubida = true;
        this.cargandoConciliacion = false;
      }
    });
  }

  conciliar(reemplazar = false) {
    if (!this.archivoPdf) return;
    this.conciliando = true;
    this.errorConciliar = '';

    this.conciliacionService.conciliar(this.archivoPdf, reemplazar)
      .pipe(
        finalize(() => {
          this.conciliando = false;
        })
      )
      .subscribe({
        next: (res: any) => {
          this.conciliacion = res;
          this.conciliando = false;
          this.mostrarSubida = false;
          this.archivoPdf = null;
        },
        error: (err: any) => {
          this.conciliando = false;

          if (err.status === 409) {
            Swal.fire({
              title: 'Ya existe una conciliación',
              text: 'Si cargas este PDF se reemplazarán los renglones del banco y se perderán los comentarios y uniones de ese mes.',
              icon: 'warning',
              showCancelButton: true,
              confirmButtonText: 'Sí, reemplazar',
              cancelButtonText: 'Cancelar',
              confirmButtonColor: '#dc3545'
            }).then(r => { if (r.isConfirmed) this.conciliar(true); });
            return;
          }

          this.errorConciliar = err.error?.message || 'No se pudo conciliar el PDF';
        }
      });
  }


  get diferenciaPagos(): number {
    return Math.round(((Number(this.importe_sin_iva) || 0) - this.sumaPagos) * 100) / 100;
  }



  archivos: { [key: string]: File[] } = {
    factura: [], pago: []
  };
  archivosNombre: { [key: string]: string[] } = {
    factura: [], pago: []
  };
  archivosActuales: { [key: string]: string[] } = {
    factura: [], pago: []
  };
  dragging: { [key: string]: boolean } = {
    factura: false, pago: false
  };



  reordenarArchivos(event: CdkDragDrop<string[]>, key: string) {
    if (event.previousIndex === event.currentIndex) return;

    moveItemInArray(this.archivosActuales[key], event.previousIndex, event.currentIndex);

    // Opción A: no guardar aún, solo cuando el usuario presione "Guardar" del modal
    // Opción B: guardar de inmediato (ver abajo)
    this.guardarOrdenArchivos(key);
  }


  guardarOrdenArchivos(key: string) {
    const campo = this.mapaCampos[key]; // ej: { factura: 'archivo_factura', pago: 'archivo_pago' }

    this.finanzasService
      .actualizarOrdenArchivos(this.id, campo, this.archivosActuales[key])
      .subscribe({
        error: () => alert('No se pudo guardar el nuevo orden')
      });
  }

  toggleExpandido(key: string, event: Event): void {
    event.stopPropagation();
    this.expandidoKey = this.expandidoKey === key ? null : key;
    console.log('Expandido ahora:', this.expandidoKey);
  }

  trackByKey(index: number, item: any): string {
    return item.key;
  }

  toggleFiltro(campo: string): void {
    this.filtroAbierto = this.filtroAbierto === campo ? null : campo;
  }

  private textoUnionAutomatico(nBanco: number, nSistema: number): string {
    const num = (n: number, uno: string, plural: string) => {
      const nombres = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];
      return n === 1 ? uno : `${nombres[n] ?? n} ${plural}`;
    };

    const transferencias = nBanco === 1
      ? 'Se hizo un solo pago'
      : `Se hicieron ${num(nBanco, 'una', 'pagos')}`;

    const facturas = nSistema === 1
      ? 'se generó una sola factura'
      : `se generaron ${num(nSistema, 'una', 'facturas')}`;

    return `${transferencias}, pero ${facturas}.`;
  }

  // ===== FILTRO COMBINADO PARA LA TABLA (tab + método de pago) =====
  // metodoPagoFiltro = -1 es el botón "SIN COMPROBANTE FISCAL": trae los
  // movimientos capturados con "Sin factura" (fecha_factura centinela).
  private esSinFactura(m: any): boolean {
    const f = String(m.fecha_factura || '').split('T')[0];
    return !f || f === '0000-00-00' || f === '1899-11-30' || f === '1900-01-01';
  }

  movimientosVisibles(): any[] {
    const base = this.tab === 'todos' ? this.movimientosFiltrados : this.movimientosFiltradosTabs();
    return this.metodoPagoFiltro === 0
      ? base
      : base.filter(m => this.coincideMetodoPago(m));
  }

  private coincideMetodoPago(m: any): boolean {
    if (this.metodoPagoFiltro === 0) return true;
    if (this.metodoPagoFiltro === -1) return this.esSinFactura(m);
    return m.metodo_pago_id == this.metodoPagoFiltro;
  }

  private coincideTab(tipo: 'ingreso' | 'egreso' | 'nomina' | 'inversion' | 'prestamo'): boolean {
    return this.tab === 'todos' || this.tab === tipo;
  }

  get ingresosCard(): number {
    if (!this.coincideTab('ingreso')) return 0;
    return this.movimientos
      .filter(m => m.tipo_movimiento_id == 1 && this.coincideMetodoPago(m))
      .reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0);
  }

  get nominaCard(): number {
    if (!this.coincideTab('nomina')) return 0;
    return this.movimientos
      .filter(m => m.tipo_movimiento_id == 2 && m.categoria_id == 2 && this.coincideMetodoPago(m))
      .reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0);
  }

  get egresosCard(): number {
    if (!this.coincideTab('egreso')) return 0;
    return this.movimientos
      .filter(m => m.tipo_movimiento_id == 2 && m.categoria_id != 2 && this.coincideMetodoPago(m))
      .reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0);
  }

  get inversionesCard(): number {
    if (!this.coincideTab('inversion')) return 0;
    return this.movimientos
      .filter(m => m.tipo_movimiento_id == 3 && this.coincideMetodoPago(m))
      .reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0);
  }

  getListaActual() {
    return this.movimientosVisibles();
  }
  get prestamosCard(): number {
    if (!this.coincideTab('prestamo')) return 0;
    return this.movimientos
      .filter(m => m.tipo_movimiento_id == 4 && this.coincideMetodoPago(m))
      .reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0);
  }

  get saldoCard(): number {

    return this.ingresosCard - this.egresosCard - this.nominaCard;
  }

  cambiarTab(nuevoTab: string) {
    this.tab = nuevoTab;
    this.metodoPagoFiltro = 0; // reset a "TODOS" cada vez que cambias de tab
  }

  async drop(event: CdkDragDrop<any[]>) {

    moveItemInArray(
      this.movimientos,
      event.previousIndex,
      event.currentIndex
    );

    // Reasignar orden localmente a TODOS los registros visibles
    const items = this.movimientos.map((m, i) => {
      m.orden = i + 1;
      return { id: m.id, orden: m.orden };
    });
    this.aplicarFiltros();
    try {
      await this.finanzasService.updateOrdenMasivo(items);
    } catch (err) {
      console.error('Error actualizando orden', err);
      // opcional: revertir el drag si falla, o mostrar toast de error
    }
  }




  seleccionarMes(mes: number) {
    this.filtroMes = mes;
    this.inicializarFechas();
    this.cargarMovimientos();
    this.getSaldo(this.filtroAnio, mes)
  }

  onCategoriaChange() {
    if (+this.categoria_id === 10) {
      this.fecha_factura = '1900-01-01';
      this.sin_factura = true;
    }
    if (!this.mostrarDondeAplica) {
      this.donde_aplica = null;
      return;
    }
    // El código guardado no está en el catálogo (p. ej. era de la categoría 31,
    // que ya no existe). Solo se limpia cuando el catálogo ya cargó, para no
    // borrar un código válido mientras llega la respuesta del endpoint.
    const codigoActual = this.donde_aplica === null ? null : +this.donde_aplica;
    if (codigoActual !== null && this.opcionesDondeAplicaCatalogo.length > 0 && !this.opcionesDondeAplica.some(o => o.codigo === codigoActual)) {
      this.donde_aplica = null;
    }
  }

  // "Sin factura": deshabilita la fecha y la deja en el centinela '0000-00-00'
  // que el back ya entiende como "sin fecha de factura" (usa fecha_pago).
  onSinFacturaChange() {
    if (this.sin_factura) {
      this.fecha_factura = '0000-00-00';
    } else if (
      this.fecha_factura === '0000-00-00' ||
      this.fecha_factura === '1899-11-30' ||
      this.fecha_factura === '1900-01-01'
    ) {
      this.fecha_factura = '';
    }
  }

  movimientosFiltradosTabs() {

    if (this.tab === 'ingreso') {
      return this.movimientosFiltrados.filter(m =>
        m.tipo_movimiento_id == 1
      );
    }

    if (this.tab === 'nomina') {
      return this.movimientosFiltrados.filter(m =>
        m.tipo_movimiento_id == 2 && m.categoria_id == 2
      );
    }

    if (this.tab === 'egreso') {
      return this.movimientosFiltrados.filter(m =>
        m.tipo_movimiento_id == 2 && m.categoria_id != 2
      );
    }

    if (this.tab === 'inversion') {
      return this.movimientosFiltrados.filter(m =>
        m.tipo_movimiento_id == 3
      );
    }

    if (this.tab === 'prestamo') {
      return this.movimientosFiltrados.filter(m =>
        m.tipo_movimiento_id == 4
      );
    }

    return [];
  }


  meses = [
    { value: 1, text: 'ENERO' },
    { value: 2, text: 'FEBRERO' },
    { value: 3, text: 'MARZO' },
    { value: 4, text: 'ABRIL' },
    { value: 5, text: 'MAYO' },
    { value: 6, text: 'JUNIO' },
    { value: 7, text: 'JULIO' },
    { value: 8, text: 'AGOSTO' },
    { value: 9, text: 'SEPTIEMBRE' },
    { value: 10, text: 'OCTUBRE' },
    { value: 11, text: 'NOVIEMBRE' },
    { value: 12, text: 'DICIEMBRE' }
  ];


  esPDF(nombre: string) {
    return nombre?.toLowerCase().endsWith('.pdf');
  }

  parseArchivosCampo(val: any): string[] {
    if (!val) return [];
    if (Array.isArray(val)) {
      // console.log('YA ES ARRAY:', val);
      return val;
    }
    try {
      const arr = JSON.parse(val);
      //  console.log('PARSEADO JSON:', val, '->', arr);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      //console.log('FALLBACK COMA (falló el JSON.parse):', val, e);
      return String(val).split(',').map((x: string) => x.trim()).filter(Boolean);
    }
  }
  onDragOver(event: DragEvent, key: string) {
    event.preventDefault();
    this.dragging[key] = true;
  }

  onDragLeave(event: DragEvent, key: string) {
    event.preventDefault();
    this.dragging[key] = false;
  }

  onFileSelected(event: any, key: string) {
    const files: FileList = event.target.files;
    if (files && files.length) {
      for (let i = 0; i < files.length; i++) {
        this.archivos[key].push(files[i]);
        this.archivosNombre[key].push(files[i].name);
      }
    }
    event.target.value = '';
  }

  onDrop(event: DragEvent, key: string) {
    event.preventDefault();
    this.dragging[key] = false;

    if (event.dataTransfer?.files.length) {
      const files = event.dataTransfer.files;
      for (let i = 0; i < files.length; i++) {
        this.archivos[key].push(files[i]);
        this.archivosNombre[key].push(files[i].name);
      }
    }
  }

  removeArchivo(key: string, index: number) {
    this.archivos[key].splice(index, 1);
    this.archivosNombre[key].splice(index, 1);
  }

  removeArchivoActual(key: string, index: number) {
    this.archivosActuales[key].splice(index, 1);
  }


  esImagen(nombre: string) {
    return nombre?.match(/\.(jpg|jpeg|png|gif)$/i);
  }

  o(nombre: string) {
    window.open(`http://localhost:3000/uploads/movimientos/${nombre}`, '_blank');
  }



  contarArchivos(m: any): number {
    return this.tiposArchivo.reduce((acc, t) => {
      const val = m[`archivo_${t.key}`];
      if (!val) return acc;
      const arr = this.parseArchivosCampo(val);
      return acc + arr.length;
    }, 0);
  }


  archivosDeMovimiento(m: any) {
    const result: { label: string, archivo: string }[] = [];

    this.tiposArchivo.forEach(t => {
      const val = m[`archivo_${t.key}`];
      if (!val) return;
      const arr = this.parseArchivosCampo(val);

      arr.forEach((a: string, index: number) => {
        result.push({ label: `${t.label} ${index + 1}`, archivo: a });
      });
    });

    return result;
  }

  mostrarMenuArchivos: number | null = null;

  toggleMenuArchivos(id: number) {
    this.mostrarMenuArchivos = this.mostrarMenuArchivos === id ? null : id;
  }


  openModal() {
    this.resetForm()
    this.showModal = true
    this.getMetodosPago()
    this.getDondeAplica()
    this.inicializarFechas()
  }

  inicializarFechas() {
    const hoy = new Date();
    const anioActual = hoy.getFullYear();
    const mesActual = hoy.getMonth() + 1;

    let fecha: Date;

    if (this.filtroMes === mesActual) {
      const ultimoDiaMes = new Date(anioActual, this.filtroMes, 0).getDate();
      const diaFinal = Math.min(hoy.getDate(), ultimoDiaMes);
      fecha = new Date(anioActual, this.filtroMes - 1, diaFinal);
    } else {
      fecha = new Date(anioActual, this.filtroMes - 1, 1);
    }

    this.fecha_pago = this.formatearFecha(fecha);

  }

  formatearFecha(fecha: Date): string {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, '0');
    const d = String(fecha.getDate()).padStart(2, '0');

    return `${y}-${m}-${d}`;
  }

  cargaCategorias(id_categoria: number) {
    this.getCategorias(id_categoria)
  }

  cargarMovimientos() {
    this.cargandoFinanzas = true;

    this.finanzasService.getMovimientos(this.filtroAnio, this.filtroMes)
      .subscribe({
        next: (res) => {
          this.movimientos = res as any[];
          this.aplicarFiltros();
          this.cargandoFinanzas = false;
        },
        error: (err) => {
          console.error('Error cargando movimientos:', err);
          this.cargandoFinanzas = false;
        }
      });
  }


  calcularTotal() {

    if (this.cargandoFormulario) return;

    const m = Number(this.importe_sin_iva) || 0;
    const ivaNum = Number(this.iva) || 0;
    const m2 = Number(this.iva_acreditable) || 0;
    const m3 = Number(this.iva_traslado) || 0;
    const m4 = Number(this.isr_retenido) || 0;
    const m5 = Number(this.iva_retenido) || 0;

    const ivaCalc = m * ivaNum / 100;

    if (this.tipo_movimiento_id == 1) {
      this.iva_traslado = ivaCalc;
    } else {
      this.iva_acreditable = ivaCalc;
    }

    this.granTotal = m + m2 + m3 - m4 - m5;
  }


  filtrarMovimientos() {

  }

  resetForm() {
    this.id = 0
    this.inicializarFechas()
    this.tiposArchivo.forEach(t => {
      this.archivos[t.key] = [];
      this.archivosNombre[t.key] = [];
      this.archivosActuales[t.key] = [];
    });
    this.tipo_movimiento_id = 0;
    this.categoria_id = '';
    this.editing = false;
    this.titulo = 'Nuevo Movimento Financiero';
    this.textoBoton = 'Guardar';
    this.donde_aplica = null;
    this.sin_factura = false;
    this.folio_fiscal = '';
    this.rfc = '';
    this.razon_social = '';
    this.concepto = '';

    this.activo_maquinaria_id = null; this.numero_pago = null;
    this.activoSel = null; this.textoActivo = '';
    this.metodo_pago_id = '';
    this.importe_sin_iva = null
    this.iva = 16;
    this.iva_acreditable = null
    this.iva_traslado = 0
    this.isr_retenido = null
    this.iva_retenido = null

    this.granTotal = null
  }

  ngAfterViewInit() {
    const hoy = new Date();

    this.filtroAnio = hoy.getFullYear();
    this.filtroMes = (hoy.getMonth() + 1);

    this.getMetodosPago();
    this.getDondeAplica();

    setTimeout(() => {
      this.cargarMovimientos();
      this.getSaldo(this.filtroAnio, this.filtroMes);
    });
  }


  ngOnInit() {

    const usuario = this.authService.getCurrentUser();

    this.usuarioActual = usuario?.email ?? '';

    this.authService.getPermisos('finanzas').subscribe({
      next: (permisos) => {
        this.puedeVer = permisos.puedeVer;
        this.puedeEditar = permisos.puedeEditar;
        this.puedeEliminar = permisos.puedeEliminar;
      },
      error: () => {
        this.router.navigate(['/unauthorized']);
      }
    });

    this.busquedaRazonSocial$.pipe(
      debounceTime(400),
      distinctUntilChanged(),
      switchMap(texto => {
        if (texto && texto.length > 3) {
          return this.finanzasService.buscarPorRazonSocial(texto);
        }
        this.resultadosBusqueda = [];
        return of([]);
      })
    ).subscribe(resultados => {
      this.resultadosBusqueda = resultados;
    });

    this.busquedaActivo$.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(t => t && t.length >= 2 ? this.finanzasService.buscarActivos(t) : of([]))
    ).subscribe(r => this.resultadosActivos = r);

    this.busquedaConcepto$.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(texto => {
        if (this.rfc) {
          return this.finanzasService.buscarConceptosPorRfc(this.rfc, texto);
        }
        return of([]);
      })
    ).subscribe(resultados => {
      // El back trae los últimos movimientos del RFC (más recientes primero);
      // el autocompletado muestra solo el concepto, sin repetirlo.
      const vistos = new Set<string>();
      this.resultadosConceptos = (resultados || []).filter((r: any) => {
        const c = (r?.concepto ?? '').trim();
        if (!c || vistos.has(c)) return false;
        vistos.add(c);
        return true;
      });
    });

    this.getSaldo(this.filtroAnio, this.filtroMes)

    const mesActual = new Date().getMonth() + 1;
    this.mesesVisibles = this.meses.filter(
      m => m.value <= mesActual
    );

  }

  onActivoInput(e: any) {
    this.activoSel = null;
    this.activo_maquinaria_id = null;
    this.busquedaActivo$.next(e.target.value);
  }
  onActivoBlur() { setTimeout(() => this.resultadosActivos = [], 150); }

  etiquetaActivo(a: any): string {
    return `#${a.numero_activo} · ${a.descripcion ?? ''} ${a.marca ?? ''} · ${a.numero_serie}`.trim();
  }

  async seleccionarActivo(a: any) {
    this.activoSel = a;
    this.activo_maquinaria_id = a.id_maquinaria;
    this.textoActivo = this.etiquetaActivo(a);
    this.resultadosActivos = [];
    this.numero_pago = a.siguiente_pago;
    this.generarConcepto();
  }

  generarConcepto() {
    const a = this.activoSel;
    if (!a) return;
    const base = [a.tipo_adquisicion, a.descripcion].filter(Boolean).join(' ');
    const contrato = a.numero_de_contrato ? ` - CONTRATO ${a.numero_de_contrato}` : '';
    const pago = this.numero_pago
      ? ` PAGO${this.numero_pago}${a.plazo ? 'DE' + a.plazo : ''}`
      : '';
    this.concepto = `${base}${contrato}${pago}`.toUpperCase();
  }

  limpiarFiltro(campo: string): void {
    switch (campo) {
      case 'fecha_pago':
        this.filtroFechaPagoDesde = '';
        this.filtroFechaPagoHasta = '';
        break;
      case 'fecha_factura':
        this.filtroFechaFacturaDesde = '';
        this.filtroFechaFacturaHasta = '';
        break;
      case 'razon_social':
        this.filtroRazonSocial = '';
        break;
      case 'concepto':
        this.filtroConcepto = '';
        break;
      case 'monto':
        this.filtroMonto = '';
        break;
    }
    this.aplicarFiltros();
  }

  aplicarFiltros(): void {
    this.movimientosFiltrados = this.movimientos.filter(m => {
      const fechaPago = m.fecha_pago ? String(m.fecha_pago).split('T')[0] : '';
      const fechaFactura = m.fecha_factura ? String(m.fecha_factura).split('T')[0] : '';

      // Rango Fecha Pago
      if (this.filtroFechaPagoDesde && fechaPago < this.filtroFechaPagoDesde) return false;
      if (this.filtroFechaPagoHasta && fechaPago > this.filtroFechaPagoHasta) return false;

      // Rango Fecha Factura
      if (this.filtroFechaFacturaDesde && fechaFactura < this.filtroFechaFacturaDesde) return false;
      if (this.filtroFechaFacturaHasta && fechaFactura > this.filtroFechaFacturaHasta) return false;

      // Razón Social (contiene)
      if (this.filtroRazonSocial) {
        const rs = m.razon_social ? String(m.razon_social).toLowerCase() : '';
        if (!rs.includes(this.filtroRazonSocial.toLowerCase())) return false;
      }

      // Concepto (contiene)
      if (this.filtroConcepto) {
        const c = m.concepto ? String(m.concepto).toLowerCase() : '';
        if (!c.includes(this.filtroConcepto.toLowerCase())) return false;
      }

      // Monto (igualdad exacta)
      if (this.filtroMonto && this.filtroMonto.trim() !== '') {
        const importeStr = String(Number(m.importe_sin_iva) || 0).replace(/,/g, '');
        const filtroStr = this.filtroMonto.trim().replace(/,/g, '');
        if (!importeStr.includes(filtroStr)) return false;
      }

      return true;
    });
  }


  onRazonSocialChange(event: any): void {
    this.busquedaRazonSocial$.next(event.target.value);
  }

  seleccionarResultado(item: any): void {
    this.razon_social = item.razon_social;
    this.rfc = item.rfc;
    this.resultadosBusqueda = [];
  }

  onConceptoFocus(): void {
    if (this.rfc) {
      this.busquedaConcepto$.next(this.concepto || '');
    }
  }

  onConceptoChange(event: any): void {
    this.busquedaConcepto$.next(event.target.value);
  }

  onConceptoEnter(): void {
    this.resultadosConceptos = [];
  }

  onConceptoBlur(): void {
    setTimeout(() => {
      this.resultadosConceptos = [];
    }, 150);
  }

  seleccionarConcepto(item: any): void {
    this.concepto = item.concepto;
    this.resultadosConceptos = [];
  }


  async editMovimiento(id: number) {

    this.cargandoFormulario = true;

    try {
      const data: any = await firstValueFrom(
        this.finanzasService.getMovimientoById(id)
      );

      this.editing = true;
      this.id = data.id;
      this.titulo = 'Editar Movimiento Financiero';
      this.textoBoton = 'Actualizar';

      this.getMetodosPago();
      this.getDondeAplica();
      this.tipo_movimiento_id = +data.tipo_movimiento_id;
      this.getCategorias(this.tipo_movimiento_id);

      this.categoria_id = +data.categoria_id;
      this.fecha_pago = data.fecha_pago ? data.fecha_pago.split('T')[0] : '';
      this.fecha_factura = data.fecha_factura ? data.fecha_factura.split('T')[0] : '';
      this.sin_factura =
        !this.fecha_factura ||
        this.fecha_factura === '0000-00-00' ||
        this.fecha_factura === '1899-11-30' ||
        this.fecha_factura === '1900-01-01';
      this.folio_fiscal = data.folio_fiscal;
      this.rfc = data.rfc;
      this.razon_social = data.razon_social;
      this.concepto = data.concepto;
      this.iva = data.iva;
      this.importe_sin_iva = data.importe_sin_iva;
      this.iva_acreditable = data.iva_acreditable;
      this.iva_traslado = Number(data.iva_traslado);
      this.granTotal = data.gran_total;
      this.donde_aplica = data.donde_aplica ?? null;

      this.isr_retenido = data.isr_retenido;
      this.metodo_pago_id = data.metodo_pago_id;

      this.activo_maquinaria_id = data.activo_maquinaria_id ?? null;
      this.numero_pago = data.numero_pago ?? null;
      
      if (this.activo_maquinaria_id) {
        this.activoSel = await firstValueFrom(this.finanzasService.getActivo(this.activo_maquinaria_id));
        this.textoActivo = this.activoSel ? this.etiquetaActivo(this.activoSel) : '';
        
      }

      // ===== PAGO DIVIDIDO =====
      this.pago_dividido = Number(data.pago_dividido) === 1;
      this.pagos = [];

      if (this.pago_dividido) {
        const partes: any[] = await firstValueFrom(
          this.finanzasService.getPagosMovimiento(id)
        );
        this.pagos = partes.map(p => ({
          metodo_pago_id: Number(p.metodo_pago_id),
          importe: Number(p.importe),
        }));

        // Por seguridad: si por algún motivo no hay partes, deja 2 filas vacías
        if (this.pagos.length < 2) {
          this.pagos = [
            { metodo_pago_id: Number(data.metodo_pago_id) || 0, importe: Number(data.importe_sin_iva) || '' },
            { metodo_pago_id: 0, importe: '' },
          ];
        }
      }

      // ===== ARCHIVOS =====
      this.tiposArchivo.forEach(t => {
        this.archivosNombre[t.key] = [];
      });
      this.tiposArchivo.forEach(t => {
        const campo = `archivo_${t.key}`;
        this.archivosActuales[t.key] = this.parseArchivosCampo(data[campo]);
      });

      this.showModal = true;

    } catch (err) {
      console.error('Error cargando movimiento:', err);
      alert('No se pudo cargar el movimiento');
    } finally {
      setTimeout(() => {
        this.cargandoFormulario = false;
      });
    }
  }


  deleteMovimiento(id: number) {

    Swal.fire({
      title: '¿Eliminar movimiento?',
      text: 'Esta acción no se puede deshacer.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc3545'
    }).then((result) => {

      if (result.isConfirmed) {

        this.finanzasService.deleteMovimiento(id).subscribe(() => {

          Swal.fire({
            title: 'Eliminado',
            text: 'El movimiento fue eliminado correctamente.',
            icon: 'success',
            timer: 1500,
            showConfirmButton: false
          });

          this.cargarMovimientos();

        });

      }

    });

  }

  async getCategorias(id_categoria: number) {

    await this.finanzasService.getCategorias(id_categoria).subscribe(res => {
      this.categorias = res;
    });
  }


  verArchivo(nombre: string) {
    console.log(nombre)
    window.open(`http://localhost:3000/uploads/movimientos/${nombre}`, '_blank');
  }


  async getSaldo(anio: number, mes: number) {
    await this.finanzasService.getSaldo(anio, mes).subscribe((res: any) => {
      this.ingresos = res.ingresos;
      this.egresos = res.egresos;
      this.inversiones = res.inversiones;
      this.saldo = res.saldo;
    });
  }

  async getMetodosPago() {

    await this.finanzasService.getCatalogo('metodos_pago').subscribe(res => {
      this.metodosPago = res;
    });
  }

  async getDondeAplica() {

    await this.finanzasService.getDondeAplica().subscribe(res => {
      this.opcionesDondeAplicaCatalogo = res || [];
    });
  }



  async exportarExcel() {

    // Formato del archivo de ejemplo "2026-10 - Registro.xlsx":
    // encabezado azul una sola vez, secciones con su color, totales con
    // fórmulas y columnas hasta OBRA. Sin hoja de caja chica por ahora.
    const headers = [
      "No.", "TIPO DE MOVIMIENTO", "FECHA DE PAGO", "FECHA DE FACTURA",
      "RFC EMISOR", "NOMBRE O RAZÓN SOCIAL DEL EMISOR", "CONCEPTO", "MONTO",
      "IVA Acreditable (Pagado)", "IVA Trasladado (Cobrado)", "ISR Retenido",
      "IVA Retenido", "TOTAL", "MÉTODO DE PAGO", "NOTAS", "OBRA"
    ];

    const getTipoMovimientoLabel = (tipoId: any): string =>
      tipoId == 1 ? 'INGRESO' : tipoId == 2 ? 'EGRESO' : 'INVERSIÓN';

    const getMetodoPagoLabel = (m: any): string => {
      const nombre = String(m.metodo_pago || '').trim().toUpperCase();
      if (nombre === 'TRANSFERENCIA') return 'TRANSFERENCIA ELECTRÓNICA DE FONDOS';
      if (nombre) return nombre;
      const metodos: Record<number, string> = {
        1: 'EFECTIVO',
        2: 'TRANSFERENCIA ELECTRÓNICA DE FONDOS',
        3: 'TARJETA DE DÉBITO',
        4: 'CHEQUE',
        5: 'TARJETA DE CRÉDITO',
        6: 'TARJETA DE DÉBITO BANORTE',
        7: 'PAGO POR DEFINIR'
      };
      return metodos[Number(m.metodo_pago_id)] || '';
    };

    const getObraLabel = (m: any): string => {
      if (!m.donde_aplica) return '';
      const obra = (this.opcionesDondeAplicaCatalogo || [])
        .find((o: any) => Number(o.id_donde_aplica) === Number(m.donde_aplica));
      const nombre = String(obra?.nombre || '').trim().toUpperCase();
      if (!nombre) return '';
      return nombre.startsWith('OBRA') ? nombre : `OBRA ${nombre}`;
    };

    const getIvaClasificado = (m: any) => {
      const ivaAcredRaw = Number(m.iva_acreditable || 0);
      const ivaTrasRaw = Number(m.iva_traslado || 0);
      // INGRESO (1): lo que viene en iva_acreditable en realidad es IVA trasladado (cobrado)
      if (Number(m.tipo_movimiento_id) === 1) {
        return { ivaAcred: 0, ivaTras: ivaAcredRaw + ivaTrasRaw };
      }
      return { ivaAcred: ivaAcredRaw, ivaTras: ivaTrasRaw };
    };

    const parseFecha = (valor: any): Date | '' => {
      const texto = String(valor || '').split('T')[0];
      if (!texto || texto.startsWith('1899') || texto.startsWith('1900') || texto.startsWith('0000')) return '';
      const [anio, mes, dia] = texto.split('-').map(Number);
      if (!anio || !mes || !dia) return '';
      return new Date(anio, mes - 1, dia);
    };

    const formatRow = (m: any, index: number) => {
      const importe = Number(m.importe_sin_iva || 0);
      const { ivaAcred, ivaTras } = getIvaClasificado(m);
      const isr = Number(m.isr_retenido || 0);
      const ivaRet = Number(m.iva_retenido || 0);
      const esIngreso = Number(m.tipo_movimiento_id) === 1;
      // En ingresos el MONTO no incluye IVA; en egresos/nómina/inversiones
      // el MONTO es el total pagado (gran_total), como en el ejemplo.
      const monto = esIngreso
        ? importe
        : (Number(m.gran_total || 0) > 0
          ? Number(m.gran_total)
          : importe + ivaAcred + ivaTras - isr - ivaRet);

      return [
        index + 1,
        getTipoMovimientoLabel(m.tipo_movimiento_id),
        parseFecha(m.fecha_pago),
        parseFecha(m.fecha_factura),
        m.rfc || '',
        m.razon_social || '',
        m.concepto || '',
        monto,
        ivaAcred,
        ivaTras,
        isr,
        ivaRet,
        0, // TOTAL: se pone como fórmula al armar la hoja
        getMetodoPagoLabel(m),
        esIngreso ? 'El MONTO en los ingresos no incluye IVA' : '',
        getObraLabel(m)
      ];
    };

    const movimientosOrdenados = [...this.movimientosFiltrados]
      .sort((a: any, b: any) => a.orden - b.orden);

    const ingresos = movimientosOrdenados.filter((m: any) => m.tipo_movimiento_id == 1);
    const egresos = movimientosOrdenados.filter((m: any) => m.tipo_movimiento_id == 2);
    const egresosSinNomina = egresos.filter((m: any) => m.categoria_id !== 2);
    const nomina = egresos.filter((m: any) => m.categoria_id == 2);
    const inversiones = movimientosOrdenados.filter((m: any) => m.tipo_movimiento_id == 3);

    type FilaMeta = {
      tipo: 'encabezado' | 'seccion' | 'dato' | 'totales' | 'vacia';
      color?: string;
      esIngreso?: boolean;
      desde?: number;
      hasta?: number;
    };
    const sheetData: any[][] = [headers];
    const meta: FilaMeta[] = [{ tipo: 'encabezado' }];

    const addSection = (title: string, color: string, data: any[]) => {
      sheetData.push([title]);
      meta.push({ tipo: 'seccion', color });
      const desde = sheetData.length + 1; // renglón Excel (1-based) del primer dato
      data.forEach((m, i) => {
        sheetData.push(formatRow(m, i));
        meta.push({ tipo: 'dato', esIngreso: Number(m.tipo_movimiento_id) === 1 });
      });
      const hasta = sheetData.length; // renglón Excel del último dato
      sheetData.push(['', '', '', '', '', '', 'TOTALES', 0, 0, 0, 0, 0, 0, '', '', '']);
      meta.push({ tipo: 'totales', desde, hasta });
      sheetData.push([]);
      meta.push({ tipo: 'vacia' });
    };

    addSection('INGRESOS', 'D9EAD3', ingresos);
    addSection('EGRESOS', 'FCE5CD', egresosSinNomina);
    addSection('NÓMINA', 'D9D2E9', nomina);
    addSection('INVERSIONES', 'EAD1DC', inversiones);

    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Hoja 1');

    worksheet['!cols'] = [
      { wch: 6.5 }, { wch: 13.4 }, { wch: 12.63 }, { wch: 12.63 },
      { wch: 12.63 }, { wch: 35 }, { wch: 67.1 }, { wch: 13.4 },
      { wch: 12.63 }, { wch: 12.63 }, { wch: 12.63 }, { wch: 12.63 },
      { wch: 12.63 }, { wch: 15.8 }, { wch: 13.2 }, { wch: 12.63 }
    ];
    worksheet['!rows'] = meta.map(m =>
      m.tipo === 'dato' ? { hpt: 32.25 } :
      m.tipo === 'totales' ? { hpt: 29.25 } : {});

    const celda = (r: number, c: number) =>
      worksheet[XLSX.utils.encode_cell({ r, c })];

    meta.forEach((m, r) => {
      const renglon = r + 1; // 1-based para las fórmulas
      if (m.tipo === 'encabezado') {
        headers.forEach((_, c) => {
          const cell = celda(r, c);
          if (!cell) return;
          cell.s = {
            font: { name: 'Calibri', sz: 10, bold: true },
            fill: { patternType: 'solid', fgColor: { rgb: 'C9DAF8' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
          };
        });
      } else if (m.tipo === 'seccion') {
        // El color del título se arrastra hasta la columna P, con las
        // celdas A:P combinadas y el texto alineado a la izquierda.
        worksheet['!merges'] = worksheet['!merges'] || [];
        worksheet['!merges'].push({ s: { r, c: 0 }, e: { r, c: 15 } });
        for (let c = 0; c <= 15; c++) {
          const ref = XLSX.utils.encode_cell({ r, c });
          if (!worksheet[ref]) worksheet[ref] = { t: 's', v: '' };
          worksheet[ref].s = {
            font: { name: 'Calibri', sz: 14, bold: true },
            fill: { patternType: 'solid', fgColor: { rgb: m.color } },
            alignment: { horizontal: 'left', vertical: 'center' }
          };
        }
      } else if (m.tipo === 'dato') {
        const total = celda(r, 12);
        if (total) {
          total.f = m.esIngreso
            ? `H${renglon}+I${renglon}+J${renglon}+K${renglon}+L${renglon}`
            : `H${renglon}`;
        }
        for (let c = 0; c < headers.length; c++) {
          const cell = celda(r, c);
          if (!cell) continue;
          const horizontal =
            [0, 1, 5, 13, 14, 15].includes(c) ? 'center' :
            c >= 7 && c <= 12 ? 'right' : undefined;
          cell.s = {
            font: { name: 'Calibri', sz: c === 13 ? 8 : 9 },
            alignment: { horizontal, vertical: 'center', wrapText: true }
          };
          if (c === 2 || c === 3) cell.z = 'yyyy-mm-dd';
          if (c >= 7 && c <= 12) cell.z = '"$"#,##0.00';
        }
      } else if (m.tipo === 'totales') {
        const hayDatos = (m.hasta ?? 0) >= (m.desde ?? 0);
        for (let c = 0; c < headers.length; c++) {
          const ref = XLSX.utils.encode_cell({ r, c });
          if (!worksheet[ref]) worksheet[ref] = { t: 's', v: '' };
          const cell = worksheet[ref];
          if (c >= 7 && c <= 12) {
            const col = XLSX.utils.encode_col(c);
            cell.t = 'n';
            cell.v = 0;
            if (hayDatos) cell.f = `SUM(${col}${m.desde}:${col}${m.hasta})`;
            cell.z = '"$"#,##0.00';
          }
          if (c <= 12) {
            cell.s = {
              font: { name: 'Calibri', sz: 9, bold: true },
              fill: { patternType: 'solid', fgColor: { rgb: 'EFEFEF' } },
              alignment: {
                horizontal: c >= 7 ? 'right' : (c === 6 ? undefined : 'center'),
                vertical: 'center', wrapText: true
              }
            };
          }
        }
      }
    });

    const zip = new JSZip();

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const mesSeleccionado = this.mesesVisibles.find(m => m.value === this.filtroMes);
    const nombreArchivoExcel = `Finanzas ${mesSeleccionado?.text || 'SinMes'}.xlsx`;

    zip.file(nombreArchivoExcel, excelBuffer);

    // Una sola carpeta para los PDFs combinados (factura + comprobante)
    const carpetaDocumentos = zip.folder('Documentos');

    const anioMes = `${this.filtroAnio}-${String(this.filtroMes).padStart(2, '0')}`;

    const fixEncoding = (str: string): string => {
      if (!str) return str;
      try {
        return decodeURIComponent(escape(str));
      } catch (e) {
        console.warn(`No se pudo corregir encoding de: "${str}"`, e);
        return str; // si falla, se usa el nombre original sin modificar
      }
    };

    const sanitizar = (str: string) =>
      (str || '').replace(/[\\/:*?"<>|]/g, '-').trim();

    const getExtension = (nombreArchivo: string) => {
      const idx = nombreArchivo.lastIndexOf('.');
      return idx >= 0 ? nombreArchivo.substring(idx).toLowerCase() : '';
    };

    const parseArchivos = (campo: any): string[] => {
      if (!campo) return [];
      if (Array.isArray(campo)) return campo;
      try {
        const arr = JSON.parse(campo);
        return Array.isArray(arr) ? arr.filter(f => f && String(f).trim().length > 0) : [];
      } catch {
        // Fallback para registros viejos guardados con coma
        return String(campo)
          .split(',')
          .map(f => f.trim())
          .filter(f => f.length > 0);
      }
    };

    // Descarga un archivo y devuelve su blob (o null si falla)
    const descargarBlob = async (nombreOriginal: string): Promise<Blob | null> => {
      const url = `http://localhost:3000/uploads/movimientos/${nombreOriginal}`;
      try {
        const response = await fetch(url);
        if (!response.ok) {
          console.warn(`No se pudo descargar: ${nombreOriginal}`);
          return null;
        }
        return await response.blob();
      } catch (e) {
        console.warn(`Error descargando ${nombreOriginal}`, e);
        return null;
      }
    };



    // Agrega el contenido de un archivo (pdf o imagen) al PDF final
    const agregarArchivoAlPdf = async (pdfFinal: PDFDocument, blob: Blob, ext: string) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());


      if (ext === '.pdf') {
        const pdfOrigen = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const paginas = await pdfFinal.copyPages(pdfOrigen, pdfOrigen.getPageIndices());
        paginas.forEach(p => pdfFinal.addPage(p));
        return;
      }

      let imagen;
      if (ext === '.png') {
        imagen = await pdfFinal.embedPng(bytes);
      } else if (ext === '.jpg' || ext === '.jpeg') {
        imagen = await pdfFinal.embedJpg(bytes);
      } else {
        console.warn(`Extensión no soportada para PDF: ${ext}`);
        return;
      }

      const { width, height } = imagen.scale(1);
      const maxWidth = 595;
      const escala = width > maxWidth ? maxWidth / width : 1;
      const pagina = pdfFinal.addPage([width * escala, height * escala]);
      pagina.drawImage(imagen, { x: 0, y: 0, width: width * escala, height: height * escala });
    };
    const archivosConError: string[] = [];
    for (let idx = 0; idx < movimientosOrdenados.length; idx++) {


      const m = movimientosOrdenados[idx];

      const tipoLabel = getTipoMovimientoLabel(m.tipo_movimiento_id);


      const nombreCompleto =
        `${idx + 1}. ${anioMes} - ${tipoLabel} - ` +
        `${sanitizar(m.concepto)}` +
        `${m.metodo_pago ? ' - ' + m.metodo_pago : ''}`;

      const baseNombre = nombreCompleto.substring(0, 100);

      const facturas = parseArchivos(m.archivo_factura);
      const comprobantes = parseArchivos(m.archivo_pago);

      console.log('Movimiento', idx + 1, 'facturas:', facturas, 'comprobantes:', comprobantes);
      // Si el movimiento no tiene ningún archivo, se omite
      if (facturas.length === 0 && comprobantes.length === 0) continue;

      const pdfFinal = await PDFDocument.create();
      let tuvoContenido = false;

      // Facturas: INGRESO (1) y EGRESO (2, incluye nómina). INVERSIÓN (3) no tiene.
      if (Number(m.tipo_movimiento_id) !== 3) {
        for (const f of facturas) {
          const original = fixEncoding(f);
          const ext = getExtension(original);
          const blob = await descargarBlob(original);

          if (!blob) continue;
          try {
            await agregarArchivoAlPdf(pdfFinal, blob, ext);
            tuvoContenido = true;
          } catch (e) {
            console.warn(`No se pudo incrustar factura ${original}`, e);
            archivosConError.push(`${baseNombre} → Factura: ${original}`);
          }
        }
      }

      // Comprobantes de pago: aplica para todos los tipos
      for (const c of comprobantes) {
        const original = fixEncoding(c);
        const ext = getExtension(original);
        const blob = await descargarBlob(original);


        if (!blob) continue;
        try {
          await agregarArchivoAlPdf(pdfFinal, blob, ext);
          tuvoContenido = true;
        } catch (e) {
          console.warn(`No se pudo incrustar comprobante ${original}`, e);
          archivosConError.push(`${baseNombre} → Factura: ${original}`);
        }
      }

      if (tuvoContenido) {
        const pdfBytes = await pdfFinal.save();
        carpetaDocumentos?.file(`${baseNombre}.pdf`, pdfBytes);
      }
    }

    const zipBlob = await zip.generateAsync({ type: "blob" });
    const nombreZip = `Finanzas ${mesSeleccionado?.text || 'SinMes'}.zip`;
    saveAs(zipBlob, nombreZip);
    if (archivosConError.length > 0) {
      console.warn('Archivos que no se pudieron incrustar:', archivosConError);
      await this.alert.AlertaWarning?.(
        'Algunos archivos no se pudieron incluir',
        `${archivosConError.length} archivo(s) no se pudieron incluir en el PDF (posiblemente dañados):\n\n${archivosConError.join('\n')}`
      )
    }

  }

  private limpiaNumero(v: any): number {
    return Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0;
  }

  get sumaPagos(): number {
    return this.pagos.reduce((s, p) => s + this.limpiaNumero(p.importe), 0);
  }

  // Llamar desde el HTML en (ngModelChange) de cada importe
  recalcularTotal() {
    if (!this.pago_dividido) return;
    this.importe_sin_iva = Math.round(this.sumaPagos * 100) / 100 as any;
  }

  onTogglePagoDividido() {
    if (this.pago_dividido && this.pagos.length === 0) {
      this.pagos = [
        { metodo_pago_id: Number(this.metodo_pago_id) || 0, importe: this.importe_sin_iva || '' },
        { metodo_pago_id: 0, importe: '' },
      ];
    }
    this.recalcularTotal();
  }

  agregarPago() { this.pagos.push({ metodo_pago_id: 0, importe: '' }); }

  quitarPago(i: number) {
    this.pagos.splice(i, 1);
    this.recalcularTotal();
  }


  closeModal() {

    this.showModal = false
    this.resetForm()
  }


  async getPrimerDiaMes() {
    const hoy = new Date();
    const primerDia = new Date(hoy.getFullYear(), hoy.getMonth(), 1);

    const yyyy = primerDia.getFullYear();
    const mm = String(primerDia.getMonth() + 1).padStart(2, '0');
    const dd = '01';

    return await `${yyyy}-${mm}-${dd}`;
  }




  async saveMovimiento() {

    if (this.guardando) return;

    const formData = new FormData();

    if (this.pago_dividido) {
      if (this.pagos.length < 2 || this.pagos.some(p => !p.metodo_pago_id || !(this.limpiaNumero(p.importe) > 0))) {
        alert('Completa método e importe en cada parte del pago');
        return;
      }
      this.recalcularTotal();
    }

    this.guardando = true;

    formData.append('pago_dividido', this.pago_dividido ? '1' : '0');
    formData.append('pagos', JSON.stringify(
      this.pago_dividido
        ? this.pagos.map(p => ({ metodo_pago_id: p.metodo_pago_id, importe: Number(p.importe) }))
        : []
    ));

    formData.append('id', String(this.id) ?? '');
    formData.append('tipo_movimiento_id', String(this.tipo_movimiento_id));
    formData.append('fecha_pago', this.fecha_pago ? this.fecha_pago : '0000-00-00');
    const fecha = this.sin_factura
      ? '0000-00-00'
      : this.fecha_factura
        ? this.fecha_factura
        : await this.getPrimerDiaMes();

    formData.append('fecha_factura', fecha);
    formData.append('concepto', this.concepto.toUpperCase());
    formData.append('rfc', this.rfc.toUpperCase());
    formData.append('razon_social', this.razon_social.toUpperCase());
    formData.append('importe_sin_iva', String(this.importe_sin_iva));
    formData.append('iva', String(this.iva));
    formData.append('iva_acreditable', String(this.iva_acreditable));
    formData.append('donde_aplica', this.donde_aplica !== null ? String(this.donde_aplica) : '');
    formData.append('iva_traslado', String(this.iva_traslado));
    formData.append('isr_retenido', String(this.isr_retenido));
    formData.append('iva_retenido', String(this.iva_retenido));
    formData.append('gran_total', String(this.granTotal));
    formData.append('categoria_id', this.categoria_id);
    formData.append('metodo_pago_id', this.metodo_pago_id);
    formData.append('folio_fiscal', this.folio_fiscal.toUpperCase());
    formData.append('activo_maquinaria_id', this.mostrarActivo && this.activo_maquinaria_id ? String(this.activo_maquinaria_id) : '');
    formData.append('numero_pago', this.mostrarActivo && this.numero_pago ? String(this.numero_pago) : '');

    this.tiposArchivo.forEach(t => {
      this.archivos[t.key].forEach(file => {
        formData.append(`archivo_${t.key}`, file);
      });
      formData.append(`archivos_actuales_${t.key}`, JSON.stringify(this.archivosActuales[t.key]));
    });

    const idEditado = this.id; // lo guardamos ANTES de resetear el form

    try {

      const res: any = this.editing
        ? await this.finanzasService.updateMovimiento(idEditado, formData)
        : await this.finanzasService.saveMovimiento(formData);

      // Traemos el registro completo y actualizado del backend
      // (importante porque el servidor procesa nombres de archivo, fechas, etc.)
      const idFinal = this.editing ? idEditado : res.id;
      const movimientoActualizado: any = await firstValueFrom(
        this.finanzasService.getMovimientoById(idFinal)
      );

      if (this.editing) {
        const index = this.movimientos.findIndex(m => m.id === idFinal);
        if (index !== -1) {
          this.movimientos[index] = movimientoActualizado;
        }
      } else {
        this.movimientos.push(movimientoActualizado);
      }

      this.aplicarFiltros(); // refresca movimientosFiltrados sin volver a pedir todo

      this.showModal = false;
      this.resetForm(); // <-- clave: limpia editing/id para que "Nuevo" no reedite este registro

      await this.alert.AlertaVerde('', 'Se agregó el registro exitosamente.');

      this.getSaldo(this.filtroAnio, this.filtroMes); // esto sí conviene mantenerlo, son solo 4 números

    } catch (err: any) {
      console.log(err);
    } finally {
      this.guardando = false;
    }
  }


}