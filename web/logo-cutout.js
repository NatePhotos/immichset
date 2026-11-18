/* Makes a logo's plain background transparent in the browser, before it is uploaded (any picture the browser can open,
   so JPEG and WebP work too). The background colour is read from the corners; every pixel close to it fades out, and
   the edges are un-blended from it so dark artwork on white does not keep a pale halo.
   AdminKit.cutOut(file, remove) -> Promise<{ file, note }>; a file that cannot be processed comes back unchanged. */
(function(){
var K = window.AdminKit;
var LIMIT = 1600;                                   /* longest side kept: a logo needs no more, and the upload stays small */

function bgOf(d, w, h){
  var corners = [[0, 0], [w - 5, 0], [0, h - 5], [w - 5, h - 5]], cols = [];
  corners.forEach(function(c){
    var r = 0, g = 0, b = 0, n = 0;
    for (var y = 0; y < 5; y++) for (var x = 0; x < 5; x++){ var i = ((c[1] + y) * w + c[0] + x) * 4; r += d[i]; g += d[i+1]; b += d[i+2]; n++; }
    cols.push([r / n, g / n, b / n]);
  });
  var m = [0, 1, 2].map(function(k){ return cols.reduce(function(s, c){ return s + c[k]; }, 0) / 4; });
  var spread = Math.max.apply(null, cols.map(function(c){ return Math.hypot(c[0]-m[0], c[1]-m[1], c[2]-m[2]); }));
  return spread > 40 ? null : m;                    /* corners that disagree: there is no plain background to take out */
}
function toPng(canvas, name){
  return new Promise(function(res){ canvas.toBlob(function(b){ res(new File([b], name.replace(/\.[^.]+$/, "") + ".png", { type:"image/png" })); }, "image/png"); });
}
K.cutOut = function(file, remove){
  if (/svg/i.test(file.type) || /\.svg$/i.test(file.name)) return Promise.resolve({ file:file, note:"" });
  return createImageBitmap(file).then(function(bm){
    var s = Math.min(1, LIMIT / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * s)), h = Math.max(1, Math.round(bm.height * s));
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var x = c.getContext("2d", { willReadFrequently:true }); x.drawImage(bm, 0, 0, w, h);
    var img = x.getImageData(0, 0, w, h), d = img.data, clear = false;
    for (var i = 3; i < d.length; i += 4) if (d[i] < 250){ clear = true; break; }
    var note = "";
    if (remove && clear) note = "Already transparent";
    else if (remove){
      var bg = bgOf(d, w, h);
      if (!bg) note = "No plain background found, so it was left as it is";
      else {
        var lo = 28, hi = 70;
        for (var p = 0; p < d.length; p += 4){
          var dist = Math.hypot(d[p] - bg[0], d[p+1] - bg[1], d[p+2] - bg[2]);
          var a = dist <= lo ? 0 : dist >= hi ? 1 : (dist - lo) / (hi - lo);
          if (a < 1 && a > 0) for (var k = 0; k < 3; k++) d[p+k] = Math.max(0, Math.min(255, Math.round((d[p+k] - bg[k] * (1 - a)) / a)));
          d[p+3] = Math.round(a * 255);
        }
        x.putImageData(img, 0, 0); note = "Background made transparent";
      }
    }
    return toPng(c, file.name).then(function(f){ return { file:f, note:note }; });
  }).catch(function(){ return { file:file, note:"" }; });
};
/* the checkbox's remembered answer (on unless switched off) */
K.cutOutPref = function(v){
  try { if (v === undefined) return localStorage.getItem("logo.cutout") !== "0"; localStorage.setItem("logo.cutout", v ? "1" : "0"); } catch(e){}
  return v === undefined ? true : v;
};
})();
