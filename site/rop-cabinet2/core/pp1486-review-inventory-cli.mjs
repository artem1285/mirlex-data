// Offline, read-only export of PP1486 internal review backlog. No statutory approval.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {export1486ReviewInventory} from './pp1486-review-inventory.mjs';

export function render1486Inventory(inputText) {
  const matrix=JSON.parse(inputText);
  return JSON.stringify(export1486ReviewInventory(matrix),null,2)+'\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  if (process.argv.length!==2) {
    console.error('Usage: node core/pp1486-review-inventory-cli.mjs');
    process.exitCode=2;
  } else {
    try {
      const fixture=readFileSync(new URL('../data/pp1486-forms.staging.json',import.meta.url),'utf8');
      process.stdout.write(render1486Inventory(fixture));
    } catch (error) {
      console.error('PP1486 inventory export failed:',error.message);
      process.exitCode=1;
    }
  }
}
