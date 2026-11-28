import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import mammoth from 'mammoth';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { FILE_LIMITS, SUPPORTED_CONVERSIONS } from './constants.js';

const require = createRequire(import.meta.url);
const PDFDocument = require('pdfkit');

async function getElectronDialog() {
  const electronMod = await import('electron');
  return electronMod.dialog;
}

let pdfjsLibPromise = null;

async function getPdfJs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = (async () => {
      const pdfjsPath = require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
      const workerPath = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
      const lib = await import(pathToFileURL(pdfjsPath).href);
      if (lib?.GlobalWorkerOptions) {
        lib.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
      }
      return lib;
    })();
  }
  return pdfjsLibPromise;
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeNewlines(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function hasZipSignature(buffer) {
  if (!buffer || buffer.length < 4) return false;
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06))
  );
}

function hasPdfSignature(buffer) {
  if (!buffer || buffer.length < 5) return false;
  const head = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1');
  return head.includes('%PDF-');
}

function hasNullBytes(buffer) {
  if (!buffer || buffer.length === 0) return false;
  const sampleLen = Math.min(buffer.length, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (buffer[i] === 0x00) return true;
  }
  return false;
}

function sanitizePdfText(text) {
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

export function chunkText(text, options = {}) {
  const chunkSize = options.chunkSize || FILE_LIMITS.CHUNK_SIZE_CHARS;
  const overlap = options.overlap || FILE_LIMITS.CHUNK_OVERLAP_CHARS;
  const maxChunks = options.maxChunks || FILE_LIMITS.MAX_CHUNKS;

  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return { chunks: [], truncated: false };
  if (clean.length <= chunkSize) {
    return { chunks: [clean], truncated: false };
  }

  const chunks = [];
  let start = 0;

  while (start < clean.length && chunks.length < maxChunks) {
    let end = Math.min(start + chunkSize, clean.length);

    if (end < clean.length) {
      const windowStart = Math.max(start + Math.floor(chunkSize * 0.6), start);
      const slice = clean.slice(windowStart, end);

      let breakOffset = slice.lastIndexOf('\n\n');
      if (breakOffset === -1) breakOffset = slice.lastIndexOf('\n');
      if (breakOffset === -1) breakOffset = slice.lastIndexOf('. ');
      if (breakOffset === -1) breakOffset = slice.lastIndexOf(' ');

      if (breakOffset > 0) {
        end = windowStart + breakOffset + 1;
      }
    }

    const piece = clean.slice(start, end).trim();
    if (piece) {
      chunks.push(piece);
    }

    if (end >= clean.length) break;
    const nextStart = Math.max(end - overlap, start + 1);
    start = nextStart;
  }

  return {
    chunks,
    truncated: start < clean.length && chunks.length >= maxChunks && clean.length > chunkSize * maxChunks,
  };
}

export function createDocumentService() {
  const selectedFiles = new Map();
  const generatedFiles = new Map();

  function formatPublicFile(record) {
    return {
      id: record.id,
      name: record.name,
      ext: record.ext,
      type: record.type,
      size: record.size,
      supportedConversions: [...(SUPPORTED_CONVERSIONS[record.type] || [])],
    };
  }

  async function validateAndRegisterPath(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'No file path was provided.' };
    }

    const resolvedPath = path.resolve(filePath);
    const ext = path.extname(resolvedPath).toLowerCase();

    if (!FILE_LIMITS.ALLOWED_EXTENSIONS.includes(ext)) {
      return {
        ok: false,
        error: `Unsupported file type "${ext || 'unknown'}". Only PDF, TXT, and DOCX files are allowed.`,
      };
    }

    let stat;
    try {
      stat = await fs.promises.stat(resolvedPath);
    } catch (error) {
      return {
        ok: false,
        error: `Could not access the selected file: ${error.message}`,
      };
    }

    if (!stat.isFile()) {
      return { ok: false, error: 'Selected item is not a regular file.' };
    }

    if (stat.size === 0) {
      return { ok: false, error: 'The selected file is empty (0 bytes).' };
    }

    if (stat.size > FILE_LIMITS.MAX_FILE_SIZE_BYTES) {
      const limitMb = Math.round(FILE_LIMITS.MAX_FILE_SIZE_BYTES / (1024 * 1024));
      return {
        ok: false,
        error: `File is too large (${(stat.size / (1024 * 1024)).toFixed(1)} MB). Maximum supported size is ${limitMb} MB.`,
      };
    }

    let buffer;
    try {
      buffer = await fs.promises.readFile(resolvedPath);
    } catch (error) {
      return { ok: false, error: `Failed to read file: ${error.message}` };
    }

    const type = ext.slice(1);
    if (type === 'pdf' && !hasPdfSignature(buffer)) {
      return {
        ok: false,
        error: 'The selected file does not appear to be a valid PDF document.',
      };
    }
    if (type === 'docx' && !hasZipSignature(buffer)) {
      return {
        ok: false,
        error: 'The selected file does not appear to be a valid DOCX archive.',
      };
    }
    if (type === 'txt' && hasNullBytes(buffer)) {
      return {
        ok: false,
        error: 'The selected .txt file appears to contain binary data.',
      };
    }

    const record = {
      id: createId('file'),
      path: resolvedPath,
      name: path.basename(resolvedPath),
      ext,
      type,
      size: stat.size,
      extractedCache: null,
      createdAt: Date.now(),
    };

    selectedFiles.set(record.id, record);
    return {
      ok: true,
      file: formatPublicFile(record),
    };
  }

  async function registerMultiplePaths(filePaths) {
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      return { ok: false, files: [], errors: ['No files were provided.'] };
    }

    const candidates = filePaths.slice(0, FILE_LIMITS.MAX_BATCH_FILES);
    const files = [];
    const errors = [];

    if (filePaths.length > FILE_LIMITS.MAX_BATCH_FILES) {
      errors.push(
        `Only the first ${FILE_LIMITS.MAX_BATCH_FILES} files were processed in one batch.`
      );
    }

    for (const candidatePath of candidates) {
      const res = await validateAndRegisterPath(candidatePath);
      if (res.ok && res.file) {
        files.push(res.file);
      } else {
        const displayName =
          typeof candidatePath === 'string' && candidatePath.trim()
            ? path.basename(candidatePath)
            : 'Unknown file';
        errors.push(`${displayName}: ${res.error || 'Invalid file.'}`);
      }
    }

    return {
      ok: files.length > 0,
      files,
      file: files[0] || null,
      errors,
      error: errors.length > 0 ? errors.join(' ') : null,
    };
  }

  async function selectDocument(parentWindow) {
    try {
      const dialog = await getElectronDialog();
      const result = await dialog.showOpenDialog(parentWindow || undefined, {
        title: 'Select Documents for Aether',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Supported Documents (PDF, TXT, DOCX)', extensions: ['pdf', 'txt', 'docx'] },
          { name: 'PDF Documents', extensions: ['pdf'] },
          { name: 'Text Files', extensions: ['txt'] },
          { name: 'Word Documents', extensions: ['docx'] },
        ],
      });

      if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
        return { ok: false, canceled: true, files: [], errors: [] };
      }

      return await registerMultiplePaths(result.filePaths);
    } catch (error) {
      return {
        ok: false,
        files: [],
        errors: [`File selection failed: ${error.message}`],
        error: `File selection failed: ${error.message}`,
      };
    }
  }

  function removeSelectedFile(fileId) {
    if (typeof fileId !== 'string' || !fileId.trim()) {
      return { ok: false, removed: false };
    }
    const deleted = selectedFiles.delete(fileId);
    return { ok: true, removed: deleted };
  }

  function getSelectedFile(fileId) {
    if (typeof fileId !== 'string') return null;
    const record = selectedFiles.get(fileId);
    return record ? formatPublicFile(record) : null;
  }

  async function extractPdfText(buffer) {
    const pdfjs = await getPdfJs();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      verbosity: 0,
    });

    let pdfDoc = null;
    try {
      pdfDoc = await loadingTask.promise;
      const pageCount = pdfDoc.numPages || 0;
      const pages = [];

      for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        let pageText = '';
        for (const item of textContent.items) {
          if (typeof item.str === 'string') {
            pageText += item.str;
            pageText += item.hasEOL ? '\n' : ' ';
          }
        }
        const cleaned = pageText
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        if (cleaned) {
          pages.push(pageCount > 1 ? `[Page ${pageNum}]\n${cleaned}` : cleaned);
        }
      }

      return {
        text: pages.join('\n\n'),
        pageCount,
      };
    } finally {
      if (pdfDoc && typeof pdfDoc.destroy === 'function') {
        try {
          await pdfDoc.destroy();
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  }

  async function extractText(fileId) {
    if (typeof fileId !== 'string' || !selectedFiles.has(fileId)) {
      return { ok: false, error: 'Selected document could not be found. Please attach it again.' };
    }

    const record = selectedFiles.get(fileId);
    if (record.extractedCache) {
      return { ok: true, ...record.extractedCache, file: formatPublicFile(record) };
    }

    let buffer;
    try {
      buffer = await fs.promises.readFile(record.path);
    } catch (error) {
      return { ok: false, error: `Could not read "${record.name}": ${error.message}` };
    }

    try {
      let text = '';
      let pageCount = null;

      if (record.type === 'txt') {
        if (hasNullBytes(buffer)) {
          return { ok: false, error: `"${record.name}" contains binary data and cannot be read as text.` };
        }
        text = normalizeNewlines(buffer.toString('utf8')).trim();
      } else if (record.type === 'docx') {
        if (!hasZipSignature(buffer)) {
          return { ok: false, error: `"${record.name}" is not a valid DOCX file.` };
        }
        const result = await mammoth.extractRawText({ buffer });
        text = normalizeNewlines(result?.value || '').trim();
      } else if (record.type === 'pdf') {
        if (!hasPdfSignature(buffer)) {
          return { ok: false, error: `"${record.name}" is not a valid PDF file.` };
        }
        const pdfResult = await extractPdfText(buffer);
        text = normalizeNewlines(pdfResult.text).trim();
        pageCount = pdfResult.pageCount;
      } else {
        return { ok: false, error: `Unsupported document type: ${record.ext}` };
      }

      if (!text) {
        const hint =
          record.type === 'pdf'
            ? 'No selectable text was found in this PDF (it may contain only scanned images).'
            : `No readable text was found in "${record.name}".`;
        return { ok: false, error: hint };
      }

      let truncatedByCap = false;
      if (text.length > FILE_LIMITS.MAX_EXTRACTED_CHARS) {
        text = text.slice(0, FILE_LIMITS.MAX_EXTRACTED_CHARS);
        truncatedByCap = true;
      }

      const { chunks, truncated: truncatedByChunks } = chunkText(text);
      const extracted = {
        text,
        pageCount,
        charCount: text.length,
        chunks,
        truncated: truncatedByCap || truncatedByChunks,
      };

      record.extractedCache = extracted;
      return {
        ok: true,
        ...extracted,
        file: formatPublicFile(record),
      };
    } catch (error) {
      return {
        ok: false,
        error: `Failed to extract text from "${record.name}": ${error.message}`,
      };
    }
  }

  async function buildPdfBufferFromText(text, sourceName) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'LETTER',
          margins: { top: 54, bottom: 54, left: 54, right: 54 },
          info: {
            Title: path.basename(sourceName, path.extname(sourceName)),
            Creator: 'Aether Desktop Assistant',
          },
        });

        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('error', (err) => reject(err));
        doc.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (!hasPdfSignature(buf)) {
            reject(new Error('Generated PDF failed header validation.'));
            return;
          }
          resolve(buf);
        });

        const safeTitle = sanitizePdfText(path.basename(sourceName, path.extname(sourceName)));
        const safeBody = sanitizePdfText(normalizeNewlines(text));

        doc.font('Helvetica-Bold').fontSize(14).fillColor('#111827').text(safeTitle, {
          align: 'left',
        });
        doc.moveDown(0.5);
        doc
          .moveTo(doc.page.margins.left, doc.y)
          .lineTo(doc.page.width - doc.page.margins.right, doc.y)
          .strokeColor('#CBD5E1')
          .lineWidth(0.75)
          .stroke();
        doc.moveDown(0.75);

        doc.font('Helvetica').fontSize(10.5).fillColor('#1E293B').text(safeBody, {
          align: 'left',
          lineGap: 3,
        });

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  async function buildDocxBufferFromText(text, sourceName) {
    const normalized = normalizeNewlines(text);
    const lines = normalized.split('\n');

    const paragraphs = lines.map(
      (line) =>
        new Paragraph({
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: line,
              font: 'Calibri',
              size: 22,
            }),
          ],
        })
    );

    const doc = new Document({
      creator: 'Aether Desktop Assistant',
      title: path.basename(sourceName, path.extname(sourceName)),
      sections: [
        {
          children: paragraphs,
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    if (!hasZipSignature(buffer)) {
      throw new Error('Generated DOCX failed archive signature validation.');
    }
    return buffer;
  }

  async function convertDocument(fileId, rawTargetFormat) {
    if (typeof fileId !== 'string' || !selectedFiles.has(fileId)) {
      return { ok: false, error: 'Selected document could not be found. Please attach it again.' };
    }

    if (typeof rawTargetFormat !== 'string') {
      return { ok: false, error: 'Target format must be specified.' };
    }

    const targetType = rawTargetFormat.trim().toLowerCase().replace(/^\./, '');
    const record = selectedFiles.get(fileId);
    const allowedTargets = SUPPORTED_CONVERSIONS[record.type] || [];

    if (!allowedTargets.includes(targetType)) {
      return {
        ok: false,
        error: `Conversion from ${record.type.toUpperCase()} to ${targetType.toUpperCase()} is not supported.`,
      };
    }

    const extracted = await extractText(fileId);
    if (!extracted.ok) {
      return { ok: false, error: extracted.error };
    }

    try {
      let outputBuffer;
      if (record.type === 'txt' && targetType === 'pdf') {
        outputBuffer = await buildPdfBufferFromText(extracted.text, record.name);
      } else if (record.type === 'txt' && targetType === 'docx') {
        outputBuffer = await buildDocxBufferFromText(extracted.text, record.name);
      } else if (record.type === 'docx' && targetType === 'txt') {
        const windowsText = normalizeNewlines(extracted.text).replace(/\n/g, '\r\n');
        outputBuffer = Buffer.from(windowsText, 'utf8');
      } else {
        return {
          ok: false,
          error: `Unsupported conversion pair: ${record.type} to ${targetType}.`,
        };
      }

      if (!Buffer.isBuffer(outputBuffer) || outputBuffer.length === 0) {
        return { ok: false, error: 'Conversion produced an empty file.' };
      }

      const baseName = path.basename(record.name, record.ext);
      const outputFileName = `${baseName}.${targetType}`;
      const generatedRecord = {
        id: createId('gen'),
        fileName: outputFileName,
        ext: targetType,
        size: outputBuffer.length,
        sourceName: record.name,
        sourceType: record.type,
        targetType,
        buffer: outputBuffer,
        createdAt: Date.now(),
      };

      generatedFiles.set(generatedRecord.id, generatedRecord);

      return {
        ok: true,
        generated: {
          id: generatedRecord.id,
          fileName: generatedRecord.fileName,
          ext: generatedRecord.ext,
          size: generatedRecord.size,
          sourceName: generatedRecord.sourceName,
          sourceType: generatedRecord.sourceType,
          targetType: generatedRecord.targetType,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: `Conversion to ${targetType.toUpperCase()} failed: ${error.message}`,
      };
    }
  }

  async function saveGeneratedFile(generatedId, parentWindow, explicitTestPath = null) {
    if (typeof generatedId !== 'string' || !generatedFiles.has(generatedId)) {
      return { ok: false, error: 'Generated file is no longer available. Please convert it again.' };
    }

    const generated = generatedFiles.get(generatedId);
    const filterNameMap = {
      pdf: 'PDF Document',
      docx: 'Word Document',
      txt: 'Text Document',
    };

    try {
      let destinationPath = explicitTestPath;

      if (!destinationPath) {
        const dialog = await getElectronDialog();
        const saveResult = await dialog.showSaveDialog(parentWindow || undefined, {
          title: 'Save Converted Document',
          defaultPath: generated.fileName,
          filters: [
            {
              name: filterNameMap[generated.ext] || `${generated.ext.toUpperCase()} File`,
              extensions: [generated.ext],
            },
          ],
        });

        if (saveResult.canceled || !saveResult.filePath) {
          return { ok: false, canceled: true };
        }
        destinationPath = saveResult.filePath;
      }

      let finalPath = path.resolve(destinationPath);
      if (path.extname(finalPath).toLowerCase() !== `.${generated.ext}`) {
        finalPath = `${finalPath}.${generated.ext}`;
      }

      await fs.promises.writeFile(finalPath, generated.buffer);
      const writtenStat = await fs.promises.stat(finalPath);
      if (writtenStat.size !== generated.buffer.length) {
        return {
          ok: false,
          error: 'Saved file size verification failed.',
        };
      }

      return {
        ok: true,
        fileName: path.basename(finalPath),
        size: writtenStat.size,
      };
    } catch (error) {
      return {
        ok: false,
        error: `Failed to save converted file: ${error.message}`,
      };
    }
  }

  function clearAll() {
    selectedFiles.clear();
    generatedFiles.clear();
  }

  return {
    validateAndRegisterPath,
    registerMultiplePaths,
    selectDocument,
    removeSelectedFile,
    getSelectedFile,
    extractText,
    convertDocument,
    saveGeneratedFile,
    clearAll,
  };
}
