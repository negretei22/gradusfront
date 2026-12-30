import { Component, OnInit } from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { FinanzasService } from '../services/finanzas.service';
import { CajaChicaService } from '../services/caja-chica.service';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { Router } from '@angular/router';
import { HostListener } from '@angular/core';
import * as XLSX from 'xlsx-js-style';
import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';


interface Movimiento {
  id: number;
  fecha_pago: string;
  fecha_factura: string;
  razon_social: string;
  concepto: string;
  importe_sin_iva: number;
  metodo_pago_id: number;
  donde_aplica?: number | string;
  folio_fiscal?: string;
}

@Component({
  selector: 'app-obra-puerto-penasco',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './obra-puerto-penasco.component.html',
  styleUrl: './obra-puerto-penasco.component.css'
})


export class ObraPuertoPenascoComponent implements OnInit {



  movimientos: any[] = [];
  mostrarDetalle: 'general' | number | null = null; // number = id de la obra cuyo detalle está abierto
  metodoPagoFiltro: number = 0;
  // Fuente del gasto: 0 = todos, 1 = solo caja chica, 2 = solo sistema.
  fuenteFiltro: number = 0;
  donde_aplica?: number | string;

  puedeVer = false;

  tiposArchivo = [
    { key: 'factura', label: 'Factura' },
    { key: 'pago', label: 'Comprobante de Pago' },
  ];

  mostrarMenuArchivos: number | null = null;

  filtroAnio: number = new Date().getFullYear();
  filtroMes: number = new Date().getMonth() + 1; // mes actual por defecto
  origenFiltro: number = 0; // sub-filtro del detalle general; 0 = todos, si no el id de la obra

  // Obras del selector: solo las activas (activo=1) del catálogo donde_aplica.
  // 0 = todas. Se cargan en ngOnInit desde GET /finanzas/donde-aplica.
  obras: { value: number; text: string }[] = [
    { value: 0, text: 'TODAS' },
  ];
  obraFiltro: number = 0; // obra seleccionada; 0 = todas

  // Nombres de todas las obras (incluidas inactivas) para etiquetar
  // movimientos viejos en el Excel.
  private nombresObra: { [id: number]: string } = {
    1: 'PUERTO PEÑASCO',
    2: 'HERMOSILLO',
    3: 'EZCÁRCEGA, CAMPECHE',
    4: 'IMPERIAL DEL GOLFO',
    5: 'ZARAGOZA, S.L.P.',
  };

  meses = [
    { value: 0, text: 'TODOS' },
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

  get mesesVisibles() {
    const mesActual = new Date().getMonth() + 1; // 1-12
    return this.meses.filter(m => m.value === 0 || m.value <= mesActual);
  }

  // Movimientos de la obra seleccionada. En TODAS (obraFiltro = 0) solo los
  // de obras activas: los de obras inactivas (Hermosillo) o sin obra asignada
  // no cuentan en este módulo, para que el general sume igual que las tarjetas.
  get movimientosObra(): any[] {
    if (this.obraFiltro !== 0) {
      return this.movimientos.filter(m => Number(m.donde_aplica) === this.obraFiltro);
    }
    const activas = new Set(this.obras.filter(o => o.value !== 0).map(o => o.value));
    return this.movimientos.filter(m => activas.has(Number(m.donde_aplica)));
  }

  get nombreObra(): string {
    return this.obras.find(o => o.value === this.obraFiltro)?.text
      ?? this.nombresObra[this.obraFiltro]
      ?? 'OBRAS';
  }

  private get movimientosFiltradosPorPago(): any[] {
    let lista = this.movimientosObra;
    if (this.metodoPagoFiltro !== 0) {
      lista = lista.filter(m => Number(m.metodo_pago_id) === this.metodoPagoFiltro);
    }
    if (this.fuenteFiltro === 1) lista = lista.filter(m => m.es_caja_chica);
    if (this.fuenteFiltro === 2) lista = lista.filter(m => !m.es_caja_chica);
    return lista;
  }

  @HostListener('document:keydown.escape')
  onEscapePress() {
    this.mostrarMenuArchivos = null;

  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.mostrarMenuArchivos === null) return;

    const target = event.target as HTMLElement;
    if (!target.closest('.archivos-indicador')) {
      this.mostrarMenuArchivos = null;
    }
  }



  constructor(private finanzasService: FinanzasService,
    private cajaChicaService: CajaChicaService,
    private authService: AuthService,
    private router: Router

  ) { }

  ngOnInit(): void {
    this.cargarObras();
    this.cargarMovimientos();
    this.authService.getPermisos('finanzas').subscribe({
      next: (permisos) => {
        this.puedeVer = permisos.puedeVer;

      },
      error: () => {
        this.router.navigate(['/unauthorized']);
      }
    });

  }

