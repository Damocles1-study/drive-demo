// Publish only the public journal fields. Local files remain outside the site.
const fs = require('node:fs');
const entries = JSON.parse(fs.readFileSync('.private/journal.json', 'utf8'));
const fields = ['date', 'command', 'request', 'changes', 'next'];
const journal = entries.map(entry => Object.fromEntries(fields.map(key => [key, entry[key]])));
fs.writeFileSync('project-journal.js', 'const projectJournal = ' + JSON.stringify(journal, null, 2) + ';\n');
