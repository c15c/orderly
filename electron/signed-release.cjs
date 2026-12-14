// Opt-in release configuration. Signing/notarization credentials belong in protected secrets.
const config = require('./package.json').build;
const {identity, ...mac} = config.mac;
module.exports = {...config, forceCodeSigning:true, mac:{...mac,notarize:true,target:['dmg','zip']},dmg:{...config.dmg,sign:true}};
