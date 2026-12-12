// © Shun - Polaris Dev All rights reserve
import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction, type Message, type GuildMember, type Role, type Guild } from "discord.js";
import { polarisPanel } from "./components.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { prisma } from "../database/client.js";

type Ctx={guild:Guild;user:any;member:GuildMember;channel:any;client:any;send:(s:string)=>Promise<any>};
const quotes=new Map<string,{text:string;author:string}>();
type Reminder={id:string;userId:string;channelId:string;due:number;text:string;timer:ReturnType<typeof setTimeout>};
const reminders=new Map<string,Reminder>();
const afk=new Map<string,string>();
const defs=[
["memberlookup","Look up a server member by mention or ID."],["memberjoined","Show when a member joined this server."],["accountage","Show a Discord account's age."],["memberroles","List a member's server roles."],["memberpermissions","Inspect a member's server permissions."],["serverstats","Show detailed server statistics."],["serverboosts","Show server boost level and count."],["serverage","Show how long this server has existed."],["serverowner","Show the server owner."],["channelstats","Inspect a server channel."],["rolelist","List server roles."],["roleinfox","Inspect a server role."],["roleusers","List members with a selected role."],["emojiinfo","Inspect a custom server emoji."],["emojilist","List custom server emojis."],["guildicon","Show the server icon URL."],["guildbanner","Show the server banner URL."],["botlatency","Show Discord gateway latency."],["uptime","Show bot uptime."],["botinvite","Generate the bot invite URL."],["randommember","Pick a random human member."],["randomrole","Pick a random server role."],["randomchannel","Pick a random server channel."],["randomemoji","Pick a random server emoji."],["randomquote","Get a random saved quote."],["quoteadd","Save a quote. Use text | author."],["quotelist","List saved quotes."],["quoteget","Retrieve a saved quote by ID."],["textstats","Analyze text length and structure."],["wordcount","Count words in supplied text."],["charcount","Count characters in supplied text."],["readability","Estimate text readability."],["pollcreate","Create a reaction poll. Use question | option | option."],["pollend","Close a reaction poll by message ID."],["pollresults","Show reaction poll results by message ID."],["reminderlist","List your active reminders."],["remindercancel","Cancel a reminder by ID."],["afkset","Set your AFK status and reason."],["afkclear","Clear your AFK status."],["timestampconvert","Convert a Unix timestamp to Discord formats."],["serverfeatures","List Discord features enabled for this server."],["snowflakeinfo","Inspect a Discord snowflake ID."]
] as const;
export const extendedSlashCommands=defs.map(([n,d])=>new SlashCommandBuilder().setName(n).setDescription(d).addStringOption(o=>o.setName("input").setDescription("Optional target, ID, text, or value").setMaxLength(1500)));
export const extendedPrefixCommandNames=[
...defs.map(([n])=>n),
"titlecase","swapcase","trim","dedupe","sortlines","reversewords","linecount","vowelcount","consonantcount","palindrome","anagram","isprime","factorial","gcd","lcm","percent","average","median","minimum","maximum","sum","randomnumber","dice","eightball","rps","password","uuid","sha256","md5","base64encode","base64decode","urlencode","urldecode","rot13","morse","unmorse","ascii","binarytohex","hextobinary","jsonpretty","jsonminify","slugify","regexescape","codepoints","bytecount","wordfrequency","initials","acronym","emojify","onlinecount","botcount","humancount","channelcount","textchannels","voicechannels","categorycount","stickerlist","stickerinfo","customemojis","boosters","boosttop","serververification","serverfeatureslist","servercreated","serverownerid","servericonurl","serverbannerurl","serverroles","serverchannels","servermembers","serverbots","serverhumans","serverboostsinfo","serverinvite","joinedat","createdat","useravatar","userbannerurl","usernickname","usercolor","userhighestrole","userrolecount","userpermissions","userboosting","userjoinedposition","userinfojson","userid","membercountbots","purgebots","purgefiles","purgeimages","purgeembeds","purgeuser","purgecontains","purgeall","clearwarns","warncount","modstats","softban","lockdown","unlockdown","hidechannel","showchannel","clonechannel","renamechannel","settopic","setnick","slowmodeoff","roleadd","roleremove","createrole","deleterole","rolecolor","rolehoist","rolementionable"
] as const;
const safe=(s:string)=>s.replace(/@everyone|@here/g,"@\u200beveryone").slice(0,1800);
const uid=(s:string,f:string)=>s.match(/\d{17,20}/)?.[0]??f;
const member=async(c:Ctx,s:string)=>c.guild.members.fetch(uid(s,c.user.id)).catch(()=>null);
const role=(c:Ctx,s:string):Role|null=>{const id=s.match(/<@&(\d{17,20})>/)?.[1]??s.match(/\d{17,20}/)?.[0];return id?c.guild.roles.cache.get(id)??null:c.guild.roles.cache.find(r=>r.name.toLowerCase()===s.toLowerCase())??null;};
const duration=(ms:number)=>{const n=Math.floor(ms/1000),d=Math.floor(n/86400),h=Math.floor(n%86400/3600),m=Math.floor(n%3600/60);return [d?d+"d":"",h?h+"h":"",m?m+"m":"",!d&&!h&&!m?n+"s":""].filter(Boolean).join(" ");};
async function requirePerm(c:Ctx,p:bigint,name:string){if(c.member.permissions.has(p))return true;await c.send(name+" permission required.");return false;}
async function runShared(c:Ctx,cmd:string,input:string):Promise<boolean>{
 const id=uid(input,c.user.id),m=await member(c,input),r=role(c,input);
 if(["memberlookup","memberjoined","accountage","memberroles","memberpermissions"].includes(cmd)){
  if(!m){await c.send("Member not found.");return true;}
  if(cmd==="memberjoined")await c.send(m.user.tag+" joined "+(m.joinedAt?"<t:"+Math.floor(m.joinedAt.getTime()/1000)+":F>":"at an unknown time")+".");
  else if(cmd==="accountage")await c.send(m.user.tag+" created <t:"+Math.floor(m.user.createdTimestamp/1000)+":R>.");
  else if(cmd==="memberroles")await c.send(m.roles.cache.filter(x=>x.id!==c.guild.id).sort((a,b)=>b.position-a.position).map(x=>x.toString()).join(" ")||"No roles.");
  else if(cmd==="memberpermissions")await c.send(m.permissions.toArray().join(", ")||"No special permissions.");
  else await c.send("Member: "+m.user.tag+"\nID: "+m.id+"\nJoined: "+(m.joinedAt?.toISOString()??"Unknown")+"\nCreated: <t:"+Math.floor(m.user.createdTimestamp/1000)+":R>\nRoles: "+m.roles.cache.size);
  return true;
 }
 if(cmd==="serverstats")await c.send("## "+c.guild.name+"\nMembers: "+c.guild.memberCount+"\nChannels: "+c.guild.channels.cache.size+"\nRoles: "+c.guild.roles.cache.size+"\nEmojis: "+c.guild.emojis.cache.size+"\nBoosts: "+(c.guild.premiumSubscriptionCount??0));
 else if(cmd==="serverboosts")await c.send("Boost tier: "+c.guild.premiumTier+" · Boosts: "+(c.guild.premiumSubscriptionCount??0));
 else if(cmd==="serverage")await c.send("Created <t:"+Math.floor(c.guild.createdTimestamp/1000)+":F> ("+duration(Date.now()-c.guild.createdTimestamp)+" ago).");
 else if(cmd==="serverowner"){const o=await c.guild.fetchOwner();await c.send("Server owner: "+o.user.tag+" (<@"+o.id+">).");}
 else if(cmd==="channelstats"){const channelId=input.match(/\d{17,20}/)?.[0];const ch=channelId?await c.guild.channels.fetch(channelId).catch(()=>null):c.channel;await c.send(ch?"Channel ID: "+ch.id+"\nType: "+ch.type+"\nCreated: <t:"+Math.floor(ch.createdTimestamp/1000)+":R>":"Channel not found.");}
 else if(cmd==="rolelist")await c.send(c.guild.roles.cache.filter(x=>x.id!==c.guild.id).sort((a,b)=>b.position-a.position).map(x=>x.toString()).slice(0,80).join(" ")||"No roles.");
 else if(cmd==="roleinfox"||cmd==="roleusers"){if(!r){await c.send("Role not found.");return true;}await c.send(cmd==="roleinfox"?"Role: "+r.name+"\nID: "+r.id+"\nColor: "+r.hexColor+"\nMembers: "+r.members.size+"\nPosition: "+r.position:r.members.map(x=>"<@"+x.id+">").slice(0,70).join(", ")||"No cached members.");}
 else if(cmd==="emojiinfo"||cmd==="emojilist"){const e=c.guild.emojis.cache.find(x=>x.id===id||x.name?.toLowerCase()===input.replace(/:/g,"").toLowerCase());await c.send(cmd==="emojilist"?c.guild.emojis.cache.map(x=>x.toString()).slice(0,80).join(" ")||"No emojis.":e?e.toString()+" "+e.name+" · ID "+e.id+" · animated "+e.animated:"Emoji not found.");}
 else if(cmd==="guildicon")await c.send(c.guild.iconURL({size:2048})??"No server icon.");
 else if(cmd==="guildbanner")await c.send(c.guild.bannerURL({size:2048})??"No server banner.");
 else if(cmd==="botlatency")await c.send("Gateway latency: "+c.client.ws.ping+" ms.");
 else if(cmd==="uptime")await c.send("Continue uptime: "+duration(c.client.uptime??0)+".");
 else if(cmd==="botinvite")await c.send("https://discord.com/oauth2/authorize?client_id="+c.client.user.id+"&permissions=8&scope=bot%20applications.commands");
 else if(cmd==="randommember"){const ms=await c.guild.members.fetch(),a=[...ms.values()].filter(x=>!x.user.bot);await c.send(a.length?a[Math.floor(Math.random()*a.length)]!.toString():"No human members.");}
 else if(cmd==="randomrole"){const a=c.guild.roles.cache.filter(x=>x.id!==c.guild.id).map(x=>x);await c.send(a.length?a[Math.floor(Math.random()*a.length)]!.toString():"No roles.");}
 else if(cmd==="randomchannel"){const a=c.guild.channels.cache.filter(x=>x.type!==ChannelType.GuildCategory).map(x=>x);await c.send(a.length?"<#"+a[Math.floor(Math.random()*a.length)]!.id+">":"No channels.");}
 else if(cmd==="randomemoji"){const a=c.guild.emojis.cache.map(x=>x);await c.send(a.length?a[Math.floor(Math.random()*a.length)]!.toString():"No custom emojis.");}
 else if(cmd==="randomquote"){const a=[...quotes.values()];await c.send(a.length?a[Math.floor(Math.random()*a.length)]!.text:["Great things are done by a series of small things brought together.","It always seems impossible until it is done.","Simplicity is the ultimate sophistication."][Math.floor(Math.random()*3)]!);}
 else if(cmd==="quoteadd"){const [q,a]=input.split("|").map(x=>x.trim());if(!q){await c.send("Usage: quoteadd text | author");return true;}const key=randomUUID().slice(0,8);quotes.set(key,{text:q,author:a||c.user.tag||c.user.username});await c.send("Saved quote ID: "+key);}
 else if(cmd==="quotelist")await c.send([...quotes.entries()].slice(0,20).map(([k,v])=>k+" — "+v.text.slice(0,90)).join("\n")||"No quotes saved during this session.");
 else if(cmd==="quoteget"){const q=quotes.get(input.trim());await c.send(q?"“"+q.text+"” — "+q.author:"Quote ID not found.");}
 else if(["textstats","wordcount","charcount","readability"].includes(cmd)){if(!input){await c.send("Provide text after the command.");return true;}const w=input.trim().split(/\s+/),sent=Math.max(1,(input.match(/[.!?]+/g)??[]).length),syll=Math.max(1,(input.toLowerCase().match(/[aeiouy]{1,2}/g)??[]).length),score=(206.835-1.015*w.length/sent-84.6*syll/w.length).toFixed(1);await c.send(cmd==="wordcount"?"Words: "+w.length:cmd==="charcount"?"Characters: "+input.length+" · Without spaces: "+input.replace(/\s/g,"").length:cmd==="readability"?"Flesch reading-ease estimate: "+score:"Words: "+w.length+"\nCharacters: "+input.length+"\nLines: "+input.split(/\r?\n/).length+"\nReadability: "+score);}
 else if(cmd==="pollcreate"){const [q,...opts]=input.split("|").map(x=>x.trim()).filter(Boolean);if(!q||opts.length<2||opts.length>10){await c.send("Usage: pollcreate question | option 1 | option 2");return true;}const em=["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣","6️⃣","7️⃣","8️⃣","9️⃣","🔟"],msg=await c.channel.send({components:[polarisPanel("## "+safe(q)+"\n"+opts.map((x,i)=>em[i]+" "+safe(x)).join("\n"))],flags:MessageFlags.IsComponentsV2});for(let i=0;i<opts.length;i++)await msg.react(em[i]);await c.send("Poll created: "+msg.url);}
 else if(cmd==="pollend"||cmd==="pollresults"){if(cmd==="pollend"&&!c.member.permissions.has(PermissionFlagsBits.ManageMessages)){await c.send("Manage Messages permission required to close a poll.");return true;}const msg=await c.channel.messages.fetch(id).catch(()=>null);if(!msg){await c.send("Poll message not found in this channel.");return true;}const results=msg.reactions.cache.map((x:any)=>x.emoji.toString()+" "+x.count).join("\n")||"No votes.";if(cmd==="pollend")await msg.reactions.removeAll().catch(()=>undefined);await c.send((cmd==="pollend"?"Poll closed.\n":"Poll results:\n")+results);}
 else if(cmd==="reminderlist")await c.send([...reminders.values()].filter(x=>x.userId===c.user.id).map(x=>x.id+" — "+x.text+" (<t:"+Math.floor(x.due/1000)+":R>)").join("\n")||"No active reminders.");
 else if(cmd==="remindercancel"){const x=reminders.get(input.trim());if(!x||x.userId!==c.user.id){await c.send("Reminder not found.");return true;}clearTimeout(x.timer);reminders.delete(x.id);await c.send("Reminder cancelled.");}
 else if(cmd==="afkset"){afk.set(c.user.id,input||"AFK");await c.send("AFK status set.");}
 else if(cmd==="afkclear"){afk.delete(c.user.id);await c.send("AFK status cleared.");}
 else if(cmd==="timestampconvert"){const n=Number(input),d=new Date(n*1000);if(!Number.isSafeInteger(n)||n<1||Number.isNaN(d.getTime()))await c.send("Provide a valid Unix timestamp in seconds.");else await c.send(d.toISOString()+"\n<t:"+n+":F> · <t:"+n+":R>");}
 else if(cmd==="serverfeatures")await c.send(c.guild.features.join(", ")||"No special server features.");
 else if(cmd==="snowflakeinfo"){if(!/^\d{17,20}$/.test(input)){await c.send("Provide a Discord snowflake ID.");return true;}const ms=Number((BigInt(input)>>22n)+1420070400000n);await c.send("ID: "+input+"\nCreated: <t:"+Math.floor(ms/1000)+":F>");}
 else return false;
 return true;
}
async function prefixOnly(c:Ctx,cmd:string,input:string,args:string[]):Promise<boolean>{
 const nums=input.split(/[,\s]+/).filter(Boolean).map(Number),m=await member(c,input),r=role(c,input),id=uid(input,c.user.id);
 if(["titlecase","swapcase","trim","dedupe","sortlines","reversewords","vowelcount","consonantcount","palindrome","anagram","wordfrequency","initials","acronym","emojify","slugify","regexescape","codepoints"].includes(cmd)&&!input){await c.send("Provide text.");return true;}
 if(cmd==="titlecase")await c.send(input.toLowerCase().replace(/\b[a-z]/g,x=>x.toUpperCase()));
 else if(cmd==="swapcase")await c.send([...input].map(x=>x===x.toUpperCase()?x.toLowerCase():x.toUpperCase()).join("").slice(0,1800));
 else if(cmd==="trim")await c.send(input.trim().replace(/\s+/g," ").slice(0,1800));
 else if(cmd==="dedupe")await c.send([...new Set(input.split(/\s+/))].join(" ").slice(0,1800));
 else if(cmd==="sortlines")await c.send(input.split(/\r?\n/).sort().join("\n").slice(0,1800));
 else if(cmd==="reversewords")await c.send(input.split(/\s+/).reverse().join(" ").slice(0,1800));
 else if(cmd==="linecount")await c.send("Lines: "+(input?input.split(/\r?\n/).length:0));
 else if(cmd==="vowelcount")await c.send("Vowels: "+(input.match(/[aeiou]/gi)?.length??0));
 else if(cmd==="consonantcount")await c.send("Consonants: "+(input.match(/[bcdfghjklmnpqrstvwxyz]/gi)?.length??0));
 else if(cmd==="palindrome"){const x=input.toLowerCase().replace(/[^a-z0-9]/g,"");await c.send(x===[...x].reverse().join("")?"Palindrome.":"Not a palindrome.");}
 else if(cmd==="anagram"){const [a,b]=input.split("|");if(!a||!b)await c.send("Usage: anagram word one | word two");else{const n=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,"").split("").sort().join("");await c.send(n(a)===n(b)?"Anagrams.":"Not anagrams.");}}
 else if(cmd==="isprime"){const n=Number(input);if(!Number.isSafeInteger(n)||n<2)await c.send("Use an integer greater than 1.");else{let p=true;for(let i=2;i<=Math.sqrt(n);i++)if(n%i===0)p=false;await c.send(n+(p?" is prime.":" is not prime."));}}
 else if(cmd==="factorial"){const n=Number(input);if(!Number.isInteger(n)||n<0||n>170)await c.send("Use an integer from 0 to 170.");else{let v=1;for(let i=2;i<=n;i++)v*=i;await c.send(n+"! = "+v);}}
 else if(cmd==="gcd"||cmd==="lcm"){if(nums.length<2||nums.some(x=>!Number.isSafeInteger(x)))await c.send("Provide at least two integers.");else{const g=(a:number,b:number):number=>b?g(b,a%b):Math.abs(a);await c.send(cmd.toUpperCase()+": "+nums.reduce((a,b)=>cmd==="gcd"?g(a,b):Math.abs(a*b)/g(a,b)));}}
 else if(["percent","average","median","minimum","maximum","sum"].includes(cmd)){if(!nums.length||nums.some(x=>!Number.isFinite(x)))await c.send("Provide numbers separated by spaces.");else{const s=[...nums].sort((a,b)=>a-b),v=cmd==="percent"?nums[0]!/(nums[1]||1)*100:cmd==="average"?nums.reduce((a,b)=>a+b,0)/nums.length:cmd==="median"?s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]!+s[s.length/2]!)/2:cmd==="minimum"?Math.min(...nums):cmd==="maximum"?Math.max(...nums):nums.reduce((a,b)=>a+b,0);await c.send(cmd.toUpperCase()+": "+v+(cmd==="percent"?"%":""));}}
 else if(cmd==="randomnumber"){const a=nums[0]??1,b=nums[1]??100;if(!Number.isInteger(a)||!Number.isInteger(b)||b<a)await c.send("Usage: randomnumber min max");else await c.send("Random: "+(Math.floor(Math.random()*(b-a+1))+a));}
 else if(cmd==="dice"){const n=Math.max(2,Math.min(100000,Number(args[0])||6));await c.send("Rolled: "+(Math.floor(Math.random()*n)+1)+" / "+n);}
 else if(cmd==="eightball"){const a=["Yes.","No.","Certainly.","Unlikely.","Ask again later.","The outlook is good."];await c.send(a[Math.floor(Math.random()*a.length)]!);}
 else if(cmd==="rps"){const a=["rock","paper","scissors"],u=(args[0]??"").toLowerCase();if(!a.includes(u))await c.send("Usage: rps rock|paper|scissors");else{const b=a[Math.floor(Math.random()*3)]!,w=u===b?"Tie":((u==="rock"&&b==="scissors")||(u==="paper"&&b==="rock")||(u==="scissors"&&b==="paper"))?"You win":"You lose";await c.send("You: "+u+" · Bot: "+b+" · "+w);}}
 else if(cmd==="password")await c.send(randomBytes(Math.max(8,Math.min(64,Number(args[0])||20))).toString("base64url").slice(0,32));
 else if(cmd==="uuid")await c.send(randomUUID());
 else if(cmd==="sha256"||cmd==="md5")await c.send(createHash(cmd).update(input).digest("hex"));
 else if(cmd==="base64encode")await c.send(Buffer.from(input).toString("base64").slice(0,1800));
 else if(cmd==="base64decode")await c.send(Buffer.from(input,"base64").toString("utf8").slice(0,1800));
 else if(cmd==="urlencode")await c.send(encodeURIComponent(input));
 else if(cmd==="urldecode"){try{await c.send(decodeURIComponent(input));}catch{await c.send("Invalid URL encoding.");}}
 else if(cmd==="rot13")await c.send(input.replace(/[a-z]/gi,x=>String.fromCharCode(x.charCodeAt(0)+(x.toLowerCase()<="m"?13:-13))));
 else if(cmd==="morse"||cmd==="unmorse"){const enc:Record<string,string>={a:".-",b:"-...",c:"-.-.",d:"-..",e:".",f:"..-.",g:"--.",h:"....",i:"..",j:".---",k:"-.-",l:".-..",m:"--",n:"-.",o:"---",p:".--.",q:"--.-",r:".-.",s:"...",t:"-",u:"..-",v:"...-",w:".--",x:"-..-",y:"-.--",z:"--.."};const dec=Object.fromEntries(Object.entries(enc).map(([k,v])=>[v,k]));await c.send(cmd==="morse"?input.toLowerCase().split("").map(x=>x===" "?"/":enc[x]??"?").join(" "):input.split(/\s+/).map(x=>dec[x]??(x==="/"?" ":"?")).join("").slice(0,1800));}
  else if(cmd==="ascii")await c.send(input.split("").map(x=>x.charCodeAt(0)).join(" "));
 else if(cmd==="binarytohex"){if(!/^[01\s]+$/.test(input))await c.send("Provide binary digits.");else await c.send(input.replace(/\s/g,"").match(/.{1,8}/g)?.map(x=>parseInt(x,2).toString(16).padStart(2,"0")).join(" ")??"");}
 else if(cmd==="hextobinary"){if(!/^[0-9a-f\s]+$/i.test(input))await c.send("Provide hex digits.");else await c.send(input.replace(/\s/g,"").match(/.{1,2}/g)?.map(x=>parseInt(x,16).toString(2).padStart(8,"0")).join(" ")??"");}
 else if(cmd==="jsonpretty"||cmd==="jsonminify"){try{await c.send(JSON.stringify(JSON.parse(input),null,cmd==="jsonpretty"?2:0).slice(0,1800));}catch{await c.send("Invalid JSON.");}}
 else if(cmd==="slugify")await c.send(input.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""));
 else if(cmd==="regexescape")await c.send(input.replace(/[.*+?^$()|[\]\\{}]/g,"\\$&"));
 else if(cmd==="codepoints")await c.send([...input].map(x=>"U+"+x.codePointAt(0)!.toString(16).toUpperCase()).join(" "));
 else if(cmd==="bytecount")await c.send("UTF-8 bytes: "+Buffer.byteLength(input));
 else if(cmd==="wordfrequency"){const map=new Map<string,number>();for(const w of input.toLowerCase().match(/\b[\p{L}\p{N}]+\b/gu)??[])map.set(w,(map.get(w)??0)+1);await c.send([...map].sort((a,b)=>b[1]-a[1]).slice(0,20).map(x=>x[0]+": "+x[1]).join("\n")||"No words.");}
 else if(cmd==="initials"||cmd==="acronym")await c.send(input.trim().split(/\s+/).map(x=>x[0]?.toUpperCase()??"").join(""));
 else if(cmd==="emojify")await c.send(input.replace(/[a-z]/gi,x=>String.fromCharCode(0x1f1e6+x.toLowerCase().charCodeAt(0)-97)).slice(0,1800));
 else if(cmd==="onlinecount")await c.send("Presence intent is disabled; total members: "+c.guild.memberCount);
 else if(["botcount","humancount","membercountbots","serverbots","serverhumans","servermembers"].includes(cmd)){const ms=await c.guild.members.fetch(),b=ms.filter(x=>x.user.bot).size;await c.send(cmd==="botcount"||cmd==="serverbots"?"Bots: "+b:cmd==="humancount"||cmd==="serverhumans"?"Humans: "+(ms.size-b):"Fetched "+ms.size+" members ("+b+" bots).");}
 else if(cmd==="channelcount")await c.send("Channels: "+c.guild.channels.cache.size);
 else if(cmd==="textchannels"||cmd==="voicechannels"){const a=c.guild.channels.cache.filter(x=>cmd==="textchannels"?x.type===ChannelType.GuildText:x.type===ChannelType.GuildVoice);await c.send(a.map(x=>"<#"+x.id+">").slice(0,70).join(", ")||"None.");}
 else if(cmd==="categorycount")await c.send("Categories: "+c.guild.channels.cache.filter(x=>x.type===ChannelType.GuildCategory).size);
 else if(cmd==="stickerlist")await c.send(c.guild.stickers.cache.map(x=>x.name+" ("+x.id+")").slice(0,70).join("\n")||"No stickers.");
 else if(cmd==="stickerinfo"){const s=c.guild.stickers.cache.find(x=>x.id===id||x.name.toLowerCase()===input.toLowerCase());await c.send(s?s.name+" · "+s.format+" · "+s.id:"Sticker not found.");}
 else if(cmd==="customemojis")await c.send(c.guild.emojis.cache.map(x=>x.toString()).slice(0,80).join(" ")||"No emojis.");
 else if(cmd==="boosters"||cmd==="boosttop"){const ms=await c.guild.members.fetch(),a=ms.filter(x=>x.premiumSince);await c.send(a.map(x=>"<@"+x.id+">").slice(0,70).join(", ")||"No boosters.");}
 else if(cmd==="serververification")await c.send("Verification level: "+c.guild.verificationLevel);
 else if(cmd==="serverfeatureslist")await c.send(c.guild.features.join(", ")||"No special features.");
 else if(cmd==="servercreated")await c.send("Created <t:"+Math.floor(c.guild.createdTimestamp/1000)+":F> ("+duration(Date.now()-c.guild.createdTimestamp)+" ago).");
 else if(cmd==="serverownerid")await c.send("Owner ID: "+c.guild.ownerId);
 else if(cmd==="servericonurl")await c.send(c.guild.iconURL({size:2048})??"No server icon.");
 else if(cmd==="serverbannerurl")await c.send(c.guild.bannerURL({size:2048})??"No server banner.");
 else if(cmd==="serverroles")await c.send(c.guild.roles.cache.filter(x=>x.id!==c.guild.id).map(x=>x.name).slice(0,80).join(", "));
 else if(cmd==="serverchannels")await c.send(c.guild.channels.cache.map(x=>"<#"+x.id+">").slice(0,80).join(", "));
 else if(cmd==="serverboostsinfo")await c.send("Tier: "+c.guild.premiumTier+" · Boosts: "+(c.guild.premiumSubscriptionCount??0));
 else if(cmd==="serverinvite"){if(!await requirePerm(c,PermissionFlagsBits.CreateInstantInvite,"Create Invite"))return true;const inv=await c.channel.createInvite({maxAge:3600,maxUses:0});await c.send(inv.url);}
 else if(["joinedat","createdat","useravatar","userbannerurl","usernickname","usercolor","userhighestrole","userrolecount","userpermissions","userboosting","userjoinedposition","userinfojson","userid"].includes(cmd)){
  if(!m){await c.send("Member not found.");return true;}
  if(cmd==="joinedat")await c.send(m.joinedAt?"Joined <t:"+Math.floor(m.joinedAt.getTime()/1000)+":F>":"Unknown join date.");
  else if(cmd==="createdat")await c.send("Created <t:"+Math.floor(m.user.createdTimestamp/1000)+":F>.");
  else if(cmd==="useravatar")await c.send(m.user.displayAvatarURL({size:2048}));
  else if(cmd==="userbannerurl"){const u=await c.client.users.fetch(m.id,{force:true});await c.send(u.bannerURL({size:2048})??"No public banner.");}
  else if(cmd==="usernickname")await c.send(m.nickname??"No nickname.");
  else if(cmd==="usercolor")await c.send(m.displayHexColor);
  else if(cmd==="userhighestrole")await c.send(m.roles.highest.toString());
  else if(cmd==="userrolecount")await c.send("Roles: "+m.roles.cache.size);
  else if(cmd==="userpermissions")await c.send(m.permissions.toArray().join(", ")||"No special permissions.");
  else if(cmd==="userboosting")await c.send(m.premiumSince?"Boosting since <t:"+Math.floor(m.premiumSince.getTime()/1000)+":R>.":"Not boosting.");
  else if(cmd==="userjoinedposition"){const ms=await c.guild.members.fetch(),a=[...ms.values()].sort((x,y)=>(x.joinedTimestamp??0)-(y.joinedTimestamp??0));await c.send("Join position: "+(a.findIndex(x=>x.id===m.id)+1)+" / "+a.length);}
  else if(cmd==="userinfojson")await c.send(JSON.stringify({id:m.id,tag:m.user.tag,bot:m.user.bot,joinedAt:m.joinedAt,createdAt:m.user.createdAt,roles:m.roles.cache.map(x=>x.id)},null,2).slice(0,1700));
  else await c.send("User ID: "+m.id);
 }
 else if(["purgebots","purgefiles","purgeimages","purgeembeds","purgeuser","purgecontains","purgeall"].includes(cmd)){if(!await requirePerm(c,PermissionFlagsBits.ManageMessages,"Manage Messages"))return true;if(c.channel.type!==ChannelType.GuildText){await c.send("Use in a text channel.");return true;}const n=Math.max(1,Math.min(100,Number(args[0])||50)),ms=await c.channel.messages.fetch({limit:100}),selected=ms.filter((x:any)=>cmd==="purgeall"||cmd==="purgebots"&&x.author.bot||cmd==="purgefiles"&&x.attachments.size>0||cmd==="purgeimages"&&x.attachments.some((a:any)=>/\.(png|jpe?g|gif|webp)$/i.test(a.name??a.url))||cmd==="purgeembeds"&&x.embeds.length>0||cmd==="purgeuser"&&x.author.id===uid(args[1]??"",c.user.id)||cmd==="purgecontains"&&x.content.toLowerCase().includes(args.slice(1).join(" ").toLowerCase()));const d=await c.channel.bulkDelete(selected.first(n),true);await c.send("Deleted "+d.size+" messages. Older than 14 days are skipped.");}
 else if(cmd==="clearwarns"||cmd==="warncount"||cmd==="modstats"){if(!await requirePerm(c,PermissionFlagsBits.ModerateMembers,"Moderate Members"))return true;if(cmd==="modstats")await c.send("Moderation cases: "+await prisma.moderationCase.count({where:{guildId:c.guild.id}}));else{const u=uid(input,c.user.id);if(cmd==="warncount")await c.send("Warnings: "+await prisma.moderationCase.count({where:{guildId:c.guild.id,targetId:u,action:"WARN"}}));else{const x=await prisma.moderationCase.deleteMany({where:{guildId:c.guild.id,targetId:u,action:"WARN"}});await c.send("Cleared "+x.count+" warnings.");}}}
 else if(cmd==="softban"){if(!await requirePerm(c,PermissionFlagsBits.BanMembers,"Ban Members"))return true;if(!m||!m.bannable){await c.send("Member not found or not bannable.");return true;}await m.ban({deleteMessageSeconds:0,reason:"Softban by "+c.user.tag});await c.guild.members.unban(m.id,"Softban completed");await c.send("Softbanned <@"+m.id+">.");}
 else if(cmd==="lockdown"||cmd==="unlockdown"){if(!await requirePerm(c,PermissionFlagsBits.ManageChannels,"Manage Channels"))return true;const lock=cmd==="lockdown";let n=0;for(const ch of c.guild.channels.cache.filter(x=>x.type===ChannelType.GuildText||x.type===ChannelType.GuildAnnouncement).values())if(await ch.permissionOverwrites.edit(c.guild.roles.everyone,{SendMessages:lock?false:null}).then(()=>true).catch(()=>false))n++;await c.send((lock?"Locked ":"Unlocked ")+n+" text channels.");}
 else if(cmd==="hidechannel"||cmd==="showchannel"){if(!await requirePerm(c,PermissionFlagsBits.ManageChannels,"Manage Channels"))return true;await c.channel.permissionOverwrites.edit(c.guild.roles.everyone,{ViewChannel:cmd==="hidechannel"?false:null});await c.send("Channel visibility updated.");}
 else if(cmd==="clonechannel"){if(!await requirePerm(c,PermissionFlagsBits.ManageChannels,"Manage Channels"))return true;const x=await c.channel.clone();await c.send("Cloned channel: <#"+x.id+">");}
 else if(cmd==="renamechannel"){if(!await requirePerm(c,PermissionFlagsBits.ManageChannels,"Manage Channels"))return true;if(!input){await c.send("Provide a channel name.");return true;}await c.channel.setName(input.toLowerCase().replace(/[^a-z0-9-_]/g,"-").slice(0,100));await c.send("Channel renamed.");}
 else if(cmd==="settopic"){if(!await requirePerm(c,PermissionFlagsBits.ManageChannels,"Manage Channels"))return true;if(!("setTopic" in c.channel)){await c.send("This channel has no topic.");return true;}await c.channel.setTopic(input.slice(0,1024)||null);await c.send("Topic updated.");}
 else if(cmd==="setnick"){if(!await requirePerm(c,PermissionFlagsBits.ManageNicknames,"Manage Nicknames"))return true;if(!m){await c.send("Mention a member then provide a nickname.");return true;}await m.setNickname(args.slice(1).join(" ").slice(0,32)||null);await c.send("Nickname updated.");}
 else if(cmd==="slowmodeoff"){if(!await requirePerm(c,PermissionFlagsBits.ManageChannels,"Manage Channels"))return true;if(c.channel.type!==ChannelType.GuildText){await c.send("Use in a text channel.");return true;}await c.channel.setRateLimitPerUser(0);await c.send("Slowmode disabled.");}
 else if(cmd==="roleadd"||cmd==="roleremove"){if(!await requirePerm(c,PermissionFlagsBits.ManageRoles,"Manage Roles"))return true;if(!m||!r||!r.editable){await c.send("Member or editable role not found.");return true;}if(cmd==="roleadd")await m.roles.add(r);else await m.roles.remove(r);await c.send("Role updated for <@"+m.id+">.");}
 else if(cmd==="createrole"){if(!await requirePerm(c,PermissionFlagsBits.ManageRoles,"Manage Roles"))return true;if(!input){await c.send("Provide a role name.");return true;}const x=await c.guild.roles.create({name:input.slice(0,100)});await c.send("Created "+x.toString());}
 else if(cmd==="deleterole"){if(!await requirePerm(c,PermissionFlagsBits.ManageRoles,"Manage Roles"))return true;if(!r||!r.editable){await c.send("Role not found or not editable.");return true;}await r.delete();await c.send("Role deleted.");}
 else if(cmd==="rolecolor"){if(!await requirePerm(c,PermissionFlagsBits.ManageRoles,"Manage Roles"))return true;const [name,color]=input.split(/\s+/),x=role(c,name??"");if(!x||!x.editable||!/^#?[0-9a-f]{6}$/i.test(color??"")){await c.send("Usage: rolecolor role #e53945");return true;}await x.setColor(parseInt(color!.replace("#",""),16));await c.send("Role color changed.");}
 else if(cmd==="rolehoist"||cmd==="rolementionable"){if(!await requirePerm(c,PermissionFlagsBits.ManageRoles,"Manage Roles"))return true;if(!r||!r.editable){await c.send("Editable role not found.");return true;}const on=/^(on|true|yes)$/i.test(args[1]??args[0]??"");if(cmd==="rolehoist")await r.setHoist(on);else await r.setMentionable(on);await c.send("Role setting updated.");}
 else return false;
 return true;
}
export async function handleExtendedPrefixCommand(message:Message,command:string,args:string[]):Promise<boolean>{
 if(command!=="remind"&&!extendedPrefixCommandNames.includes(command as typeof extendedPrefixCommandNames[number]))return false;
 if(!message.guild||!message.member)return false;
 const ctx:Ctx={guild:message.guild,user:message.author,member:message.member,channel:message.channel,client:message.client,send:s=>message.reply({content:safe(s),allowedMentions:{parse:[]}})};
 const input=args.join(" ");
 try {
 if(command==="remind"){const match=input.match(/^(\d+)(s|m|h|d)\s+(.+)$/i);if(!match){await ctx.send("Usage: remind 10m message (maximum 7 days).");return true;}const amount=Number(match[1]),unit=match[2]!.toLowerCase(),text=match[3]!;const ms=amount*(unit==="s"?1000:unit==="m"?60000:unit==="h"?3600000:86400000);if(!Number.isSafeInteger(ms)||ms<1000||ms>604800000){await ctx.send("Reminder duration must be between 1 second and 7 days.");return true;}const id=randomUUID().slice(0,8),due=Date.now()+ms;const timer=setTimeout(()=>{void (message.channel as any).send("<@"+message.author.id+"> reminder: "+safe(text)).catch(()=>undefined);reminders.delete(id);},ms);reminders.set(id,{id,userId:message.author.id,channelId:message.channelId,due,text,timer});await ctx.send("Reminder `"+id+"` set for <t:"+Math.floor(due/1000)+":R>.");return true;}
 return await (defs.some(([n])=>n===command)?runShared(ctx,command,input):prefixOnly(ctx,command,input,args));
 } catch (error) {
  console.error("[Extended prefix command]", command, error);
  await ctx.send("That command could not be completed. Check its arguments and the bot permissions.").catch(()=>undefined);
  return true;
 }
}
export async function handleExtendedSlashCommand(interaction:ChatInputCommandInteraction):Promise<boolean>{
 if(!defs.some(([n])=>n===interaction.commandName))return false;
 if(!interaction.guild){await interaction.reply({content:"Use this command inside a server.",ephemeral:true});return true;}
 const m=await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
 if(!m){await interaction.reply({content:"Could not load your server member.",ephemeral:true});return true;}
 const ctx:Ctx={guild:interaction.guild,user:interaction.user,member:m,channel:interaction.channel,client:interaction.client,send:s=>interaction.reply({content:safe(s),allowedMentions:{parse:[]}})};
 return runShared(ctx,interaction.commandName,interaction.options.getString("input")??"");
}
export async function handleAfkMessage(message:Message):Promise<void>{
 if(!message.guild||message.author.bot)return;
 if(afk.has(message.author.id)&&message.content.trim()){afk.delete(message.author.id);await message.reply("Welcome back. AFK status cleared.").catch(()=>undefined);}
 for(const user of message.mentions.users.values()){const reason=afk.get(user.id);if(reason)await message.reply(user.username+" is AFK: "+reason).catch(()=>undefined);}
}
