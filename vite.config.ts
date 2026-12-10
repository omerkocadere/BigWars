import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Pişirme sayfasının (bake.html) ürettiği resimleri diske yazan geliştirme ucu:
 * `POST /__bake/<dosya>` gövdeyi `src/assets/baked/<dosya>` olarak kaydeder. Yalnızca `vite`
 * geliştirme sunucusunda çalışır, derlemeye girmez; bu klasörün dışına yazmaz.
 */
function bakeSave(): Plugin {
  const root = resolve('src/assets/baked');
  return {
    name: 'bake-save',
    apply: 'serve',
    configureServer(server) {
      // Katalog için paketteki model adları: GET /__bake-list/<paket>.
      server.middlewares.use('/__bake-list/', (req, res) => {
        const kenney = resolve('art-src/kenney');
        const dir = resolve(kenney, decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, ''));
        if (!dir.startsWith(kenney + sep)) {
          res.statusCode = 400;
          res.end();
          return;
        }
        readdir(dir).then(
          (files) => {
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(files.filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4))));
          },
          () => {
            res.statusCode = 404;
            res.end();
          },
        );
      });
      server.middlewares.use('/__bake/', (req, res) => {
        const file = resolve(root, decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, ''));
        if (req.method !== 'POST' || !file.startsWith(root + sep)) {
          res.statusCode = 400;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          mkdir(dirname(file), { recursive: true })
            .then(() => writeFile(file, Buffer.concat(chunks)))
            .then(
              () => res.end('ok'),
              (e: unknown) => {
                res.statusCode = 500;
                res.end(e instanceof Error ? e.message : 'yazılamadı');
              },
            );
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [bakeSave()],
  server: {
    // Pişirme sayfası bu klasöre yazar; izlenirse oyun sayfasıyla birlikte pişirme sayfası da
    // yeniden yüklenir ve pişirme döngüye girer. Yeni çizimleri görmek için oyunu yenilemek yeter.
    watch: { ignored: ['**/src/assets/baked/**'] },
  },
});
