/** v2.8a Wren Connect → Access (/admin): invite links, the account cap, who can sign up and how. Admins only. */
export const ADMIN_ACCESS_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Access · JXCode admin</title>
<style>
:root{color-scheme:light dark}
body{margin:0;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",Roboto,sans-serif;background:#f2f2f7;color:#1c1c1e}
main{max-width:860px;margin:0 auto;padding:24px 16px 64px}h1{font-size:30px;margin:8px 0 2px;font-weight:800}h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:#6e6e73;margin:22px 4px 6px;font-weight:600}p{color:#6e6e73;margin:0 0 12px}
.card{background:#fff;border-radius:16px;margin:8px 0;padding:14px 16px}.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.grow{flex:1;min-width:0}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.stat b{display:block;font-size:26px;font-weight:800}.stat span{color:#6e6e73;font-size:13px}
.bar{height:8px;border-radius:99px;background:#e5e5ea;overflow:hidden;margin-top:8px}.bar i{display:block;height:100%;background:#0a84ff;border-radius:99px}
label.f{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #e5e5ea}label.f:last-child{border-bottom:0}label.f span{flex:1}label.f small{display:block;color:#6e6e73}
input,select{font:inherit;box-sizing:border-box;padding:9px 12px;border:0;border-radius:10px;background:rgba(120,120,128,.12);color:inherit}input[type=number]{width:110px}input.w{width:100%}input[type=checkbox]{width:22px;height:22px;accent-color:#34c759}
button{font:inherit;font-weight:600;border:0;border-radius:10px;padding:9px 14px;background:#0a84ff;color:#fff;cursor:pointer;min-height:38px}button.g{background:#e5e5ea;color:#1c1c1e}button.r{background:#ffe5e5;color:#d70015}button:active{transform:scale(.98)}
code{background:#e5e5ea;padding:2px 6px;border-radius:6px;font-size:13px;word-break:break-all}.pill{font-size:12px;padding:2px 9px;border-radius:99px;background:#e5e5ea;color:#3a3a3c;white-space:nowrap}.on{background:#d1f5dc;color:#116329}.off{background:#ffe5e5;color:#d70015}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:8px 6px;border-bottom:1px solid #e5e5ea;vertical-align:middle}th{color:#6e6e73;font-weight:600;font-size:12px}.muted{color:#6e6e73}
.err{color:#d70015}.ok{color:#116329}#made textarea{width:100%;box-sizing:border-box;min-height:90px;font:13px ui-monospace,Menlo,monospace;border:0;border-radius:10px;padding:10px;background:rgba(120,120,128,.12);color:inherit}
@media (prefers-color-scheme:dark){body{background:#000;color:#f2f2f7}.card{background:#1c1c1e}label.f,td,th{border-color:#38383a}button.g,code,.pill{background:#2c2c2e;color:#f2f2f7}.bar{background:#2c2c2e}}
</style></head><body><main>
<h1>Access</h1><p>Manage JXCode invites, the account limit, and sign-in methods.</p>
<div id="msg"></div><div id="app"></div></main>
<script>
var S=null;try{S=JSON.parse(localStorage.getItem("nb.account")||"null")}catch(e){}
var tok=S&&S.session,msg=document.getElementById("msg"),app=document.getElementById("app"),st=null;
function say(t,c){msg.innerHTML=t?'<div class="card '+(c||"")+'">'+t+'</div>':"";if(t)window.scrollTo(0,0)}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return"&#"+c.charCodeAt(0)+";"})}
function day(t){return t?new Date(t).toLocaleDateString():"never"}
function api(m,p,b){return fetch("/admin/access"+p,{method:m,headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},body:b?JSON.stringify(b):undefined}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.message||r.status);return j})})}
function copy(t,b){if(navigator.clipboard)navigator.clipboard.writeText(t);if(b){var o=b.textContent;b.textContent="Copied";setTimeout(function(){b.textContent=o},1200)}}
function render(){var s=st.settings,cap=s.maxUsers,pct=cap?Math.min(100,Math.round(st.users*100/cap)):0;
var h='<div class="stats"><div class="card stat"><b>'+st.users+(cap?' <span>/ '+cap+'</span>':'')+'</b><span>accounts'+(cap?' · '+pct+'% full':' · no limit')+'</span>'+(cap?'<div class="bar"><i style="width:'+pct+'%"></i></div>':'')+'</div>'+
'<div class="card stat"><b>'+st.invites.filter(function(i){return !i.disabled&&i.uses<i.maxUses}).length+'</b><span>admin invite links open</span></div>'+
'<div class="card stat"><b>'+st.userInvites+'</b><span>links people can pass on</span></div>'+
'<div class="card stat"><b>'+(st.mail?'<span class="pill on">on</span>':'<span class="pill off">off</span>')+'</b><span>'+(st.mail?'sign-up emails are sending':'set WREN_SMTP_* in .env so codes can be emailed')+'</span></div></div>';
h+='<h2>Sign-up rules</h2><form class="card" id="set">'+
'<label class="f"><span>Invite-only<small>New accounts need an invite code</small></span><input type="checkbox" name="inviteOnly"'+(s.inviteOnly?' checked':'')+'></label>'+
'<label class="f"><span>Email sign-up<small>Turn off to pause all new sign-ups</small></span><input type="checkbox" name="emailSignup"'+(s.emailSignup?' checked':'')+'></label>'+
'<label class="f"><span>Account limit<small>Maximum JXCode accounts (0 = no limit)</small></span><input type="number" min="0" name="maxUsers" value="'+s.maxUsers+'"></label>'+
'<label class="f"><span>Invites per person<small>Links each invited person can pass on</small></span><input type="number" min="0" max="50" name="perUserInvites" value="'+s.perUserInvites+'"></label>'+
'<label class="f"><span>Sign in with Google<small>Admins only keeps Google for you while the batches run</small></span><select name="google"><option value="admins"'+(s.google==="admins"?' selected':'')+'>Admins only</option><option value="everyone"'+(s.google==="everyone"?' selected':'')+'>Everyone</option></select></label>'+
'<label class="f"><span>Sign in with LINUX DO<small>Needs the LINUX DO Connect app (Sign-in apps page or .env)</small></span><input type="checkbox" name="linuxdo"'+(s.linuxdo?' checked':'')+'></label>'+
'<label class="f"><span>LINUX DO members skip the invite<small>Off = they need an invite like everyone else</small></span><input type="checkbox" name="linuxdoNoInvite"'+(s.linuxdoNoInvite?' checked':'')+'></label>'+
'<label class="f"><span>Lowest LINUX DO trust level<small>0 to 4, for new accounts</small></span><input type="number" min="0" max="4" name="linuxdoMinTrust" value="'+s.linuxdoMinTrust+'"></label>'+
'<label class="f"><span>Email domains<small>Only these can sign up with a password</small></span><input name="domains" value="'+esc(s.domains.join(", "))+'" style="width:220px"></label>'+
'<div class="row" style="margin-top:10px"><button type="submit">Save rules</button></div></form>';
h+='<h2>Make invite links</h2><form class="card" id="mk"><div class="row"><label>How many links <input type="number" min="1" max="200" name="count" value="10"></label><label>Uses each <input type="number" min="1" name="uses" value="1"></label><label>Expires in days <input type="number" min="0" name="days" value="0" title="0 = never"></label></div>'+
'<input class="w" name="note" placeholder="Note (e.g. LINUX DO batch 1)" style="margin-top:10px"><div class="row" style="margin-top:10px"><button type="submit">Make links</button><span class="muted">One link with many uses also works for a whole batch.</span></div><div id="made"></div></form>';
h+='<h2>Admin invite links</h2><div class="card">'+(st.invites.length?'<table><tr><th>Code</th><th>Used</th><th>Note</th><th>Expires</th><th></th></tr>'+st.invites.map(function(i){var dead=i.disabled||i.uses>=i.maxUses||(i.expires&&i.expires<Date.now());
return '<tr><td><code>'+esc(i.code)+'</code></td><td>'+i.uses+' / '+i.maxUses+'</td><td class="muted">'+esc(i.note)+'</td><td class="muted">'+(i.expires?day(i.expires):"never")+'</td><td style="text-align:right;white-space:nowrap">'+(i.disabled?'<span class="pill off">off</span>':dead?'<span class="pill">used up</span>':'<button class="g" data-copy="'+esc(i.link)+'">Copy link</button> <button class="r" data-off="'+esc(i.code)+'">Turn off</button>')+'</td></tr>'}).join("")+'</table>':'<p style="margin:0">No invite links yet.</p>')+'</div>';
h+='<h2>People ('+st.users+')</h2><div class="card"><table><tr><th>Email</th><th>Signs in with</th><th>Joined</th><th>Invited by</th><th></th></tr>'+st.recent.map(function(u){return '<tr><td>'+esc(u.email)+(u.name?'<div class="muted">'+esc(u.name)+'</div>':'')+'</td><td>'+(u.provider==="email"?"password":u.provider==="linuxdo"?"LINUX DO":esc(u.provider))+'</td><td class="muted">'+day(u.created)+'</td><td class="muted">'+esc(u.invitedBy||"—")+'</td><td style="text-align:right"><button class="g" data-grant="'+esc(u.id)+'" title="Give this person one more invite link">+1 invite</button></td></tr>'}).join("")+'</table></div>';
app.innerHTML=h}
function load(){api("GET","/state").then(function(j){st=j;render()}).catch(function(e){say(esc(e.message),"err")})}
app.onsubmit=function(e){e.preventDefault();var f=e.target;
if(f.id==="set")api("PUT","/settings",{inviteOnly:f.inviteOnly.checked,emailSignup:f.emailSignup.checked,maxUsers:+f.maxUsers.value,perUserInvites:+f.perUserInvites.value,google:f.google.value,domains:f.domains.value,linuxdo:f.linuxdo.checked,linuxdoNoInvite:f.linuxdoNoInvite.checked,linuxdoMinTrust:+f.linuxdoMinTrust.value}).then(function(){say("Rules saved. They work at once.","ok");load()}).catch(function(e){say(esc(e.message),"err")});
if(f.id==="mk")api("POST","/invites",{count:+f.count.value,uses:+f.uses.value,days:+f.days.value,note:f.note.value}).then(function(j){var t=j.invites.map(function(i){return i.link}).join("\\n");st=null;api("GET","/state").then(function(s){st=s;render();document.getElementById("made").innerHTML='<p class="ok" style="margin:12px 0 6px">'+j.invites.length+' link'+(j.invites.length>1?'s':'')+' made:</p><textarea readonly>'+esc(t)+'</textarea><div class="row" style="margin-top:6px"><button type="button" class="g" id="copyall">Copy all</button></div>';document.getElementById("copyall").onclick=function(){copy(t,this)}})}).catch(function(e){say(esc(e.message),"err")})};
app.onclick=function(e){var t=e.target,c=t.getAttribute("data-copy"),o=t.getAttribute("data-off"),g=t.getAttribute("data-grant");
if(c)copy(c,t);if(o&&confirm("Turn off this invite link? Nobody new can use it."))api("DELETE","/invites/"+encodeURIComponent(o)).then(load).catch(function(e){say(esc(e.message),"err")});
if(g)api("POST","/users/"+encodeURIComponent(g)+"/invites",{n:1}).then(function(){say("Gave them one more invite link.","ok");load()}).catch(function(e){say(esc(e.message),"err")})};
if(!tok)say('Sign in to JXCode in this browser first (<a href="/">open JXCode</a>), then come back.',"err");else load();
</script></body></html>`;
