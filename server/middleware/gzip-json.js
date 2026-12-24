import { gzip } from 'node:zlib';

const MIN = 2048; // por debajo no compensa

/** Comprime las respuestas JSON grandes de las rutas donde se monta, si el cliente lo admite. */
export function gzipJson(req, res, next) {
  if (!req.acceptsEncodings('gzip')) { next(); return; }
  const plain = res.json.bind(res);
  res.json = (body) => {
    const text = JSON.stringify(body);
    if (text.length < MIN) return plain(body);
    gzip(text, { level: 5 }, (err, bytes) => {
      if (res.destroyed) return;
      if (err) { plain(body); return; }
      res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }).end(bytes);
    });
    return res;
  };
  next();
}