  cargarObras(): void {
    this.finanzasService.getDondeAplica().subscribe({
      next: (data) => {
        const activas = (data || []).map((o: any) => ({
          value: Number(o.id_donde_aplica),
          text: o.nombre,
        }));
        this.obras = [{ value: 0, text: 'TODAS' }, ...activas];
      },
      error: (err) => console.error('Error cargando obras:', err)
    });
  }

  seleccionarMes(mesValue: number): void {
    this.filtroMes = mesValue;
    this.cargarMovimientos();
  }

  seleccionarObra(obraValue: number): void {
    this.obraFiltro = obraValue;
    this.origenFiltro = 0;
    this.fuenteFiltro = 0;
    if (typeof this.mostrarDetalle === 'number') {
      // Si el detalle abierto era de esta misma obra, sigue abierto como general;
      // si era de otra obra, se cierra.
      this.mostrarDetalle = this.mostrarDetalle === obraValue ? 'general' : null;
    }
  }

  async cargarMovimientos(): Promise<void> {
    try {
      const [movimientos, cajaSonora, cajaImperial] = await Promise.all([
        firstValueFrom(
          this.finanzasService.getMovimientosPorCategoria(17, 2, this.filtroAnio, this.filtroMes)
        ),
        // Caja chica (pestaña 2026 del Drive, columna OBRA): 'Sonora' es
        // Puerto Peñasco e 'Imperial del Golfo' es Imperial. Entran como
        // movimientos más, así cuentan en tarjetas, detalle y Excel.
        this.cajaChicaComoMovimientos('Sonora', 1),
        this.cajaChicaComoMovimientos('Imperial del Golfo', 4),
      ]);
      // Todo ordenado por fecha de pago (los de caja chica se intercalan)
      this.movimientos = [...(movimientos || []), ...cajaSonora, ...cajaImperial]
        .sort((a, b) => this.fechaPagoMs(a) - this.fechaPagoMs(b));
    } catch (err) {
      console.error('Error cargando movimientos de Obras:', err);
    }
  }

  private fechaPagoMs(m: any): number {
    const t = new Date(m.fecha_pago).getTime();
    return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
  }

  // Gastos de caja chica de una obra, solo los que no estén ya en Finanzas
  private async cajaChicaComoMovimientos(valorObra: string, dondeAplica: number): Promise<any[]> {
    try {
      const caja = await firstValueFrom(
        this.cajaChicaService.getPorAplicadoA(valorObra, this.filtroAnio, this.filtroMes)
      );
      return (caja || [])
        .filter((c: any) => Number(c.gasto) > 0 && !c.tiene_movimiento)
        .map((c: any) => ({
          id: -(dondeAplica * 100000 + Number(c.id)),
          fecha_pago: `${c.fecha}T12:00:00`,
          fecha_factura: `${c.fecha}T12:00:00`,
          razon_social: 'CAJA CHICA',
          concepto: c.concepto || '',
          importe_sin_iva: Number(c.gasto || 0),
          metodo_pago_id: 0,
          donde_aplica: dondeAplica,
          folio_fiscal: '',
          es_caja_chica: true,
        }));
    } catch (err) {
      console.error(`Error leyendo caja chica (${valorObra}):`, err);
      return [];
    }
  }

  toggleDetalle(tipo: 'general' | number): void {
    this.mostrarDetalle = this.mostrarDetalle === tipo ? null : tipo;
    this.origenFiltro = 0; // reinicia el sub-filtro
  }


