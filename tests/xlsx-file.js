// Builds small .xlsx files for the tests, so no binary file lives in the repository.
const zlib = require('node:zlib');

/** @param {Record<string, string | Buffer>} files */
function zip(files) {
  const locals = [];
  const directory = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = zlib.deflateRawSync(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, Buffer.from(name), data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const list = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, list, end]);
}

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** A cell: text, a number, `{ date: serial }`, `{ time: part of a day, style }`, or null for an empty one that Excel leaves out. */
function cellXml(value, reference) {
  if (value === null) return '';
  if (typeof value === 'number') return `<c r="${reference}"><v>${value}</v></c>`;
  if (typeof value === 'object' && 'time' in value)
    return `<c r="${reference}" s="${value.style ?? 2}"><v>${value.time}</v></c>`;
  if (typeof value === 'object') return `<c r="${reference}" s="1"><v>${value.date}</v></c>`;
  return `<c r="${reference}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
}

/** @param {Record<string, any[][]>} sheets rows by sheet name */
function xlsx(sheets) {
  const names = Object.keys(sheets);
  const files = {
    'xl/workbook.xml': `<workbook xmlns:r="r"><sheets>${names
      .map((name, i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names
      .map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}</Relationships>`,
    'xl/styles.xml':
      '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="46"/><xf numFmtId="20"/></cellXfs><numFmts><numFmt numFmtId="165" formatCode="[h]:mm"/><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts></styleSheet>',
  };
  names.forEach((name, i) => {
    const rows = sheets[name].map(
      (row, r) =>
        `<row>${row.map((value, c) => cellXml(value, `${String.fromCharCode(65 + c)}${r + 1}`)).join('')}</row>`,
    );
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      `<worksheet><sheetData>${rows.join('')}</sheetData></worksheet>`;
  });
  return zip(files);
}

module.exports = { xlsx, zip };
