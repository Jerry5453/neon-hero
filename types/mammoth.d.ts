// Minimal ambient types for the browser build of Mammoth (used to extract raw
// text from .docx uploads client-side). The runtime import is `import {
// extractRawText } from "mammoth"` which Next.js resolves via mammoth's
// browser field.

declare module "mammoth" {
  export interface ExtractRawResult {
    value: string;
    messages?: Array<{ type: string; message: string }>;
  }
  export function extractRawText(
    opts: { arrayBuffer: ArrayBuffer } | { path: string },
  ): Promise<ExtractRawResult>;
}
