export type DitherMode = "floyd-steinberg" | "atkinson" | "threshold";
export type ThermalTransport = "webusb" | "webserial" | "webbluetooth";
export type BlePrinterProtocol = "cat-printer" | "escpos";
export interface ThermalPrintProgress { stage: "setup" | "rows" | "feed" | "paused" | "resumed" | "complete"; rowsSent: number; totalRows: number; bytesSent: number; totalBytes: number }
export type ThermalProgressHandler = (progress: ThermalPrintProgress) => void;

interface UsbEndpoint { endpointNumber: number; direction: string; type: string }
interface UsbInterface { interfaceNumber: number; alternate: { interfaceClass: number; endpoints: UsbEndpoint[] }; alternates: Array<{ interfaceClass: number; endpoints: UsbEndpoint[] }> }
interface UsbDevice {
  opened: boolean; configuration: { configurationValue: number; interfaces: UsbInterface[] } | null;
  configurations: Array<{ configurationValue: number }>;
  vendorId: number; productId: number; productName?: string; manufacturerName?: string;
  open(): Promise<void>; close(): Promise<void>; selectConfiguration(value: number): Promise<void>;
  claimInterface(value: number): Promise<void>; transferOut(endpoint: number, data: BufferSource): Promise<{ status: string }>;
}
interface SerialPortLike { writable: WritableStream<Uint8Array> | null; open(options: { baudRate: number }): Promise<void>; close(): Promise<void>; getInfo(): { usbVendorId?: number; usbProductId?: number } }
interface BleChar extends EventTarget {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  value?: DataView | null;
  writeValue(data: BufferSource): Promise<void>;
  writeValueWithoutResponse?(data: BufferSource): Promise<void>;
  startNotifications?(): Promise<BleChar>;
}
interface BleService { getCharacteristics(): Promise<BleChar[]>; getCharacteristic(id: string): Promise<BleChar> }
interface BleServer { connect(): Promise<BleServer>; getPrimaryService(id: string): Promise<BleService>; disconnect(): void }
interface BleDevice extends EventTarget { name?: string; gatt?: BleServer }
interface PrinterNavigator {
  usb?: { requestDevice(options: { filters: Array<Record<string, never>> }): Promise<UsbDevice> };
  serial?: { requestPort(): Promise<SerialPortLike> };
  bluetooth?: { requestDevice(options: { acceptAllDevices: boolean; optionalServices: string[] }): Promise<BleDevice> };
}

export interface ThermalRenderOptions { brightness?: number; contrast?: number; panX?: number; panY?: number }

export function renderThermal(bitmap: ImageBitmap, canvas: HTMLCanvasElement, width: 384 | 576, fit: boolean, algorithm: DitherMode, threshold: number, options: ThermalRenderOptions = {}, maxHeight?: number): boolean {
  // Keep the entire source height. The paper width determines the scale; long
  // receipts grow vertically and the document, rather than a nested preview,
  // provides scrolling.
  const widthScale = width / bitmap.width;
  const desiredScale = fit ? widthScale : Math.max(widthScale, 1);
  const scale = maxHeight ? Math.min(desiredScale, maxHeight / bitmap.height) : desiredScale;
  const heightWasCapped = scale < desiredScale;
  const height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D non disponibile");
  context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
  const drawWidth = bitmap.width * scale, drawHeight = bitmap.height * scale;
  context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
  const maxPanX = Math.max(Math.abs(drawWidth - width) / 2, fit ? 0 : width / 2);
  const maxPanY = Math.max(Math.abs(drawHeight - height) / 2, fit ? 0 : height / 2);
  const panX = Math.max(-maxPanX, Math.min(maxPanX, options.panX ?? 0));
  const panY = Math.max(-maxPanY, Math.min(maxPanY, options.panY ?? 0));
  context.drawImage(bitmap, (width - drawWidth) / 2 + panX, (height - drawHeight) / 2 + panY, drawWidth, drawHeight);
  const image = context.getImageData(0, 0, width, height); const { data } = image;
  const gray = new Float32Array(width * height);
  const brightness = options.brightness ?? 1, contrast = options.contrast ?? 1;
  for (let i = 0; i < gray.length; i++) {
    const luminance = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    gray[i] = Math.max(0, Math.min(255, (luminance * brightness - 127.5) * contrast + 127.5));
  }
  const distribute = (x: number, y: number, error: number, weight: number) => { if (x >= 0 && x < width && y < height) gray[y * width + x] += error * weight; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = y * width + x, old = gray[index], next = old < threshold ? 0 : 255, error = old - next;
    gray[index] = next;
    if (algorithm === "floyd-steinberg") { distribute(x + 1, y, error, 7 / 16); distribute(x - 1, y + 1, error, 3 / 16); distribute(x, y + 1, error, 5 / 16); distribute(x + 1, y + 1, error, 1 / 16); }
    else if (algorithm === "atkinson") { for (const [dx, dy] of [[1,0],[2,0],[-1,1],[0,1],[1,1],[0,2]]) distribute(x + dx, y + dy, error, 1 / 8); }
  }
  for (let i = 0; i < gray.length; i++) { const value = gray[i]; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value; data[i * 4 + 3] = 255; }
  context.putImageData(image, 0, 0);
  return heightWasCapped;
}

