#!/usr/bin/env node
/*
 * `npm test` : lance vitest ET écrit tout ce qu'il affiche dans logs/npm-test-JJ-MM-AA-HH-mm.log
 * (heure sur 24 h, minutes sur 2 chiffres pour que les fichiers se trient dans l'ordre).
 * Les arguments passent à vitest :  npm test -- src/engine   (un dossier)   npm test -- -t "combat"   (un nom de test)
 * Pour lancer vitest sans fichier journal : npm run test:raw
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${pad(now.getFullYear() % 100)}-${pad(now.getHours())}-${pad(now.getMinutes())}`;

mkdirSync('logs', { recursive: true });
let file = join('logs', `npm-test-${stamp}.log`);
for (let n = 2; existsSync(file); n++) file = join('logs', `npm-test-${stamp}-${n}.log`); // deux lancements dans la même minute

const out = createWriteStream(file);
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const args = process.argv.slice(2);
const started = Date.now();

out.write(`# npm test — ${now.toLocaleString('fr-FR')}\n# node ${process.version} · ${process.platform} · dossier ${process.cwd()}\n# commande : vitest run ${args.join(' ')}\n\n`);

const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vitest', 'run', ...args], {
  env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  stdio: ['inherit', 'pipe', 'pipe'],
});

const forward = (stream, sink) => stream.on('data', (chunk) => {
  sink.write(chunk);
  out.write(chunk.toString().replace(ANSI, ''));
});
forward(child.stdout, process.stdout);
forward(child.stderr, process.stderr);

process.on('SIGINT', () => child.kill('SIGINT'));
child.on('error', (err) => { out.write(`\n# ERREUR au lancement : ${err.message}\n`); });
child.on('close', (code) => {
  out.write(`\n# terminé en ${((Date.now() - started) / 1000).toFixed(1)} s, code de sortie ${code ?? 'inconnu'}\n`);
  out.end(() => {
    console.log(`\nJournal des tests : ${file}`);
    process.exit(code ?? 1);
  });
});
