import { describe, expect, it } from 'vitest';
import { detectFormat, ingest, ingestText } from '../src/ingest';
import { rtfToText } from '../src/ingest/rtf';
import { flatten } from '../src/model/book';
import { docx, enc, epub, odt, pptx } from './fixtures';

const texts = (doc: Awaited<ReturnType<typeof ingest>>['doc']) => flatten(doc).map((b) => `${b.type}:${b.text}`);

describe('detectFormat', () => {
  it('maps extensions and MIME types', () => {
    expect(detectFormat('a.MARKDOWN')).toBe('md');
    expect(detectFormat('page.htm')).toBe('html');
    expect(detectFormat('scan.JPEG')).toBe('jpg');
    expect(detectFormat('noext', 'application/pdf')).toBe('pdf');
  });
});

describe('plain text', () => {
  it('joins hard-wrapped lines and detects chapter headings', async () => {
    const src = 'CHAPTER I\n\nDorothy lived in the midst of the\ngreat Kansas prairies.\n\nUncle Henry never laughed.\n\nCHAPTER II\n\nThe cyclone came.';
    const { doc } = await ingest({ name: 'oz.txt', data: enc(src) });
    expect(doc.chapters.map((c) => c.title)).toEqual(['CHAPTER I', 'CHAPTER II']);
    expect(texts({ ...doc } as never)).toContain('paragraph:Dorothy lived in the midst of the great Kansas prairies.');
  });
  it('handles Windows-1252 bytes', async () => {
    const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]).buffer; // "café" in cp1252
    const { doc } = await ingest({ name: 'x.txt', data: bytes });
    expect(flatten(doc)[0].text).toBe('café');
  });
});

describe('markdown and pasted text', () => {
  it('turns headings, paragraphs and lists into blocks', () => {
    const doc = ingestText('# Biology\n\n## Cells\n\nCells are **small**.\n\n- Nucleus\n- Membrane', 'x');
    expect(doc.title).toBe('Biology');
    expect(flatten(doc).map((b) => `${b.type}:${b.text}`)).toEqual(['heading:Biology', 'heading:Cells', 'paragraph:Cells are small.', 'list:Nucleus', 'list:Membrane']);
  });
});

describe('html', () => {
  it('skips scripts and navigation, keeps article text', async () => {
    const html = '<html><head><title>Page</title><script>evil()</script></head><body><nav>Menu</nav><article><h1>Title</h1><p>First <b>para</b>.</p><div>Loose text<p>Inner</p></div></article></body></html>';
    const { doc } = await ingest({ name: 'p.html', data: enc(html) });
    expect(texts(doc as never)).toEqual(['heading:Title', 'paragraph:First para.', 'paragraph:Loose text', 'paragraph:Inner']);
  });
});

describe('rtf', () => {
  it('strips control words and keeps paragraphs and unicode', () => {
    const B = '\\';
    const rtf = `{${B}rtf1${B}ansi{${B}fonttbl${B}f0 Times;}{${B}colortbl;${B}red0${B}green0${B}blue0;}${B}f0 Hello ${B}b world${B}b0 .${B}par Caf${B}'e9 and ${B}u8212? dash.${B}par}`;
    expect(rtfToText(rtf)).toBe('Hello world.\n\nCafé and \u2014 dash.');
  });
});

describe('office and ebook formats', () => {
  it('docx', async () => {
    const data = await docx([{ style: 'Heading1', text: 'Lesson 1' }, { text: 'Lumber means wood.' }, { text: 'A garret is an attic.' }]);
    const { doc, format } = await ingest({ name: 'notes.docx', data });
    expect(format).toBe('docx');
    expect(texts(doc as never)).toEqual(['heading:Lesson 1', 'paragraph:Lumber means wood.', 'paragraph:A garret is an attic.']);
  });

  it('epub (chapters in spine order, metadata)', async () => {
    const { doc } = await ingest({ name: 'book.epub', data: await epub() });
    expect(doc.title).toBe('The Test Book');
    expect(doc.author).toBe('A. Writer');
    expect(doc.chapters.map((c) => c.title)).toEqual(['Chapter One', 'Chapter Two']);
    expect(flatten(doc).map((b) => b.text)).toContain('A cyclone came.');
  });

  it('pptx (slides sorted numerically)', async () => {
    const { doc } = await ingest({ name: 'deck.pptx', data: await pptx() });
    expect(doc.chapters.map((c) => c.title)).toEqual(['Slide 1: Photosynthesis', 'Slide 2: Chlorophyll', 'Slide 10: Summary']);
    expect(doc.chapters[0].blocks[1].text).toBe('Plants turn light into food.');
  });

  it('odt', async () => {
    const { doc } = await ingest({ name: 'bio.odt', data: await odt() });
    expect(texts(doc as never)).toEqual(['heading:Cells', 'paragraph:The cell is the basic unit of life.', 'list:Nucleus']);
  });
});

describe('normalisation', () => {
  it('splits very long paragraphs for the reader and the AI', () => {
    const long = Array.from({ length: 60 }, (_, i) => `This is sentence ${i}.`).join(' ');
    const doc = ingestText(long, 'x');
    expect(flatten(doc).length).toBeGreaterThan(1);
    flatten(doc).forEach((b) => expect(b.text.length).toBeLessThanOrEqual(900));
  });
});
