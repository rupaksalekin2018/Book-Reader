/** Minimal RTF → plain text. Handles paragraphs, escapes, unicode and skips metadata groups. */
export function rtfToText(rtf: string): string {
  let out = '';
  let i = 0;
  const stack: { skip: boolean; uc: number }[] = [];
  let skip = false;
  let uc = 1;
  let pendingSkipChars = 0;
  const SKIP_DEST = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr', 'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'fldinst', 'object', 'filetbl', 'revtbl']);
  const emit = (s: string) => {
    if (skip) return;
    for (const ch of s) {
      if (pendingSkipChars > 0) {
        pendingSkipChars--;
        continue;
      }
      out += ch;
    }
  };
  while (i < rtf.length) {
    const c = rtf[i];
    if (c === '{') {
      stack.push({ skip, uc });
      i++;
      if (rtf.startsWith('\\*', i)) skip = true;
    } else if (c === '}') {
      const s = stack.pop();
      if (s) ({ skip, uc } = s);
      i++;
    } else if (c === '\\') {
      const next = rtf[i + 1];
      if (next === "'") {
        emit(String.fromCharCode(parseInt(rtf.substr(i + 2, 2), 16)));
        i += 4;
      } else if (next === '\\' || next === '{' || next === '}') {
        emit(next);
        i += 2;
      } else if (next === '\n' || next === '\r') {
        emit('\n');
        i += 2;
      } else if (next === '~') {
        emit(' ');
        i += 2;
      } else if (next === '-' || next === '_') {
        i += 2;
      } else {
        const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i));
        if (!m) {
          i++;
          continue;
        }
        const [all, word, arg] = m;
        i += all.length;
        if (SKIP_DEST.has(word)) skip = true;
        else if (word === 'par' || word === 'line' || word === 'sect' || word === 'page') emit('\n\n');
        else if (word === 'tab') emit(' ');
        else if (word === 'uc') uc = Number(arg ?? 1);
        else if (word === 'u') {
          let code = Number(arg);
          if (code < 0) code += 65536;
          emit(String.fromCharCode(code));
          pendingSkipChars = uc;
        } else if (word === 'emdash') emit('—');
        else if (word === 'endash') emit('–');
        else if (word === 'lquote') emit('‘');
        else if (word === 'rquote') emit('’');
        else if (word === 'ldblquote') emit('“');
        else if (word === 'rdblquote') emit('”');
        else if (word === 'bullet') emit('•');
      }
    } else {
      if (c !== '\r' && c !== '\n') emit(c);
      i++;
    }
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
