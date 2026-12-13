// Next 16.2 uses path.relative() for App Router segments, then only
// replaces "/" with ".". On Windows the nested segment is consequently
// exported as __next.route/__PAGE__.txt. Keep the original file and also
// serve the exact path requested by the browser's prefetch cache.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'out');
let repaired = 0;

for (const file of fs.readdirSync(root, { recursive: true })) {
  if (!file.endsWith('.txt')) continue;
  const parts = file.split(path.sep);
  const start = parts.findIndex((part) => part.startsWith('__next.'));
  if (start < 0 || start === parts.length - 1) continue;
  const source = path.join(root, file);
  const target = path.join(root, ...parts.slice(0, start), parts.slice(start).join('.'));
  if (fs.existsSync(target)) {
    if (!fs.readFileSync(source).equals(fs.readFileSync(target))) {
      throw new Error('Conflicting Next.js segment for ' + file);
    }
    continue;
  }
  fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  repaired++;
}
console.log('Static Next.js prefetch paths normalized:', repaired);
