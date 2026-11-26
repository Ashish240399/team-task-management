import "server-only";
import yauzl from "yauzl";
import { SaxesParser } from "saxes";
import { ImportValidationError } from "@/lib/task-import";
const MAX_EXPANDED_BYTES = 16 * 1024 * 1024;
const coordinateError = () => new ImportValidationError([{ field: "Workbook", message: "Keep worksheet content and ranges within 10,000 rows and 32 columns." }]);

function xmlValidator() {
  let cellAllocations = 0;
  function accountCells(count: number) {
    cellAllocations += count;
    if (cellAllocations > 100000) throw new ImportValidationError([{ field: "Workbook", message: "The workbook contains too many cells or expanded metadata ranges. Use the task template." }]);
  }
  function cell(value: string) {
    const match = /^\$?([A-Z]{1,2})\$?([1-9]\d{0,4})$/.exec(value);
    if (!match || Number(match[2]) > 10000 || match[1].length === 2 && match[1] > "AF") throw coordinateError();
    const col = [...match[1]].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0);
    return { col, row: Number(match[2]) };
  }
  function ranges(value: string, allocate = false) {
    for (const ref of value.trim().split(/\s+/)) {
      const endpoints = ref.split(":"); if (endpoints.length > 2) throw coordinateError();
      const start = cell(endpoints[0]); const end = cell(endpoints[1] ?? endpoints[0]);
      if (end.row < start.row || end.col < start.col) throw coordinateError();
      if (allocate) accountCells((end.row - start.row + 1) * (end.col - start.col + 1));
    }
  }
  return (content: string) => {
    // A real XML parser handles whitespace, quote style and entity-encoded coordinates.
    const parser = new SaxesParser({ xmlns: false }); let nameText: string | null = null;
    parser.on("doctype", () => { throw new ImportValidationError([{ field: "Workbook", message: "XML document type declarations are not supported." }]); });
    parser.on("opentag", tag => {
      const name = tag.name.split(":").at(-1); const attr = tag.attributes;
      if (name === "row" && (!/^[1-9]\d{0,4}$/.test(attr.r) || Number(attr.r) > 10000)) throw coordinateError();
      if (name === "c") { cell(attr.r); accountCells(1); }
      if (name === "col" && [attr.min, attr.max].some(value => !/^[1-9]\d?$/.test(value) || Number(value) > 32)) throw coordinateError();
      if (name === "sheet" && (!/^[1-9]\d{0,4}$/.test(attr.sheetId) || Number(attr.sheetId) > 10000)) throw coordinateError();
      for (const key of ["ref", "sqref", "topLeftCell", "activeCell"]) if (attr[key]) ranges(attr[key], name === "mergeCell" || name === "dataValidation");
      if (name === "definedName") nameText = "";
    });
    parser.on("text", text => { if (nameText !== null) nameText += text; });
    parser.on("cdata", text => { if (nameText !== null) nameText += text; });
    parser.on("closetag", tag => {
      if (tag.name.split(":").at(-1) !== "definedName" || nameText === null) return;
      for (const named of nameText.split(",")) {
        const ref = named.split("!").at(-1)!;
        // ExcelJS allocates named cell ranges; formula-valued names are ignored by its range matcher.
        if (/^\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?$/.test(ref)) ranges(ref, true);
      }
      nameText = null;
    });
    parser.write(content).close();
  };
}

/** Count actual decompressed bytes before handing any XML to the workbook object parser. */
export function validateTaskArchive(bytes: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) return reject(new Error("Invalid XLSX archive"));
      let expanded = 0; let entries = 0; let ended = false; const validateXml = xmlValidator();
      const abort = (reason: Error) => { if (!ended) { ended = true; zip.close(); reject(reason); } };
      zip.on("error", abort); zip.on("end", () => { if (!ended) { ended = true; resolve(); } });
      zip.on("entry", (entry: yauzl.Entry) => {
        if (++entries > 1000 || entry.uncompressedSize > MAX_EXPANDED_BYTES || expanded + entry.uncompressedSize > MAX_EXPANDED_BYTES) return abort(new ImportValidationError([{ field: "Workbook", message: "The expanded XLSX archive exceeds 16 MiB or 1,000 entries." }]));
        if (/vbaProject|externalLinks/i.test(entry.fileName)) return abort(new ImportValidationError([{ field: "Workbook", message: "Use an XLSX workbook without macros or external workbook links." }]));
        if (/\/$/.test(entry.fileName)) { zip.readEntry(); return; }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) return abort(new Error("Invalid XLSX entry"));
          const xml: Buffer[] = []; const inspect = /^xl\/(?:worksheets\/.*|workbook)\.xml$/.test(entry.fileName);
          stream.on("error", abort);
          stream.on("data", (chunk: Buffer) => {
            expanded += chunk.length;
            if (expanded > MAX_EXPANDED_BYTES) { stream.destroy(); abort(new ImportValidationError([{ field: "Workbook", message: "The expanded XLSX archive exceeds 16 MiB." }])); }
            else if (inspect) xml.push(chunk);
          });
          stream.on("end", () => {
            if (ended) return;
            try { if (inspect) validateXml(Buffer.concat(xml).toString("utf8")); }
            catch (error) { abort(error instanceof Error ? error : new Error("Invalid XLSX XML")); return; }
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}
