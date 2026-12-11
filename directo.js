/* MOODULART | SISTEMA - capa directa: el navegador lee las hojas de Google con el inicio de sesion de la persona.
 * Sin Apps Script en el camino. Una sola peticion (batchGet) trae todas las tablas.
 * Las reglas son las de Ejecucion.gs (armarTablero_ / armarProyecto_): si cambian alla, cambian aca.
 * El candado real son los permisos de Google de cada hoja; los perfiles de abajo solo ordenan la pantalla. */
var Directo = (function () {
  var CLIENT_ID = '63925675543-7h3gpml1db1h9dl8cvqn73091idi0sn8.apps.googleusercontent.com';
  var BASE_ID = '1MWXwwuRZv9OhJCBZK7I6uPN2z0Ayahsxub5ZtyNiZc0';
  var SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive openid email';
  var ZONA = 'America/Panama';
  var ADMINS = ['desarrolladora', 'dueno'];
  var ETAPAS = [
    'Aprobado, por iniciar', 'Confirmación de medidas', 'Diseño y aprobación de planos', 'Compra de materiales',
    'Producción | Corte y canteo', 'Control de calidad y cobro', 'Instalación programada', 'Entrega final y cierre',
    'Post venta y garantía'
  ];
  // Mientras no exista la pestana Accesos en la base: correo -> perfil.
  var PERFILES = {
    'info.yorbemartinez@gmail.com': { usuario: 'yorbelis', nombre: 'Yorbelis', rol: 'desarrolladora' },
    'moodulart.design@gmail.com': { usuario: 'carlos', nombre: 'Carlos', rol: 'dueno' }
  };
  var TABLAS = ['Proyectos', 'Pasos', 'Comentarios', 'Tareas', 'Oportunidades'];
  var LIBRO_ID = '1AOhnCcDKviU4k1-PmuBuPelUa2dsQWLyF3jSGB-d0zQ';   // libro de finanzas: maestro del dinero, solo se lee
  var CAMPOS_CONTRATO = ['cotNum', 'cotFecha', 'plazo', 'direccion', 'telefono', 'correo'];
  var CAMPOS_PANEL = ['cliente', 'ubicacion', 'garantia', 'avisoRecibo', 'sinSolicitud'];
  var PUERTA = 'https://yorbemartinez.github.io/moodulart-sistema/';

  var tokenG = '', vence = 0, yo = null, cache = null, cacheEn = 0, cacheLibro = null, cacheLibroEn = 0, clienteG = null, f = (typeof fetch === 'function') ? fetch : null;

  function hoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date()); }
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function numero(v) {
    if (typeof v === 'number') return v;
    var s = String(v || '').replace(/[^0-9.()-]/g, '');
    if (!s || s === '-') return 0;
    var n = Number(s.replace(/[()]/g, '')) || 0;
    return s.charAt(0) === '(' ? -n : n;
  }

  /* ---- inicio de sesion (Google Identity Services) ---- */
  // preparar() se llama al abrir la pagina; entrar() se llama dentro del clic para que el navegador deje abrir la ventana de Google.
  function preparar() {
    if (clienteG || typeof document === 'undefined' || document.getElementById('gsi-moodulart')) return;
    var s = document.createElement('script');
    s.id = 'gsi-moodulart'; s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    document.head.appendChild(s);
  }
  function entrar(silencioso) {
    return new Promise(function (ok, mal) {
      var esperar = 0;
      (function listo() {
        if (typeof google === 'undefined' || !google.accounts) {
          if (++esperar > 100) return mal(new Error('No cargo el inicio de sesion de Google.'));
          return setTimeout(listo, 100);
        }
        clienteG = google.accounts.oauth2.initTokenClient({
          client_id: CLIENT_ID, scope: SCOPES,
          callback: function (r) {
            if (r.error) return mal(new Error(r.error));
            tokenG = r.access_token; vence = Date.now() + (r.expires_in - 60) * 1000;
            quienSoy().then(ok, mal);
          },
          error_callback: function (e) { mal(new Error((e && e.type) || 'cerrado')); }
        });
        clienteG.requestAccessToken({ prompt: silencioso ? 'none' : '' });
      })();
    });
  }
  function invalidar() { cache = null; cacheLibro = null; }
  function activo() { return !!(yo && tokenG && Date.now() < vence); }
  function llamar(url, opc) {
    opc = opc || {}; opc.headers = Object.assign({ Authorization: 'Bearer ' + tokenG }, opc.headers || {});
    return f(url, opc).then(function (r) {
      if (r.status === 401) { tokenG = ''; throw new Error('sesion'); }
      if (!r.ok) throw new Error('Google respondio ' + r.status);
      return r.json();
    });
  }
  function quienSoy() {
    return llamar('https://www.googleapis.com/oauth2/v3/userinfo').then(function (u) {
      var p = PERFILES[String(u.email || '').toLowerCase()];
      if (!p) throw new Error('Esta cuenta (' + u.email + ') no tiene perfil en el sistema.');
      yo = Object.assign({ correo: u.email }, p); return yo;
    });
  }

  /* ---- lectura ---- */
  function leerTablas(nombres) {
    var q = nombres.map(function (n) { return 'ranges=' + encodeURIComponent(n); }).join('&');
    return llamar('https://sheets.googleapis.com/v4/spreadsheets/' + BASE_ID + '/values:batchGet?majorDimension=ROWS&' + q)
      .then(function (j) {
        var out = {};
        j.valueRanges.forEach(function (vr, i) {
          var v = vr.values || [], cols = v[0] || [], filas = [];
          for (var r = 1; r < v.length; r++) {
            if (!String(v[r][0] || '')) continue;
            var o = { _fila: r + 1 };
            cols.forEach(function (c, k) { o[c] = v[r][k] == null ? '' : String(v[r][k]); });
            filas.push(o);
          }
          out[nombres[i]] = filas;
        });
        return out;
      });
  }
  function tablas(frescas) {
    if (!frescas && cache && Date.now() - cacheEn < 15000) return Promise.resolve(cache);
    return leerTablas(TABLAS).then(function (t) { cache = t; cacheEn = Date.now(); return t; });
  }

  // Libro de finanzas, leido por rotulos igual que leerLibro_ de Ejecucion.gs. Si no se puede leer devuelve ok:false: nunca inventa montos.
  function libro(frescas) {
    if (!frescas && cacheLibro && Date.now() - cacheLibroEn < 15000) return Promise.resolve(cacheLibro);
    return llamar('https://sheets.googleapis.com/v4/spreadsheets/' + LIBRO_ID + '/values:batchGet?majorDimension=ROWS&ranges=Proyectos&ranges=General')
      .then(function (j) {
        var p = j.valueRanges[0].values || [], g = j.valueRanges[1].values || [], cab = -1, i;
        for (i = 0; i < p.length; i++) if (/^proyecto/i.test(String(p[i][0] || '')) && p[i].some(function (c) { return /monto aprobado/i.test(String(c)); })) { cab = i; break; }
        if (cab < 0) throw new Error('sin encabezado');
        var col = function (re) { for (var k = 0; k < p[cab].length; k++) if (re.test(String(p[cab][k]).trim())) return k; throw new Error('falta columna'); };
        var c = { monto: col(/^monto aprobado/i), cobrado: col(/^cobrado/i), porCobrar: col(/^por cobrar/i), gastado: col(/^gastado/i), utilidad: col(/^utilidad despu/i), semaforo: col(/^sem[aá]foro/i) };
        var filas = p.slice(cab + 1).filter(function (r) { return String(r[0] || '').trim(); }).map(function (r) {
          return { nombre: String(r[0]).trim(), monto: numero(r[c.monto]), cobrado: numero(r[c.cobrado]), porCobrar: numero(r[c.porCobrar]), gastado: numero(r[c.gastado]), utilidad: numero(r[c.utilidad]), semaforo: String(r[c.semaforo] || '') };
        });
        var rot = function (re) { for (var k = 0; k < g.length; k++) if (re.test(String(g[k][0] || '').trim())) return g[k][1]; return ''; };
        var tope = numero(rot(/^tope de facturaci/i)), facturado = numero(rot(/^facturado acumulado/i));
        cacheLibro = { ok: true, proyectos: filas, itbms: tope ? { tope: tope, facturado: facturado, alerta: String(rot(/^alerta de itbms/i)) } : null, url: 'https://docs.google.com/spreadsheets/d/' + LIBRO_ID + '/edit' };
        cacheLibroEn = Date.now();
        return cacheLibro;
      })
      .catch(function (e) { if (e && e.message === 'sesion') throw e; return { ok: false }; });
  }

  function datosPanel(p) { try { return JSON.parse(p.panel_datos || '{}') || {}; } catch (e) { return {}; } }
  function vistaPanelDatos(p) {
    var d = datosPanel(p), m = d.modulos || {}, c = m.contrato || {}, o = {};
    CAMPOS_PANEL.forEach(function (k) { o[k] = m[k] || ''; });
    CAMPOS_CONTRATO.forEach(function (k) { o[k] = c[k] || ''; });
    o.faltan = ['direccion', 'cotFecha', 'cotNum', 'plazo'].filter(function (k) { return !o[k]; });
    o.preparado = !!d.proceso;
    return o;
  }

  function pasosDe(pasos, pid) {
    return pasos.filter(function (s) { return s.proyecto_id === pid && s.quitado !== 'SI'; })
      .sort(function (a, b) { return Number(a.orden) - Number(b.orden); });
  }
  function vistaPaso(s) {
    return { id: s.id, orden: Number(s.orden), texto: s.texto, hecho: s.hecho === 'SI', fecha: s.fecha, responsable: s.responsable, hechoPor: s.hecho_por, hechoEn: s.hecho_en };
  }

  function tablero(frescas) {
    var admin = ADMINS.indexOf(yo.rol) >= 0;
    return Promise.all([tablas(frescas), admin ? libro(frescas) : null]).then(function (res) {
      var t = res[0], lb = res[1], dinero = {};
      if (lb && lb.ok) lb.proyectos.forEach(function (x) { dinero[norm(x.nombre)] = x; });
      var esAdmin = admin, h = hoy(), proyectos = [], pendientes = [];
      t.Proyectos.filter(function (p) { return p.archivado !== 'SI'; }).forEach(function (p) {
        var l = pasosDe(t.Pasos, p.id);
        if (!esAdmin) l = l.filter(function (s) { return s.responsable === yo.usuario; });
        if (!esAdmin && !l.length) return;
        var abiertos = l.filter(function (s) { return s.hecho !== 'SI'; }), sig = abiertos[0];
        proyectos.push({
          id: p.id, nombre: p.nombre, etapa: Number(p.etapa) || 1,
          hechos: l.length - abiertos.length, total: l.length,
          siguiente: sig ? { texto: sig.texto, fecha: sig.fecha } : null,
          responsables: abiertos.map(function (s) { return s.responsable; }).filter(function (r, i, a) { return r && a.indexOf(r) === i; }),
          dinero: dinero[norm(p.nombre)] || null,
          vencidos: abiertos.filter(function (s) { return s.fecha && s.fecha < h; }).length
        });
        abiertos.filter(function (s) { return s.fecha; }).forEach(function (s) {
          pendientes.push({ proyectoId: p.id, proyecto: p.nombre, texto: s.texto, fecha: s.fecha, responsable: s.responsable });
        });
      });
      pendientes.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
      return { ok: true, etapas: ETAPAS, hoy: h, esAdmin: esAdmin, proyectos: proyectos, pendientes: pendientes.slice(0, 300), personas: [], yo: yo.usuario };
    });
  }

  function proyecto(id) {
    return tablas().then(function (t) {
      var p = t.Proyectos.filter(function (x) { return x.id === String(id); })[0];
      if (!p || p.archivado === 'SI') return { ok: false, error: 'Ese proyecto ya no está en el tablero.' };
      var esAdmin = ADMINS.indexOf(yo.rol) >= 0, l = pasosDe(t.Pasos, p.id);
      if (!esAdmin) {
        l = l.filter(function (s) { return s.responsable === yo.usuario; });
        if (!l.length) return { ok: false, error: 'No tienes pasos asignados en ese proyecto.' };
        return { ok: true, esAdmin: false, etapas: ETAPAS, hoy: hoy(), personas: [], proyecto: { id: p.id, nombre: p.nombre, etapa: Number(p.etapa) || 1 }, pasos: l.map(vistaPaso), comentarios: [] };
      }
      var notas = t.Comentarios;
      return {
        ok: true, esAdmin: true, etapas: ETAPAS, hoy: hoy(), personas: [],
        proyecto: { id: p.id, nombre: p.nombre, etapa: Number(p.etapa) || 1, carpeta: p.carpeta_url, panel: p.panel_url, nota: p.nota, contrato: p.contrato_url, acta: p.acta_url, enlaceCliente: p.panel_token ? PUERTA + 'cliente.html?c=' + p.panel_token : '', panelDatos: vistaPanelDatos(p) },
        pasos: l.map(function (s) { var v = vistaPaso(s); v.comentarios = notas.filter(function (c) { return c.proyecto_id === s.id; }).map(function (c) { return { autor: c.autor, fecha: c.fecha, texto: c.texto }; }); return v; }),
        comentarios: notas.filter(function (c) { return c.proyecto_id === p.id; })
          .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; })
          .map(function (c) { return { autor: c.autor, fecha: c.fecha, texto: c.texto }; })
      };
    });
  }

  return {
    preparar: preparar, entrar: entrar, activo: activo, invalidar: invalidar, tablero: tablero, proyecto: proyecto, tablas: tablas,
    // para pruebas
    _probar: function (fetchFalso, perfil) { f = fetchFalso; tokenG = 'x'; yo = perfil; cache = null; },
    quien: function () { return yo; },
    salir: function () { tokenG = ''; yo = null; invalidar(); }
  };
})();
if (typeof module !== 'undefined') module.exports = Directo;
