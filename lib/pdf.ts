import { packets } from "./fixtures";
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const PDF_DIR = path.join(process.cwd(), "fixtures", "pdfs");

export function pdfPath(file: string): string {
  return path.join(PDF_DIR, file);
}

export async function ensurePdfs(): Promise<string[]> {
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const written: string[] = [];
  for (const packet of Object.values(packets)) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const regular = await doc.embedFont(StandardFonts.TimesRoman);
    const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
    const ink = rgb(0.12, 0.08, 0.05);
    const walnut = rgb(0.36, 0.22, 0.12);
    let y = 740;
    page.drawText("REDWOOD REMODELING", {
      x: 56,
      y,
      size: 18,
      font: bold,
      color: walnut,
    });
    y -= 22;
    page.drawText(packet.pdfTitle, { x: 56, y, size: 12, font: regular, color: ink });
    y -= 28;
    for (const line of packet.pdfLines) {
      page.drawText(line, { x: 56, y, size: 11, font: regular, color: ink });
      y -= 18;
    }
    const bytes = await doc.save();
    fs.writeFileSync(pdfPath(packet.pdfFile), bytes);
    written.push(packet.pdfFile);
  }
  return written;
}

export async function extractPdfText(file: string): Promise<string> {
  const bytes = fs.readFileSync(pdfPath(file));
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const result = await extractText(pdf, { mergePages: true });
  const text = result.text;
  const merged = Array.isArray(text) ? text.join("\n") : text;
  return merged.replace(/\r/g, "").trim();
}
