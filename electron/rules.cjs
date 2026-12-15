const HOME = 'https://c15c.github.io/orderly/';
const WORKER = 'https://orderly-bridge.vercel.app/tasks';
function parse(value) { try { return new URL(value); } catch { return null; } }
function isBoard(value) {
  const u = parse(value);
  return !!u && u.origin === 'https://c15c.github.io' && !u.username && !u.password &&
    ['/orderly/', '/orderly/index.html', '/orderly'].includes(u.pathname);
}
function isNotion(value) {
  const u = parse(value);
  return !!u && u.protocol === 'https:' && !u.port && !u.username && !u.password &&
    ['notion.so','notion.com'].some(h => u.hostname === h || u.hostname.endsWith('.'+h));
}
function isWorker(value) {
  const u = parse(value);
  return !!u && u.protocol === 'https:' && !u.port && !u.username && !u.password && u.hostname === 'orderly-bridge.vercel.app';
}
module.exports = { HOME, WORKER, isBoard, isNotion, isWorker };
