import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { URL } from "node:url";
import type { Client } from "discord.js";
import { prisma, logger } from "./index.js";
import { config } from "./config.js";

type Session = { userId: string; username: string; accessToken: string; expiresAt: number };
const sessions = new Map<string, Session>();
const states = new Map<string, number>();
const COOKIE_SECURE = config.NODE_ENV === "production";
const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${COOKIE_SECURE ? "; Secure" : ""}`;
const clearCookie = (name: string) => `${name}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${COOKIE_SECURE ? "; Secure" : ""}`;
const html = (s: string) => s.replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]!);
function send(res: ServerResponse, status: number, body: string, type = "application/json"): void {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "same-origin", "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" });
  res.end(body);
}
function cookies(req: IncomingMessage): Record<string,string> {
  return Object.fromEntries((req.headers.cookie ?? "").split(";").map(v=>v.trim()).filter(Boolean).map(v=>{const i=v.indexOf("=");return [v.slice(0,i),v.slice(i+1)];}));
}
async function body(req: IncomingMessage): Promise<any> {
  let raw=""; for await (const chunk of req) { raw += chunk; if(raw.length>16_384) throw new Error("Request body too large"); }
  return raw ? JSON.parse(raw) : {};
}
async function discord(path: string, token?: string, init?: RequestInit): Promise<any> {
  const response = await fetch("https://discord.com/api/v10"+path, { ...init, headers: { ...(init?.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.body ? { "Content-Type":"application/x-www-form-urlencoded" } : {}) } });
  if (!response.ok) throw new Error(`Discord API returned ${response.status}`);
  return response.json();
}
async function authorizedGuilds(session: Session, client: Client): Promise<any[]> {
  const rows = await discord("/users/@me/guilds", session.accessToken);
  return rows.filter((g:any)=> (g.owner || (BigInt(g.permissions ?? "0") & 0x20n) === 0x20n) && client.guilds.cache.has(g.id))
    .map((g:any)=>({id:g.id,name:g.name,icon:g.icon}));
}
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polaris Control</title><style>
:root{color-scheme:dark;--bg:#080d18;--panel:#101a2a;--line:#24344d;--text:#edf5ff;--muted:#91a6c1;--ice:#91c9ff;--danger:#ff8585}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 20% 0%,#142844 0,transparent 45%),var(--bg);color:var(--text);font:15px Inter,ui-sans-serif,system-ui,sans-serif}.wrap{max-width:980px;margin:0 auto;padding:36px 20px}.top{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:28px}.brand{font-size:22px;font-weight:750;letter-spacing:.02em}.sub{color:var(--muted);margin-top:5px}.panel{background:rgba(16,26,42,.94);border:1px solid var(--line);border-radius:16px;padding:22px;margin:16px 0;box-shadow:0 18px 50px #0003}.row{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:15px 0;border-bottom:1px solid var(--line)}.row:last-child{border:0}.field{display:flex;flex-direction:column;gap:7px;min-width:190px}label{font-weight:600}small,.hint{color:var(--muted)}input,select{background:#0a1321;color:var(--text);border:1px solid #344a68;border-radius:9px;padding:10px 12px;font:inherit;max-width:240px;width:100%}button,.login{background:var(--ice);color:#071322;border:0;border-radius:9px;padding:11px 17px;font-weight:750;cursor:pointer;text-decoration:none;display:inline-block}button.secondary{background:#1c2b40;color:var(--text);border:1px solid #344a68}.status{color:var(--ice);font-size:13px;min-height:20px}.hidden{display:none}.warning{color:#ffc68b}.foot{color:var(--muted);font-size:12px;margin-top:28px}@media(max-width:640px){.top,.row{align-items:stretch;flex-direction:column}.field{width:100%}input,select{max-width:none}}
</style></head><body><main class="wrap"><header class="top"><div><div class="brand">POLARIS <span style="color:var(--ice)">CONTROL</span></div><div class="sub">Server configuration and security console</div></div><a id="logout" class="login hidden" href="/auth/logout">Sign out</a></header>
<section id="login" class="panel"><h1>Server control panel</h1><p class="sub">Sign in with Discord. Only servers where you have Manage Server and Polaris is installed will appear.</p><a class="login" href="/auth/login">Continue with Discord</a></section>
<section id="app" class="hidden"><div class="panel"><div class="field"><label for="guild">Select server</label><select id="guild"></select></div></div>
<div class="panel"><h2>Security controls</h2><div class="row"><div><label>Anti-raid protection</label><div class="hint">Detects sudden join bursts and raises server verification.</div></div><input id="raidProtectionEnabled" type="checkbox"></div>
<div class="row"><div><label>Join threshold</label><div class="hint">Number of joins inside the rolling time window.</div></div><div class="field"><input id="raidJoinThreshold" type="number" min="3" max="30"></div></div>
<div class="row"><div><label>Join window (seconds)</label><div class="hint">Rolling detection interval.</div></div><div class="field"><input id="raidWindowSeconds" type="number" min="5" max="120"></div></div>
<div class="row"><div><label>Anti-nuke protection</label><div class="hint">Detects repeated destructive audit-log actions and quarantines the actor.</div></div><input id="antiNukeEnabled" type="checkbox"></div>
<div class="row"><div><label>Destructive action threshold</label><div class="hint">Events by one actor inside the rolling window.</div></div><div class="field"><input id="antiNukeThreshold" type="number" min="2" max="10"></div></div>
<div class="row"><div><label>Audit window (seconds)</label><div class="hint">Rolling anti-nuke detection interval.</div></div><div class="field"><input id="antiNukeWindowSeconds" type="number" min="5" max="60"></div></div>
<div class="row"><div><label>Moderation log channel ID</label><div class="hint">Where security incidents are reported. Leave empty to disable alerts.</div></div><div class="field"><input id="logChannelId" type="text" maxlength="24" placeholder="Discord channel ID"></div></div>
<p class="status" id="status"></p><button id="save">Save security settings</button></div>
<div class="panel"><h2>Protection behavior</h2><p class="hint">Raid response increases the server verification requirement to High and notifies staff. Anti-nuke response removes the actor's assignable roles and applies a timeout when possible. The bot cannot override the server owner, higher roles, or Discord permission limits.</p><p class="warning">Keep a trusted administrator account and test in a private server before enabling automatic responses.</p></div></section><p class="foot">Polaris SMP · Access is checked against Discord OAuth and current server permissions. Sessions are temporary and held in memory.</p></main>
<script>
const $=id=>document.getElementById(id);let guilds=[];
async function api(path,opts={}){const r=await fetch(path,{credentials:"same-origin",...opts,headers:{"Content-Type":"application/json",...(opts.headers||{})}});if(r.status===401){location.href="/auth/login";throw Error("Session expired");}const d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d}
async function load(){try{const me=await api("/api/me");$("login").classList.add("hidden");$("app").classList.remove("hidden");$("logout").classList.remove("hidden");guilds=me.guilds;$("guild").replaceChildren(...guilds.map(g=>{const o=document.createElement("option");o.value=g.id;o.textContent=g.name;return o}));if(guilds.length)await settings()}catch(e){if(e.message!=="Session expired"){$("status").textContent=e.message}}}
async function settings(){const g=$("guild").value;if(!g)return;const d=await api("/api/guild/"+g+"/settings");for(const k of ["raidProtectionEnabled","antiNukeEnabled"])$(k).checked=d[k];for(const k of ["raidJoinThreshold","raidWindowSeconds","antiNukeThreshold","antiNukeWindowSeconds","logChannelId"])$(k).value=d[k]??""}
$("guild").addEventListener("change",()=>settings().catch(e=>$("status").textContent=e.message));
$("save").addEventListener("click",async()=>{const g=$("guild").value;if(!g)return;const data={raidProtectionEnabled:$("raidProtectionEnabled").checked,antiNukeEnabled:$("antiNukeEnabled").checked,raidJoinThreshold:Number($("raidJoinThreshold").value),raidWindowSeconds:Number($("raidWindowSeconds").value),antiNukeThreshold:Number($("antiNukeThreshold").value),antiNukeWindowSeconds:Number($("antiNukeWindowSeconds").value),logChannelId:$("logChannelId").value.trim()||null};try{await api("/api/guild/"+g+"/settings",{method:"PUT",body:JSON.stringify(data)});$("status").textContent="Settings saved."}catch(e){$("status").textContent=e.message}});
load();
</script></body></html>`;
export function startDashboard(client: Client): void {
  const clientSecret = config.DASHBOARD_CLIENT_SECRET;
  const redirectUri = config.DASHBOARD_REDIRECT_URI;
  if (!clientSecret || !redirectUri) {
    logger.warn("Dashboard disabled: configure DASHBOARD_CLIENT_SECRET and DASHBOARD_REDIRECT_URI");
    return;
  }
  const server=createServer(async(req,res)=>{
    try {
      if (["POST","PUT","PATCH","DELETE"].includes(req.method??"")) {
        const origin=req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) { send(res,403,JSON.stringify({error:"Cross-origin request rejected"})); return; }
      }
      const url=new URL(req.url??"/","http://localhost");
      if(req.method==="GET" && url.pathname==="/health"){send(res,200,JSON.stringify({ok:true}),"application/json");return;}
      if(req.method==="GET" && url.pathname==="/auth/login"){
        const state=randomBytes(24).toString("hex");states.set(state,Date.now()+600_000);
        const auth=new URL("https://discord.com/oauth2/authorize");auth.searchParams.set("client_id",config.DISCORD_CLIENT_ID);auth.searchParams.set("redirect_uri",config.DASHBOARD_REDIRECT_URI);auth.searchParams.set("response_type","code");auth.searchParams.set("scope","identify guilds");auth.searchParams.set("state",state);
        res.writeHead(302,{"location":auth.toString(),"set-cookie":cookie("polaris_oauth_state",state,600),"cache-control":"no-store"});res.end();return;
      }
      if(req.method==="GET" && url.pathname==="/auth/callback"){
        const state=url.searchParams.get("state")??"",code=url.searchParams.get("code")??"",saved=cookies(req).polaris_oauth_state??"";
        const valid=state.length===saved.length && state.length>0 && timingSafeEqual(Buffer.from(state),Buffer.from(saved)) && (states.get(state)??0)>Date.now();
        states.delete(state);if(!valid||!code){send(res,400,"Invalid OAuth state. Restart sign-in.","text/plain");return;}
        const form=new URLSearchParams({client_id:config.DISCORD_CLIENT_ID,client_secret:config.DASHBOARD_CLIENT_SECRET,grant_type:"authorization_code",code,redirect_uri:config.DASHBOARD_REDIRECT_URI});
        const tokenData=await discord("/oauth2/token",undefined,{method:"POST",body:form});
        const user=await discord("/users/@me",tokenData.access_token);
        const sid=randomBytes(32).toString("hex");sessions.set(sid,{userId:user.id,username:user.username,accessToken:tokenData.access_token,expiresAt:Date.now()+Math.min(tokenData.expires_in??3600,3600)*1000});
        res.writeHead(302,{"location":"/","set-cookie":[cookie("polaris_session",sid,3600),clearCookie("polaris_oauth_state")],"cache-control":"no-store"});res.end();return;
      }
      if(req.method==="GET" && url.pathname==="/auth/logout"){const sid=cookies(req).polaris_session??"";sessions.delete(sid);res.writeHead(302,{"location":"/","set-cookie":clearCookie("polaris_session")});res.end();return;}
      if(req.method==="GET" && url.pathname==="/"){send(res,200,page,"text/html; charset=utf-8");return;}
      const sid=cookies(req).polaris_session??"",session=sessions.get(sid);
      if(!session||session.expiresAt<Date.now()){if(sid)sessions.delete(sid);send(res,401,JSON.stringify({error:"Sign in required"}));return;}
      if(req.method==="GET" && url.pathname==="/api/me"){const guilds=await authorizedGuilds(session,client);send(res,200,JSON.stringify({user:{id:session.userId,username:session.username},guilds}));return;}
      const match=url.pathname.match(/^\/api\/guild\/(\d+)\/settings$/);
      if(match && (req.method==="GET"||req.method==="PUT")){
        const guildId=match[1]!;
        const guilds=await authorizedGuilds(session,client);
        if(!guilds.some(g=>g.id===guildId)){send(res,403,JSON.stringify({error:"Manage Server permission and bot membership are required"}));return;}
        const guild=client.guilds.cache.get(guildId)!;
        const current=await prisma.guildConfig.upsert({where:{id:guildId},create:{id:guildId},update:{}});
        if(req.method==="GET"){send(res,200,JSON.stringify({raidProtectionEnabled:current.raidProtectionEnabled,raidJoinThreshold:current.raidJoinThreshold,raidWindowSeconds:current.raidWindowSeconds,antiNukeEnabled:current.antiNukeEnabled,antiNukeThreshold:current.antiNukeThreshold,antiNukeWindowSeconds:current.antiNukeWindowSeconds,logChannelId:current.logChannelId}));return;}
        const data=await body(req);
        const int=(key:string,min:number,max:number)=>{const n=data[key];if(!Number.isInteger(n)||n<min||n>max)throw new Error(`Invalid ${key}`);return n;};
        if(typeof data.raidProtectionEnabled!=="boolean"||typeof data.antiNukeEnabled!=="boolean")throw new Error("Protection toggles must be boolean");
        const logChannelId=data.logChannelId===null||data.logChannelId===""?null:data.logChannelId;
        if(logChannelId!==null && (typeof logChannelId!=="string"||!/^\d{17,20}$/.test(logChannelId)))throw new Error("Invalid log channel ID");
        if(logChannelId){const ch=await guild.channels.fetch(logChannelId).catch(()=>null);if(!ch?.isTextBased())throw new Error("Log channel must be a text channel in this server");}
        const updated=await prisma.guildConfig.update({where:{id:guildId},data:{raidProtectionEnabled:data.raidProtectionEnabled,raidJoinThreshold:int("raidJoinThreshold",3,30),raidWindowSeconds:int("raidWindowSeconds",5,120),antiNukeEnabled:data.antiNukeEnabled,antiNukeThreshold:int("antiNukeThreshold",2,10),antiNukeWindowSeconds:int("antiNukeWindowSeconds",5,60),logChannelId}});
        send(res,200,JSON.stringify({ok:true,updatedAt:updated.updatedAt}));return;
      }
      send(res,404,JSON.stringify({error:"Not found"}));
    } catch(error){logger.warn({error},"Dashboard request failed");send(res,400,JSON.stringify({error:error instanceof Error?error.message:"Request failed"}));}
  });
  const cleanup=setInterval(()=>{const now=Date.now();for(const [id,s] of sessions)if(s.expiresAt<now)sessions.delete(id);for(const [id,exp] of states)if(exp<now)states.delete(id);},60_000);cleanup.unref();
  server.listen(config.DASHBOARD_PORT,"0.0.0.0",()=>logger.info({port:config.DASHBOARD_PORT},"Polaris dashboard listening"));
  server.on("error",error=>logger.error({error},"Dashboard server error"));
}
