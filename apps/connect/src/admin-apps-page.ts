/** v2.5g Wren Connect → Sign-in apps: paste each provider's client ID / secret (admins only, uses your Wren sign-in). */
export const ADMIN_APPS_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Sign-in apps · JXCode Connect</title>
<style>
body{margin:0;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f2f2f7;color:#1c1c1e}
main{max-width:760px;margin:0 auto;padding:24px 16px 64px}h1{font-size:28px;margin:8px 0 4px}p{color:#6e6e73;margin:0 0 12px}
.card{background:#fff;border-radius:14px;margin:10px 0;padding:14px 16px}.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.name{font-weight:600;flex:1}.pill{font-size:12px;padding:2px 9px;border-radius:99px;background:#e5e5ea;color:#3a3a3c}.on{background:#d1f5dc;color:#116329}.env{background:#e3ecff;color:#1d4ed8}
input{font:inherit;width:100%;box-sizing:border-box;padding:10px 12px;border:0;border-radius:10px;background:rgba(120,120,128,.12);margin-top:8px}
button{font:inherit;font-weight:600;border:0;border-radius:10px;padding:9px 14px;background:#0a84ff;color:#fff;cursor:pointer}button.g{background:#e5e5ea;color:#1c1c1e}
code{background:#e5e5ea;padding:2px 6px;border-radius:6px;font-size:13px;word-break:break-all}.err{color:#d70015}.ok{color:#116329}form{display:none}form.open{display:block}
</style></head><body><main>
<h1>Sign-in apps</h1><p>Register JXCode with each service, then enter its client ID and secret. Settings are encrypted on this server and take effect immediately.</p>
<div class="card"><div>Redirect / callback URL for every service:</div><div class="row" style="margin-top:6px"><code id="cb"></code><button class="g" id="copy">Copy</button></div></div>
<div id="msg"></div><div id="list"></div></main>
<script>
var S=null;try{S=JSON.parse(localStorage.getItem("nb.account")||"null")}catch(e){}
var tok=S&&S.session,msg=document.getElementById("msg"),list=document.getElementById("list");
function say(t,c){msg.innerHTML='<div class="card '+(c||"")+'">'+t+'</div>'}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return"&#"+c.charCodeAt(0)+";"})}
function api(m,p,b){return fetch("/admin/apps"+p,{method:m,headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.message||r.status);return j})})}
function load(){api("GET","/list").then(function(j){document.getElementById("cb").textContent=j.redirectUri;var n=j.apps.filter(function(a){return a.source}).length;
list.innerHTML='<p>'+n+' of '+j.apps.length+' set up.</p>'+j.apps.map(function(a){var st=a.source==="env"?'<span class="pill env">in .env</span>':a.source?'<span class="pill on">on</span>':'<span class="pill">not set</span>';
return '<div class="card" data-app="'+a.id+'"><div class="row"><span class="name">'+esc(a.name)+'</span>'+st+(a.source==="env"?'':'<button class="g" data-edit="'+a.id+'">'+(a.source?"Change":"Set up")+'</button>')+(a.source==="saved"?'<button class="g" data-del="'+a.id+'">Remove</button>':'')+'</div>'+
'<form data-form="'+a.id+'"><input name="clientId" aria-label="'+esc(a.name)+' client ID" placeholder="Client ID" autocomplete="off" value="'+esc(a.clientId||"")+'"><input name="clientSecret" aria-label="'+esc(a.name)+' client secret" placeholder="Client secret" type="password" autocomplete="off"><input name="scopes" aria-label="'+esc(a.name)+' scopes" placeholder="Scopes (leave empty for Wren\\'s: '+esc(a.scopes.join(" "))+')"><div class="row" style="margin-top:10px"><button type="submit">Save</button></div></form></div>'}).join("")}).catch(function(e){say(esc(e.message),"err")})}
document.getElementById("copy").onclick=function(){navigator.clipboard&&navigator.clipboard.writeText(document.getElementById("cb").textContent)};
list.onclick=function(e){var t=e.target,id=t.getAttribute("data-edit"),d=t.getAttribute("data-del");if(id){document.querySelector('[data-form="'+id+'"]').classList.toggle("open")}
if(d&&confirm("Remove this sign-in app?"))api("DELETE","/"+d).then(function(){say("Removed.","ok");load()}).catch(function(e){say(esc(e.message),"err")})};
list.onsubmit=function(e){e.preventDefault();var f=e.target,id=f.getAttribute("data-form"),b={clientId:f.clientId.value,clientSecret:f.clientSecret.value};if(f.scopes.value.trim())b.scopes=f.scopes.value;
api("PUT","/"+id,b).then(function(){say(esc(id)+" saved and live.","ok");load()}).catch(function(e){say(esc(e.message),"err")})};
if(!tok)say('Sign in to JXCode in this browser first (<a href="/">open JXCode</a>), then come back.',"err");else load();
</script></body></html>`;
