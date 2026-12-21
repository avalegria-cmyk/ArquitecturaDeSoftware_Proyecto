import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = worker;

/**
 * Muestra el PDF página por página. Cuando `selecting` está activo, resalta los espacios
 * de firma (coordenadas PDF, origen abajo a la izquierda) y deja hacer clic en el que se puede firmar.
 */
export function PdfViewer({ data, spaces, selecting, onSelect }) {
  const [pages, setPages] = useState([]);
  const [error, setError] = useState("");
  const container = useRef(null);

  useEffect(() => {
    if (!data) return;
    let active = true;
    let documentTask;
    (async () => {
      try {
        documentTask = pdfjs.getDocument({
          data: new Uint8Array(data.slice(0)),
          isEvalSupported: false,
        });
        const pdf = await documentTask.promise;
        const width = Math.min(container.current?.clientWidth || 820, 820);
        const rendered = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const scale = width / base.width;
          const viewport = page.getViewport({ scale });
          const ratio = window.devicePixelRatio || 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);
          await page.render({
            canvas,
            canvasContext: canvas.getContext("2d"),
            viewport,
            transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
          }).promise;
          rendered.push({
            url: canvas.toDataURL("image/png"),
            width: viewport.width,
            height: viewport.height,
            scale,
            pageHeight: base.height,
          });
        }
        if (active) {
          setPages(rendered);
          setError("");
        }
      } catch {
        if (active) setError("No se pudo mostrar el PDF.");
      }
    })();
    return () => {
      active = false;
      documentTask?.destroy();
    };
  }, [data]);

  if (error)
    return (
      <div className="error" role="alert">
        {error}
      </div>
    );
  return (
    <div className="pdf-viewer" ref={container}>
      {!pages.length && <p className="form-hint">Cargando documento…</p>}
      {pages.map((page, index) => (
        <div
          key={index}
          className="pdf-page"
          style={{ width: page.width, height: page.height }}
        >
          <img src={page.url} alt={`Página ${index + 1} del documento`} />
          {selecting &&
            spaces
              .filter((s) => s.page === index && !s.signedAt)
              .map((space) => {
                const [x1, y1, x2, y2] = space.box;
                const style = {
                  left: x1 * page.scale,
                  top: (page.pageHeight - y2) * page.scale,
                  width: (x2 - x1) * page.scale,
                  height: (y2 - y1) * page.scale,
                };
                return space.canSign ? (
                  <button
                    key={space.name}
                    type="button"
                    className="pdf-space can-sign"
                    style={style}
                    onClick={() => onSelect(space)}
                  >
                    Firmar aquí
                  </button>
                ) : (
                  <span
                    key={space.name}
                    className="pdf-space"
                    style={style}
                    title={`Corresponde a: ${space.roleLabel}`}
                  />
                );
              })}
        </div>
      ))}
    </div>
  );
}
