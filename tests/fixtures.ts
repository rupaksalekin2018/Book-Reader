import JSZip from 'jszip';

export async function zip(files: Record<string, string>, first?: [string, string]): Promise<ArrayBuffer> {
  const z = new JSZip();
  if (first) z.file(first[0], first[1], { compression: 'STORE' });
  for (const [k, v] of Object.entries(files)) z.file(k, v);
  return z.generateAsync({ type: 'arraybuffer' });
}

export const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

export function docx(paragraphs: { style?: string; text: string }[]) {
  const body = paragraphs
    .map((p) => `<w:p>${p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${p.text}</w:t></w:r></w:p>`)
    .join('');
  return zip({
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  });
}

export function epub() {
  const chap = (title: string, paras: string[]) =>
    `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body><h1>${title}</h1>${paras.map((p) => `<p>${p}</p>`).join('')}</body></html>`;
  return zip(
    {
      'META-INF/container.xml': `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
      'OEBPS/content.opf': `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The Test Book</dc:title><dc:creator>A. Writer</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="css" href="s.css" media-type="text/css"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
      'OEBPS/text/ch1.xhtml': chap('Chapter One', ['Dorothy lived in Kansas.', 'The sky was gray.']),
      'OEBPS/text/ch2.xhtml': chap('Chapter Two', ['A cyclone came.']),
    },
    ['mimetype', 'application/epub+zip'],
  );
}

export function pptx() {
  const slide = (texts: string[]) =>
    `<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>${texts
      .map((t) => `<p:sp><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp>`)
      .join('')}</p:spTree></p:cSld></p:sld>`;
  return zip({
    'ppt/slides/slide1.xml': slide(['Photosynthesis', 'Plants turn light into food.']),
    'ppt/slides/slide2.xml': slide(['Chlorophyll', 'The green pigment absorbs light.']),
    'ppt/slides/slide10.xml': slide(['Summary', 'Light plus water plus CO2 makes sugar.']),
  });
}

export function odt() {
  return zip({
    'content.xml': `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:h text:outline-level="1">Cells</text:h><text:p>The cell is the basic unit of life.</text:p><text:list><text:list-item><text:p>Nucleus</text:p></text:list-item></text:list></office:text></office:body></office:document-content>`,
  });
}