export function encodeEscPosRaster(canvas: HTMLCanvasElement, density: number, cut: boolean, feedLines = 3): Uint8Array {
  const context = canvas.getContext("2d"); if (!context) throw new Error("Canvas 2D non disponibile");
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const rowBytes = Math.ceil(canvas.width / 8), out: number[] = [0x1b,0x40,0x1d,0x76,0x30,density, rowBytes & 255,rowBytes >> 8,canvas.height & 255,canvas.height >> 8];
  for (let y = 0; y < canvas.height; y++) for (let bx = 0; bx < rowBytes; bx++) {
    let byte = 0; for (let bit = 0; bit < 8; bit++) { const x = bx * 8 + bit; if (x < canvas.width && data[(y * canvas.width + x) * 4] < 128) byte |= 0x80 >> bit; } out.push(byte);
  }
  const safeFeedLines = Math.max(0, Math.min(255, Math.round(feedLines)));
  if (safeFeedLines > 0) out.push(0x1b,0x64,safeFeedLines); // ESC d n: feed n lines
  if (cut) out.push(0x1d,0x56,0x01); return new Uint8Array(out);
}

export class ThermalPrinter {
  private usb?: { device: UsbDevice; endpoint: number };
  private serial?: SerialPortLike;
  private ble?: { device: BleDevice; server: BleServer; characteristic: BleChar; notifyChar?: BleChar; notifyHandler?: EventListener; flowPaused: boolean; resumeWaiters: Array<() => void> };
  name = "";
  connected = false;
  catProtocol = false;
  flowControlSupported = false;
  async connect(transport: ThermalTransport, baudRate: number, preferredProtocol: BlePrinterProtocol): Promise<string> {
    await this.disconnect(); const nav = navigator as PrinterNavigator;
      if (transport === "webusb") {
      if (!nav.usb) throw new Error("WebUSB richiede Chrome, Edge o Brave");
      const device = await nav.usb.requestDevice({ filters: [] });
      if (!device.opened) await device.open(); if (!device.configuration) await device.selectConfiguration(device.configurations[0]?.configurationValue ?? 1);
      const iface = device.configuration?.interfaces.find((item) => item.alternate.endpoints.some((ep) => ep.direction === "out"));
      const endpoint = iface?.alternate.endpoints.find((ep) => ep.direction === "out" && ep.type === "bulk") ?? iface?.alternate.endpoints.find((ep) => ep.direction === "out");
      if (!iface || !endpoint) throw new Error("Endpoint USB OUT non trovato"); await device.claimInterface(iface.interfaceNumber); this.usb = { device, endpoint: endpoint.endpointNumber };
      this.name = [device.manufacturerName,device.productName].filter(Boolean).join(" ") || `USB ${device.vendorId.toString(16)}:${device.productId.toString(16)}`;
    } else if (transport === "webserial") {
      if (!nav.serial) throw new Error("Web Serial non disponibile in questo browser"); const port = await nav.serial.requestPort(); await port.open({ baudRate }); this.serial = port; const info = port.getInfo(); this.name = info.usbVendorId === undefined ? "Stampante seriale" : `Seriale USB ${info.usbVendorId.toString(16)}:${(info.usbProductId ?? 0).toString(16)}`;
    } else {
      if (!nav.bluetooth) throw new Error("Web Bluetooth richiede Chrome/Edge/Brave su HTTPS o localhost");
      const catService = "0000ae30-0000-1000-8000-00805f9b34fb";
      const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [catService,"000018f0-0000-1000-8000-00805f9b34fb","e7810a71-73ae-499d-8c15-faa9aef0c3f2","49535343-fe7d-4ae5-8fa9-9fafd205e455","0000ffe0-0000-1000-8000-00805f9b34fb","0000ff00-0000-1000-8000-00805f9b34fb"] });
      if (!device.gatt) throw new Error("Dispositivo senza GATT"); const server = await device.gatt.connect(); let characteristic: BleChar | undefined;
      let activeService: BleService | undefined;
      const genericServices = ["000018f0-0000-1000-8000-00805f9b34fb","e7810a71-73ae-499d-8c15-faa9aef0c3f2","49535343-fe7d-4ae5-8fa9-9fafd205e455","0000ffe0-0000-1000-8000-00805f9b34fb","0000ff00-0000-1000-8000-00805f9b34fb"];
      const serviceOrder = preferredProtocol === "cat-printer" ? [catService, ...genericServices] : [...genericServices, catService];
      for (const id of serviceOrder) { try { const svc = await server.getPrimaryService(id); characteristic = id === catService ? await svc.getCharacteristic("0000ae01-0000-1000-8000-00805f9b34fb") : (await svc.getCharacteristics()).find((c) => c.properties.write || c.properties.writeWithoutResponse); if (characteristic) { activeService = svc; this.catProtocol = id === catService || preferredProtocol === "cat-printer"; break; } } catch { /* Prova il servizio successivo. */ } }
      if (!characteristic) { server.disconnect(); throw new Error("Nessun servizio BLE scrivibile ESC/POS trovato"); }
      this.ble = { device, server, characteristic, flowPaused: false, resumeWaiters: [] };
      if (this.catProtocol && activeService) {
        try {
          const notifyChar = await activeService.getCharacteristic("0000ae02-0000-1000-8000-00805f9b34fb");
          if (!notifyChar.startNotifications) throw new Error("BLE notifications non supportate dal browser");
          await notifyChar.startNotifications();
          const notifyHandler: EventListener = () => {
            const state = notifyChar.value ? parseCatFlowState(notifyChar.value) : null;
            const connection = this.ble;
            if (state === null || !connection) return;
            connection.flowPaused = state;
            if (!state) connection.resumeWaiters.splice(0).forEach((resume) => resume());
          };
          notifyChar.addEventListener("characteristicvaluechanged", notifyHandler);
          this.ble.notifyChar = notifyChar;
          this.ble.notifyHandler = notifyHandler;
          this.flowControlSupported = true;
        } catch { /* Alcune varianti non espongono notifiche di flow control. */ }
      }
      this.name = device.name || "Stampante BLE";
    }
    this.connected = true; return this.name;
  }
  async disconnect(): Promise<void> { try { if (this.usb?.device.opened) await this.usb.device.close(); if (this.serial) await this.serial.close(); if (this.ble?.notifyChar && this.ble.notifyHandler) this.ble.notifyChar.removeEventListener("characteristicvaluechanged", this.ble.notifyHandler); this.ble?.resumeWaiters.splice(0).forEach((resume) => resume()); this.ble?.server.disconnect(); } finally { this.usb = undefined; this.serial = undefined; this.ble = undefined; this.connected = false; this.catProtocol = false; this.flowControlSupported = false; this.name = ""; } }
  async writeCanvas(canvas: HTMLCanvasElement, density: number, cut: boolean, energy: number, lsbFirst: boolean, feedLines: number, onProgress?: ThermalProgressHandler): Promise<void> {
    if (!this.catProtocol || !this.ble) {
      const bytes = encodeEscPosRaster(canvas, density, cut, feedLines);
      onProgress?.({ stage: "setup", rowsSent: 0, totalRows: canvas.height, bytesSent: 0, totalBytes: bytes.length });
      await this.write(bytes);
      onProgress?.({ stage: "complete", rowsSent: canvas.height, totalRows: canvas.height, bytesSent: bytes.length, totalBytes: bytes.length });
      return;
    }
    const context = canvas.getContext("2d"); if (!context) throw new Error("Canvas 2D non disponibile");
    const width = 384, height = canvas.height, data = context.getImageData(0, 0, width, height).data;
    const energyValue = [0x4000,0x6800,0x9000,0xc000,0xffff][Math.max(1, Math.min(5, Math.round(energy))) - 1];
    const char = this.ble.characteristic;
    const sendPacket = async (packet: Uint8Array, acknowledged: boolean) => {
      const buffer = packet.buffer as ArrayBuffer;
      if (acknowledged && char.properties.write) await char.writeValue(buffer);
      else if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) await char.writeValueWithoutResponse(buffer);
      else await char.writeValue(buffer);
    };
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const longJob = height >= 400;
    const acknowledgedWrites = longJob && char.properties.write;
    const rowDelayMs = height >= 1200 ? 30 : height >= 400 ? 20 : 12;
    const safeFeedLines = Math.max(0, Math.min(8, Math.round(feedLines)));
    const totalBytes = 28 + height * 56 + (safeFeedLines > 0 ? 10 : 0);
    let bytesSent = 0;
    onProgress?.({ stage: "setup", rowsSent: 0, totalRows: height, bytesSent, totalBytes });

    // Send setup separately, then preserve one complete Cat frame per BLE
    // write. Splitting a row frame across writes can overrun small printer RX
    // buffers on long image jobs.
    const setupPackets = [catPacket(0xa4, [0x33]), catPacket(0xaf, [energyValue & 255, energyValue >> 8]), catPacket(0xbe, [0x00])];
    for (const packet of setupPackets) { await sendPacket(packet, Boolean(acknowledgedWrites)); bytesSent += packet.length; await wait(12); }
    onProgress?.({ stage: "rows", rowsSent: 0, totalRows: height, bytesSent, totalBytes });
    // Keep the Parking Cat Printer threshold and selected bit order.
    for (let y = 0; y < height; y++) {
      await this.waitForFlowResume(onProgress, y, height, bytesSent, totalBytes);
      const row = new Uint8Array(width / 8);
      for (let x = 0; x < width; x++) if (data[(y * width + x) * 4] < 175) row[x >> 3] |= lsbFirst ? 1 << (x & 7) : 1 << (7 - (x & 7));
      const packet = catPacket(0xa2, row);
      await sendPacket(packet, Boolean(acknowledgedWrites));
      bytesSent += packet.length;
      await wait(rowDelayMs);
      if ((y + 1) % 128 === 0 || y + 1 === height) onProgress?.({ stage: "rows", rowsSent: y + 1, totalRows: height, bytesSent, totalBytes });
      if ((y + 1) % 64 === 0) await wait(50);
    }
    if (safeFeedLines > 0) {
      const feedSteps = Math.max(40, Math.min(240, 35 + safeFeedLines * 24));
      await wait(250);
      onProgress?.({ stage: "feed", rowsSent: height, totalRows: height, bytesSent, totalBytes });
      const packet = catPacket(0xa1, [feedSteps,0]);
      await sendPacket(packet, Boolean(acknowledgedWrites));
      bytesSent += packet.length;
    }
    onProgress?.({ stage: "complete", rowsSent: height, totalRows: height, bytesSent, totalBytes });
  }
  async feedPaperOneLine(): Promise<void> {
    if (this.catProtocol && this.ble) {
      await this.waitForFlowResume(undefined, 0, 0, 0, 0);
      // Match Parking's manual feed calibration with its default 3 lines.
      const packet = catPacket(0xa1, [112, 0]); // max(40, 40 + 3 × 24)
      const char = this.ble.characteristic;
      for (let offset = 0; offset < packet.length; offset += 120) {
        const chunk = packet.slice(offset, offset + 120);
        if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) await char.writeValueWithoutResponse(chunk.buffer as ArrayBuffer);
        else await char.writeValue(chunk.buffer as ArrayBuffer);
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
      return;
    }
    await this.write(new Uint8Array([0x1b, 0x64, 1])); // ESC d 1
  }
  private async waitForFlowResume(onProgress: ThermalProgressHandler | undefined, rowsSent: number, totalRows: number, bytesSent: number, totalBytes: number): Promise<void> {
    const connection = this.ble;
    if (!connection?.flowPaused) return;
    onProgress?.({ stage: "paused", rowsSent, totalRows, bytesSent, totalBytes });
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("La stampante non ha ripreso l’invio BLE dopo la pausa del buffer.")), 30_000);
      connection.resumeWaiters.push(() => { window.clearTimeout(timeout); resolve(); });
    });
    onProgress?.({ stage: "resumed", rowsSent, totalRows, bytesSent, totalBytes });
  }
  async write(bytes: Uint8Array): Promise<void> {
    if (this.usb) { for (let i = 0; i < bytes.length; i += 512) { const chunk = bytes.slice(i, i + 512); await this.usb.device.transferOut(this.usb.endpoint, chunk.buffer as ArrayBuffer); } return; }
    if (this.serial?.writable) { const writer = this.serial.writable.getWriter(); try { await writer.write(bytes); } finally { writer.releaseLock(); } return; }
    if (this.ble) { const char = this.ble.characteristic; for (let i = 0; i < bytes.length; i += 120) { const chunk = bytes.slice(i, i + 120); if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) await char.writeValueWithoutResponse(chunk.buffer as ArrayBuffer); else await char.writeValue(chunk.buffer as ArrayBuffer); await new Promise((resolve) => setTimeout(resolve, 12)); } return; }
    throw new Error("Collega prima una stampante");
  }
}

function catPacket(command: number, payload: number[] | Uint8Array): Uint8Array {
  const data = payload instanceof Uint8Array ? payload : new Uint8Array(payload); let crc = 0;
  for (const value of data) { crc ^= value; for (let bit = 0; bit < 8; bit++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 255 : (crc << 1) & 255; }
  const packet = new Uint8Array(data.length + 8); packet.set([0x51,0x78,command,0,data.length & 255,data.length >> 8]); packet.set(data,6); packet[6 + data.length] = crc; packet[7 + data.length] = 0xff; return packet;
}

function parseCatFlowState(value: DataView): boolean | null {
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (bytes.length === 1) return bytes[0] === 0x10 ? true : bytes[0] === 0x00 ? false : null;
  for (let i = 0; i + 6 < bytes.length; i++) {
    if (bytes[i] !== 0x51 || bytes[i + 1] !== 0x78 || bytes[i + 2] !== 0xae) continue;
    const payloadLength = bytes[i + 4] | (bytes[i + 5] << 8);
    if (payloadLength < 1 || i + 6 + payloadLength > bytes.length) continue;
    const flow = bytes[i + 6];
    if (flow === 0x10) return true;
    if (flow === 0x00) return false;
  }
  return null;
}
