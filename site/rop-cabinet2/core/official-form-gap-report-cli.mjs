// CLI for a reproducible staging evidence-gap artifact; never authorizes release.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildOfficialFormGapReport} from './official-form-gap-report.mjs';

export function renderGapReport(inputText) {
  const queue=JSON.parse(inputText);
  return JSON.stringify(buildOfficialFormGapReport(queue),null,2)+'\n';
}
const isMain=process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1];
if (isMain) {
  const source=new URL('../data/official-form-review-queue.staging.json',import.meta.url);
  const output=renderGapReport(readFileSync(source,'utf8'));
  if (process.argv.length>3) {
    console.error('Usage: node official-form-gap-report-cli.mjs [output.json]');
    process.exitCode=2;
  } else if (process.argv[2]) writeFileSync(process.argv[2],output,{flag:'wx',mode:0o600});
  else process.stdout.write(output);
}
