declare module "pdf-parse" {
  function pdfParse(buffer: Buffer): Promise<{ text: string; numpages?: number; [k: string]: unknown }>;
  export = pdfParse;
}
