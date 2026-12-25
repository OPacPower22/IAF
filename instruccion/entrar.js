/* Puerta de la sección Instrucción. El contenido está cifrado (AES-256-GCM); la clave se deriva de lo que
   escribe el usuario (PBKDF2) y nunca sale de su dispositivo. Los archivos los genera publicar/cifrar.py
   en el repositorio privado del proyecto: aquí solo hay datos cifrados. */
(function () {
  const zona = document.currentScript.dataset.zona, carpeta = zona + "/";
  const $ = (i) => document.getElementById(i), GUARDADA = "instruccion.llave";
  const limpia = (s) => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const lee = (a) => { try { return a.getItem(GUARDADA); } catch { return null; } };
  const pon = (a, v) => { try { v ? a.setItem(GUARDADA, v) : a.removeItem(GUARDADA); } catch { /* sin almacenamiento */ } };
  const aHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const deHex = (s) => new Uint8Array(s.match(/../g).map((x) => parseInt(x, 16)));
  const baja = async (r) => { const x = await fetch(r, { cache: "no-cache" }); if (!x.ok) throw Error("red"); return x; };
  const avisa = (t) => { $("estado").textContent = t; };
  let actual = null, abriendo = false;

  async function deriva(texto) {
    const c = await (await baja("clave.json")).json(), sal = Uint8Array.from(atob(c.sal), (x) => x.charCodeAt(0));
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(limpia(texto)), "PBKDF2", false, ["deriveBits"]);
    return aHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: c.vueltas }, k, 256));
  }

  async function abre(hex) {
    const llave = await crypto.subtle.importKey("raw", deHex(hex), "AES-GCM", false, ["decrypt"]);
    const descifra = async (n, cache) => { const b = await (await fetch(carpeta + n + ".bin", cache)).arrayBuffer(); return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, llave, b.slice(12)); };
    const cabeza = await baja(carpeta + "0.bin").then((x) => x.arrayBuffer());
    let indice; try { indice = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: cabeza.slice(0, 12) }, llave, cabeza.slice(12)))); } catch { throw Error("clave"); }
    const urls = {};
    const crudo = (r) => { if (!indice[r]) return Promise.reject(Error("falta " + r)); return descifra(indice[r].n, { cache: "no-cache" }); };
    const url = (r) => (urls[r] ||= crudo(r).then((b) => URL.createObjectURL(new Blob([b], { type: indice[r].m }))).catch((e) => { delete urls[r]; throw e; }));
    const texto = async (r) => new TextDecoder().decode(await crudo(r));
    const enlaza = async (s, patron) => { const rutas = [...new Set([...s.matchAll(patron)].map((m) => m[1]).filter((r) => indice[r]))]; const u = await Promise.all(rutas.map(url)); return s.replace(patron, (m, r) => (rutas.includes(r) ? m.replace(r, u[rutas.indexOf(r)]) : m)); };
    const CSS = /url\(([^)'"]+)\)/g;
    for (const r of Object.keys(indice)) if (r.endsWith(".css")) { const s = await enlaza(await texto(r), CSS); urls[r] = Promise.resolve(URL.createObjectURL(new Blob([s], { type: "text/css" }))); }
    let html = await enlaza(await enlaza(await texto("index.html"), CSS), /(?:src|href)="([^":#]+)"/g);
    html = html.replace("<title>", '<meta name="robots" content="noindex, nofollow"><title>');
    return { html, archivo: url };
  }

  async function entra(hex) {
    const { html, archivo } = await abre(hex);
    actual = window.__llaveInstruccion = hex; window.archivo = archivo;
    document.open(); document.write(html); document.close();
  }

  /* Una pestaña ya abierta le pasa la llave a otra del mismo navegador. */
  let canal = null;
  try {
    canal = window.__canalInstruccion = new BroadcastChannel("instruccion");
    canal.onmessage = (e) => { if (e.data === "?" && actual) canal.postMessage(actual); else if (/^[0-9a-f]{64}$/.test(e.data) && !actual && !abriendo) prueba(e.data); };
  } catch { /* sin canal */ }

  async function prueba(hex) {
    if (abriendo || actual) return; abriendo = true; $("abrir").disabled = true; avisa("Abriendo…");
    try { await entra(hex); pon(sessionStorage, hex); }
    catch (e) {
      abriendo = false; $("abrir").disabled = false;
      if (e.message === "clave") { pon(sessionStorage); pon(localStorage); avisa(""); } else avisa("No se pudo descargar. Revise su conexión y recargue la página.");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!window.crypto || !crypto.subtle) { avisa("Este navegador no puede abrir la sección. Use uno más reciente."); $("abrir").disabled = true; return; }
    $("ver").addEventListener("click", () => { const c = $("clave"), oculta = c.type === "text"; c.type = oculta ? "password" : "text"; $("ver").textContent = oculta ? "Ver lo que escribo" : "Ocultar lo que escribo"; $("ver").setAttribute("aria-pressed", String(!oculta)); });
    $("puerta").addEventListener("submit", async (ev) => {
      ev.preventDefault(); if (abriendo) return; if (!limpia($("clave").value)) { avisa("Escriba la clave."); $("clave").focus(); return; }
      abriendo = true; $("abrir").disabled = true; avisa("Comprobando la clave…");
      try { const recordar = $("recordar").checked, hex = await deriva($("clave").value); await entra(hex); pon(sessionStorage, hex); if (recordar) pon(localStorage, hex); }
      catch (e) { abriendo = false; $("abrir").disabled = false; avisa(e.message === "clave" ? "La clave no es correcta. Revísela e intente de nuevo." : "No se pudo descargar. Revise su conexión e intente de nuevo."); $("clave").focus(); }
    });
    if (!abriendo) $("abrir").disabled = false; // nace apagado: antes de cargar esto, enviar recargaría la página
    const g = lee(sessionStorage) || lee(localStorage); if (g && /^[0-9a-f]{64}$/.test(g)) prueba(g); else canal?.postMessage("?");
  });
})();
