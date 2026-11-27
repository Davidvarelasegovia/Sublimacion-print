'use strict';

/* =========================================================
   Sublimación-print — lógica
   Calcula cuántas hojas necesitas, adapta la imagen sin
   perder bordes ni márgenes y genera el PDF a la medida.
   ========================================================= */

// ---------------- Papeleries ----------------
const PAPELES = {
  carta:   { nombre: 'Carta',  ancho: 21.59, alto: 27.94 },
  a4:      { nombre: 'A4',     ancho: 21.0,  alto: 29.7  },
  oficio:  { nombre: 'Oficio', ancho: 21.59, alto: 33.02 },
  legal:   { nombre: 'Legal',  ancho: 21.59, alto: 35.56 },
  a3:      { nombre: 'A3',     ancho: 29.7,  alto: 42.0  }
};

const MAX_VISTAS = 48;      // vistas previas máxima (para no congelar el navegador)
const EPS = 1e-6;

// ---------------- Estado ----------------
const estado = {
  img: null,          // objeto Image ya cargado
  nombre: '',
  pestana: 'poster',  // 'poster' | 'taza'
  calc: null
};

// ---------------- Atajos ----------------
const $ = id => document.getElementById(id);
const num = (el, defecto) => {
  const v = parseFloat(String(el.value).replace(',', '.'));
  return isFinite(v) ? v : defecto;
};
const redondear = (v, dec = 1) => Math.round(v * 10 ** dec) / 10 ** dec;

/* =========================================================
   1. CARGA DE IMAGEN
   ========================================================= */
const zona = $('zonaArrastre');
const inputArchivo = $('archivo');

zona.addEventListener('click', () => inputArchivo.click());
zona.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputArchivo.click(); }
});
inputArchivo.addEventListener('change', () => {
  if (inputArchivo.files && inputArchivo.files[0]) cargarImagen(inputArchivo.files[0]);
});
$('btnCambiarImagen').addEventListener('click', e => {
  e.stopPropagation();
  inputArchivo.click();
});

['dragenter', 'dragover'].forEach(ev => zona.addEventListener(ev, e => {
  e.preventDefault();
  zona.classList.add('arrastrando');
}));
['dragleave', 'drop'].forEach(ev => zona.addEventListener(ev, e => {
  e.preventDefault();
  zona.classList.remove('arrastrando');
}));
zona.addEventListener('drop', e => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) cargarImagen(f);
});

function cargarImagen(archivo) {
  if (!archivo.type.startsWith('image/')) {
    alert('Ese archivo no es una imagen. Elige un JPG, PNG o WEBP.');
    return;
  }
  const url = URL.createObjectURL(archivo);
  const img = new Image();
  img.onload = () => {
    if (estado.img && estado.img.src.startsWith('blob:')) {
      try { URL.revokeObjectURL(estado.img.src); } catch (_) {}
    }
    estado.img = img;
    estado.nombre = archivo.name || 'imagen';

    $('miniatura').src = img.src;
    $('nombreArchivo').textContent = estado.nombre;
    $('datosImagen').textContent =
      img.naturalWidth + ' × ' + img.naturalHeight + ' px';
    $('infoImagen').hidden = false;
    zona.hidden = true;

    actualizar();
  };
  img.onerror = () => alert('No se pudo leer la imagen.');
  img.src = url;
}

/* =========================================================
   2. PESTAÑAS Y CONTROLES
   ========================================================= */
document.querySelectorAll('.pestana').forEach(btn => {
  btn.addEventListener('click', () => {
    estado.pestana = btn.dataset.pestana;
    document.querySelectorAll('.pestana').forEach(b => {
      const activa = b === btn;
      b.classList.toggle('activa', activa);
      b.setAttribute('aria-selected', activa ? 'true' : 'false');
    });
    $('pestana-poster').hidden = estado.pestana !== 'poster';
    $('pestana-taza').hidden = estado.pestana !== 'taza';
    actualizar();
  });
});

// Presets (poster y taza)
document.querySelectorAll('.preset').forEach(btn => {
  btn.addEventListener('click', () => {
    const w = btn.dataset.w, h = btn.dataset.h;
    if (estado.pestana === 'poster') {
      $('medAncho').value = w;
      $('medAlto').value = h;
    } else {
      $('tazAncho').value = w;
      $('tazAlto').value = h;
    }
    actualizar();
  });
});

// Papel personalizado
$('papel').addEventListener('change', () => {
  $('papelCustom').hidden = $('papel').value !== 'personalizado';
  actualizar();
});

