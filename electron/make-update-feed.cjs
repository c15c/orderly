const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {version} = require('./package.json');
const zip = process.argv[2];
if (!zip || !/^\d+\.\d+\.\d+$/.test(version) || !/^[A-Za-z0-9._-]+\.zip$/.test(path.basename(zip)) || !fs.statSync(zip).isFile()) throw Error('Provide the signed universal ZIP');
const hash = crypto.createHash('sha256');
const stream = fs.createReadStream(zip);
stream.on('data',chunk=>hash.update(chunk));
stream.on('error',error=>{console.error(error);process.exitCode=1;});
stream.on('end',()=>{
  const updateTo = {version,name:'Orderly '+version,pub_date:new Date().toISOString(),notes:'Orderly '+version,url:'https://github.com/c15c/orderly/releases/download/v'+version+'/'+path.basename(zip),sha256:hash.digest('hex'),size:fs.statSync(zip).size};
  fs.writeFileSync(path.join(path.dirname(zip),'RELEASES.json'),JSON.stringify({currentRelease:version,releases:[{version,updateTo}]},null,2)+'\n');
});