  // Igual que en Finanzas: descarga un ZIP con el Excel y, en la carpeta
  // Documentos, un PDF por registro que tenga archivos (factura +
  // comprobante combinados), con la misma nomenclatura de Finanzas:
  // "N. AAAA-MM - EGRESO - concepto - método de pago.pdf", donde N es el
  // mismo No. del renglón en el Excel. Los registros de caja chica no
  // tienen archivos, así que no generan PDF.
  async exportarExcel(): Promise<void> {
    const datos = this.movimientosVisibles();
    const idObraExcel = this.obraFiltro !== 0 ? this.obraFiltro
      : (typeof this.mostrarDetalle === 'number' ? this.mostrarDetalle : 0);
    const mes = this.meses.find(x => x.value === this.filtroMes)?.text ?? '';

    const encabezados = [
      'No.', 'Orden', 'Pagado a', 'Concepto', 'Obra',
      'Monto total Orden de Compra', 'Monto pagado por GRADUS', 'Restante',
      'Fecha de pago', 'Forma de pago', 'Folio Fiscal',
      'Estatus para GRADUS', 'Fecha de reembolso a GRADUS'
    ];

    const filas = datos.map((m: Movimiento, i: number) => ({
      'No.': i + 1,
      'Orden': '',
      'Pagado a': m.razon_social,
      'Concepto': m.concepto,
      'Obra': this.nombreObraDe(m.donde_aplica),
      'Monto total Orden de Compra': Number(m.importe_sin_iva || 0),
      'Monto pagado por GRADUS': Number(m.importe_sin_iva || 0),
      'Restante': 0,
      'Fecha de pago': this.formatearFecha(m.fecha_pago),
      'Forma de pago': this.nombreMetodoPago(m.metodo_pago_id),
      'Folio Fiscal': m.folio_fiscal || '',
      'Estatus para GRADUS': '',
      'Fecha de reembolso a GRADUS': ''
    }));

    const ws = XLSX.utils.json_to_sheet(filas, { header: encabezados });

    // Ancho de columnas
    ws['!cols'] = [
      { wch: 5 }, { wch: 10 }, { wch: 30 }, { wch: 45 }, { wch: 20 },
      { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 13 }, { wch: 20 },
      { wch: 38 }, { wch: 18 }, { wch: 18 }
    ];

    // Formato de moneda en Monto total (F), Pagado (G) y Restante (H);
    // Restante va con fórmula para que se recalcule al capturar.
    for (let r = 2; r <= filas.length + 1; r++) {
      for (const col of ['F', 'G']) {
        const celda = ws[`${col}${r}`];
        if (celda) celda.z = '"$"#,##0.00';
      }
      ws[`H${r}`] = { t: 'n', f: `F${r}-G${r}`, z: '"$"#,##0.00' };
    }

    const rango = XLSX.utils.decode_range(ws['!ref']!);
    for (let c = rango.s.c; c <= rango.e.c; c++) {
      const celda = ws[XLSX.utils.encode_cell({ r: 0, c })];
      if (celda) {
        celda.s = {
          font: { bold: true, color: { rgb: 'FFFFFF' } },
          fill: { fgColor: { rgb: '0B5D3B' } },
          alignment: { horizontal: 'center', vertical: 'center' }
        };
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Gastos');

    const obra = idObraExcel === 0 ? 'Obras'
      : (this.nombreObraDe(idObraExcel) || 'Obras').replace(/\./g, '').replace(/[^A-Za-z0-9ÁÉÍÓÚÑ]+/gi, '_');
    const nombreBase = `Gastos_${obra}_${mes}_${this.filtroAnio}`;

    const zip = new JSZip();
    zip.file(`${nombreBase}.xlsx`, XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
    const carpetaDocumentos = zip.folder('Documentos');

    const fixEncoding = (str: string): string => {
      if (!str) return str;
      try {
        return decodeURIComponent(escape(str));
      } catch {
        return str;
      }
    };

    const sanitizar = (str: string) =>
      (str || '').replace(/[\\/:*?"<>|]/g, '-').trim();

    const getExtension = (nombreArchivo: string) => {
      const idx = nombreArchivo.lastIndexOf('.');
      return idx >= 0 ? nombreArchivo.substring(idx).toLowerCase() : '';
    };

    const descargarBlob = async (nombreOriginal: string): Promise<Blob | null> => {
      try {
        const response = await fetch(`http://localhost:3000/uploads/movimientos/${nombreOriginal}`);
        return response.ok ? await response.blob() : null;
      } catch {
        return null;
      }
    };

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
        return;
      }
      const { width, height } = imagen.scale(1);
      const maxWidth = 595;
      const escala = width > maxWidth ? maxWidth / width : 1;
      const pagina = pdfFinal.addPage([width * escala, height * escala]);
      pagina.drawImage(imagen, { x: 0, y: 0, width: width * escala, height: height * escala });
    };

    for (let idx = 0; idx < datos.length; idx++) {
      const m: any = datos[idx];
      const facturas = this.parseArchivosCampo(m.archivo_factura || '');
      const comprobantes = this.parseArchivosCampo(m.archivo_pago || '');
      if (facturas.length === 0 && comprobantes.length === 0) continue;

      // Misma nomenclatura que Finanzas. El AAAA-MM sale del filtro; si el
      // mes es TODOS, sale de la fecha de pago del registro.
      const anioMes = this.filtroMes > 0
        ? `${this.filtroAnio}-${String(this.filtroMes).padStart(2, '0')}`
        : String(m.fecha_pago || '').slice(0, 7);
      const metodo = m.metodo_pago || this.nombreMetodoPago(m.metodo_pago_id);
      const nombreCompleto =
        `${idx + 1}. ${anioMes} - EGRESO - ` +
        `${sanitizar(m.concepto)}` +
        `${metodo ? ' - ' + metodo : ''}`;
      const baseNombre = nombreCompleto.substring(0, 100);

      const pdfFinal = await PDFDocument.create();
      let tuvoContenido = false;
      for (const f of [...facturas, ...comprobantes]) {
        const original = fixEncoding(f);
        const blob = await descargarBlob(original);
        if (!blob) continue;
        try {
          await agregarArchivoAlPdf(pdfFinal, blob, getExtension(original));
          tuvoContenido = true;
        } catch (e) {
          console.warn(`No se pudo incrustar ${original}`, e);
        }
      }
      if (tuvoContenido) {
        carpetaDocumentos?.file(`${baseNombre}.pdf`, await pdfFinal.save());
      }
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    saveAs(zipBlob, `${nombreBase}.zip`);
  }

  private formatearFecha(valor: string): string {
    if (!valor) return '';
    const anio = formatDate(valor, 'yyyy', 'en-US');
    if (anio === '1899') return 'SIN FECHA';
    if (anio === '1900') return 'NO APLICA';
    return formatDate(valor, 'dd/MM/yyyy', 'en-US');
  }

  private nombreMetodoPago(id: number | string): string {
    switch (Number(id)) {
      case 1: return 'EFECTIVO';
      case 2: return 'TRANSFERENCIA ELECTRÓNICA';
      case 3: return 'TARJETA DE DÉBITO';
      case 4: return 'CHEQUE';
      case 5: return 'TARJETA DE CRÉDITO';
      case 6: return 'TARJETA DE DÉBITO BANORTE';
      case 7: return 'PAGO POR DEFINIR';
      default: return '';
    }
  }

  // Tarjetas dinámicas (vista TODAS): una por obra activa que tenga gastos
  // en el mes elegido. Hermosillo no sale porque está inactiva.
  get tarjetasObras(): { value: number; text: string; total: number }[] {
    return this.obras
      .filter(o => o.value !== 0)
      .map(o => ({
        value: o.value,
        text: o.text,
        total: this.movimientosFiltradosPorPago
          .filter(m => Number(m.donde_aplica) === o.value)
          .reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0),
      }))
      .filter(t => t.total > 0);
  }

  get tituloDetalle(): string {
    if (this.obraFiltro !== 0) return 'DETALLE ' + this.nombreObra;
    if (this.mostrarDetalle === 'general') return 'DETALLE GENERAL OBRAS';
    if (typeof this.mostrarDetalle === 'number') return 'DETALLE ' + this.nombreObraDe(this.mostrarDetalle);
    return '';
  }

  get gastoGeneral(): number {
    let lista = this.movimientosFiltradosPorPago;

    // Si estás en la tarjeta general y filtraste por origen, también se aplica
    if (this.mostrarDetalle === 'general' && this.obraFiltro === 0 && this.origenFiltro !== 0) {
      lista = lista.filter(m => Number(m.donde_aplica) === this.origenFiltro);
    }

    return lista.reduce((sum, m) => sum + Number(m.importe_sin_iva || 0), 0);
  }

  movimientosVisibles(): Movimiento[] {
    let lista: Movimiento[] = this.movimientosObra;

    if (typeof this.mostrarDetalle === 'number') {
      // Detalle de una obra (desde su tarjeta en la vista TODAS)
      lista = lista.filter((m: Movimiento) => Number(m.donde_aplica) === this.mostrarDetalle);
    } else if (this.mostrarDetalle === 'general' && this.obraFiltro === 0 && this.origenFiltro !== 0) {
      lista = lista.filter((m: Movimiento) => Number(m.donde_aplica) === this.origenFiltro);
    }

    if (this.metodoPagoFiltro !== 0) {
      lista = lista.filter((m: Movimiento) => m.metodo_pago_id === this.metodoPagoFiltro);
    }

    if (this.fuenteFiltro === 1) lista = lista.filter((m: any) => m.es_caja_chica);
    if (this.fuenteFiltro === 2) lista = lista.filter((m: any) => !m.es_caja_chica);

    return lista;
  }

  private nombreObraDe(donde: number | string | undefined): string {
    const id = Number(donde);
    if (!id) return '';
    return this.nombresObra[id] ?? '';
  }


  private parseArchivosCampo(val: string): string[] {
    if (!val) return [];
    try {
      const arr = JSON.parse(val);
      return Array.isArray(arr) ? arr : [];
    } catch {
      // Fallback para registros viejos guardados como texto separado por comas
      return val.split(',').map(x => x.trim()).filter(Boolean);
    }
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

  toggleMenuArchivos(id: number) {
    this.mostrarMenuArchivos = this.mostrarMenuArchivos === id ? null : id;
  }

  verArchivo(nombre: string) {
    window.open(`http://localhost:3000/uploads/movimientos/${nombre}`, '_blank');
  }

  esPDF(nombre: string): boolean {
    return nombre?.toLowerCase().endsWith('.pdf');
  }

  esImagen(nombre: string): boolean {
    return !!nombre?.match(/\.(jpg|jpeg|png|gif)$/i);
  }
}