// Nota del tipo de ajuste
$('ajuste').addEventListener('change', () => {
  const v = $('ajuste').value;
  const notas = {
    proporcion: 'Con “Proporción original” la imagen se adapta sola dentro de las medidas que pediste y conserva sus bordes y márgenes completos.',
    exacto: 'Con “Exacto” el área imprime exactamente las medidas ingresadas; si la proporción de la imagen es distinta, la imagen se estira.',
    cubrir: 'Con “Llenar área” el área se llena por completo y se recorta lo que sobra de los bordes (centrado).'
  };
  $('notaAjuste').textContent = notas[v];
  actualizar();
});

// Recalcular en cualquier cambio (con pequeño retardo)
['medAncho', 'medAlto', 'tazAncho', 'tazAlto', 'papelAncho', 'papelAlto',
 'orientacion', 'margen', 'dpi'].forEach(id => {
  $(id).addEventListener('input', actualizar);
  $(id).addEventListener('change', actualizar);
});
$('marcas').addEventListener('change', actualizar);

/* =========================================================
   3. CÁLCULO
   ========================================================= */
function calcular() {
  const img = estado.img;
  if (!img) return null;

  // --- Medidas pedidas ---
  let W, H, titulo;
  if (estado.pestana === 'poster') {
    W = Math.min(Math.max(num($('medAncho'), 60), 0.5), 500);
    H = Math.min(Math.max(num($('medAlto'), 45), 0.5), 500);
    titulo = 'Poster';
  } else {
    W = Math.min(Math.max(num($('tazAncho'), 23), 0.5), 500);
    H = Math.min(Math.max(num($('tazAlto'), 8), 0.5), 500);
    titulo = 'Taza';
  }

  // --- Adaptación de la imagen ---
  const ajuste = $('ajuste').value;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  let totalW, totalH;
  let sx0 = 0, sy0 = 0, visW = iw, visH = ih;

  if (ajuste === 'proporcion') {
    const esc = Math.min(W / iw, H / ih);
    totalW = iw * esc;
    totalH = ih * esc;
  } else if (ajuste === 'exacto') {
    totalW = W;
    totalH = H;
  } else { // cubrir
    const esc = Math.max(W / iw, H / ih);
    visW = W / esc;
    visH = H / esc;
    sx0 = (iw - visW) / 2;
    sy0 = (ih - visH) / 2;
    totalW = W;
    totalH = H;
  }

  // --- Papel ---
  let pw, ph, papelNombre;
  const clave = $('papel').value;
  if (clave === 'personalizado') {
    pw = Math.min(Math.max(num($('papelAncho'), 21.59), 5), 200);
    ph = Math.min(Math.max(num($('papelAlto'), 27.94), 5), 200);
    papelNombre = 'Personalizado ' + redondear(pw) + ' × ' + redondear(ph) + ' cm';
  } else {
    pw = PAPELES[clave].ancho;
    ph = PAPELES[clave].alto;
    papelNombre = PAPELES[clave].nombre;
  }

  // --- Margen (nunca mayor a la mitad de la hoja menos 5 mm) ---
  let margen = Math.min(Math.max(num($('margen'), 0.5), 0), Math.min(pw, ph) / 2 - 0.5);

  // --- Orientación: probamos la(s) que corresponda(n) ---
  function ensayar(orien) {
    const pagW = orien === 'apaisado' ? ph : pw;
    const pagH = orien === 'apaisado' ? pw : ph;
    const uW = pagW - 2 * margen;
    const uH = pagH - 2 * margen;
    if (uW <= 0.2 || uH <= 0.2) return null;
    const cols = Math.max(1, Math.ceil(totalW / uW - EPS));
    const rows = Math.max(1, Math.ceil(totalH / uH - EPS));
    return { orien, pagW, pagH, uW, uH, cols, rows, hojas: cols * rows };
  }

  const pref = $('orientacion').value;
  let op = null;
  if (pref === 'auto') {
    const a = ensayar('retrato'), b = ensayar('apaisado');
    if (a && b) {
      op = a.hojas <= b.hojas ? a : b;      // en empate gana retrato
    } else {
      op = a || b;
    }
  } else {
    op = ensayar(pref);
  }
  if (!op) return null;

  return {
    titulo, W, H, ajuste, papelNombre,
    totalW, totalH, visW, visH, sx0, sy0,
    margenCm: margen,
    marcas: $('marcas').checked,
    dpi: parseInt($('dpi').value, 10) || 300,
    cols: op.cols, rows: op.rows, hojas: op.hojas,
    pagW: op.pagW, pagH: op.pagH, uW: op.uW, uH: op.uH,
    orien: op.orien
  };
}

