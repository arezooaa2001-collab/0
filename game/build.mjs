import * as esbuild from 'esbuild';
const watch = process.argv.includes('--watch');
const opts = { entryPoints: ['src/main.js'], bundle: true, format: 'esm', minify: !process.argv.includes('--dev'), sourcemap: false, target: ['es2020'], outfile: 'dist/game.js', logLevel: 'info', legalComments: 'none' };
if (watch) { const c = await esbuild.context(opts); await c.watch(); } else await esbuild.build(opts);
