// Run after updating the local owner journal, before publishing the site.
const fs = require('node:fs');
const crypto = require('node:crypto');
const key = Buffer.from(fs.readFileSync('.private/网页日志钥匙.txt','utf8').trim(),'base64');
const journal = fs.readFileSync('.private/journal.json');
JSON.parse(journal);
const nonce = crypto.randomBytes(12);
const cipher = crypto.createCipheriv('aes-256-gcm',key,nonce);
const payload = Buffer.concat([cipher.update(journal),cipher.final(),cipher.getAuthTag()]);
const sealed = {nonce:nonce.toString('base64'),payload:payload.toString('base64')};
fs.writeFileSync('project-journal.js','const sealedJournal = '+JSON.stringify(sealed)+';\n');