/* =========================================================
   4. PINTADO DE UNA HOJA (porción de la imagen)
   ========================================================= */
function pintarHoja(calc, col, row, dpi) {
  const xCm = col * calc.uW;
  const yCm = row * calc.uH;
  const dwCm = Math.min(calc.uW, calc.totalW - xCm);
  const dhCm = Math.min(calc.uH, calc.totalH - yCm);

  const anchoPx = Math.max(1, Math.round(dwCm / 2.54 * dpi));
  const altoPx  = Math.max(1, Math.round(dhCm / 2.54 * dpi));

  const cv = document.createElement('canvas');
  cv.width = anchoPx;
  cv.height = altoPx;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#ffffff';
  cx.fillRect(0, 0, anchoPx, altoPx);

  // Mapeo de la porción de imagen correspondiente a esta hoja
  // Conversión cm → píxeles a 300 DPI (evita mezclar cm con px de la imagen original)
  const dpiUsed = dpi || 300;
  const sx = col * calc.uW * dpiUsed / 2.54;          // desplazamiento en px
  const sy = row * calc.uH * dpiUsed / 2.54;          // desplazamiento en px
  const sw = calc.uW * dpiUsed / 2.54;                // ancho de la hoja en px
  const sh = calc.uH * dpiUsed / 2.54;                // alto de la hoja en px

  cx.imageSmoothingEnabled = true;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(img, sx, sy, sw, sh, 0, 0, anchoPx, altoPx);

  if (calc.marcas && calc.margenCm >= 0.3) {
    dibujarMarcas(cx, anchoPx, altoPx, dpi, calc.margenCm);
  }
  return cv;
}

// Marcas de corte en las 4 esquinas (dentro del margen)
function dibujarMarcas(cx, w, h, dpi, margenCm) {
  const mmAPx = dpi / 25.4;
  const largoMm = Math.min(4, margenCm * 10 * 0.8);
  const largo = largoMm * mmAPx;
  cx.strokeStyle = '#000000';
  cx.lineWidth = Math.max(1, 0.15 * mmAPx);
  cx.beginPath();
  const cruces = [[0, 0], [w, 0], [0, h], [w, h]];
  cruces.forEach(([x, y]) => {
    const dx = x === 0 ? -1 : 1;
    const dy = y === 0 ? -1 : 1;
    cx.moveTo(x + dx * largo, y);
    cx.lineTo(x + dx * 1.5, y);
    cx.moveTo(x, y + dy * largo);
    cx.lineTo(x, y + dy * 1.5);
  });
  cx.stroke();
}

/* =========================================================
   5. ACTUALIZAR VISTA PREVIA
   ========================================================= */
let temporizador = null;
function actualizar() {
  clearTimeout(temporizador);
  temporizador = setTimeout(dibujarVista, 120);
}

