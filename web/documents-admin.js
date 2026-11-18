/* Documents section: invoices today, contracts later. A list, an editor with a live preview of the page, and the
   defaults (numbering, notes, payment details, logo). The server works out every total; this file only shows them.
   Uses the panel's AdminKit. */
(function(){
var K = window.AdminKit, $ = K.$, api = K.api, esc = K.esc, toast = K.toast, chrome = K.chrome;
var D = { active:false, seq:0, doc:null, form:null, dirty:false, timer:null, pseq:0, screen:"list", q:"", status:"" };

var css = document.createElement("style");
css.textContent = [
".dc-bar{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}.dc-bar input,.dc-bar select{min-height:36px}",
".dc-row{display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;margin-bottom:8px;background:var(--card);cursor:pointer}",
".dc-row:hover{border-color:var(--primary)}.dc-row .no{width:64px;font-weight:600}.dc-row .nm{flex:1;min-width:0}",
".dc-row .nm small{display:block;color:var(--muted);font-size:12px}.dc-row .amt{font-variant-numeric:tabular-nums}",
".dc-row .mn{border:0;background:none;color:var(--fg);cursor:pointer;font-size:18px;min-width:36px;min-height:36px}",
".dc-pill{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;padding:3px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}",
".dc-pill.sent{border-color:var(--primary);color:var(--primary)}.dc-pill.paid{border-color:var(--ok);color:var(--ok)}.dc-pill.void{border-color:var(--bad);color:var(--bad)}",
".dc-edit{display:grid;grid-template-columns:minmax(300px,440px) 1fr;gap:28px;align-items:start}",
"@media(max-width:900px){.dc-edit{grid-template-columns:1fr}}",
".dc-edit .field{max-width:none}.dc-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
".dc-item{display:grid;grid-template-columns:1fr 110px 36px;gap:8px;margin-bottom:8px}.dc-item input{min-height:36px}",
".dc-item button{border:0;background:none;color:var(--muted);cursor:pointer;font-size:18px}",
".dc-tot{margin:14px 0 20px;font-variant-numeric:tabular-nums}.dc-tot div{display:flex;justify-content:space-between;padding:4px 0}",
".dc-tot .t{border-top:1px solid var(--line);margin-top:6px;padding-top:10px;font-weight:700;font-size:18px}",
".dc-prev{background:var(--raised);border-radius:10px;overflow:hidden;position:sticky;top:12px}",
".dc-prev iframe{width:816px;height:1056px;border:0;transform-origin:0 0;display:block}",
".dc-chk{display:flex;gap:8px;align-items:center;margin:0 0 12px;font-size:14px}",
".dc-rng{display:grid;grid-template-columns:1fr 90px;gap:4px 10px;align-items:center}.dc-rng label{grid-column:1/3}.dc-rng input[type=number]{min-height:34px;width:90px}.dc-rng span{display:none}",
".dc-col input{height:36px;width:80px;padding:2px;border:1px solid var(--line);border-radius:6px;background:var(--card)}",
".dc-des{border:1px solid var(--line);border-radius:10px;padding:0 14px;margin-bottom:18px}.dc-des summary{cursor:pointer;padding:12px 0;font-weight:600;font-size:14px}.dc-des[open] summary{margin-bottom:6px}",
".dc-logo{max-width:260px;max-height:80px;display:block;margin:0 0 10px;background:#f5f5ef;padding:8px;border-radius:6px}"
].join("\n");
document.head.appendChild(css);

function req(method, path, data){
  return api("/documents" + path, { method:method, headers:{ "Content-Type":"application/json" }, body: data === undefined ? undefined : JSON.stringify(data) });
}
var STATUS = { draft:"Draft", sent:"Sent", paid:"Paid", void:"Void" };
var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
function longDate(iso){ var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? MONTHS[+m[2]-1] + " " + (+m[3]) + ", " + m[1] : ""; }
/* the same rules as the server (documents/money.mjs) */
function cents(v){ var s = String(v == null ? "" : v).replace(/[\s$,]/g, ""); if (s === "") return 0; return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(parseFloat(s) * 100) : null; }
function fmt(c){ var d = Math.floor(c / 100), r = c % 100; return "$" + d + (r ? "." + (r < 10 ? "0" : "") + r : ""); }
function dollars(c){ return c % 100 ? (c / 100).toFixed(2) : String(c / 100); }
function pct(bp){ return String(+(bp / 100).toFixed(2)); }

/* ---------- design controls (shared by an invoice and the defaults) ---------- */
var DEF_STYLE = { logoShow:true, logoWidth:5, logoX:-0.85, logoY:0.05, topHeight:1.75, title:"INVOICE", titleSize:62, bg:"#f5f5ef", ink:"#000000", rows:3 };
var DESIGN = [
  ["logoShow", "Show the logo", "check"],
  ["logoWidth", "Logo width", "range", 0.5, 8, 0.05, " in"],
  ["logoX", "Logo: left \u2194 right", "range", -2, 4, 0.05, " in"],
  ["logoY", "Logo: up \u2195 down", "range", -1, 3, 0.05, " in"],
  ["topHeight", "Space under the header", "range", 0.8, 4, 0.05, " in"],
  ["title", "Title", "text"],
  ["titleSize", "Title size", "range", 20, 120, 1, " px"],
  ["rows", "Table rows (at least)", "range", 1, 15, 1, ""],
  ["bg", "Page colour", "color"],
  ["ink", "Text colour", "color"]
];
function designHtml(pre, st){
  return DESIGN.map(function(f){
    var id = pre + f[0], v = st[f[0]];
    if (f[2] === "check") return '<label class="dc-chk"><input type="checkbox" id="'+id+'"'+(v ? " checked" : "")+'> '+f[1]+'</label>';
    if (f[2] === "text") return '<div class="field"><label for="'+id+'">'+f[1]+'</label><input type="text" id="'+id+'" maxlength="30" value="'+esc(v)+'"></div>';
    if (f[2] === "color") return '<div class="field dc-col"><label for="'+id+'">'+f[1]+'</label><input type="color" id="'+id+'" value="'+esc(v)+'"></div>';
    return '<div class="field dc-rng"><label for="'+id+'">'+f[1]+'</label><input type="range" id="'+id+'" min="'+f[3]+'" max="'+f[4]+'" step="'+f[5]+'" value="'+v+'">'
      + '<input type="number" id="'+id+'n" min="'+f[3]+'" max="'+f[4]+'" step="'+f[5]+'" value="'+v+'"><span>'+f[6]+'</span></div>';
  }).join("") + '<button type="button" class="btn sm ghost" id="'+pre+'Reset">Reset the design</button>';
}
function wireDesign(pre, st, changed){
  DESIGN.forEach(function(f){
    var el = $(pre + f[0]), nb = $(pre + f[0] + "n");
    function set(v){ st[f[0]] = v; if (f[2] === "range"){ el.value = v; nb.value = v; } changed(); }
    if (f[2] === "check") el.onchange = function(){ set(this.checked); };
    else if (f[2] === "text" || f[2] === "color") el.oninput = function(){ set(this.value); };
    else {
      el.oninput = function(){ set(parseFloat(this.value)); };
      nb.oninput = function(){ var n = parseFloat(this.value); if (!isNaN(n)) set(Math.min(f[4], Math.max(f[3], n))); };
    }
  });
  $(pre + "Reset").onclick = function(){
    Object.keys(DEF_STYLE).forEach(function(k){ st[k] = DEF_STYLE[k]; });
    DESIGN.forEach(function(f){
      var el = $(pre + f[0]); if (f[2] === "check") el.checked = st[f[0]]; else el.value = st[f[0]];
      if (f[2] === "range") $(pre + f[0] + "n").value = st[f[0]];
    });
    changed();
  };
}

function open(){ D.active = true; D.screen = "list"; list(); }
function leave(){
  if (D.screen === "edit" && D.dirty && !confirm("Leave without saving your changes?")) return false;
  D.active = false; D.seq++; clearTimeout(D.timer); D.dirty = false;
}

/* ---------- list ---------- */
function list(){
  D.screen = "list"; D.dirty = false; D.doc = null;
  chrome({ title:"Documents", summary:"Invoices", section:"documents", actions:[
    { label:"Defaults", onClick:settings },
    { label:"New invoice", primary:true, icon:K.lucide("plus", 16), onClick:newInvoice }
  ] });
  var my = ++D.seq;
  $("root").innerHTML = '<div class="wrap"><div class="spin"></div></div>';
  var qs = "?kind=invoice&q=" + encodeURIComponent(D.q) + "&status=" + encodeURIComponent(D.status);
  req("GET", qs).then(function(r){
    if (!D.active || my !== D.seq) return;
    if (!r.ok){ $("root").innerHTML = '<div class="wrap"><p class="empty">'+esc((r.body && r.body.error) || "Could not load documents")+'</p></div>'; return; }
    var docs = r.body.documents;
    $("root").innerHTML = '<div class="wrap"><div class="dc-bar"><input type="search" id="dcQ" placeholder="Search client or number" value="'+esc(D.q)+'">'
      + '<select id="dcS"><option value="">All statuses</option>' + Object.keys(STATUS).map(function(k){ return '<option value="'+k+'"'+(D.status===k?" selected":"")+'>'+STATUS[k]+'</option>'; }).join("") + '</select></div>'
      + (docs.length ? docs.map(function(d){
          return '<div class="dc-row" data-id="'+d.id+'"><span class="no">'+esc(d.number || "—")+'</span><span class="nm">'+esc(d.client || "No client yet")
            + '<small>'+esc(longDate(d.date))+'</small></span><span class="amt">'+fmt(d.total)+'</span><span class="dc-pill '+esc(d.status)+'">'+esc(STATUS[d.status]||d.status)+'</span>'
            + '<button type="button" class="mn" data-mn="'+d.id+'" aria-label="More">⋯</button></div>';
        }).join("") : '<p class="empty">No invoices yet. Choose “New invoice” to make one.</p>') + '</div>';
    var qt; $("dcQ").oninput = function(){ clearTimeout(qt); var v = this.value; qt = setTimeout(function(){ D.q = v; list(); }, 300); };
    $("dcS").onchange = function(){ D.status = this.value; list(); };
    Array.prototype.forEach.call($("root").querySelectorAll(".dc-row"), function(row){
      var d = docs.filter(function(x){ return String(x.id) === row.dataset.id; })[0];
      row.onclick = function(ev){ if (ev.target.closest("[data-mn]")) return; edit(d.id); };
      row.querySelector("[data-mn]").onclick = function(ev){ ev.stopPropagation(); K.popMenu(ev.currentTarget, rowActions(d)); };
    });
  }, function(){ toast("Couldn’t reach the server. Try again."); });
}
function rowActions(d){
  return [
    { label:"Open", run:function(){ edit(d.id); } },
    { label:"Print / PDF", run:function(){ window.open("/admin/documents/" + d.id + "/print", "_blank"); } },
    { label:"Duplicate", run:function(){ dup(d.id); } },
    { label:"Mark sent", run:function(){ status(d.id, "sent", list); } },
    { label:"Mark paid", run:function(){ status(d.id, "paid", list); } },
    { label:"Delete", danger:true, run:function(){ del(d.id, list); } }
  ];
}
function newInvoice(){ req("POST", "", { kind:"invoice" }).then(function(r){ if (r.ok) edit(r.body.id, true); else toast((r.body && r.body.error) || "That didn’t work"); }); }
function dup(id){ req("POST", "/" + id + "/duplicate").then(function(r){ if (r.ok){ toast("Duplicated as #" + r.body.number); edit(r.body.id); } else toast("That didn’t work"); }); }
function status(id, st, done){
  req("POST", "/" + id + "/status", { status:st }).then(function(r){
    if (!r.ok) return toast((r.body && r.body.error) || "That didn’t work");
    toast("Marked " + st.toLowerCase()); done(r.body);
  });
}
function del(id, done){
  if (!confirm("Delete this invoice?")) return;
  req("DELETE", "/" + id).then(function(r){
    if (!r.ok) return toast("That didn’t work");
    done();
    toast("Deleted", { label:"Undo", run:function(){ req("POST", "/" + id + "/restore").then(function(){ toast("Restored"); if (D.active && D.screen === "list") list(); }); } });
  });
}

/* ---------- editor ---------- */
function formOf(d){
  var b = d.body;
  return { number:d.number, client:d.client, email:b.email || "", style:Object.assign({}, DEF_STYLE, b.style), date:d.date, taxPct:pct(b.taxBp), notes:b.notes, payment:b.payment, contact:b.contact,
           items:b.items.map(function(i){ return { desc:i.desc, amount:dollars(i.cents) }; }) };
}
function payload(){
  var f = D.form;
  return { number:f.number, client:f.client, date:f.date, rev:D.doc.rev, body:{ items:f.items, taxBp:Math.round((parseFloat(f.taxPct) || 0) * 100),
           notes:f.notes, payment:f.payment, contact:f.contact, email:f.email, style:f.style } };
}
function edit(id, isNew){
  D.screen = "edit"; D.dirty = false;
  var my = ++D.seq;
  $("root").innerHTML = '<div class="wrap"><div class="spin"></div></div>';
  req("GET", "/" + id).then(function(r){
    if (!D.active || my !== D.seq) return;
    if (!r.ok){ toast("Could not open that invoice"); return list(); }
    D.doc = r.body; D.form = formOf(r.body);
    if (!D.form.items.length) D.form.items.push({ desc:"", amount:"" });
    drawEditor(isNew);
  });
}
function back(){ if (D.dirty && !confirm("Leave without saving your changes?")) return; list(); }
function editorChrome(){
  var d = D.doc;
  chrome({ title:"Invoice " + (D.form.number || ""), summary:STATUS[d.status] || d.status, section:"documents", crumb:"Documents", back:back, actions:[
    { label:"Save", primary:true, id:"dcSave", onClick:save },
    { label:"Print / PDF", onClick:print },
    { label:"Email invoice", onClick:emailIt },
    { label:"Duplicate", onClick:function(){ withSaved(function(){ dup(d.id); }); } },
    { label:"Mark sent", onClick:function(){ status(d.id, "sent", statusDone); } },
    { label:"Mark paid", onClick:function(){ status(d.id, "paid", statusDone); } },
    { label:"Delete", onClick:function(){ del(d.id, function(){ D.dirty = false; list(); }); } }
  ] });
}
function statusDone(doc){ D.doc.rev = doc.rev; D.doc.status = doc.status; editorChrome(); }
function drawEditor(isNew){
  var f = D.form;
  editorChrome();
  $("root").innerHTML = '<div class="wrap"><div class="dc-edit"><div>'
    + '<div class="dc-two"><div class="field"><label for="dcNo">Invoice number</label><input type="text" id="dcNo" value="'+esc(f.number)+'"></div>'
    + '<div class="field"><label for="dcDate">Date</label><input type="date" id="dcDate" value="'+esc(f.date)+'"></div></div>'
    + '<div class="field"><label for="dcClient">Invoice to</label><input type="text" id="dcClient" value="'+esc(f.client)+'" placeholder="Client name"></div>'
    + '<div class="field"><label for="dcEmail">Client email (to email the invoice)</label><input type="email" id="dcEmail" value="'+esc(f.email)+'" placeholder="name@example.com"></div>'
    + '<div class="field"><label>Items</label><div id="dcItems"></div><button type="button" class="btn sm ghost" id="dcAdd">'+K.lucide("plus", 16)+'<span>Add item</span></button></div>'
    + '<div class="field" style="max-width:140px"><label for="dcTax">Tax %</label><input type="text" inputmode="decimal" id="dcTax" value="'+esc(f.taxPct)+'"></div>'
    + '<div class="dc-tot" id="dcTot"></div>'
    + '<div class="field"><label for="dcNotes">Message</label><textarea id="dcNotes" rows="2">'+esc(f.notes)+'</textarea></div>'
    + '<div class="field"><label for="dcPay">Payment information</label><textarea id="dcPay" rows="3">'+esc(f.payment)+'</textarea></div>'
    + '<div class="field"><label for="dcCon">Your name and contact (first line is the name)</label><textarea id="dcCon" rows="4">'+esc(f.contact)+'</textarea></div>'
    + '<details class="dc-des"><summary>Design</summary><div id="dcDes">'+designHtml("dd", f.style)+'</div>'
    + '<p class="empty">Changes here affect this invoice only.</p><button type="button" class="btn sm" id="dcMakeDef" style="margin-bottom:14px">Use this design for new invoices</button></details>'
    + '</div><div class="dc-prev" id="dcPrev"><iframe id="dcFrame" title="Invoice preview" sandbox></iframe></div></div></div>';
  [["dcNo","number"],["dcDate","date"],["dcClient","client"],["dcEmail","email"],["dcTax","taxPct"],["dcNotes","notes"],["dcPay","payment"],["dcCon","contact"]].forEach(function(p){
    $(p[0]).oninput = function(){ f[p[1]] = this.value; changed(); if (p[1] === "number") $("tTitle").textContent = "Invoice " + this.value; };
  });
  $("dcAdd").onclick = function(){ f.items.push({ desc:"", amount:"" }); drawItems(); var l = $("dcItems").querySelectorAll("input"); l[l.length - 2].focus(); changed(); };
  wireDesign("dd", f.style, changed);
  $("dcMakeDef").onclick = function(){
    req("GET", "/settings?kind=invoice").then(function(r){
      var cur = r.body.settings; cur.style = Object.assign({}, f.style);
      return req("PUT", "/settings?kind=invoice", cur);
    }).then(function(r){ toast(r.ok ? "New invoices will start with this design" : "That didn\u2019t work"); });
  };
  drawItems(); totals(); preview();
  if (isNew) $("dcClient").focus();
  if (!D.keys){ D.keys = true; document.addEventListener("keydown", function(ev){
    if (D.active && D.screen === "edit" && (ev.metaKey || ev.ctrlKey) && ev.key === "s"){ ev.preventDefault(); save(); }
  }); }
  window.addEventListener("resize", scale);
}
function drawItems(){
  var f = D.form;
  $("dcItems").innerHTML = f.items.map(function(it, i){
    return '<div class="dc-item"><input type="text" data-d="'+i+'" value="'+esc(it.desc)+'" placeholder="Description" aria-label="Item description">'
      + '<input type="text" inputmode="decimal" data-a="'+i+'" value="'+esc(it.amount)+'" placeholder="0" aria-label="Amount">'
      + '<button type="button" data-x="'+i+'" aria-label="Remove item">×</button></div>';
  }).join("");
  Array.prototype.forEach.call($("dcItems").querySelectorAll("input"), function(inp){
    inp.oninput = function(){
      if (this.dataset.d != null) f.items[+this.dataset.d].desc = this.value; else f.items[+this.dataset.a].amount = this.value;
      changed();
    };
  });
  Array.prototype.forEach.call($("dcItems").querySelectorAll("[data-x]"), function(b){
    b.onclick = function(){ f.items.splice(+b.dataset.x, 1); if (!f.items.length) f.items.push({ desc:"", amount:"" }); drawItems(); changed(); };
  });
}
function sums(){
  var f = D.form, sub = 0, bad = false;
  f.items.forEach(function(i){ var c = cents(i.amount); if (c == null) bad = true; else sub += c; });
  var bp = Math.round((parseFloat(f.taxPct) || 0) * 100), tax = Math.round(sub * bp / 10000);
  return { sub:sub, tax:tax, total:sub + tax, bad:bad };
}
function totals(){
  var s = sums(), f = D.form;
  $("dcTot").innerHTML = '<div><span>Subtotal</span><span>'+fmt(s.sub)+'</span></div><div><span>Tax ('+esc(f.taxPct || "0")+'%)</span><span>'+(s.tax ? fmt(s.tax) : "—")+'</span></div>'
    + '<div class="t"><span>Total</span><span>'+fmt(s.total)+'</span></div>' + (s.bad ? '<p class="empty" style="color:var(--bad)">Check the amounts: numbers only.</p>' : "");
  if ($("dcSave")) $("dcSave").disabled = s.bad;
}
function changed(){ D.dirty = true; totals(); clearTimeout(D.timer); D.timer = setTimeout(preview, 300); }
function preview(){
  var my = ++D.pseq, p = D.screen === "settings" ? samplePayload() : payload();
  if (D.screen === "edit" && sums().bad) return;
  req("POST", "/render", p).then(function(r){
    if (!D.active || (D.screen !== "edit" && D.screen !== "settings") || my !== D.pseq || !r.ok || !$("dcFrame")) return;
    $("dcFrame").srcdoc = r.body.html; scale();
  });
}
function scale(){
  var box = $("dcPrev"), fr = $("dcFrame"); if (!box || !fr) return;
  var k = Math.min(1, box.clientWidth / 816, Math.max(0.3, (window.innerHeight - 40) / 1056));
  fr.style.transform = "scale(" + k + ")"; box.style.height = Math.round(1056 * k) + "px";
  fr.style.marginLeft = Math.max(0, Math.round((box.clientWidth - 816 * k) / 2)) + "px";
}
function save(){
  if (sums().bad) return Promise.resolve(false);
  return req("PUT", "/" + D.doc.id, payload()).then(function(r){
    if (r.status === 409 && r.body && r.body.error === "number_taken"){ toast("Another invoice already has that number"); return false; }
    if (r.status === 409){ toast("Changed somewhere else — reloading"); edit(D.doc.id); return false; }
    if (!r.ok){ toast((r.body && r.body.error) || "That didn’t work"); return false; }
    D.doc = r.body; D.dirty = false; editorChrome(); toast("Saved"); return true;
  }, function(){ toast("Couldn’t reach the server. Try again."); return false; });
}
function withSaved(fn){ if (!D.dirty) return fn(); save().then(function(ok){ if (ok) fn(); }); }
function emailIt(){
  var to = (D.form.email || "").trim();
  if (!to) return toast("Add the client\u2019s email address first");
  if (!confirm("Email invoice " + D.form.number + " to " + to + "?")) return;
  withSaved(function(){
    req("POST", "/" + D.doc.id + "/send").then(function(r){
      if (!r.ok) return toast((r.body && r.body.error) || "That didn\u2019t work");
      D.doc.rev = r.body.doc.rev; D.doc.status = r.body.doc.status; editorChrome(); toast("Sent to " + r.body.to);
    }, function(){ toast("Couldn\u2019t reach the server. Try again."); });
  });
}
function print(){ withSaved(function(){ window.open("/admin/documents/" + D.doc.id + "/print", "_blank"); }); }

/* ---------- defaults and logo ---------- */
/* the defaults screen previews a made-up invoice built from whatever is typed there */
function samplePayload(){
  var f = D.sform || {};
  return { number:f.firstNumber || "001", client:"Client Name", date:new Date().toISOString().slice(0, 10),
    body:{ items:[{ desc:"Event photography", amount:"1750" }, { desc:"Prints", amount:"85" }], taxBp:Math.round((parseFloat(f.taxPct) || 0) * 100),
           notes:f.notes, payment:f.payment, contact:f.contact, style:(D.sform && D.sform.style) } };
}
function settings(){
  D.screen = "settings";
  chrome({ title:"Invoice defaults", section:"documents", crumb:"Documents", back:list, actions:[] });
  $("root").innerHTML = '<div class="wrap"><div class="spin"></div></div>';
  req("GET", "/settings?kind=invoice").then(function(r){
    if (!D.active || D.screen !== "settings") return;
    var s = r.body.settings;
    D.sform = s;
    $("root").innerHTML = '<div class="wrap"><div class="dc-edit"><div>'
      + '<p class="empty">New invoices start from these. Changing them never alters an invoice you already made.</p>'
      + '<div class="field"><label for="sNo">First invoice number (used only when there are no invoices yet)</label><input type="text" id="sNo" value="'+esc(s.firstNumber)+'"></div>'
      + '<div class="field" style="max-width:140px"><label for="sTax">Tax %</label><input type="text" inputmode="decimal" id="sTax" value="'+esc(pct(s.taxBp))+'"></div>'
      + '<div class="field"><label for="sNotes">Message</label><textarea id="sNotes" rows="2">'+esc(s.notes)+'</textarea></div>'
      + '<div class="field"><label for="sPay">Payment information</label><textarea id="sPay" rows="3">'+esc(s.payment)+'</textarea></div>'
      + '<div class="field"><label for="sCon">Your name and contact (first line is the name)</label><textarea id="sCon" rows="4">'+esc(s.contact)+'</textarea></div>'
      + '<h3 style="margin-top:28px">Design</h3><div id="sDes">'+designHtml("sd", s.style)+'</div>'
      + '<button type="button" class="btn" id="sSave" style="margin-top:14px">Save defaults</button>'
      + '<h3 style="margin-top:32px">Logo</h3><p class="empty">Shown at the top left of every invoice. It stays on your server and is never published. PNG, WebP or JPEG, up to 2 MB.</p>'
      + (r.body.hasLogo ? '<img class="dc-logo" id="sLogo" alt="Current logo" src="/api/admin/documents/logo?t='+Date.now()+'">' : "")
      + '<label style="display:flex;gap:8px;align-items:center;margin:0 0 12px"><input type="checkbox" id="sCut"'+(K.cutOutPref() ? " checked" : "")+'> Make the background transparent automatically</label>'
      + '<input type="file" id="sFile" accept="image/png,image/webp,image/jpeg" hidden>'
      + '<button type="button" class="btn ghost" id="sPick">'+(r.body.hasLogo ? "Replace logo" : "Upload logo")+'</button> '
      + (r.body.hasLogo ? '<button type="button" class="btn ghost danger" id="sDel">Remove</button>' : "")
      + '</div><div class="dc-prev" id="dcPrev"><iframe id="dcFrame" title="Invoice preview" sandbox></iframe></div></div></div>';
    var pv = function(){ clearTimeout(D.timer); D.timer = setTimeout(preview, 300); };
    [["sNo","firstNumber"],["sTax","taxPct"],["sNotes","notes"],["sPay","payment"],["sCon","contact"]].forEach(function(p){
      $(p[0]).oninput = function(){ D.sform[p[1]] = this.value; pv(); };
    });
    D.sform.taxPct = pct(s.taxBp); D.sform.firstNumber = s.firstNumber; D.sform.notes = s.notes; D.sform.payment = s.payment; D.sform.contact = s.contact;
    window.addEventListener("resize", scale);
    preview();
    wireDesign("sd", s.style, pv);
    $("sSave").onclick = function(){
      req("PUT", "/settings?kind=invoice", { firstNumber:$("sNo").value, taxBp:Math.round((parseFloat($("sTax").value) || 0) * 100),
        notes:$("sNotes").value, payment:$("sPay").value, contact:$("sCon").value, style:s.style }).then(function(r){ toast(r.ok ? "Saved" : "That didn’t work"); });
    };
    $("sPick").onclick = function(){ $("sFile").click(); };
    $("sCut").onchange = function(){ K.cutOutPref(this.checked); };
    $("sFile").onchange = function(){
      var file = this.files[0]; if (!file) return;
      K.cutOut(file, $("sCut").checked).then(function(c){
        return api("/documents/logo", { method:"POST", headers:{ "Content-Type":c.file.type || "application/octet-stream" }, body:c.file }).then(function(r){
          if (!r.ok) return toast((r.body && r.body.error) || "That didn\u2019t work");
          toast(c.note || "Logo saved"); settings();
        });
      });
    };
    if ($("sDel")) $("sDel").onclick = function(){ api("/documents/logo", { method:"DELETE" }).then(function(){ toast("Logo removed"); settings(); }); };
  });
}

K.addSection("documents", "Documents", K.lucide("file-text"), open, leave, 35);
})();
