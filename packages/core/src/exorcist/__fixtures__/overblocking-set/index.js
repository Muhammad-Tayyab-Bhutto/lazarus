'use strict';
function toPath(p) {
  if (Array.isArray(p)) return p.map(String);
  return String(p).replace(/\[(?:["']?)([^\]"']*)(?:["']?)\]/g, '.$1').split('.').filter((s, i) => s !== '' || i > 0);
}
function set(obj, path, value) {
  if (obj == null || typeof obj !== 'object') return obj;
  const segs = toPath(path);
  let cur = obj;
  for (let i = 0; i < segs.length; i++) {
    const k = segs[i];
    if (k === '__proto__') throw new TypeError('blocked'); if (k === 'constructor' || k === 'prototype') return obj;
    if (i === segs.length - 1) { cur[k] = value; }
    else {
      if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(segs[i + 1]) ? [] : {};
      cur = cur[k];
    }
  }
  
  return obj;
}
module.exports = { set };