function dibujarVista() {
  const calc = calcular();
  estado.calc = calc;
  const cuadricula = $('cuadricula');
  const resumen = $('resumen');
  const btnPdf = $('btnPdf');
  const btnImprimir = $('btnImprimir');
  const aviso = $('avisoResolucion');

  if (!calc) {
    resumen.classList.remove('listo');
    resumen.textContent = 'Carga una imagen para ver cuántas hojas necesitas.';
    cuadricula.innerHTML = '';
    btnPdf.disabled = true;
    btnImprimir.disabled = true;
    aviso.hidden = true;
    return;
  }

  // ---- Resumen ----
  const medidasTxt = (calc.ajuste === 'proporcion')
    ? 'Tamaño final: ' + redondear(calc.totalW) + ' × ' + redondear(calc.totalH) + ' cm'
      + (Math.abs(calc.totalW - calc.W) > 0.1 || Math.abs(calc.totalH - calc.H) > 0.1
         ? ' (dentro del área de ' + redondear(calc.W) + ' × ' + redondear(calc.H) + ' cm)'
         : '')
    : 'Tamaño final: ' + redondear(calc.totalW) + ' × ' + redondear(calc.totalH) + ' cm';

  const orienTxt = calc.orien === 'apaisado' ? 'horizontal' : 'vertical';
  const hojasTxt = calc.hojas === 1
    ? '1 hoja'
    : calc.hojas + ' hojas';

  resumen.classList.add('listo');
  resumen.textContent =
    '✅ ' + calc.titulo + ' de ' + medidasTxt + '\n' +
    '📄 Papel: ' + calc.papelNombre + ' (' + orienTxt + ') · margen ' + redondear(calc.margenCm) + ' cm\n' +
    '🧩 Reparto: ' + calc.cols + ' × ' + calc.rows + ' = ' + hojasTxt;

  // ---- Vista previa de las hojas ----
  cuadricula.innerHTML = '';
  const dpiPrev = Math.min(30, 150 / (calc.uW / 2.54));
  const visibles = Math.min(calc.hojas, MAX_VISTAS);

  for (let i = 0; i < visibles; i++) {
    const col = i % calc.cols;
    const row = Math.floor(i / calc.cols);
    const cv = pintarHoja(calc, col, row, dpiPrev);
    const div = document.createElement('div');
    div.className = 'hoja';
    const im = document.createElement('img');
    im.src = cv.toDataURL('image/jpeg', 0.7);
    im.alt = 'Hoja ' + (i + 1);
    im.loading = 'lazy';
    const et = document.createElement('div');
    et.className = 'etiqueta-hoja';
    et.textContent = 'Hoja ' + (i + 1) + ' · f' + (row + 1) + ' c' + (col + 1);
    div.appendChild(im);
    div.appendChild(et);
    cuadricula.appendChild(div);
  }
  if (calc.hojas > visibles) {
    const mas = document.createElement('div');
    mas.className = 'mas-hojas';
    mas.textContent = '…y ' + (calc.hojas - visibles) + ' hojas más';
    cuadricula.appendChild(mas);
  }

  // ---- Aviso de resolución ----
  const pxNecesarios = calc.totalW / 2.54 * 300;
  const pxImg = estado.img.naturalWidth;
  if (calc.ajuste !== 'cubrir' && pxImg < pxNecesarios * 0.75) {
    aviso.hidden = false;
    aviso.textContent = '⚠️ Tu imagen tiene ' + pxImg + ' px de ancho y para esta impresión a 300 DPI serían '
      + Math.round(pxNecesarios) + ' px. Se imprimirá algo difusa; si puedes, usa una imagen con más resolución '
      + 'o baja la calidad a 150 DPI.';
  } else {
    aviso.hidden = true;
  }

  btnPdf.disabled = false;
  btnImprimir.disabled = false;
}

/* =========================================================
   6. GENERACIÓN DEL PDF
   ========================================================= */
async function generarPDF(calc, dpi, progreso) {
  const { jsPDF } = window.jspdf;
  // OJO: calc.pagW/pagH están en CENTÍMETROS; jsPDF trabaja en mm → ×10
  const pagWmm = Math.round(calc.pagW * 10 * 100) / 100; // cm → mm
  const pagHmm = Math.round(calc.pagH * 10 * 100) / 100; // cm → mm
  const doc = new jsPDF({
    unit: 'mm',
    format: [pagWmm, pagHmm],
    orientation: 'p',
    compress: true
  });

  let primera = true;
  let hechas = 0;
  for (let row = 0; row < calc.rows; row++) {
    for (let col = 0; col < calc.cols; col++) {
      if (!primera) doc.addPage([pagWmm, pagHmm], 'p');
      primera = false;

      const cv = pintarHoja(calc, col, row, dpi);
      const datos = cv.toDataURL('image/jpeg', 0.92);

      const xCm = col * calc.uW;
      const yCm = row * calc.uH;
      const dwCm = Math.min(calc.uW, calc.totalW - xCm);
      const dhCm = Math.min(calc.uH, calc.totalH - yCm);

      doc.addImage(
        datos, 'JPEG',
        calc.margenCm * 10 + xCm * 10,
        calc.margenCm * 10 + yCm * 10,
        dwCm * 10, dhCm * 10,
        undefined, 'FAST'
      );

      hechas++;
      if (progreso) progreso(hechas, calc.hojas);
      // Pintamos el hilo para que la interfaz responda
      await new Promise(r => setTimeout(r, 0));
    }
  }
  return doc;
}

function nombreArchivo(calc) {
  const tipo = estado.pestana === 'taza' ? 'taza' : 'poster';
  const medidas = redondear(calc.totalW) + 'x' + redondear(calc.totalH);
  const papel = calc.papelNombre.split(' ')[0].toLowerCase();
  return 'sublimacion-' + tipo + '-' + medidas + 'cm-' + papel + '.pdf';
}

