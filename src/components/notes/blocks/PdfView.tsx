import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

// The same reader on both systems: the web views of Windows and macOS show PDF files differently, or not at all.
let library: Promise<typeof import('pdfjs-dist')> | undefined;
const load = () => library ||= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url')]).then(([pdf, worker]) => { const module = pdf as unknown as typeof import('pdfjs-dist'); module.GlobalWorkerOptions.workerSrc = worker.default; return module; });

function PdfPage({ file, number, width }: { file: PDFDocumentProxy; number: number; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [visible, setVisible] = useState(false), [ratio, setRatio] = useState(1.414);
  useEffect(() => { const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '600px' }); observer.observe(box.current!); return () => observer.disconnect(); }, []);
  useEffect(() => {
    if (!visible || !width) return; let live = true, task: RenderTask | undefined;
    void file.getPage(number).then(page => { if (!live || !canvas.current) return; const base = page.getViewport({ scale: 1 }), scale = Math.min(2, devicePixelRatio || 1), viewport = page.getViewport({ scale: width / base.width * scale }); setRatio(base.height / base.width); canvas.current.width = Math.round(viewport.width); canvas.current.height = Math.round(viewport.height); task = page.render({ canvas: canvas.current, viewport }); return task.promise; }).catch(error => { if (live && error?.name !== 'RenderingCancelledException') console.error(error); });
    return () => { live = false; task?.cancel(); };
  }, [visible, width, file, number]);
  return <div ref={box} className="notePdfPage" style={{ height: width * ratio }}><canvas ref={canvas} aria-label={`Page ${number}`} style={{ width: '100%', height: '100%' }}/></div>;
}
export function PdfView({ src, height, onPages }: { src: string; height: number; onPages?: (count: number) => void }) {
  const scroll = useRef<HTMLDivElement>(null), [file, setFile] = useState<PDFDocumentProxy | null>(null), [error, setError] = useState(''), [width, setWidth] = useState(0), [zoom, setZoom] = useState(1);
  useEffect(() => { let live = true, opened: PDFDocumentProxy | undefined; setError(''); setFile(null); void load().then(pdf => pdf.getDocument({ url: src }).promise).then(value => { opened = value; if (live) { setFile(value); onPages?.(value.numPages); } else void value.loadingTask.destroy(); }).catch(failure => { if (live) setError(failure?.name === 'PasswordException' ? 'This PDF needs a password. Open it with another program.' : 'This PDF could not be shown here.'); }); return () => { live = false; void opened?.loadingTask.destroy(); }; }, [src]);
  useEffect(() => { const observer = new ResizeObserver(entries => setWidth(Math.max(0, Math.floor(entries[0].contentRect.width) - 2))); observer.observe(scroll.current!); return () => observer.disconnect(); }, []);
  return <div className="notePdf"><div className="notePdfZoom" data-note-ui><button type="button" aria-label="Smaller" disabled={zoom <= .5} onClick={() => setZoom(zoom / 1.25)}>−</button><button type="button" aria-label="Larger" disabled={zoom >= 3} onClick={() => setZoom(zoom * 1.25)}>+</button></div>
    <div ref={scroll} className="notePdfScroll" style={{ height }} tabIndex={0} aria-label="PDF pages">{error ? <p role="alert">{error}</p> : !file ? <p>Loading PDF…</p> : Array.from({ length: file.numPages }, (_, index) => <PdfPage key={index} file={file} number={index + 1} width={Math.round(width * zoom)}/>)}</div></div>;
}
