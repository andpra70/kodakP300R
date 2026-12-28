import "./style.css";
import { applyAutoWhiteBalance, applyColorAdjustments, encodeJpeg, loadBitmap, renderImage, type CropTransform } from "./image";
import { profiles, type ModelName } from "./models";
import { print, type PrintPass } from "./ppvp";
import { encodeEscPosRaster, renderThermal, ThermalPrinter, type DitherMode, type ThermalPrintProgress, type ThermalTransport } from "./thermal";

document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
  <header><span class="eyebrow">KODAK · PPVP</span><h1>K Print</h1><p>Stampa diretta Bluetooth dalla tua scrivania.</p></header>
  <nav class="tabs" aria-label="Modalità di stampa"><button type="button" class="tab active" data-tab="kodak">Kodak</button><button type="button" class="tab" data-tab="thermal">Termiche</button></nav>
  <section id="kodak-panel" class="workspace tab-panel">
    <div id="drop-zone" class="preview-wrap">
      <canvas id="preview" aria-label="Anteprima di stampa"></canvas>
      <div id="empty" class="empty"><span>+</span><strong>Scegli o trascina una fotografia</strong><small>JPEG, PNG o WebP</small></div>
    </div>
    <div class="controls">
      <label class="upload">Carica immagine<input id="file" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      <label>Modello<select id="model"><option value="p300r">Kodak P300R · 896 × 896</option><option value="p210r">Kodak P210R · 640 × 1024</option></select></label>
      <label class="switch"><input id="fit" type="checkbox" checked /><span></span><div><strong>Foto intera</strong><small>Aggiunge margini bianchi senza tagliare</small></div></label>
      <label class="switch"><input id="awb" type="checkbox" /><span></span><div><strong>Correzione colore AWB</strong><small>Neutralizza automaticamente le dominanti cromatiche</small></div></label>
      <div class="adjust-controls">
        <label>Saturazione <output id="saturation-value">100%</output><input id="saturation" type="range" min="0" max="200" value="100" /></label>
        <label>Luminosità <output id="brightness-value">100%</output><input id="brightness" type="range" min="50" max="150" value="100" /></label>
        <label>Contrasto <output id="contrast-value">100%</output><input id="contrast" type="range" min="50" max="150" value="100" /></label>
        <button id="reset-color" class="compact" type="button">Ripristina colore</button>
      </div>
      <div id="crop-controls" class="crop-controls" hidden>
        <label>Zoom <output id="zoom-value">100%</output><input id="zoom" type="range" min="0.25" max="3" step="0.01" value="1" /></label>
        <button id="reset-crop" class="compact" type="button">Ricentra immagine</button>
        <small>Trascina la foto nell’anteprima per scegliere l’inquadratura.</small>
      </div>
      <div class="connection"><span id="dot"></span><div><strong id="connection-label">Stampante non collegata</strong><small>Chrome desktop 117 o successivo</small></div></div>
      <button id="connect" class="secondary">Collega stampante</button>
      <button id="print" class="primary" disabled>Stampa fotografia</button>
      <div id="print-progress" class="print-progress" hidden>
        <div class="pass pass-yellow"><span></span><strong>Giallo</strong></div>
        <div class="pass pass-magenta"><span></span><strong>Magenta</strong></div>
        <div class="pass pass-cyan"><span></span><strong>Ciano</strong></div>
        <div class="pass pass-protect"><span></span><strong>Protezione</strong></div>
      </div>
      <p id="status" role="status">Associa prima la Kodak nelle impostazioni Bluetooth del computer.</p>
      <details><summary>Log protocollo</summary><pre id="log"></pre></details>
    </div>
  </section>
  <section id="thermal-panel" class="thermal-panel tab-panel" hidden>
    <div class="thermal-preview"><div class="thermal-paper"><canvas id="thermal-preview" aria-label="Anteprima termica in bianco e nero"></canvas></div><p id="thermal-size">Carica un’immagine per vedere l’anteprima.</p></div>
    <div class="thermal-controls">
      <label class="upload">Carica immagine<input id="thermal-file" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      <label>Trasporto<select id="thermal-transport"><option value="webbluetooth">Bluetooth BLE · ESC/POS</option><option value="webusb">USB · WebUSB</option><option value="webserial">USB / seriale · Web Serial</option></select></label>
      <label id="thermal-ble-protocol-row">Protocollo Bluetooth<select id="thermal-ble-protocol"><option value="cat-printer">Mini tascabili · Fun Print / iPrint / MX / GB</option><option value="escpos">ESC/POS BLE generico</option></select></label>
      <div id="thermal-ble-settings" class="thermal-ble-settings">
        <label>Intensità termica BLE <output id="thermal-energy-value">3/5</output><input id="thermal-energy" type="range" min="1" max="5" value="3" /></label>
        <label class="switch thermal-lsb"><input id="thermal-lsb" type="checkbox" checked /><span></span><div><strong>Ordine bit LSB-first</strong><small>Standard GuKKK/MX</small></div></label>
      </div>
      <label>Larghezza carta<select id="thermal-width"><option value="384">58 mm · 384 px</option><option value="576">80 mm · 576 px</option></select></label>
      <label>Render BN<select id="thermal-dither"><option value="floyd-steinberg">Floyd–Steinberg</option><option value="atkinson">Atkinson</option><option value="threshold">Soglia semplice</option></select></label>
      <label class="switch"><input id="thermal-fit" type="checkbox" checked /><span></span><div><strong>Adatta immagine</strong><small>Disattiva per riempire la carta; tieni Shift e trascina per spostare</small></div></label>
      <label>Luminosità <output id="thermal-brightness-value">100%</output><input id="thermal-brightness" type="range" min="50" max="150" value="100" /></label>
      <label>Contrasto <output id="thermal-contrast-value">100%</output><input id="thermal-contrast" type="range" min="50" max="150" value="100" /></label>
      <label>Soglia nero <output id="thermal-threshold-value">175</output><input id="thermal-threshold" type="range" min="64" max="224" value="175" /></label>
      <label>Densità ESC/POS<select id="thermal-density"><option value="0">Normale</option><option value="1">Doppia larghezza</option><option value="2">Doppia altezza</option><option value="3">Doppia</option></select></label>
      <label class="switch"><input id="thermal-auto-feed" type="checkbox" /><span></span><div><strong>Avanza dopo la stampa</strong><small>Opzionale: nessun avanzamento automatico se disattivato</small></div></label>
      <div id="thermal-feed-settings"><label>Righe dopo stampa <output id="thermal-feed-value">3</output><input id="thermal-feed" type="number" min="0" max="8" step="1" value="3" /></label></div>
      <label class="switch"><input id="thermal-cut" type="checkbox" checked /><span></span><div><strong>Taglia carta</strong><small>Invia il comando taglio dopo l’immagine</small></div></label>
      <div class="connection"><span id="thermal-dot"></span><div><strong id="thermal-connection-label">Stampante non collegata</strong><small id="thermal-device-note">Web Bluetooth, WebUSB o Web Serial</small></div></div>
      <button id="thermal-connect" class="secondary" type="button">Collega stampante</button>
      <button id="thermal-print" class="primary" type="button" disabled>Stampa immagine</button>
      <button id="thermal-feed" class="secondary" type="button" disabled>Avanza carta</button>
      <p id="thermal-status" role="status">Seleziona un’immagine e collega la stampante termica.</p>
      <details><summary>Log stampa termica</summary><div class="thermal-log-actions"><button id="thermal-log-clear" class="compact" type="button">Pulisci log</button></div><pre id="thermal-log" aria-live="polite"></pre></details>
    </div>
  </section>
  <footer>Bluetooth Classic SPP · elaborazione locale · nessun upload</footer>`;

const fileInput = document.querySelector<HTMLInputElement>("#file")!;
const modelSelect = document.querySelector<HTMLSelectElement>("#model")!;
const fitInput = document.querySelector<HTMLInputElement>("#fit")!;
const awbInput = document.querySelector<HTMLInputElement>("#awb")!;
const saturationInput = document.querySelector<HTMLInputElement>("#saturation")!;
const brightnessInput = document.querySelector<HTMLInputElement>("#brightness")!;
const contrastInput = document.querySelector<HTMLInputElement>("#contrast")!;
const saturationValue = document.querySelector<HTMLOutputElement>("#saturation-value")!;
const brightnessValue = document.querySelector<HTMLOutputElement>("#brightness-value")!;
const contrastValue = document.querySelector<HTMLOutputElement>("#contrast-value")!;
const resetColorButton = document.querySelector<HTMLButtonElement>("#reset-color")!;
const cropControls = document.querySelector<HTMLDivElement>("#crop-controls")!;
const zoomInput = document.querySelector<HTMLInputElement>("#zoom")!;
const zoomValue = document.querySelector<HTMLOutputElement>("#zoom-value")!;
const resetCropButton = document.querySelector<HTMLButtonElement>("#reset-crop")!;
const canvas = document.querySelector<HTMLCanvasElement>("#preview")!;
const dropZone = document.querySelector<HTMLDivElement>("#drop-zone")!;
const empty = document.querySelector<HTMLDivElement>("#empty")!;
const connectButton = document.querySelector<HTMLButtonElement>("#connect")!;
const printButton = document.querySelector<HTMLButtonElement>("#print")!;
const printProgress = document.querySelector<HTMLDivElement>("#print-progress")!;
const passElements = [...printProgress.querySelectorAll<HTMLElement>(".pass")];
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const connectionLabel = document.querySelector<HTMLElement>("#connection-label")!;
const dot = document.querySelector<HTMLElement>("#dot")!;
const logElement = document.querySelector<HTMLPreElement>("#log")!;

let port: SerialPort | undefined;
let jpeg: Uint8Array | undefined;
let busy = false;
let selectedFile: File | undefined;
let bitmap: ImageBitmap | undefined;
let transform: CropTransform = { zoom: 1, offsetX: 0, offsetY: 0 };
let dragStart: { x: number; y: number; offsetX: number; offsetY: number } | undefined;
let encodeTimer: number | undefined;
const thermalCanvas = document.querySelector<HTMLCanvasElement>("#thermal-preview")!;
const thermalDropZone = document.querySelector<HTMLDivElement>(".thermal-preview")!;
const thermalPrinter = new ThermalPrinter();
const thermalTransport = document.querySelector<HTMLSelectElement>("#thermal-transport")!;
const thermalBleProtocol = document.querySelector<HTMLSelectElement>("#thermal-ble-protocol")!;
const thermalEnergy = document.querySelector<HTMLInputElement>("#thermal-energy")!;
const thermalEnergyValue = document.querySelector<HTMLOutputElement>("#thermal-energy-value")!;
const thermalLsb = document.querySelector<HTMLInputElement>("#thermal-lsb")!;
const thermalWidth = document.querySelector<HTMLSelectElement>("#thermal-width")!;
const thermalDither = document.querySelector<HTMLSelectElement>("#thermal-dither")!;
const thermalFit = document.querySelector<HTMLInputElement>("#thermal-fit")!;
const thermalBrightness = document.querySelector<HTMLInputElement>("#thermal-brightness")!;
const thermalBrightnessValue = document.querySelector<HTMLOutputElement>("#thermal-brightness-value")!;
const thermalContrast = document.querySelector<HTMLInputElement>("#thermal-contrast")!;
const thermalContrastValue = document.querySelector<HTMLOutputElement>("#thermal-contrast-value")!;
const thermalThreshold = document.querySelector<HTMLInputElement>("#thermal-threshold")!;
const thermalThresholdValue = document.querySelector<HTMLOutputElement>("#thermal-threshold-value")!;
const thermalDensity = document.querySelector<HTMLSelectElement>("#thermal-density")!;
const thermalCut = document.querySelector<HTMLInputElement>("#thermal-cut")!;
const thermalFeed = document.querySelector<HTMLInputElement>("#thermal-feed")!;
const thermalFeedValue = document.querySelector<HTMLOutputElement>("#thermal-feed-value")!;
const thermalAutoFeed = document.querySelector<HTMLInputElement>("#thermal-auto-feed")!;
const thermalFeedSettings = document.querySelector<HTMLDivElement>("#thermal-feed-settings")!;
const thermalConnect = document.querySelector<HTMLButtonElement>("#thermal-connect")!;
const thermalPrint = document.querySelector<HTMLButtonElement>("#thermal-print")!;
const thermalFeedButton = document.querySelector<HTMLButtonElement>("#thermal-feed")!;
const thermalStatus = document.querySelector<HTMLParagraphElement>("#thermal-status")!;
const thermalLog = document.querySelector<HTMLPreElement>("#thermal-log")!;
const thermalLogClear = document.querySelector<HTMLButtonElement>("#thermal-log-clear")!;
const thermalSize = document.querySelector<HTMLParagraphElement>("#thermal-size")!;
const CAT_MAX_SAFE_ROWS = 1280;
let thermalPan = { x: 0, y: 0 };
let thermalPanDrag: { pointerId: number; x: number; y: number; panX: number; panY: number } | undefined;

const savedThermalSettings = (() => {
  try { return JSON.parse(localStorage.getItem("kodak2_thermal_printer_cfg_v1") || "{}"); } catch { return {}; }
})();
if (savedThermalSettings.protocol === "escpos") thermalBleProtocol.value = "escpos";
if ([1,2,3,4,5].includes(savedThermalSettings.energy)) thermalEnergy.value = String(savedThermalSettings.energy);
if (typeof savedThermalSettings.lsbFirst === "boolean") thermalLsb.checked = savedThermalSettings.lsbFirst;
if (Number.isInteger(savedThermalSettings.feedLines)) thermalFeed.value = String(Math.max(0, Math.min(8, savedThermalSettings.feedLines)));
thermalAutoFeed.checked = savedThermalSettings.autoFeed === true;
thermalFeedSettings.hidden = !thermalAutoFeed.checked;
thermalEnergyValue.value = `${thermalEnergy.value}/5`;
thermalFeedValue.value = thermalFeed.value;
function saveThermalSettings() {
  localStorage.setItem("kodak2_thermal_printer_cfg_v1", JSON.stringify({ protocol: thermalBleProtocol.value, energy: Number(thermalEnergy.value), lsbFirst: thermalLsb.checked, feedLines: Number(thermalFeed.value), autoFeed: thermalAutoFeed.checked }));
}
thermalTransport.addEventListener("change", () => {
  const isBle = thermalTransport.value === "webbluetooth";
  document.querySelector<HTMLElement>("#thermal-ble-protocol-row")!.hidden = !isBle;
  document.querySelector<HTMLElement>("#thermal-ble-settings")!.hidden = !isBle;
  renderThermalPreview();
});
thermalTransport.dispatchEvent(new Event("change"));
thermalBleProtocol.addEventListener("change", () => { saveThermalSettings(); renderThermalPreview(); });
thermalEnergy.addEventListener("input", () => { thermalEnergyValue.value = `${thermalEnergy.value}/5`; saveThermalSettings(); });
thermalLsb.addEventListener("change", saveThermalSettings);
thermalAutoFeed.addEventListener("change", () => { thermalFeedSettings.hidden = !thermalAutoFeed.checked; saveThermalSettings(); });
thermalFeed.addEventListener("input", () => {
  const safeLines = Math.max(0, Math.min(8, Math.round(Number(thermalFeed.value) || 0)));
  thermalFeed.value = String(safeLines);
  thermalFeedValue.value = String(safeLines);
  saveThermalSettings();
});

document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => tab.addEventListener("click", () => {
  const thermal = tab.dataset.tab === "thermal";
  document.querySelectorAll<HTMLButtonElement>(".tab").forEach((item) => item.classList.toggle("active", item === tab));
  document.querySelector("#kodak-panel")!.toggleAttribute("hidden", thermal);
  document.querySelector("#thermal-panel")!.toggleAttribute("hidden", !thermal);
}));
function renderThermalPreview() {
  if (!bitmap) return;
  const width = Number(thermalWidth.value) as 384 | 576;
  const catTarget = thermalPrinter.catProtocol || (thermalTransport.value === "webbluetooth" && thermalBleProtocol.value === "cat-printer");
  const heightWasCapped = renderThermal(bitmap, thermalCanvas, width, thermalFit.checked, thermalDither.value as DitherMode, Number(thermalThreshold.value), {
    brightness: Number(thermalBrightness.value) / 100,
    contrast: Number(thermalContrast.value) / 100,
    panX: thermalPan.x,
    panY: thermalPan.y,
  }, catTarget ? 1280 : undefined);
  thermalSize.textContent = `${thermalCanvas.width} × ${thermalCanvas.height} px · BN · ${thermalDither.options[thermalDither.selectedIndex].text}${heightWasCapped ? " · ridimensionata a 1280 px mantenendo le proporzioni" : ""}`;
  thermalPrint.disabled = !thermalPrinter.connected || busy;
}
function thermalMessage(message: string, error = false) { thermalStatus.textContent = message; thermalStatus.classList.toggle("error", error); }
function thermalLogLine(message: string, level: "INFO" | "OK" | "WARN" | "ERR" = "INFO") {
  thermalLog.textContent += `${new Date().toLocaleTimeString()} [${level}] ${message}\n`;
  const lines = thermalLog.textContent.split("\n");
  if (lines.length > 251) thermalLog.textContent = `${lines.slice(-251).join("\n")}`;
  thermalLog.scrollTop = thermalLog.scrollHeight;
}
thermalLogClear.addEventListener("click", () => { thermalLog.textContent = ""; });
for (const input of [thermalWidth, thermalDither, thermalFit, thermalBrightness, thermalContrast, thermalThreshold]) input.addEventListener("input", () => {
  thermalThresholdValue.value = thermalThreshold.value;
  thermalBrightnessValue.value = `${thermalBrightness.value}%`;
  thermalContrastValue.value = `${thermalContrast.value}%`;
  try { renderThermalPreview(); } catch (error) { thermalMessage(error instanceof Error ? error.message : String(error), true); }
});
thermalFit.addEventListener("change", () => {
  if (thermalFit.checked) thermalPan = { x: 0, y: 0 };
  thermalCanvas.classList.toggle("pan-enabled", !thermalFit.checked);
  renderThermalPreview();
});
thermalCanvas.addEventListener("pointerdown", (event) => {
  if (thermalFit.checked || !event.shiftKey || !bitmap) return;
  event.preventDefault();
  thermalPanDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, panX: thermalPan.x, panY: thermalPan.y };
  thermalCanvas.setPointerCapture(event.pointerId);
  thermalCanvas.classList.add("panning");
});
thermalCanvas.addEventListener("pointermove", (event) => {
  if (!thermalPanDrag || thermalPanDrag.pointerId !== event.pointerId) return;
  const rect = thermalCanvas.getBoundingClientRect();
  thermalPan.x = thermalPanDrag.panX + (event.clientX - thermalPanDrag.x) * thermalCanvas.width / rect.width;
  thermalPan.y = thermalPanDrag.panY + (event.clientY - thermalPanDrag.y) * thermalCanvas.height / rect.height;
  renderThermalPreview();
});
const finishThermalPan = (event: PointerEvent) => {
  if (!thermalPanDrag || thermalPanDrag.pointerId !== event.pointerId) return;
  thermalPanDrag = undefined;
  thermalCanvas.classList.remove("panning");
};
thermalCanvas.addEventListener("pointerup", finishThermalPan);
thermalCanvas.addEventListener("pointercancel", finishThermalPan);
document.querySelector<HTMLInputElement>("#thermal-file")!.addEventListener("change", async (event) => {
  const file = (event.currentTarget as HTMLInputElement).files?.[0]; if (!file) return;
  selectedFile = file; fileInput.value = "";
  try { await refreshImage(true); renderThermalPreview(); } catch (error) { thermalMessage(error instanceof Error ? error.message : String(error), true); }
});
for (const eventName of ["dragenter", "dragover"]) thermalDropZone.addEventListener(eventName, (event) => {
  event.preventDefault();
  if (!busy) thermalDropZone.classList.add("dragging");
});
for (const eventName of ["dragleave", "drop"]) thermalDropZone.addEventListener(eventName, (event) => {
  event.preventDefault();
  thermalDropZone.classList.remove("dragging");
});
thermalDropZone.addEventListener("drop", (event) => {
  if (busy) return;
  const file = (event as DragEvent).dataTransfer?.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { thermalMessage("Il file trascinato non è un’immagine supportata.", true); return; }
  selectedFile = file;
  void refreshImage(true).catch((error) => thermalMessage(error instanceof Error ? error.message : String(error), true));
});
thermalConnect.addEventListener("click", async () => {
  thermalConnect.disabled = true;
  try {
    if (thermalPrinter.connected) { const previousName = thermalPrinter.name; await thermalPrinter.disconnect(); thermalConnect.textContent = "Collega stampante"; document.querySelector("#thermal-dot")!.classList.remove("online"); document.querySelector("#thermal-connection-label")!.textContent = "Stampante non collegata"; thermalDensity.disabled = thermalCut.disabled = thermalWidth.disabled = false; thermalFeedButton.disabled = true; thermalMessage("Stampante disconnessa."); thermalLogLine(`Disconnessa · ${previousName}`, "INFO"); }
    else { thermalMessage("Seleziona la stampante nel dialogo del browser…"); const transport = thermalTransport.value as ThermalTransport; const selectedProtocol = thermalBleProtocol.value; const name = await thermalPrinter.connect(transport, 9600, selectedProtocol as "cat-printer" | "escpos"); thermalConnect.textContent = "Disconnetti"; document.querySelector("#thermal-dot")!.classList.add("online"); document.querySelector("#thermal-connection-label")!.textContent = name; thermalDensity.disabled = thermalCut.disabled = thermalPrinter.catProtocol; thermalWidth.disabled = thermalPrinter.catProtocol; thermalFeedButton.disabled = false; thermalMessage(thermalPrinter.catProtocol ? `Collegata: ${name} · mini tascabile/iPrint · intensità ${thermalEnergy.value}/5` : `Collegata: ${name} · ESC/POS`); thermalLogLine(`Connessa · ${name} · trasporto ${transport} · protocollo ${thermalPrinter.catProtocol ? "Cat/iPrint" : "ESC/POS"} · flow control BLE ${thermalPrinter.flowControlSupported ? "AE02 disponibile" : "assente; pacing temporizzato"}`, "OK"); }
  } catch (error) { thermalMessage(error instanceof Error ? error.message : String(error), true); thermalLogLine(`Connessione fallita · ${thermalStatus.textContent}`, "ERR"); }
  finally { thermalConnect.disabled = false; renderThermalPreview(); }
});
thermalFeedButton.addEventListener("click", async () => {
  if (!thermalPrinter.connected) return;
  thermalFeedButton.disabled = true;
  try { thermalLogLine(`Richiesto avanzamento manuale · ${thermalPrinter.catProtocol ? "Cat/iPrint" : "ESC/POS"}`, "INFO"); await thermalPrinter.feedPaperOneLine(); thermalMessage("Comando di avanzamento inviato."); thermalLogLine("Avanzamento manuale inviato · una riga ESC/POS / feed Cat calibrato", "OK"); }
  catch (error) { thermalMessage(error instanceof Error ? error.message : String(error), true); thermalLogLine(`Avanzamento carta fallito · ${thermalStatus.textContent}`, "ERR"); }
  finally { thermalFeedButton.disabled = !thermalPrinter.connected; }
});
thermalPrint.addEventListener("click", async () => {
  if (!thermalPrinter.connected || !bitmap) return;
  if (thermalPrinter.catProtocol) renderThermal(bitmap, thermalCanvas, 384, thermalFit.checked, thermalDither.value as DitherMode, Number(thermalThreshold.value), { brightness: Number(thermalBrightness.value) / 100, contrast: Number(thermalContrast.value) / 100, panX: thermalPan.x, panY: thermalPan.y }, 1280);
  else renderThermalPreview();
  if (thermalPrinter.catProtocol && thermalCanvas.height > CAT_MAX_SAFE_ROWS) {
    const message = `Job Cat/iPrint non inviato: ${thermalCanvas.height} righe superano il limite operativo di ${CAT_MAX_SAFE_ROWS}, oltre il quale la stampante si blocca.`;
    thermalMessage(message, true);
    thermalLogLine(message, "ERR");
    return;
  }
  thermalPrint.disabled = true; thermalMessage("Invio bitmap raster alla stampante…");
  const startedAt = performance.now();
  try {
    renderThermalPreview();
    if (thermalPrinter.catProtocol && bitmap) renderThermal(bitmap, thermalCanvas, 384, thermalFit.checked, thermalDither.value as DitherMode, Number(thermalThreshold.value), { brightness: Number(thermalBrightness.value) / 100, contrast: Number(thermalContrast.value) / 100, panX: thermalPan.x, panY: thermalPan.y }, 1280);
    const feedLines = thermalAutoFeed.checked ? Number(thermalFeed.value) : 0;
    const bytes = thermalPrinter.catProtocol ? 28 + thermalCanvas.height * 56 + (feedLines > 0 ? 10 : 0) : encodeEscPosRaster(thermalCanvas, Number(thermalDensity.value), thermalCut.checked, feedLines).length;
    const mode = thermalPrinter.catProtocol ? `Cat/iPrint · energia ${thermalEnergy.value}/5 · LSB-first ${thermalLsb.checked ? "sì" : "no"}` : `ESC/POS · modalità raster ${thermalDensity.value}`;
    thermalLogLine(`Avvio stampa · ${thermalPrinter.name} · ${thermalTransport.options[thermalTransport.selectedIndex].text} · ${mode} · immagine ${thermalCanvas.width}×${thermalCanvas.height} · ${thermalDither.options[thermalDither.selectedIndex].text} · luminosità ${thermalBrightness.value}% · contrasto ${thermalContrast.value}% · soglia ${thermalThreshold.value} · feed finale ${feedLines} righe · stimati ${bytes} byte`, "INFO");
    await thermalPrinter.writeCanvas(thermalCanvas, Number(thermalDensity.value), thermalCut.checked, Number(thermalEnergy.value), thermalLsb.checked, feedLines, (progress: ThermalPrintProgress) => {
      if (progress.stage === "setup") thermalMessage(`Preparazione stampa · ${progress.totalRows} righe`);
      if (progress.stage === "rows") {
        thermalMessage(`Invio righe ${progress.rowsSent}/${progress.totalRows} · ${(progress.bytesSent / 1024).toFixed(1)} KiB`);
        if (progress.rowsSent > 0 && (progress.rowsSent % 128 === 0 || progress.rowsSent === progress.totalRows)) thermalLogLine(`Progresso · righe ${progress.rowsSent}/${progress.totalRows} · ${(progress.bytesSent / 1024).toFixed(1)} KiB inviati`, "INFO");
      }
      if (progress.stage === "feed") thermalLogLine(`Invio avanzamento finale · ${feedLines} righe`, "INFO");
      if (progress.stage === "paused") thermalLogLine(`Stampante in pausa buffer · fermo all’invio dopo la riga ${progress.rowsSent}/${progress.totalRows}`, "WARN");
      if (progress.stage === "resumed") thermalLogLine(`Buffer ripreso · continuo dalla riga ${progress.rowsSent + 1}/${progress.totalRows}`, "INFO");
    });
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    thermalLogLine(`Stampa completata · ${thermalCanvas.height} righe · ${bytes} byte · ${elapsed} s`, "OK");
    thermalMessage(`Dati inviati · ${thermalCanvas.height} righe · ${elapsed} s. Attendi il completamento meccanico.`);
  }
  catch (error) { thermalMessage(error instanceof Error ? error.message : String(error), true); thermalLogLine(`Stampa fallita · ${thermalStatus.textContent}`, "ERR"); }
  finally { thermalPrint.disabled = !thermalPrinter.connected; }
});

const log = (line: string) => {
  logElement.textContent += `${new Date().toLocaleTimeString()} ${line}\n`;
  logElement.scrollTop = logElement.scrollHeight;
};
function setStatus(message: string, error = false) { status.textContent = message; status.classList.toggle("error", error); }
function updatePrintButton() { printButton.disabled = busy || !port || !jpeg; connectButton.disabled = busy; }
function invalidatePreparedImage() { jpeg = undefined; updatePrintButton(); }

const passLabels = ["Giallo", "Magenta", "Ciano", "Protezione"] as const;

function resetPrintProgress() {
  printProgress.hidden = false;
  passElements.forEach((element) => element.classList.remove("active", "complete"));
}

function updatePrintProgress(pass: PrintPass) {
  passElements.forEach((element, index) => {
    element.classList.toggle("complete", index < pass);
    element.classList.toggle("active", index === pass);
  });
  setStatus(`Passata ${pass + 1} di 4 · ${passLabels[pass]}`);
}

function renderPreview(applyCorrection = true) {
  if (!bitmap) return;
  transform = renderImage(bitmap, profiles[modelSelect.value as ModelName], fitInput.checked, canvas, transform);
  if (applyCorrection) {
    if (awbInput.checked) applyAutoWhiteBalance(canvas);
    applyColorAdjustments(canvas, {
      saturation: Number(saturationInput.value) / 100,
      brightness: Number(brightnessInput.value) / 100,
      contrast: Number(contrastInput.value) / 100,
    });
  }
  zoomInput.value = String(transform.zoom);
  zoomValue.value = `${Math.round(transform.zoom * 100)}%`;
  cropControls.hidden = fitInput.checked;
  canvas.classList.toggle("editable", !fitInput.checked);
}
async function encodePreview() {
  if (!bitmap) return;
  renderPreview();
  jpeg = await encodeJpeg(canvas);
  setStatus(`Immagine pronta · ${(jpeg.length / 1024).toFixed(0)} KiB · JPEG sRGB${awbInput.checked ? " · AWB" : ""}`);
  updatePrintButton();
}
function scheduleEncode() {
  if (encodeTimer !== undefined) window.clearTimeout(encodeTimer);
  encodeTimer = window.setTimeout(() => void encodePreview().catch((error) => setStatus(String(error), true)), 120);
}
async function refreshImage(reload = false) {
  const file = selectedFile ?? fileInput.files?.[0];
  if (!file) return;
  const profile = profiles[modelSelect.value as ModelName];
  setStatus(`Preparazione ${profile.width} × ${profile.height}…`);
  if (reload || !bitmap) {
    const nextBitmap = await loadBitmap(file);
    bitmap?.close();
    bitmap = nextBitmap;
    transform = { zoom: 1, offsetX: 0, offsetY: 0 };
  }
  renderPreview();
  jpeg = await encodeJpeg(canvas);
  empty.hidden = true;
  canvas.hidden = false;
  renderThermalPreview();
  setStatus(`Immagine pronta · ${(jpeg.length / 1024).toFixed(0)} KiB · JPEG sRGB${awbInput.checked ? " · AWB" : ""}`);
  updatePrintButton();
}

fileInput.addEventListener("change", () => { selectedFile = fileInput.files?.[0]; void refreshImage(true).catch((error) => setStatus(String(error), true)); });
modelSelect.addEventListener("change", () => void refreshImage().catch((error) => setStatus(String(error), true)));
fitInput.addEventListener("change", () => { invalidatePreparedImage(); void encodePreview().catch((error) => setStatus(String(error), true)); });
awbInput.addEventListener("change", () => { invalidatePreparedImage(); void encodePreview().catch((error) => setStatus(String(error), true)); });
for (const [input, output] of [
  [saturationInput, saturationValue],
  [brightnessInput, brightnessValue],
  [contrastInput, contrastValue],
] as const) input.addEventListener("input", () => {
  output.value = `${input.value}%`;
  invalidatePreparedImage();
  renderPreview(false);
  scheduleEncode();
});
resetColorButton.addEventListener("click", () => {
  saturationInput.value = brightnessInput.value = contrastInput.value = "100";
  saturationValue.value = brightnessValue.value = contrastValue.value = "100%";
  invalidatePreparedImage();
  void encodePreview().catch((error) => setStatus(String(error), true));
});
zoomInput.addEventListener("input", () => { invalidatePreparedImage(); transform.zoom = Number(zoomInput.value); renderPreview(false); scheduleEncode(); });
resetCropButton.addEventListener("click", () => { transform = { zoom: 1, offsetX: 0, offsetY: 0 }; void encodePreview().catch((error) => setStatus(String(error), true)); });

canvas.addEventListener("wheel", (event) => {
  if (fitInput.checked || busy || !bitmap) return;
  event.preventDefault();
  invalidatePreparedImage();

  const rect = canvas.getBoundingClientRect();
  const pointerX = (event.clientX - rect.left) * canvas.width / rect.width;
  const pointerY = (event.clientY - rect.top) * canvas.height / rect.height;
  const oldZoom = transform.zoom;
  const deltaPixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? rect.height : 1);
  const newZoom = Math.max(0.25, Math.min(3, oldZoom * Math.exp(-deltaPixels * 0.0015)));
  const ratio = newZoom / oldZoom;
  const centerX = canvas.width / 2 + transform.offsetX;
  const centerY = canvas.height / 2 + transform.offsetY;

  transform.zoom = newZoom;
  transform.offsetX = ratio * centerX + (1 - ratio) * pointerX - canvas.width / 2;
  transform.offsetY = ratio * centerY + (1 - ratio) * pointerY - canvas.height / 2;
  renderPreview(false);
  scheduleEncode();
}, { passive: false });

canvas.addEventListener("pointerdown", (event) => {
  if (fitInput.checked || busy || !bitmap) return;
  invalidatePreparedImage();
  canvas.setPointerCapture(event.pointerId);
  dragStart = { x: event.clientX, y: event.clientY, offsetX: transform.offsetX, offsetY: transform.offsetY };
  canvas.classList.add("moving");
});
canvas.addEventListener("pointermove", (event) => {
  if (!dragStart || fitInput.checked) return;
  const rect = canvas.getBoundingClientRect();
  transform.offsetX = dragStart.offsetX + (event.clientX - dragStart.x) * canvas.width / rect.width;
  transform.offsetY = dragStart.offsetY + (event.clientY - dragStart.y) * canvas.height / rect.height;
  renderPreview(false);
});
const finishDrag = () => {
  if (!dragStart) return;
  dragStart = undefined;
  canvas.classList.remove("moving");
  void encodePreview().catch((error) => setStatus(String(error), true));
};
canvas.addEventListener("pointerup", finishDrag);
canvas.addEventListener("pointercancel", finishDrag);

for (const eventName of ["dragenter", "dragover"]) dropZone.addEventListener(eventName, (event) => { event.preventDefault(); if (!busy) dropZone.classList.add("dragging"); });
for (const eventName of ["dragleave", "drop"]) dropZone.addEventListener(eventName, (event) => { event.preventDefault(); dropZone.classList.remove("dragging"); });
dropZone.addEventListener("drop", (event) => {
  if (busy) return;
  const file = event.dataTransfer?.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { setStatus("Il file trascinato non è un’immagine supportata.", true); return; }
  selectedFile = file;
  void refreshImage(true).catch((error) => setStatus(error instanceof Error ? error.message : String(error), true));
});

connectButton.addEventListener("click", async () => {
  if (!("serial" in navigator)) { setStatus("Web Serial non disponibile: usa Chrome/Chromium desktop 117 o successivo.", true); return; }
  try {
    if (port) {
      await port.close(); port = undefined; connectionLabel.textContent = "Stampante non collegata"; connectButton.textContent = "Collega stampante"; dot.classList.remove("online"); updatePrintButton(); return;
    }
    setStatus("Seleziona il servizio Serial Port della Kodak…");
    port = await navigator.serial.requestPort({ filters: [{ bluetoothServiceClassId: "00001101-0000-1000-8000-00805f9b34fb" }] });
    const info = port.getInfo();
    await port.open({ baudRate: 115200, bufferSize: 1 << 20 });
    log(`Porta aperta · servizio ${info.bluetoothServiceClassId ?? "seriale"}`);
    connectionLabel.textContent = "Kodak collegata"; connectButton.textContent = "Disconnetti"; dot.classList.add("online"); setStatus("Collegamento RFCOMM pronto."); updatePrintButton();
  } catch (error) { port = undefined; setStatus(error instanceof Error ? error.message : String(error), true); updatePrintButton(); }
});

printButton.addEventListener("click", async () => {
  if (!port || !jpeg) return;
  busy = true;
  updatePrintButton();
  logElement.textContent = "";
  resetPrintProgress();
  setStatus("Trasferimento della fotografia alla stampante…");
  try {
    await print(port, jpeg, log, updatePrintProgress);
    passElements.forEach((element) => {
      element.classList.remove("active");
      element.classList.add("complete");
    });
    setStatus("Stampa completata. Attendi l’espulsione definitiva.");
  }
  catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
    try { await port.close(); } catch { /* La porta può essere già chiusa. */ }
    port = undefined; connectionLabel.textContent = "Stampante non collegata"; connectButton.textContent = "Collega stampante"; dot.classList.remove("online");
  } finally { busy = false; updatePrintButton(); }
});

canvas.hidden = true;
if (!("serial" in navigator)) setStatus("Serve Chrome/Chromium desktop 117+ con Web Serial.", true);
async function loadDefaultImage() {
  setStatus("Caricamento immagine di test…");
  const response = await fetch(`${import.meta.env.BASE_URL}test.jpg`);
  if (!response.ok) throw new Error(`Impossibile caricare l'immagine predefinita (${response.status}).`);
  selectedFile = new File([await response.blob()], "test.jpg", { type: "image/jpeg" });
  await refreshImage(true);
}
void loadDefaultImage().catch((error) => setStatus(error instanceof Error ? error.message : String(error), true));