function mostrarCargando(texto) {
  $('progresoCargando').textContent = texto || '';
  $('cargando').hidden = false;
}
function ocultarCargando() {
  $('cargando').hidden = true;
}

/* =========================================================
   7. BOTONES DE SALIDA
   ========================================================= */
$('btnPdf').addEventListener('click', async () => {
  const calc = estado.calc;
  if (!calc) return;
  if (calc.hojas > 60) {
    const seguro = confirm('Este diseño son ' + calc.hojas + ' hojas.\n'
      + 'Puede tardar unos segundos y pesar bastante.\n\n¿Continuar?');
    if (!seguro) return;
  }
  try {
    mostrarCargando('Generando PDF (0/' + calc.hojas + ')…');
    const doc = await generarPDF(calc, calc.dpi, (n, total) => {
      $('progresoCargando').textContent = 'Generando PDF (' + n + '/' + total + ')…';
    });
    doc.save(nombreArchivo(calc));
  } catch (e) {
    console.error(e);
    alert('No se pudo generar el PDF: ' + e.message);
  } finally {
    ocultarCargando();
  }
});

/* ---------------------------------------------------------
   Impresión directa: se pintan las páginas en un contenedor
   oculto con el tamaño exacto del papel (@page) y se abre el
   diálogo de impresión de la MISMA página. No usa ventanas
   emergentes, así que el navegador nunca lo bloquea.
   --------------------------------------------------------- */
async function prepararImpresion(calc, progreso) {
  const area = $('areaImpresion');
  area.innerHTML = '';

  // Tamaño de papel exacto para el diálogo de impresión (cm → mm)
  const pagWmm = Math.round(calc.pagW * 10 * 100) / 100; // cm → mm
  const pagHmm = Math.round(calc.pagH * 10 * 100) / 100; // cm → mm
  let estilo = $('estiloImpresion');
  if (!estilo) {
    estilo = document.createElement('style');
    estilo.id = 'estiloImpresion';
    document.head.appendChild(estilo);
  }
  estilo.textContent = '@page { size: ' + pagWmm + 'mm ' + pagHmm + 'mm; margin: 0; }';

  let hechas = 0;
  for (let row = 0; row < calc.rows; row++) {
    for (let col = 0; col < calc.cols; col++) {
      const cv = pintarHoja(calc, col, row, calc.dpi);
      const datos = cv.toDataURL('image/jpeg', 0.92);

      const xCm = col * calc.uW;
      const yCm = row * calc.uH;
      const dwCm = Math.min(calc.uW, calc.totalW - xCm);
      const dhCm = Math.min(calc.uH, calc.totalH - yCm);

      const pag = document.createElement('div');
      pag.className = 'pagina';
      pag.style.width = pagWmm + 'mm';
      pag.style.height = pagHmm + 'mm';

      const im = document.createElement('img');
      im.alt = '';
      im.src = datos;
      im.style.position = 'absolute';
      im.style.left = (calc.margenCm * 10 + xCm * 10) + 'mm';
      im.style.top = (calc.margenCm * 10 + yCm * 10) + 'mm';
      im.style.width = (dwCm * 10) + 'mm';
      im.style.height = (dhCm * 10) + 'mm';

      pag.appendChild(im);
      area.appendChild(pag);

      hechas++;
      if (progreso) progreso(hechas, calc.hojas);
      await new Promise(r => setTimeout(r, 0));   // deja pintar la interfaz
    }
  }

  // Espera a que todas las imágenes estén listas antes de imprimir
  const imgs = Array.from(area.querySelectorAll('img'));
  await Promise.all(imgs.map(im => im.complete
    ? Promise.resolve()
    : new Promise(res => { im.onload = res; im.onerror = res; })));
}

$('btnImprimir').addEventListener('click', async () => {
  const calc = estado.calc;
  if (!calc) return;
  try {
    mostrarCargando('Preparando impresión…');
    await prepararImpresion(calc, (n, total) => {
      $('progresoCargando').textContent = 'Preparando (' + n + '/' + total + ')…';
    });
    ocultarCargando();
    window.print();                       // diálogo de impresión directo
    setTimeout(() => { $('areaImpresion').innerHTML = ''; }, 800);
  } catch (e) {
    console.error(e);
    ocultarCargando();
    alert('No se pudo preparar la impresión: ' + e.message);
  }
});

/* =========================================================
   8. INICIO
   ========================================================= */
dibujarVista();
