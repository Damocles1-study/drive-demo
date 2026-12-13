// Publish only the public journal fields. Local files remain outside the site.
const fs = require('node:fs');
const entries = JSON.parse(fs.readFileSync('.private/journal.json', 'utf8'));
const fields = ['date', 'command', 'request', 'changes', 'next'];
const journal = entries.map(entry => Object.fromEntries(fields.map(key => [key, entry[key]])));
fs.writeFileSync('project-journal.js', 'const projectJournal = ' + JSON.stringify(journal, null, 2) + ';\n');

// Bind the offline release to the bytes just published, including the journal.
const {createHash} = require('node:crypto');
const worker = fs.readFileSync('offline-worker.js', 'utf8');
const files = JSON.parse(worker.match(/const files=(\[.*?\]);/)[1]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hashes = files.map(path => sha(fs.readFileSync(path)));
const release = sha(JSON.stringify(files.map((path, i) => [path, hashes[i]])));
if (!/const release='[a-f0-9]*';/.test(worker) || !/const hashes=\[.*?\];/.test(worker))
  throw Error('Missing offline release digest');
fs.writeFileSync('offline-worker.js', worker
  .replace(/const release='[a-f0-9]*';/, "const release='" + release + "';")
  .replace(/const hashes=\[.*?\];/, 'const hashes=' + JSON.stringify(hashes) + ';'));
