// Prepara en Node lo que el navegador ofrece de serie: DOMParser y JSZip global.
import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';
import fs from 'node:fs';

globalThis.DOMParser = DOMParser;
globalThis.JSZip = JSZip;

// El Excel real NUNCA está en el repositorio: se indica con FIXTURE_XLSX.
export const FIXTURE = process.env.FIXTURE_XLSX && fs.existsSync(process.env.FIXTURE_XLSX)
  ? process.env.FIXTURE_XLSX : null;

export function readFixture() {
  const buf = fs.readFileSync(FIXTURE);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}
