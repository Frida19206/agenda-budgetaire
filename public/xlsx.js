// Fabrique un vrai fichier Excel (.xlsx) sans aucune bibliothèque : les colonnes sont larges, les nombres sont des nombres,
// les dates sont des dates, et la première ligne reste visible quand on fait défiler.
// Cellules : XL.h("titre") en-tête, XL.s("texte"), XL.n(12000) nombre, XL.p(0.25) pourcentage, XL.d(46000) date (numéro de série), XL.e() vide.
const XL = {
  h: v => ({ t: "h", v }), s: v => ({ t: "s", v: String(v) }), n: v => ({ t: "n", v }),
  p: v => ({ t: "p", v }), d: v => ({ t: "d", v }), e: () => ({ t: "e" }),
  g: v => ({ t: "g", v }), f: (f, v) => ({ t: "f", f, v })   // g : nombre quelconque (2,5) ; f : formule Excel avec sa valeur
};
function crc32(buf) {
  if (!crc32.t) crc32.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let x = -1;
  for (const b of buf) x = crc32.t[(x ^ b) & 255] ^ (x >>> 8);
  return (x ^ -1) >>> 0;
}
function zipStore(files, type) {
  const enc = new TextEncoder(), parts = [], cd = [];
  const u16 = n => [n & 255, (n >> 8) & 255], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data), sz = data.length;
    const lh = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0)];
    parts.push(new Uint8Array(lh), nm, data);
    cd.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off += lh.length + nm.length + sz;
  }
  const size = cd.reduce((a, x) => a + x.length, 0);
  parts.push(...cd, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(off), ...u16(0)]));
  return new Blob(parts, { type });
}
function xlsxBlob(sheets) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", RN = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PK = "http://schemas.openxmlformats.org/package/2006/relationships";
  const sheetXml = sh => H + `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => {
    const ref = String.fromCharCode(65 + ci) + (ri + 1);
    if (c.t === "e") return "";
    if (c.t === "n") return `<c r="${ref}" s="2"><v>${c.v}</v></c>`;
    if (c.t === "d") return `<c r="${ref}" s="3"><v>${c.v}</v></c>`;
    if (c.t === "p") return `<c r="${ref}" s="4"><v>${c.v}</v></c>`;
    if (c.t === "g") return `<c r="${ref}" s="5"><v>${c.v}</v></c>`;
    if (c.t === "f") return `<c r="${ref}" s="2"><f>${esc(c.f)}</f><v>${c.v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${c.t === "h" ? ' s="1"' : ""}><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
  }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const styles = H + `<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3B5BDB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const files = [
    { name: "[Content_Types].xml", text: H + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: "_rels/.rels", text: H + `<Relationships xmlns="${PK}"><Relationship Id="rId1" Type="${RN}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", text: H + `<workbook xmlns="${NS}" xmlns:r="${RN}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", text: H + `<Relationships xmlns="${PK}">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${RN}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${RN}/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", text: styles },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: sheetXml(s) }))
  ];
  return zipStore(files, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
if (typeof module !== "undefined") module.exports = { XL, xlsxBlob };
