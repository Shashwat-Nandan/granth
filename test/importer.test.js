import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { importEpub, importText, tidyTitle } from '../public/js/importer.js';
import { dom } from '../server/dom.js';

export const epub = (body, { nav = '', title = 'A Book', extra = {} } = {}) => zipSync(Object.fromEntries(Object.entries({
  'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/p.opf"/></rootfiles></container>',
  'OEBPS/p.opf': `<package><metadata><dc:title>${title}</dc:title><dc:creator>Someone</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" properties="nav"/><item id="a" href="a.xhtml"/><item id="n" href="notes.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="n"/></spine></package>`,
  'OEBPS/nav.xhtml': `<html><body><nav epub:type="toc"><ol>${nav}</ol></nav></body></html>`,
  'OEBPS/a.xhtml': `<html><head><title/></head><body>${body}</body></html>`,
  'OEBPS/notes.xhtml': '<html><body><section><ol><li id="n1"><p>The note text.</p></li></ol></section></body></html>', ...extra,
}).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
const open = (...a) => importEpub(epub(...a), dom);

test('nothing executable survives an import', () => {
  const html = open(`<h1 onclick="x()">Hi</h1><p>one<script>alert(1)</script><img src="x" onerror="alert(1)"/><a href="javascript:alert(1)">js</a><a href=" JaVaScRiPt:alert(1)">js2</a></p>
    <iframe src="//evil"></iframe><svg><script>1</script></svg><math><mi>x</mi></math><p style="position:fixed" class="&quot;onload=x">&lt;script&gt;ok&lt;/script&gt;</p><a href='https://x.test/"onmouseover="1'>out</a>`).chunks.flat().join('');
  assert.doesNotMatch(html, /<(script|iframe|svg|math|style)|\son\w+=|javascript:[^<]*"|style=/i);
  assert.match(html, /&#60;script&#62;ok/);
  for (const m of html.matchAll(/<\/?([a-z0-9]+)/g)) assert.match(m[1], /^(h1|p|a|br|ol|li)$/);
  for (const m of html.matchAll(/<a([^>]*)>/g)) assert.match(m[1], /^( (data-id|data-go|href|target|rel|class)="[^"]*")*$/);
});

test('chapters follow nested contents, and numerals take their part’s name', () => {
  const b = open('<section id="p"><h2>First Part</h2><section id="c1"><h3>I</h3><p>one</p></section><section id="c2"><h3>II</h3><p>two</p></section></section>',
    { nav: '<li><a href="a.xhtml#p">First Part</a><ol><li><a href="a.xhtml#c1">I</a></li><li><a href="a.xhtml#c2">II</a></li></ol></li>' });
  assert.deepEqual(b.toc.map(t => t.t), ['First Part: I', 'First Part: II']);
  assert.match(b.chunks[0][0], /First Part.*I.*one/s);
});

test('footnote links lead to the note', () => {
  const b = open('<h1>One</h1><p>Text<a href="notes.xhtml#n1">1</a></p>', { nav: '<li><a href="a.xhtml">One</a></li><li><a href="notes.xhtml">Notes</a></li>' });
  const id = /data-go="(\d+)"/.exec(b.chunks[0][0])[1];
  assert.equal(b.refs[id], 1);
  assert.match(b.chunks[0][1], new RegExp(`data-id="${id}"`));
});

test('long chapters are cut into parts that keep the full text', () => {
  const b = open('<h1>Long</h1>' + `<p>${'word '.repeat(2000)}</p>`.repeat(20), { nav: '<li><a href="a.xhtml">Long</a></li><li><a href="notes.xhtml">Notes</a></li>' });
  assert.ok(b.toc.length > 3 && b.toc[1].t === null);
  assert.equal((b.chunks.flat().join(' ').match(/word/g) || []).length, 40000);
});

test('plain text drops the Gutenberg notice and finds chapters and verse', () => {
  const b = importText('Licence\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\n\nCHAPTER I\n\nHello _there_ <b>.\n\nshort line\nanother line\n\nCHAPTER II\n\nBye.\n\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\nLicence');
  assert.deepEqual(b.toc.map(t => t.t), ['Chapter I', 'Chapter II']);
  const html = b.chunks.flat().join('');
  assert.match(html, /<em>there<\/em> &#60;b&#62;/); assert.match(html, /class="verse">short line<br>another line/); assert.doesNotMatch(html, /Licence|GUTENBERG/);
});

test('titles are calmed down', () => {
  assert.equal(tidyTitle('CHAPTER XIV. OF THE WEALTH OF NATIONS'), 'Chapter XIV. Of the Wealth of Nations');
  assert.equal(tidyTitle('Canto I. Nárad.7'), 'Canto I. Nárad');
  assert.equal(tidyTitle('Events of 1857'), 'Events of 1857');
});

test('files that aren’t books say so', () => {
  assert.throws(() => importEpub(zipSync({ 'a.txt': strToU8('x') }), dom), /does not look like an EPUB/);
  assert.throws(() => importText('   '), /no readable text/);
});

test('absurdly nested files fail quickly instead of hanging', () => {
  const t = Date.now();
  assert.throws(() => open('<div>'.repeat(50_000) + 'x' + '</div>'.repeat(50_000)));
  assert.ok(Date.now() - t < 5000);
});
