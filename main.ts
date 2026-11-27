// main.ts — the program the harness runs.
//
// Reads every case from /input/cases.json, answers each with run() from
// solve.js, and writes the answers in order to /output/answers.json.
//
// V8's incremental marking is switched off before solve.js is imported,
// the same tuning the house baseline uses.
import { setFlagsFromString } from 'node:v8';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

setFlagsFromString('--no-incremental-marking');

const { run } = await import('./solve.js');

// The harness tells the bot where its input and output live: the process
// driver passes MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR pointing at its
// staged directories, while the sandbox mounts them at /input and /output.
const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const cases = JSON.parse(await readFile(inputDir + '/cases.json', 'utf8'));
const answers = new Array(cases.length);
for (let i = 0; i < cases.length; i++) {
  answers[i] = run(cases[i].input);
}
await mkdir(outputDir, { recursive: true });
await writeFile(outputDir + '/answers.json', JSON.stringify(answers));
