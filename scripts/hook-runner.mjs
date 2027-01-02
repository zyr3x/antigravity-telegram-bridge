#!/usr/bin/env node
import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
import pn from"node:crypto";import ne from"node:fs";import ue from"node:path";import{fileURLToPath as _t}from"node:url";import{execFile as St,spawn as wt}from"node:child_process";import Pe from"node:crypto";import D from"node:fs";import G from"node:os";import A from"node:path";import{fileURLToPath as Bt}from"node:url";import{promisify as kt}from"node:util";import At from"node:os";import B from"node:path";var Dt=new Set([".env",".netrc",".npmrc",".pypirc","id_rsa","id_ed25519","credentials.json"]),$t=/\.(pem|key|p12|pfx)$/i;function Re(e,n=""){let t=B.resolve(String(e||"")),u=At.homedir(),i=B.basename(t).toLowerCase();if(n&&String(n).trim()){let r=B.resolve(String(n)),l=r.endsWith(B.sep)?r:r+B.sep;if(t.startsWith(l)&&i==="config.json")return"Refusing to send Telegram Bridge config.json (contains bot token)."}let o=[B.join(u,".ssh"),B.join(u,".aws"),B.join(u,".gnupg"),B.join(u,".kube"),B.join(u,".gemini","config","config.json")];for(let r of o){let l=B.resolve(r);if(t===l||t.startsWith(l+B.sep))return`Refusing to send sensitive credential path (${B.basename(l)}).`}return Dt.has(i)||i.startsWith(".env.")||$t.test(i)?`Refusing to send sensitive file (${i}).`:null}var It=kt(St),Oe=262144,Ne=5,Ft="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js",Tt=new Set([".html",".htm"]),ye=/<script\b[^>]*\bsrc\s*=\s*["']https:\/\/www\.gstatic\.com\/antigravity\/web\/dev\/tailwindcss\.min\.js["'][^>]*>\s*<\/script>/gi,zt=/<agent-embed\b([^>]*?)(?:\/>|>\s*<\/agent-embed>)/gi,Rt={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",middot:"\xB7",bull:"\u2022",rarr:"\u2192",larr:"\u2190",uarr:"\u2191",darr:"\u2193",harr:"\u2194",mdash:"\u2014",ndash:"\u2013",hellip:"\u2026",times:"\xD7",plusmn:"\xB1",check:"\u2713",cross:"\u2717"};function Ot(e="dark"){let n=e==="light";return`:root{color-scheme:${n?"light":"dark"};${n?`
      --background: #ffffff;
      --content: #ffffff;
      --card: #f8fafc;
      --sidebar: #f1f5f9;
      --card-border: #e2e8f0;
      --border: #cbd5e1;
      --foreground: #0f172a;
      --muted-foreground: #64748b;
      --placeholder: #94a3b8;
      --code-foreground: #0369a1;
      --primary: #0284c7;
      --primary-foreground: #ffffff;
      --secondary: #f1f5f9;
      --secondary-foreground: #0f172a;
      --accent: #0284c7;
      --link: #0284c7;
      --success: #16a34a;
      --warning: #ca8a04;
      --error: #dc2626;
      --chart-1: #0284c7;
      --chart-2: #7c3aed;
      --chart-3: #059669;
      --chart-4: #d97706;
      --chart-5: #dc2626;
      --chart-6: #db2777;
    `:`
      --background: #0d1117;
      --content: #0d1117;
      --card: #161b22;
      --sidebar: #11161d;
      --card-border: rgba(240, 246, 252, 0.14);
      --border: rgba(240, 246, 252, 0.16);
      --foreground: #e6edf3;
      --muted-foreground: #8b949e;
      --placeholder: #6e7681;
      --code-foreground: #79c0ff;
      --primary: #38bdf8;
      --primary-foreground: #08121f;
      --secondary: #21262d;
      --secondary-foreground: #e6edf3;
      --accent: #58a6ff;
      --link: #58a6ff;
      --success: #3fb950;
      --warning: #d29922;
      --error: #f85149;
      --chart-1: #38bdf8;
      --chart-2: #a78bfa;
      --chart-3: #34d399;
      --chart-4: #fbbf24;
      --chart-5: #f87171;
      --chart-6: #fb7185;
    `}}
html,body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;font-size:14px;color:var(--foreground);}`}function je(e){return String(e||"").replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,(n,t)=>{if(t.startsWith("#x")||t.startsWith("#X")){let u=Number.parseInt(t.slice(2),16);return Number.isFinite(u)&&u>0?String.fromCodePoint(u):n}if(t.startsWith("#")){let u=Number.parseInt(t.slice(1),10);return Number.isFinite(u)&&u>0?String.fromCodePoint(u):n}return Rt[t.toLowerCase()]??n})}function Pt(e){let n=String(e||"").match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i);return n?(n[1]||n[2]||n[3]||"").trim():""}function Me(e){let n=String(e||"").trim();if(!n)return null;if(/^file:\/\//i.test(n))try{return Bt(n)}catch{return null}return/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(n)&&!/^[a-zA-Z]:[\\/]/.test(n)?null:A.resolve(n)}function Ue(e){let n=String(e||"");if(!n||!/<agent-embed\b/i.test(n))return{cleanMarkdown:n,embeds:[]};let t=[],u=a=>{let c=t.length;return t.push(a),`\0AGCODE${c}\0`},i=n.replace(/```[\s\S]*?```/g,a=>u(a));i=i.replace(/`[^`\n]+`/g,a=>u(a));let o=[];return{cleanMarkdown:i.replace(zt,(a,c)=>{let d=Pt(c);if(!d)return a;let g=Me(d);return o.push({raw:a,src:d,filePath:g}),""}).replace(/\u0000AGCODE(\d+)\u0000/g,(a,c)=>t[Number(c)]||"").replace(/\n{3,}/g,`

`).trim(),embeds:o}}function Le(e,n=""){let t=Me(e);if(!t)return{ok:!1,error:"Invalid or non-local HTML embed path."};let u=Re(t,n);if(u)return{ok:!1,blocked:!0,error:u};let i=A.extname(t).toLowerCase();if(!Tt.has(i))return{ok:!1,blocked:!0,error:`Refusing to read non-HTML embed file (${A.basename(t)}). Only .html/.htm allowed.`};let o;try{o=D.statSync(t)}catch{return{ok:!1,error:`HTML artifact not found: ${A.basename(t)}`}}if(!o.isFile())return{ok:!1,error:"HTML embed path is not a regular file."};if(o.size>Oe)return{ok:!1,error:`HTML artifact exceeds ${Math.round(Oe/1024)} KB limit.`};try{let r=D.readFileSync(t,"utf8"),l=A.basename(t),s=qe(r,l),a=re(r);return{ok:!0,filePath:t,fileName:l,html:r,title:s,readableText:a,bytes:o.size}}catch(r){return{ok:!1,error:`Failed to read HTML artifact: ${r?.message||r}`}}}function re(e,n=1400){let t=String(e||"");if(!t.trim())return"";t=t.replace(/<!--[\s\S]*?-->/g,"").replace(/<script\b[\s\S]*?<\/script>/gi,"").replace(/<style\b[\s\S]*?<\/style>/gi,"").replace(/<noscript\b[\s\S]*?<\/noscript>/gi,"").replace(/<head\b[\s\S]*?<\/head>/gi,""),t=t.replace(/<br\s*\/?>/gi,`
`).replace(/<\/(?:div|p|section|article|header|footer|aside|main|nav|li|tr|h[1-6]|blockquote|pre)>/gi,`
`).replace(/<hr\b[^>]*\/?>/gi,`
`).replace(/<\/(?:td|th)>/gi," \xB7 ").replace(/<[^>]+>/g," "),t=je(t);let i=t.split(`
`).map(o=>o.replace(/[ \t\r]+/g," ").replace(/\s+·\s*$/,"").trim()).filter(Boolean).join(`
`);return i.length<=n?i:i.slice(0,Math.max(0,n-1)).trimEnd()+"\u2026"}function qe(e,n="Interactive Card"){let t=String(e||"").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);if(t){let r=je(t[1]).replace(/\s+/g," ").trim();if(r)return r.slice(0,96)}let i=re(e,200).split(`
`)[0]?.trim();return i?i.slice(0,96):String(n||"Interactive Card").replace(/\.html?$/i,"").replace(/[_-]+/g," ").trim()||"Interactive Card"}function Nt(e,{theme:n="dark",inlineTailwindJs:t="",forIframe:u=!1}={}){let i=String(e||""),o=n==="light";if(t){let s=t.replace(/<\/script>/gi,"<\\/script>");i=i.replace(ye,()=>`<script>/* cached tailwindcss */
${s}</script>`)}let r=u?"html,body{margin:0;padding:0;background:var(--background);overflow-x:clip;}":`html{background:var(--background)!important;margin:0!important;padding:0!important;}
body{background:var(--background)!important;color:var(--foreground)!important;margin:0!important;padding:14px!important;display:flow-root!important;min-height:0!important;box-sizing:border-box!important;}`,l=`<style data-ag-bridge-theme>${Ot(n)}
${r}</style>`;return/<head\b[^>]*>/i.test(i)?i=i.replace(/<head\b[^>]*>/i,s=>`${s}
${l}`):/<html\b[^>]*>/i.test(i)?i=i.replace(/<html\b[^>]*>/i,s=>`${s}
<head>${l}</head>`):i=`<!DOCTYPE html><html class="${o?"light":"dark"}"><head><meta charset="utf-8">${l}</head><body>${i}</body></html>`,/<html\b[^>]*\bclass\s*=/i.test(i)?i=i.replace(/<html\b([^>]*?)\bclass\s*=\s*(["'])([^"']*)\2/i,(s,a,c,d)=>{let p=[d.replace(/\b(?:light|dark)\b/g,"").trim(),o?"light":"dark"].filter(Boolean).join(" ");return`<html${a}class=${c}${p}${c}`}):/<html\b/i.test(i)&&(i=i.replace(/<html\b/i,`<html class="${o?"light":"dark"}"`)),i}function jt(e=""){let n=[],t=e||process.env.TELEGRAM_BRIDGE_BROWSER_PATH||"";if(t&&n.push(t),process.platform==="darwin")n.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/Applications/Chromium.app/Contents/MacOS/Chromium","/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge","/Applications/Brave Browser.app/Contents/MacOS/Brave Browser","/Applications/Arc.app/Contents/MacOS/Arc");else if(process.platform==="win32"){let u=process.env.PROGRAMFILES||"C:\\Program Files",i=process.env["PROGRAMFILES(X86)"]||"C:\\Program Files (x86)",o=process.env.LOCALAPPDATA||"";n.push(A.join(u,"Google","Chrome","Application","chrome.exe"),A.join(i,"Google","Chrome","Application","chrome.exe"),A.join(o,"Google","Chrome","Application","chrome.exe"),A.join(u,"Microsoft","Edge","Application","msedge.exe"),A.join(i,"Microsoft","Edge","Application","msedge.exe"),A.join(u,"BraveSoftware","Brave-Browser","Application","brave.exe"))}else n.push("/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/usr/bin/chromium-browser","/snap/bin/chromium","/usr/bin/microsoft-edge","/usr/bin/brave-browser");for(let u of n)if(u&&D.existsSync(u))return u;try{let u=[A.join(G.homedir(),"Library","Caches","ms-playwright"),A.join(G.homedir(),".cache","ms-playwright")];for(let i of u){if(!D.existsSync(i))continue;let o=D.readdirSync(i).filter(r=>r.startsWith("chromium-")).sort().reverse();for(let r of o){let l=process.platform==="darwin"?[A.join(i,r,"chrome-mac-arm64","Google Chrome for Testing.app","Contents","MacOS","Google Chrome for Testing"),A.join(i,r,"chrome-mac","Chromium.app","Contents","MacOS","Chromium")]:[A.join(i,r,"chrome-linux","chrome")];for(let s of l)if(D.existsSync(s))return s}}}catch{}return null}async function Mt(e="",{allowFetch:n=!0}={}){let t=e?A.join(e,"cache"):A.join(G.tmpdir(),"tg-bridge-cache"),u=A.join(t,"tailwindcss.min.js");try{if(D.existsSync(u)&&D.statSync(u).size>5e4)return D.readFileSync(u,"utf8")}catch{}if(!n)return"";try{let i=await fetch(Ft,{signal:AbortSignal.timeout(8e3)});if(!i.ok)return"";let o=await i.text();if(o.length<5e4)return"";D.mkdirSync(t,{recursive:!0,mode:448});let r=`${u}.${process.pid}.${Pe.randomBytes(3).toString("hex")}.tmp`;return D.writeFileSync(r,o,{mode:384}),D.renameSync(r,u),o}catch{return""}}async function Ut(e,n){return new Promise((t,u)=>{let i="",o=setTimeout(()=>{s(),u(new Error("Timed out waiting for headless browser DevTools endpoint"))},n),r=a=>{i+=a.toString("utf8");let c=i.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/);c&&(s(),t({wsUrl:c[1],port:Number(c[2])}))},l=a=>{s(),u(new Error(`Browser exited early (code ${a}): ${i.slice(0,200)}`))},s=()=>{clearTimeout(o),e.stderr?.off("data",r),e.off("exit",l)};e.stderr?.on("data",r),e.on("exit",l)})}async function Lt({browserPath:e,wrappedHtml:n,width:t,deviceScaleFactor:u,timeoutMs:i,outPath:o,tmpProfileDir:r}){let l=wt(e,["--headless=new","--disable-gpu","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--disable-extensions","--disable-sync","--metrics-recording-only","--no-first-run","--mute-audio","--hide-scrollbars","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--remote-debugging-port=0",`--user-data-dir=${r}`,"about:blank"],{stdio:["ignore","ignore","pipe"]}),s=null;try{let{port:a}=await Ut(l,Math.min(6e3,i)),d=await(await fetch(`http://127.0.0.1:${a}/json/list`,{signal:AbortSignal.timeout(3e3)})).json(),g=d.find(_=>_.type==="page"&&_.webSocketDebuggerUrl)||d[0];if(!g?.webSocketDebuggerUrl)throw new Error("No page target exposed by headless browser");s=new WebSocket(g.webSocketDebuggerUrl),await new Promise((_,E)=>{let $=setTimeout(()=>E(new Error("CDP WebSocket open timeout")),3e3);s.addEventListener("open",()=>{clearTimeout($),_()}),s.addEventListener("error",q=>{clearTimeout($),E(new Error(q?.message||"CDP WebSocket error"))})});let p=1,C=new Map,v=(_,E={})=>new Promise(($,q)=>{let W=p++,ge=setTimeout(()=>{C.delete(W),q(new Error(`CDP timeout: ${_}`))},i);C.set(W,{resolve:$,reject:q,timer:ge}),s.send(JSON.stringify({id:W,method:_,params:E}))});s.addEventListener("message",_=>{let E;try{E=JSON.parse(String(_.data))}catch{return}if(E.id&&C.has(E.id)){let $=C.get(E.id);C.delete(E.id),clearTimeout($.timer),E.error?$.reject(new Error(E.error.message||"CDP error")):$.resolve(E.result);return}if(E.method==="Fetch.requestPaused"&&E.params?.requestId){let $=String(E.params.request?.url||"");/^(?:data:|about:|blob:)/i.test($)?v("Fetch.continueRequest",{requestId:E.params.requestId}).catch(()=>{}):v("Fetch.failRequest",{requestId:E.params.requestId,errorReason:"BlockedByClient"}).catch(()=>{})}}),await v("Page.enable"),await v("Fetch.enable",{patterns:[{urlPattern:"*"}]}),await v("Emulation.setDeviceMetricsOverride",{width:t,height:900,deviceScaleFactor:u,mobile:!1});let j=(await v("Page.getFrameTree")).frameTree?.frame?.id;if(!j)throw new Error("Missing main frameId");await v("Page.setDocumentContent",{frameId:j,html:n});let H=(await v("Runtime.evaluate",{awaitPromise:!0,returnByValue:!0,expression:`(async () => {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready.catch(() => {});
        }
        const start = performance.now();
        while (performance.now() - start < 550) {
          const styles = document.querySelectorAll('style').length;
          if (styles >= 2 && performance.now() - start >= 120) break;
          await new Promise((r) => setTimeout(r, 35));
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const body = document.body;
        const rect = body.getBoundingClientRect();
        let maxBottom = Math.ceil(rect.height);
        for (const child of body.children) {
          const cr = child.getBoundingClientRect();
          if (cr.bottom > maxBottom) maxBottom = Math.ceil(cr.bottom + 14);
        }
        const h = Math.max(80, Math.min(2400, Math.max(maxBottom, Math.ceil(body.scrollHeight))));
        const w = Math.max(${t}, Math.min(860, Math.ceil(body.scrollWidth)));
        return { width: w, height: h };
      })()`}))?.result?.value||{width:t,height:420},L=Number(H.width)||t,I=Number(H.height)||420;await v("Emulation.setDeviceMetricsOverride",{width:L,height:I,deviceScaleFactor:u,mobile:!1});let M=await v("Page.captureScreenshot",{format:"png",clip:{x:0,y:0,width:L,height:I,scale:1},captureBeyondViewport:!0});if(!M?.data)throw new Error("Empty screenshot buffer from CDP");let T=Buffer.from(M.data,"base64");return D.writeFileSync(o,T,{mode:384}),{ok:!0,path:o,width:L*u,height:I*u,bytes:T.length,renderer:"cdp"}}finally{try{s?.close()}catch{}try{l.kill("SIGKILL")}catch{}}}async function qt({browserPath:e,wrappedHtml:n,width:t,deviceScaleFactor:u,timeoutMs:i,outPath:o,tmpProfileDir:r}){let l=A.join(r,"card.html");if(D.writeFileSync(l,n,{mode:384}),await It(e,["--headless=new","--disable-gpu","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--disable-extensions","--hide-scrollbars","--host-resolver-rules=MAP * ~NOTFOUND",`--user-data-dir=${r}`,`--window-size=${t},520`,`--force-device-scale-factor=${u}`,"--virtual-time-budget=2000",`--screenshot=${o}`,`file://${l}`],{timeout:i}),!D.existsSync(o))throw new Error("Headless CLI did not write PNG output");let s=D.statSync(o);if(s.size<100)throw new Error("Headless CLI produced empty PNG");return{ok:!0,path:o,width:t*u,height:520*u,bytes:s.size,renderer:"cli"}}async function Ze(e,{theme:n="dark",width:t=720,deviceScaleFactor:u=2,dataDir:i="",timeoutMs:o=12e3,browserPath:r="",allowTailwindFetch:l=!0}={}){let s=jt(r);if(!s)return{ok:!1,error:"No local Chromium/Chrome/Edge browser found for PNG rendering."};let a=ye.test(String(e||""));ye.lastIndex=0;let c="";a&&(c=await Mt(i,{allowFetch:l}));let d=Nt(e,{theme:n,inlineTailwindJs:c,forIframe:!1}),g=Pe.randomBytes(6).toString("hex"),p=A.join(G.tmpdir(),`tg-embed-prof-${g}`),C=A.join(G.tmpdir(),`tg-embed-${g}.png`);D.mkdirSync(p,{recursive:!0,mode:448});try{if(typeof WebSocket=="function")try{return await Lt({browserPath:s,wrappedHtml:d,width:t,deviceScaleFactor:u,timeoutMs:o,outPath:C,tmpProfileDir:p})}catch{}return await qt({browserPath:s,wrappedHtml:d,width:t,deviceScaleFactor:u,timeoutMs:o,outPath:C,tmpProfileDir:p})}catch(v){return D.rmSync(C,{force:!0}),{ok:!1,error:v?.message||String(v)}}finally{D.rmSync(p,{recursive:!0,force:!0})}}function He({html:e,title:n="",summary:t="",fileName:u="card.html",botUsername:i="",theme:o="dark"}){return{v:1,kind:"html",title:n||qe(e,u),summary:t||"Interactive HTML Artifact",botUsername:i,data:{html:String(e||""),fileName:String(u||"card.html"),theme:o==="light"?"light":"dark"}}}function b(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function Ve(e){return b(e).replace(/"/g,"&quot;")}function Ce(e){if(!e)return"";let n=String(e),t=[],u=o=>{let r=t.length;return t.push(o),`\0TGPH${r}\0`},i=n.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g,(o,r,l)=>{let s=l.replace(/\n$/,""),a=r?` class="language-${Ve(r)}"`:"";return u(`<pre><code${a}>${b(s)}</code></pre>`)});return i=i.replace(/`([^`\n]+)`/g,(o,r)=>u(`<code>${b(r)}</code>`)),i=i.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(o,r,l)=>/^https?:\/\//i.test(l)||/^tg:\/\//i.test(l)?u(`<a href="${Ve(l)}">${b(r)}</a>`):u(`<code>${b(r)}</code>`)),i=b(i),i=i.replace(/^#{1,6}\s+(.+)$/gm,"<b>$1</b>"),i=i.replace(/(?:^&gt; ?.*(?:\n|$))+/gm,o=>`<blockquote>${o.trimEnd().split(`
`).map(l=>l.replace(/^&gt; ?/,"")).join(`
`)}</blockquote>
`),i=i.replace(/\*\*([^*\n]+)\*\*/g,"<b>$1</b>"),i=i.replace(/(?<![\w])__([^_\n]+)__(?![\w])/g,"<b>$1</b>"),i=i.replace(/~~([^~\n]+)~~/g,"<s>$1</s>"),i=i.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g,"<i>$1</i>"),i=i.replace(/\u0000TGPH(\d+)\u0000/g,(o,r)=>t[Number(r)]||""),i.trim()}function K(e,n=3900){let t=String(e||"").trim();if(!t)return[];if(Ce(t).length<=n)return[Ce(t)];let u=Math.floor(n*.78),i=[],o=t.split(`
`),r=[],l=!1,s="",a=()=>{if(r.length===0)return;let c=r.join(`
`);l&&(c+="\n```");let d=Ce(c);if(d.length<=n)i.push(d);else{let g=b(c);for(let p=0;p<g.length;p+=n)i.push(g.slice(p,p+n))}r=l?[`\`\`\`${s}`]:[]};for(let c of o){let d=c.match(/^```([a-zA-Z0-9_+-]*)/);if(r.join(`
`).length+c.length+1>u&&r.length>0&&a(),c.length>u)for(let p=0;p<c.length;p+=u)r.push(c.slice(p,p+u)),p+u<c.length&&a();else r.push(c);d&&(l?(l=!1,s=""):(l=!0,s=d[1]||""))}return a(),i.filter(Boolean)}import X from"node:fs";import Je from"node:os";import k from"node:path";var oe=k.join(Je.homedir(),".gemini",".telegram-bridge-datadir"),Zt=k.join(Je.homedir(),".gemini","antigravity","plugin_data","telegram-bridge");function ae(e){return typeof e=="string"&&e.trim().length>0&&!e.includes("${")}function Ht(e=[]){for(let n=0;n<e.length;n++){let t=e[n];if(t==="--data-dir"&&n+1<e.length)return e[n+1];if(t.startsWith("--data-dir="))return t.slice(11)}return null}function Vt(){try{let e=X.readFileSync(oe,"utf8").trim();if(ae(e))return e}catch{}return null}function Jt(e){try{X.mkdirSync(k.dirname(oe),{recursive:!0});let n=`${oe}.${process.pid}.tmp`;X.writeFileSync(n,e+`
`,{mode:384}),X.renameSync(n,oe)}catch{}}function We(e=process.argv.slice(2),n={}){let{recordPointer:t=!1}=n,u=null,i=!1;if(ae(process.env.TG_BRIDGE_DATA_DIR))u=k.resolve(process.env.TG_BRIDGE_DATA_DIR);else{let o=Ht(e);if(ae(o))u=k.resolve(o),i=!0;else if(ae(process.env.PLUGIN_DATA))u=k.resolve(process.env.PLUGIN_DATA),i=!0;else{let r=Vt();u=r?k.resolve(r):Zt}}return X.mkdirSync(u,{recursive:!0,mode:448}),t&&i&&!process.env.TG_BRIDGE_DATA_DIR&&Jt(u),u}function Y(e){return{dataDir:e,configPath:k.join(e,"config.json"),statePath:k.join(e,"state.json"),eventsPath:k.join(e,"events.jsonl"),lockPath:k.join(e,"poller.lock.json"),uploadsDir:k.join(e,"uploads")}}import Wt from"node:zlib";var Gt="https://zyr3x.github.io/antigravity-telegram-bridge/view.html",Ge=7500;function Kt(e){let n=JSON.stringify(e);return Wt.deflateRawSync(Buffer.from(n,"utf8"),{level:9}).toString("base64url")}function Ke(e,n=Gt){let t=Kt(e);return`${n}#p=${t}`}function Xe(e,{hasCwd:n=!1}={}){let t=String(e||"");if(!t.trim())return{kind:"plain",options:[],isPlan:!1,isChange:!1};let u=/^#{1,3}\s*(?:📋\s*)?(?:IMPLEMENTATION\s+)?PLAN\b/im.test(t)||/\bimplementation_plan\.md\b/i.test(t),i=[],o=/^(?:[-*•]|\d+\.)\s*\*{0,2}(Option\s+[A-D1-4]|Variant\s+[A-D1-4]|Вариант\s+[А-ГA-D1-4])(?:\s*[:—–-]\s*|\*{0,2}\s*[:—–-]\s*)([^\n]+)/gim,r;for(;(r=o.exec(t))!==null&&i.length<4;){let a=r[1].trim(),c=r[2].replace(/\*+/g,"").trim(),d=c?`${a}: ${c.slice(0,22)}${c.length>22?"\u2026":""}`:a;i.push({buttonText:d.slice(0,34),replyValue:`${a} (${c.slice(0,80)})`})}let l=n&&(/^#{1,3}\s*(?:📝\s*CHANGE|🏁\s*DONE|🐛\s*BUG)\b/im.test(t)||/\*\*Changed:\*\*/i.test(t));return{kind:i.length>=2?"clarify":u?"plan":l?"change":"plain",options:i,isPlan:u,isChange:l}}function Ye(e,n=0){let t=[],u=e.pages?.length||1;if(u>1){let o=[];n>0&&o.push({text:"\u25C0 Prev",callback_data:`sui:pg:${e.id}:${n-1}`}),o.push({text:`\u{1F4C4} ${n+1} / ${u}`,callback_data:`sui:noop:${e.id}`}),n<u-1&&o.push({text:"Next \u25B6",callback_data:`sui:pg:${e.id}:${n+1}`}),t.push(o)}if(e.smart?.options?.length>=2)for(let o=0;o<e.smart.options.length;o+=2)t.push(e.smart.options.slice(o,o+2).map((r,l)=>({text:`\u{1F518} ${r.buttonText}`,callback_data:`sui:opt:${e.id}:${o+l}`})));else e.smart?.isPlan&&t.push([{text:"\u2705 Proceed",callback_data:`sui:plan_ok:${e.id}`},{text:"\u270F\uFE0F Revise",callback_data:`sui:plan_rev:${e.id}`}]);let i=[];return e.smart?.isChange&&e.cwd&&i.push({text:"\u{1F4CA} Git Diff",callback_data:`sui:diff:${e.id}`}),(u>1||e.smart?.isPlan)&&i.push({text:"\u{1F4E5} Full .md",callback_data:`sui:dl:${e.id}`}),i.length>0&&t.push(i),t.length>0?{inline_keyboard:t}:null}function Qe(e){let{kind:n,title:t,summary:u,data:i={}}=e,r=[`${{table:"\u{1F4CA}",chart:"\u{1F4C8}",diff:"\u{1F9E9}",cards:"\u{1F5C2}",form:"\u{1F39B}",html:"\u{1F5BC}"}[n]||"\u2728"} <b>${b(t||"Interactive View")}</b>`];if(u&&r.push(b(u)),n==="table"){let l=Array.isArray(i.columns)?i.columns:[],s=Array.isArray(i.rows)?i.rows:[];r.push(""),r.push(`<i>${s.length} row(s) \xB7 ${l.length} column(s)</i>`);for(let a of s.slice(0,3)){let c=Array.isArray(a)?a:l.map(d=>a?.[d]??"");r.push(`\u2022 <code>${b(c.slice(0,3).join(" \u2502 ").slice(0,80))}</code>`)}s.length>3&&r.push(`<i>\u2026 +${s.length-3} more in Interactive UI</i>`)}else if(n==="chart"){let l=Array.isArray(i.items)?i.items:[],s=Math.max(1,...l.map(a=>Number(a.value)||0));r.push("");for(let a of l.slice(0,5)){let c=Number(a.value)||0,d="\u2588".repeat(Math.max(1,Math.round(c/s*10)));r.push(`<code>${d.padEnd(10,"\u2591")}</code> <b>${b(a.label)}</b>: ${b(a.displayValue??c)}`)}}else if(n==="diff"){let l=Array.isArray(i.files)?i.files:[],s=l.reduce((c,d)=>c+(d.additions||0),0),a=l.reduce((c,d)=>c+(d.deletions||0),0);r.push(""),r.push(`<i>${l.length} file(s) \xB7 +${s} / -${a}</i>`);for(let c of l.slice(0,4))r.push(`\u2022 <code>${b(c.name)}</code> (<b>+${c.additions||0}</b> / <b>-${c.deletions||0}</b>)`)}else if(n==="cards"){let l=Array.isArray(i.items)?i.items:[];r.push("");for(let s of l.slice(0,4)){let a=s.badge?` [${b(s.badge)}]`:"";r.push(`\u2022 <b>${b(s.title||"Item")}</b>${a}${s.body?` \u2014 ${b(String(s.body).slice(0,70))}`:""}`)}}else if(n==="form"){let l=Array.isArray(i.fields)?i.fields:[];r.push(""),r.push(`<i>${l.length} interactive field(s) \u2014 open below to configure &amp; submit</i>`)}else if(n==="html"){let l=re(i.html||"",700);if(l){let s=l.split(`
`).filter(a=>a.trim()&&a.trim()!==String(t||"").trim()).slice(0,6);if(s.length>0){r.push("");for(let a of s)r.push(b(a.slice(0,140)))}}}return r.join(`
`)}import at from"node:crypto";import P from"node:fs";import st from"node:path";var et=250,tt=500,nt=100,ut=60,it=50,rt=40,ot=40;function Xt(){return{schemaVersion:2,botToken:"",botInfo:null,admins:[],enabled:!0,pollingPaused:!1,defaultModel:"inherit",uploadsDir:"",events:{autoReplyOnStop:!0,liveProgress:!0,errorAlerts:!0,smartActionButtons:!0,paginatedReplies:!0,forumTopicHub:!0,agentEmbedMode:"photo_miniapp",agentEmbedTheme:"dark",voiceReplyOnVoice:!0,voiceReplyMode:"auto",acceptIncomingVoice:!0,notifyAllCompletions:!1,notifyAllErrors:!1,silentInfo:!0,progressThrottleMs:3e3,maxFileSizeMb:20,quietHours:{enabled:!1,start:"23:00",end:"08:00"}},tts:{provider:"auto",voice:"auto",geminiApiKey:""},routes:[]}}function Yt(){return{schemaVersion:2,offset:0,pairing:null,sessions:{},messageMap:{},inbox:[],pendingAsks:{},decks:{},pendingForms:{},availableModels:null,modelsUpdatedAt:null,stats:{messagesIn:0,messagesOut:0,localCommandsHandled:0,hookDeliveries:0,estimatedTokensSaved:0,errors:0,startedAt:new Date().toISOString()},daemon:{pid:null,owner:null,startedAt:null,lastHeartbeat:null,status:"stopped",lastError:null}}}function Qt(e){let n=Xt();return!e||typeof e!="object"?n:{...n,...e,events:{...n.events,...e.events||{},quietHours:{...n.events.quietHours,...e.events?.quietHours||{}}},tts:{...n.tts,...e.tts||{}},admins:Array.isArray(e.admins)?e.admins:[],routes:Array.isArray(e.routes)?e.routes:[]}}function lt(e){let n=Yt();return!e||typeof e!="object"?n:{...n,...e,sessions:e.sessions&&typeof e.sessions=="object"?e.sessions:{},messageMap:e.messageMap&&typeof e.messageMap=="object"?e.messageMap:{},inbox:Array.isArray(e.inbox)?e.inbox:[],pendingAsks:e.pendingAsks&&typeof e.pendingAsks=="object"?e.pendingAsks:{},decks:e.decks&&typeof e.decks=="object"?e.decks:{},pendingForms:e.pendingForms&&typeof e.pendingForms=="object"?e.pendingForms:{},availableModels:Array.isArray(e.availableModels)?e.availableModels:null,modelsUpdatedAt:e.modelsUpdatedAt||null,stats:{...n.stats,...e.stats||{}},daemon:{...n.daemon,...e.daemon||{}}}}function en(e,n,t=384){P.mkdirSync(st.dirname(e),{recursive:!0});let u=`${e}.${process.pid}.${at.randomBytes(4).toString("hex")}.tmp`;P.writeFileSync(u,JSON.stringify(n,null,2)+`
`,{mode:t}),P.renameSync(u,e)}function ct(e){try{let n=P.readFileSync(e,"utf8");return JSON.parse(n)}catch{return null}}function Q(e){let{configPath:n}=Y(e);return Qt(ct(n))}function se(e){let{statePath:n}=Y(e);return lt(ct(n))}function tn(e,n){let{statePath:t}=Y(e),u=lt(n),i=Object.entries(u.messageMap);i.length>tt&&(i.sort((a,c)=>(c[1]?.ts||0)-(a[1]?.ts||0)),u.messageMap=Object.fromEntries(i.slice(0,tt)));let o=Object.entries(u.sessions);o.length>nt&&(o.sort((a,c)=>String(c[1]?.lastActiveAt||"").localeCompare(String(a[1]?.lastActiveAt||""))),u.sessions=Object.fromEntries(o.slice(0,nt))),u.inbox.length>ut&&(u.inbox=u.inbox.slice(0,ut));let r=Object.entries(u.pendingAsks);r.length>it&&(r.sort((a,c)=>String(c[1]?.createdAt||"").localeCompare(String(a[1]?.createdAt||""))),u.pendingAsks=Object.fromEntries(r.slice(0,it)));let l=Object.entries(u.decks);l.length>rt&&(l.sort((a,c)=>String(c[1]?.createdAt||"").localeCompare(String(a[1]?.createdAt||""))),u.decks=Object.fromEntries(l.slice(0,rt)));let s=Object.entries(u.pendingForms);return s.length>ot&&(s.sort((a,c)=>String(c[1]?.createdAt||"").localeCompare(String(a[1]?.createdAt||""))),u.pendingForms=Object.fromEntries(s.slice(0,ot))),en(t,u,384),u}function J(e,n){let t=se(e),u=n(t)||t;return tn(e,u)}function Ee(e,n){let{eventsPath:t}=Y(e);P.mkdirSync(st.dirname(t),{recursive:!0});let u={id:at.randomBytes(6).toString("hex"),ts:new Date().toISOString(),...n};P.appendFileSync(t,JSON.stringify(u)+`
`,{mode:384});try{if(P.statSync(t).size>160*1024){let o=P.readFileSync(t,"utf8").split(`
`).filter(Boolean);if(o.length>et){let r=o.slice(-et).join(`
`)+`
`,l=`${t}.${process.pid}.tmp`;P.writeFileSync(l,r,{mode:384}),P.renameSync(l,t)}}}catch{}return u}function le(e){return!!(e?.botToken&&e.admins?.length>0)}function _e(e,n=null){let t=new Set(["off","auto","always","only"]);if(n?.voiceMode&&t.has(n.voiceMode))return n.voiceMode;if(e?.events?.voiceReplyOnVoice===!1&&(!e?.events?.voiceReplyMode||e.events.voiceReplyMode==="auto"))return"off";let u=e?.events?.voiceReplyMode;return t.has(u)?u:"auto"}function ce(e,n){return n&&e.routes.find(t=>t.conversationId===n)||null}function xe(e){let n=e.routes.find(t=>t.mode==="interactive");return n?{chatId:String(n.chatId),threadId:n.threadId??null}:e.admins.length>0?{chatId:String(e.admins[0].chatId||e.admins[0].id),threadId:null}:null}function Ae(e,n=new Date){let t=e?.events?.quietHours;if(!t?.enabled||!t.start||!t.end)return!1;let u=l=>{let[s,a]=String(l).split(":").map(Number);return Number.isNaN(s)||Number.isNaN(a)?null:s*60+a},i=u(t.start),o=u(t.end);if(i===null||o===null)return!1;let r=n.getHours()*60+n.getMinutes();return i<=o?r>=i&&r<o:r>=i||r<o}import dt from"node:fs";import ft from"node:path";var nn="https://api.telegram.org",pt=3;function De(e,n=""){let t=String(e??"");return n&&(t=t.split(n).join("[REDACTED]")),t.replace(/bot\d{5,15}:[A-Za-z0-9_-]{10,}/g,"bot[REDACTED]")}function $e(e,n){return new Promise((t,u)=>{if(n?.aborted)return u(n.reason||new Error("Aborted"));let i=setTimeout(t,e);n?.addEventListener("abort",()=>{clearTimeout(i),u(n.reason||new Error("Aborted"))},{once:!0})})}async function U(e,n,t=null,u={}){let{timeoutMs:i=15e3,signal:o=null,isFormData:r=!1}=u,l=`${nn}/bot${e}/${n}`,s=null;for(let a=0;a<pt;a++){let c=new AbortController,d=setTimeout(()=>c.abort(new Error(`Timeout after ${i}ms`)),i),g=()=>c.abort(o.reason||new Error("Aborted"));o?.addEventListener("abort",g,{once:!0});try{let p={method:t?"POST":"GET",signal:c.signal};t&&(r?p.body=t:(p.headers={"Content-Type":"application/json"},p.body=JSON.stringify(t)));let C=await fetch(l,p),v=await C.text(),S=null;try{S=JSON.parse(v)}catch{S={ok:!1,description:v||`HTTP ${C.status}`}}if(C.ok&&S?.ok)return{ok:!0,result:S.result};s=S?.description||`HTTP ${C.status}`;let j=S?.error_code||C.status;if(j===429){let ie=Number(S?.parameters?.retry_after||2**a);await $e(Math.min(ie,30)*1e3,o);continue}if(j>=500){await $e(1e3*2**a,o);continue}return{ok:!1,errorCode:j,error:De(s,e),raw:S}}catch(p){if(o?.aborted)return{ok:!1,aborted:!0,error:"Aborted"};s=De(p?.message||String(p),e),a<pt-1&&await $e(1e3*2**a,o)}finally{clearTimeout(d),o?.removeEventListener("abort",g)}}return{ok:!1,error:De(s||"Unknown Telegram API error",e)}}async function de(e,{chatId:n,text:t,threadId:u=null,parseMode:i="HTML",disableNotification:o=!1,replyToMessageId:r=null,replyMarkup:l=null}){let s={chat_id:n,text:t};i&&i.toLowerCase()!=="none"&&(s.parse_mode=i),u!=null&&u!==""&&(s.message_thread_id=Number(u)),o&&(s.disable_notification=!0),r&&(s.reply_parameters={message_id:Number(r),allow_sending_without_reply:!0}),l&&(s.reply_markup=l);let a=await U(e,"sendMessage",s);return!a.ok&&s.parse_mode&&/can't parse entities/i.test(a.error||"")?(delete s.parse_mode,U(e,"sendMessage",s)):a}async function Se(e,{chatId:n,messageId:t,text:u,parseMode:i="HTML",replyMarkup:o=null}){let r={chat_id:n,message_id:Number(t),text:u};i&&i.toLowerCase()!=="none"&&(r.parse_mode=i),o&&(r.reply_markup=o);let l=await U(e,"editMessageText",r);return!l.ok&&/message is not modified/i.test(l.error||"")?{ok:!0,unchanged:!0}:!l.ok&&r.parse_mode&&/can't parse entities/i.test(l.error||"")?(delete r.parse_mode,U(e,"editMessageText",r)):l}async function ee(e,{chatId:n,messageId:t}){return U(e,"deleteMessage",{chat_id:n,message_id:Number(t)})}async function we(e,{chatId:n,action:t="typing",threadId:u=null}){let i={chat_id:n,action:t};return u!=null&&u!==""&&(i.message_thread_id=Number(u)),U(e,"sendChatAction",i,{timeoutMs:8e3})}var mt={photo:{method:"sendPhoto",field:"photo",mime:"image/png"},voice:{method:"sendVoice",field:"voice",mime:"audio/ogg"},audio:{method:"sendAudio",field:"audio",mime:"audio/mpeg"},video:{method:"sendVideo",field:"video",mime:"video/mp4"},video_note:{method:"sendVideoNote",field:"video_note",mime:"video/mp4"},document:{method:"sendDocument",field:"document",mime:"application/octet-stream"}};function un(e,n){let t=ft.extname(e||"").toLowerCase();return{".ogg":"audio/ogg",".opus":"audio/ogg",".mp3":"audio/mpeg",".m4a":"audio/mp4",".wav":"audio/wav",".aiff":"audio/aiff",".flac":"audio/flac",".mp4":"video/mp4",".webm":"video/webm",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp"}[t]||n}async function te(e,n,{chatId:t,filePath:u,caption:i="",threadId:o=null,disableNotification:r=!1,parseMode:l="HTML",title:s="",replyMarkup:a=null,replyToMessageId:c=null}){if(!dt.existsSync(u))return{ok:!1,error:`File not found: ${u}`};let d=mt[n]||mt.document,g=dt.readFileSync(u),p=ft.basename(u),C=un(p,d.mime),v=new FormData;return v.append("chat_id",String(t)),v.append(d.field,new Blob([g],{type:C}),p),n==="audio"&&s&&v.append("title",String(s).slice(0,120)),i&&(v.append("caption",i.slice(0,1024)),l&&l.toLowerCase()!=="none"&&v.append("parse_mode",l)),o!=null&&o!==""&&v.append("message_thread_id",String(o)),c&&v.append("reply_to_message_id",String(c)),r&&v.append("disable_notification","true"),a&&v.append("reply_markup",JSON.stringify(a)),U(e,d.method,v,{timeoutMs:9e4,isFormData:!0})}async function pe(e,{chatId:n,buffer:t,fileName:u,mimeType:i="text/plain;charset=utf-8",caption:o="",threadId:r=null,disableNotification:l=!1,parseMode:s="HTML",replyMarkup:a=null}){let c=new FormData;return c.append("chat_id",String(n)),c.append("document",new Blob([t],{type:i}),u),o&&(c.append("caption",o.slice(0,1024)),s&&s.toLowerCase()!=="none"&&c.append("parse_mode",s)),r!=null&&r!==""&&c.append("message_thread_id",String(r)),l&&c.append("disable_notification","true"),a&&c.append("reply_markup",JSON.stringify(a)),U(e,"sendDocument",c,{timeoutMs:6e4,isFormData:!0})}function ht(e){if(!Array.isArray(e)||e.length===0)return null;let n=e.map(t=>(Array.isArray(t)?t:[t]).filter(u=>u&&u.text&&(u.callback_data||u.url||u.web_app?.url)).map(u=>u.web_app?.url?{text:String(u.text),web_app:{url:String(u.web_app.url)}}:u.url?{text:String(u.text),url:String(u.url)}:{text:String(u.text),callback_data:String(u.callback_data).slice(0,64)})).filter(t=>t.length>0);return n.length>0?{inline_keyboard:n}:null}import Be from"node:fs";import gt from"node:path";function vt(e){try{return Be.readFileSync(e,"utf8").split(`
`).filter(Boolean)}catch{return[]}}function bt(e){try{return JSON.parse(e)}catch{return null}}function rn(e,n){let t=gt.dirname(e),u=gt.join(t,"transcript_full.jsonl");if(!Be.existsSync(u))return null;let i=vt(u);for(let o=i.length-1;o>=0;o--){let r=bt(i[o]);if(r&&r.step_index===n)return r}return null}function yt(e){if(!e||!Be.existsSync(e))return null;let n=vt(e);if(n.length===0)return null;let t=null,u=null,i=0,o=0,r=null;for(let l=n.length-1;l>=0;l--){let s=bt(n[l]);if(s){if(s.type==="USER_INPUT")break;if(s.type==="PLANNER_RESPONSE"&&(typeof s.input_tokens=="number"&&(i+=s.input_tokens),typeof s.output_tokens=="number"&&(o+=s.output_tokens),!r&&s.model&&(r=s.model),!u&&s.error&&(u=s.error),!t&&typeof s.content=="string"&&s.content.trim().length>0)){let a=s;if(Array.isArray(s.truncated_fields)&&s.truncated_fields.includes("content")&&typeof s.step_index=="number"){let c=rn(e,s.step_index);c&&typeof c.content=="string"&&c.content.length>=s.content.length&&(a=c)}t={stepIndex:a.step_index??null,content:a.content.trim(),model:a.model||r,createdAt:a.created_at||null}}}}return!t&&!u?null:{stepIndex:t?.stepIndex??null,content:t?.content||"",error:u,model:t?.model||r,inputTokens:i,outputTokens:o,createdAt:t?.createdAt||new Date().toISOString()}}import{execFile as Ct}from"node:child_process";import ke from"node:crypto";import N from"node:fs";import Ie from"node:os";import Z from"node:path";import{promisify as on}from"node:util";var me=on(Ct),Et=new Set(["Kore","Puck","Charon","Aoede","Fenrir","Algenib","Gacrux","Sulafat","Enceladus","Leda","Orus","Zephyr"]);function an(){let e=[process.env.FFMPEG_PATH,Z.join(Ie.homedir(),"homebrew","bin","ffmpeg"),"/opt/homebrew/bin/ffmpeg","/usr/local/bin/ffmpeg","/usr/bin/ffmpeg","ffmpeg"].filter(Boolean);for(let n of e)if(n==="ffmpeg"||N.existsSync(n))return n;return null}function Fe(e,n=700){let t=String(e||"");if(t=t.replace(/```[\s\S]*?```/g," "),t=t.replace(/\[([^\]]+)\]\((?:file|https?|customization):\/\/[^)]+\)/gi,(o,r)=>/^[a-z0-9_.-]+#L\d+/i.test(r.trim())?"":r),t=t.replace(/https?:\/\/\S+/gi,""),t=t.replace(/^\s*[-*•]\s*\*{0,2}(?:Ref|Docs|File|Changed)\s*:\*{0,2}.*$/gim,""),t=t.replace(/^#{1,6}\s*(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*)?(?:OK|ANSWER|DONE|DEPLOYED|CHANGE|BUG|PLAN|CLARIFY|PROGRESS|TESTS)\s*:?\s*/gimu,""),t=t.replace(/^#{1,6}\s*/gm,""),t=t.replace(/[*_`~]+/g,""),t=t.replace(/^\s*[-*•]\s+/gm,""),t=t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,""),t=t.replace(/\s+/g," ").trim(),t.length<=n)return t;let u=t.slice(0,n),i=Math.max(u.lastIndexOf(". "),u.lastIndexOf("! "),u.lastIndexOf("? "));return(i>n*.45?u.slice(0,i+1):u).trim()}async function fe(e,n=Ie.tmpdir()){let t=Z.extname(e).toLowerCase();if(t===".ogg"||t===".opus")return{path:e,isTemp:!1,sendKind:"voice"};let u=an();if(!u)return{path:e,isTemp:!1,sendKind:"audio"};let i=Z.join(n,`tg_voice_${Date.now()}_${ke.randomBytes(3).toString("hex")}.ogg`);try{if(await me(u,["-y","-loglevel","error","-i",e,"-vn","-c:a","libopus","-b:a","48k","-vbr","on","-application","voip","-ac","1","-ar","48000",i],{timeout:3e4}),N.existsSync(i)&&N.statSync(i).size>0)return{path:i,isTemp:!0,sendKind:"voice"}}catch{}return{path:e,isTemp:!1,sendKind:"audio"}}function sn(e={}){let n=e?.tts?.geminiApiKey||process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY||"";return String(n).trim()}function ln(e){if(!e||e==="auto")return"Kore";if(e.startsWith("voice_")||e.startsWith("voicekey_"))return e;for(let n of Et)if(n.toLowerCase()===String(e).toLowerCase())return n;return"Kore"}async function cn({text:e,voice:n,style:t,apiKey:u,workDir:i}){let o={type:"text",text:e};t&&String(t).trim()&&(o.annotations=[{type:"speech_metadata",style:String(t).trim().slice(0,140)}]);let r={model:"gemini-3.8-flash-tts",store:!1,input:[{type:"user_input",content:[o]}],response_format:{type:"audio"},generation_config:{speech_config:[{voice:ln(n)}]}},l=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":u},body:JSON.stringify(r),signal:AbortSignal.timeout(45e3)});if(!l.ok){let d=await l.text().catch(()=>"");throw new Error(`Gemini TTS HTTP ${l.status}: ${d.slice(0,200)}`)}let a=((await l.json()).steps||[]).filter(d=>d.type==="model_output").flatMap(d=>d.content||[]).filter(d=>d.type==="audio"&&d.data).pop();if(!a?.data)throw new Error("Gemini TTS response contained no audio data");let c=Z.join(i,`tg_gemini_tts_${Date.now()}_${ke.randomBytes(3).toString("hex")}.wav`);N.writeFileSync(c,Buffer.from(a.data,"base64"),{mode:384});try{let d=await fe(c,i);return d.isTemp&&d.path!==c?(N.rmSync(c,{force:!0}),{ok:!0,path:d.path,sendKind:d.sendKind,engine:"gemini-3.8-flash-tts"}):{ok:!0,path:c,sendKind:"audio",engine:"gemini-3.8-flash-tts"}}catch(d){throw N.rmSync(c,{force:!0}),d}}async function dn({text:e,voice:n,workDir:t}){let u=/[А-Яа-яЁё]/.test(e),i=process.platform,o=`${Date.now()}_${ke.randomBytes(3).toString("hex")}`;if(i==="darwin"&&N.existsSync("/usr/bin/say")){let r=Z.join(t,`tg_say_${o}.aiff`),l=n&&n!=="auto"&&!Et.has(n)&&!n.startsWith("voice_")?n:u?"Milena":"Samantha";try{await me("/usr/bin/say",["-v",l,"-o",r,e],{timeout:3e4})}catch{await me("/usr/bin/say",["-o",r,e],{timeout:3e4})}let s=await fe(r,t);return s.isTemp&&s.path!==r?(N.rmSync(r,{force:!0}),{ok:!0,path:s.path,sendKind:s.sendKind,engine:"macos-say-opus"}):{ok:!0,path:r,sendKind:"audio",engine:"macos-say"}}if(i==="win32"){let r=Z.join(t,`tg_win_tts_${o}.wav`),l=["Add-Type -AssemblyName System.Speech;","$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",`$s.SetOutputToWaveFile('${r.replace(/'/g,"''")}');`,"$t = [Console]::In.ReadToEnd();","$s.Speak($t);","$s.Dispose();"].join(" ");await new Promise((a,c)=>{Ct("powershell.exe",["-NoProfile","-NonInteractive","-Command",l],{timeout:3e4},g=>g?c(g):a()).stdin?.end(e,"utf8")});let s=await fe(r,t);return s.isTemp&&s.path!==r?(N.rmSync(r,{force:!0}),{ok:!0,path:s.path,sendKind:s.sendKind,engine:"windows-tts-opus"}):{ok:!0,path:r,sendKind:"audio",engine:"windows-tts"}}for(let r of["espeak-ng","espeak"])try{let l=Z.join(t,`tg_linux_tts_${o}.wav`);await me(r,["-v",u?"ru":"en","-w",l,e],{timeout:3e4});let s=await fe(l,t);return s.isTemp&&s.path!==l?(N.rmSync(l,{force:!0}),{ok:!0,path:s.path,sendKind:s.sendKind,engine:`${r}-opus`}):{ok:!0,path:l,sendKind:"audio",engine:r}}catch{}return{ok:!1,error:"No TTS engine available. Set a Gemini API Key in Dashboard \u2192 Events (for gemini-3.8-flash-tts) or install espeak-ng/ffmpeg."}}async function Te({text:e,voice:n="auto",style:t="",config:u={},workDir:i=Ie.tmpdir()}){let o=String(e||"").trim();if(!o)return{ok:!1,error:"Empty text for speech synthesis"};let r=u?.tts?.provider||"auto",l=sn(u);if(l&&r!=="local")try{return await cn({text:o,voice:n!=="auto"?n:u?.tts?.voice||"Kore",style:t,apiKey:l,workDir:i})}catch(s){if(r==="gemini")return{ok:!1,error:s?.message||String(s)}}return dn({text:o,voice:n!=="auto"?n:u?.tts?.voice||"auto",workDir:i})}var he=`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <script>
      (() => {
        const t = new URLSearchParams(location.search).get("theme");
        if (t === "dark" || t === "light") {
          document.documentElement.dataset.theme = t;
          const m = document.querySelector('meta[name="color-scheme"]');
          if (m) m.content = t;
        }
      })();
    </script>
    <title>Bridge for Telegram \u2014 Interactive View</title>
    <link rel="icon" type="image/png" href="logo.png" />
    <script src="https://telegram.org/js/telegram-web-app.js" async></script>
    <style>
      :root {
        color-scheme: light dark;
        --bg: var(--tg-theme-bg-color, light-dark(#f8fafc, #080c15));
        --surface: var(--tg-theme-secondary-bg-color, light-dark(#ffffff, #101624));
        --surface-2: light-dark(#f1f5f9, #172033);
        --fg: var(--tg-theme-text-color, light-dark(#0f172a, #f1f5f9));
        --fg-2: var(--tg-theme-hint-color, light-dark(#526075, #94a3b8));
        --accent: var(--tg-theme-button-color, light-dark(#0284c7, #38bdf8));
        --accent-fg: var(--tg-theme-button-text-color, #ffffff);
        --border: light-dark(#e2e8f0, #233049);
        --ok: light-dark(#15803d, #4ade80);
        --ok-bg: light-dark(#dcfce7, rgba(74, 222, 128, 0.14));
        --err: light-dark(#b91c1c, #f87171);
        --err-bg: light-dark(#fee2e2, rgba(248, 113, 113, 0.14));
        --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        --ctrl-h: 40px;
      }
      :root[data-theme="dark"] {
        color-scheme: dark;
        --bg: #080c15;
        --surface: #101624;
        --surface-2: #172033;
        --fg: #f1f5f9;
        --fg-2: #94a3b8;
        --accent: #38bdf8;
        --border: #233049;
        --ok: #4ade80;
        --ok-bg: rgba(74, 222, 128, 0.14);
        --err: #f87171;
        --err-bg: rgba(248, 113, 113, 0.14);
      }
      :root[data-theme="light"] {
        color-scheme: light;
        --bg: #f8fafc;
        --surface: #ffffff;
        --surface-2: #f1f5f9;
        --fg: #0f172a;
        --fg-2: #526075;
        --accent: #0284c7;
        --border: #e2e8f0;
        --ok: #15803d;
        --ok-bg: #dcfce7;
        --err: #b91c1c;
        --err-bg: #fee2e2;
      }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      html, body {
        margin: 0;
        padding: 0;
        background: var(--bg);
        color: var(--fg);
        font-family: var(--font);
        font-size: 0.875rem;
        line-height: 1.5;
        -webkit-font-smoothing: antialiased;
        overflow-x: clip;
      }
      .shell {
        max-width: 960px;
        margin: 0 auto;
        padding: 14px 14px 28px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .header {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 13px 15px;
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .title { margin: 0; font-size: 1rem; font-weight: 700; letter-spacing: -0.01em; text-wrap: balance; }
      .sub { margin: 3px 0 0; font-size: 0.78rem; color: var(--fg-2); }
      .pill {
        display: inline-flex;
        align-items: center;
        min-block-size: 24px;
        padding: 2px 10px;
        border-radius: 999px;
        font-size: 0.69rem;
        font-weight: 650;
        letter-spacing: 0.04em;
        background: color-mix(in oklab, var(--accent) 16%, transparent);
        color: var(--accent);
        white-space: nowrap;
        flex-shrink: 0;
      }
      .toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      input[type="text"], input[type="number"], select {
        margin: 0;
        width: 100%;
        min-block-size: var(--ctrl-h);
        padding: 8px 12px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--surface-2);
        color: var(--fg);
        font: inherit;
        font-size: 0.875rem;
        line-height: 1.3;
        transition: border-color 0.15s ease;
      }
      input[type="text"]:focus-visible,
      input[type="number"]:focus-visible,
      select:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 1px;
        border-color: var(--accent);
      }
      .toolbar > input[type="text"],
      .toolbar > input[type="number"],
      .toolbar > select {
        width: auto;
        flex: 1 1 180px;
        min-width: 140px;
      }
      .btn {
        appearance: none;
        margin: 0;
        min-block-size: var(--ctrl-h);
        padding: 8px 15px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--fg);
        font: inherit;
        font-size: 0.82rem;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: border-color 0.15s ease, filter 0.15s ease;
      }
      .btn:hover { border-color: var(--accent); }
      .btn-primary {
        background: linear-gradient(135deg, #4338ca, #0284c7);
        border-color: transparent;
        color: #ffffff;
        box-shadow: 0 6px 18px rgba(2, 132, 199, 0.25);
      }
      .btn-primary:hover { filter: brightness(1.08); border-color: transparent; }
      .chip-bar {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
      }
      .chip-bar::-webkit-scrollbar { display: none; }
      .chip {
        appearance: none;
        border: 1px solid var(--border);
        background: var(--surface);
        color: var(--fg-2);
        min-block-size: 30px;
        padding: 4px 12px;
        border-radius: 999px;
        font: inherit;
        font-size: 0.76rem;
        font-weight: 550;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .chip[aria-pressed="true"] {
        border-color: var(--accent);
        background: color-mix(in oklab, var(--accent) 16%, transparent);
        color: var(--fg);
      }
      .card {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 12px;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 11px;
      }
      /* Table */
      .table-wrap {
        overflow-x: auto;
        border: 1px solid var(--border);
        border-radius: 12px;
        background: var(--surface);
        -webkit-overflow-scrolling: touch;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.8rem;
      }
      th, td {
        text-align: left;
        padding: 9px 11px;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
      }
      th {
        background: var(--surface-2);
        font-weight: 650;
        user-select: none;
        position: sticky;
        top: 0;
        z-index: 1;
      }
      th:has(> .th-btn) { padding: 0; }
      .th-btn {
        appearance: none;
        border: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        font-weight: 650;
        width: 100%;
        min-block-size: 36px;
        padding: 8px 11px;
        display: inline-flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        cursor: pointer;
        text-align: left;
      }
      .th-btn:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: -2px;
      }
      .sort-ind {
        font-size: 10px;
        opacity: 0.45;
      }
      th[aria-sort] .sort-ind {
        opacity: 1;
        color: var(--accent);
      }
      tr:last-child td { border-bottom: none; }
      /* Chart */
      .kpi-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
        gap: 8px;
      }
      .kpi {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 11px 12px;
      }
      .kpi-v { font-size: 1.1rem; font-weight: 750; letter-spacing: -0.02em; }
      .kpi-l { font-size: 0.72rem; color: var(--fg-2); }
      .bar-list { display: flex; flex-direction: column; gap: 11px; }
      .bar-item { display: flex; flex-direction: column; gap: 5px; }
      .bar-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 0.8rem; font-weight: 550; }
      .bar-track { height: 10px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
      .bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #4338ca, #06b6d4); }
      /* Diff */
      .diff-file {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 10px;
        overflow: hidden;
      }
      .diff-head {
        appearance: none;
        width: 100%;
        border: 0;
        text-align: left;
        color: var(--fg);
        padding: 9px 12px;
        background: var(--surface-2);
        font-family: var(--mono);
        font-size: 0.76rem;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
      }
      .diff-add { color: var(--ok); font-weight: 650; }
      .diff-del { color: var(--err); font-weight: 650; }
      .diff-lines {
        margin: 0;
        padding: 8px 0;
        font-family: var(--mono);
        font-size: 0.72rem;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      .dl { padding: 1.5px 12px; white-space: pre; }
      .dl-add { background: var(--ok-bg); color: var(--ok); }
      .dl-del { background: var(--err-bg); color: var(--err); }
      .dl-hunk { color: var(--accent); opacity: 0.9; }
      /* Form */
      .form-field { display: flex; flex-direction: column; gap: 6px; }
      .form-field label { font-size: 0.76rem; font-weight: 600; color: var(--fg-2); }
      .toggle-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 8px 12px;
        border-radius: 9px;
        background: var(--surface-2);
        border: 1px solid var(--border);
      }
      .toggle-line strong { font-size: 0.82rem; font-weight: 600; }
      .toggle-line input[type="checkbox"] {
        width: 18px;
        height: 18px;
        margin: 0;
        accent-color: var(--accent);
        cursor: pointer;
        flex-shrink: 0;
      }
      .toast {
        padding: 9px 12px;
        border-radius: 8px;
        background: var(--ok-bg);
        color: var(--ok);
        font-size: 0.8rem;
        font-weight: 600;
      }
      .footer-note {
        text-align: center;
        font-size: 0.7rem;
        color: var(--fg-2);
        padding-top: 4px;
      }
      .embed-frame-wrap {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 12px;
        overflow: hidden;
      }
      .embed-frame {
        display: block;
        width: 100%;
        min-height: 160px;
        height: 260px;
        border: 0;
        background: transparent;
      }
      @media (max-width: 640px) {
        .shell { padding: 11px 11px 22px; gap: 10px; }
        input[type="text"], input[type="number"], select { font-size: 1rem; }
        th, td { padding: 8px 9px; font-size: 0.75rem; }
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <header class="header">
        <div>
          <h1 id="v-title" class="title">Loading Interactive View\u2026</h1>
          <p id="v-sub" class="sub">Client-side zero-server payload</p>
        </div>
        <span id="v-kind" class="pill">UI</span>
      </header>
      <div id="v-toast" class="toast" hidden></div>
      <main id="v-root"></main>
      <div class="footer-note">Bridge for Telegram \xB7 Zero-Server Local View (URL #hash never leaves device)</div>
    </div>
    <script>/* __INLINE_PAYLOAD_SLOT__ */</script>
    <script>
      function el(tag, attrs = {}, ...children) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
          if (v === undefined || v === null || v === false) continue;
          if (k === "class") n.className = v;
          else if (k === "text") n.textContent = String(v);
          else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
          else if (k === "checked" || k === "selected" || k === "hidden") n[k] = Boolean(v);
          else if (k === "value") n.value = String(v);
          else n.setAttribute(k, String(v));
        }
        for (const c of children.flat()) {
          if (c === undefined || c === null || c === false) continue;
          n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
        }
        return n;
      }

      function notifyParentHeight() {
        if (window.parent === window) return;
        requestAnimationFrame(() => {
          const h = Math.ceil(document.querySelector(".shell")?.scrollHeight || document.body.scrollHeight);
          try {
            window.parent.postMessage({ type: "tg-view-height", height: h }, "*");
          } catch {}
        });
      }

      function toast(msg) {
        const t = document.getElementById("v-toast");
        t.textContent = msg;
        t.hidden = false;
        clearTimeout(toast._t);
        toast._t = setTimeout(() => {
          t.hidden = true;
          notifyParentHeight();
        }, 3500);
        notifyParentHeight();
      }

      function base64UrlToBytes(b64url) {
        const pad = "=".repeat((4 - (b64url.length % 4)) % 4);
        const b64 = (b64url + pad).replace(/-/g, "+").replace(/_/g, "/");
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }

      function toBase64Url(str) {
        const bytes = new TextEncoder().encode(str);
        let bin = "";
        for (const b of bytes) bin += String.fromCharCode(b);
        return btoa(bin).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
      }

      async function decodeHashPayload() {
        if (window.__INLINE_UI_PAYLOAD__) return window.__INLINE_UI_PAYLOAD__;
        const hash = location.hash.replace(/^#/, "");
        const params = new URLSearchParams(hash);
        const raw = params.get("p");
        if (!raw) return null;
        const bytes = base64UrlToBytes(raw);
        const ds = new DecompressionStream("deflate-raw");
        const stream = new Blob([bytes]).stream().pipeThrough(ds);
        const text = await new Response(stream).text();
        return JSON.parse(text);
      }

      function renderTable(root, data) {
        const cols = Array.isArray(data.columns) ? data.columns : [];
        const rawRows = Array.isArray(data.rows) ? data.rows : [];
        const normRows = rawRows.map((r) => (Array.isArray(r) ? r : cols.map((c) => r?.[c] ?? "")));
        const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
        let query = "";
        let sortCol = -1;
        let sortAsc = true;

        const search = el("input", {
          type: "text",
          placeholder: \`Filter \${normRows.length} rows\u2026\`,
          "aria-label": "Filter rows",
          onInput: (e) => { query = e.target.value.toLowerCase(); syncRows(); },
        });

        const copyCsv = el("button", {
          type: "button",
          class: "btn",
          text: "Copy CSV",
          onClick: async () => {
            const csv = [cols, ...normRows]
              .map((r) => r.map((c) => \`"\${String(c ?? "").replace(/"/g, '""')}"\`).join(","))
              .join("\\n");
            try {
              await navigator.clipboard.writeText(csv);
              toast("Copied CSV to clipboard");
            } catch {
              toast("CSV ready (clipboard requires HTTPS)");
            }
          },
        });

        const thNodes = [];
        const sortIcons = [];
        const thead = el(
          "thead",
          {},
          el(
            "tr",
            {},
            ...cols.map((c, idx) => {
              const icon = el("span", { class: "sort-ind", "aria-hidden": "true", text: "\u21C5" });
              sortIcons.push(icon);
              const btn = el(
                "button",
                {
                  type: "button",
                  class: "th-btn",
                  "aria-description": "Sortable",
                  onClick: () => {
                    if (sortCol === idx) sortAsc = !sortAsc;
                    else { sortCol = idx; sortAsc = true; }
                    thNodes.forEach((th, i) => {
                      if (i === sortCol) {
                        th.setAttribute("aria-sort", sortAsc ? "ascending" : "descending");
                        sortIcons[i].textContent = sortAsc ? "\u25B2" : "\u25BC";
                      } else {
                        th.removeAttribute("aria-sort");
                        sortIcons[i].textContent = "\u21C5";
                      }
                    });
                    syncRows();
                  },
                },
                el("span", { text: String(c) }),
                icon
              );
              const th = el("th", { scope: "col" }, btn);
              thNodes.push(th);
              return th;
            })
          )
        );

        const rowEntries = normRows.map((cells) => ({
          cells,
          searchText: cells.map((c) => String(c ?? "").toLowerCase()).join(" "),
          tr: el("tr", {}, ...cells.map((cell) => el("td", { text: String(cell ?? "") }))),
        }));

        const tbody = el("tbody", {}, ...rowEntries.map((e) => e.tr));
        const wrap = el(
          "div",
          { class: "table-wrap", tabindex: "0", role: "region", "aria-label": "Interactive data table" },
          el("table", {}, thead, tbody)
        );

        function syncRows() {
          const ordered = [...rowEntries];
          if (sortCol >= 0) {
            ordered.sort((a, b) => {
              const av = a.cells[sortCol] ?? "", bv = b.cells[sortCol] ?? "";
              const an = Number(av), bn = Number(bv);
              const cmp = !Number.isNaN(an) && !Number.isNaN(bn) && av !== "" && bv !== ""
                ? an - bn
                : collator.compare(String(av), String(bv));
              return sortAsc ? cmp : -cmp;
            });
          }
          for (const entry of ordered) {
            entry.tr.hidden = Boolean(query && !entry.searchText.includes(query));
            if (typeof tbody.moveBefore === "function" && entry.tr.parentNode === tbody) {
              tbody.moveBefore(entry.tr, null);
            } else {
              tbody.appendChild(entry.tr);
            }
          }
          notifyParentHeight();
        }

        root.append(el("div", { class: "toolbar" }, search, copyCsv), wrap);
      }

      function renderChart(root, data) {
        const items = Array.isArray(data.items) ? data.items : [];
        const vals = items.map((i) => Number(i.value) || 0);
        const total = vals.reduce((a, b) => a + b, 0);
        const max = Math.max(1, ...vals);
        const avg = items.length ? total / items.length : 0;

        root.appendChild(
          el(
            "div",
            { class: "kpi-row" },
            el("div", { class: "kpi" }, el("div", { class: "kpi-v", text: total.toLocaleString(undefined, { maximumFractionDigits: 2 }) }), el("div", { class: "kpi-l", text: "Total" })),
            el("div", { class: "kpi" }, el("div", { class: "kpi-v", text: avg.toLocaleString(undefined, { maximumFractionDigits: 2 }) }), el("div", { class: "kpi-l", text: "Average" })),
            el("div", { class: "kpi" }, el("div", { class: "kpi-v", text: max.toLocaleString(undefined, { maximumFractionDigits: 2 }) }), el("div", { class: "kpi-l", text: "Peak" }))
          )
        );

        const bars = el("div", { class: "bar-list" });
        for (const it of items) {
          const v = Number(it.value) || 0;
          const pct = Math.max(2, Math.min(100, (v / max) * 100));
          const fill = el("div", { class: "bar-fill" });
          fill.style.width = \`\${pct}%\`;
          bars.appendChild(
            el(
              "div",
              { class: "bar-item" },
              el("div", { class: "bar-meta" }, el("span", { text: String(it.label || "") }), el("span", { text: String(it.displayValue ?? v) })),
              el("div", { class: "bar-track" }, fill)
            )
          );
        }
        root.appendChild(el("div", { class: "card" }, bars));
      }

      function renderDiff(root, data) {
        const files = Array.isArray(data.files) ? data.files : [];
        let selected = "all";
        const chipBar = el("div", { class: "chip-bar" });
        const list = el("div", { style: "display:flex;flex-direction:column;gap:10px" });

        function draw() {
          chipBar.replaceChildren(
            el("button", {
              type: "button",
              class: "chip",
              "aria-pressed": String(selected === "all"),
              text: \`All files (\${files.length})\`,
              onClick: () => { selected = "all"; draw(); },
            }),
            ...files.map((f) =>
              el("button", {
                type: "button",
                class: "chip",
                "aria-pressed": String(selected === f.name),
                text: \`\${f.name.split("/").pop()} +\${f.additions || 0}/-\${f.deletions || 0}\`,
                onClick: () => { selected = f.name; draw(); },
              })
            )
          );

          list.replaceChildren();
          for (const f of files) {
            if (selected !== "all" && selected !== f.name) continue;
            const linesBox = el(
              "div",
              { class: "diff-lines" },
              ...(f.lines || []).map((ln) => {
                const cls = ln.startsWith("+") ? "dl dl-add" : ln.startsWith("-") ? "dl dl-del" : ln.startsWith("@@") ? "dl dl-hunk" : "dl";
                return el("div", { class: cls, text: ln });
              })
            );
            const head = el(
              "button",
              {
                type: "button",
                class: "diff-head",
                "aria-expanded": "true",
                onClick: (e) => {
                  linesBox.hidden = !linesBox.hidden;
                  e.currentTarget.setAttribute("aria-expanded", String(!linesBox.hidden));
                  notifyParentHeight();
                },
              },
              el("span", { text: f.name }),
              el("span", {}, el("span", { class: "diff-add", text: \`+\${f.additions || 0} \` }), el("span", { class: "diff-del", text: \`-\${f.deletions || 0}\` }))
            );
            list.appendChild(el("div", { class: "diff-file" }, head, linesBox));
          }
          notifyParentHeight();
        }
        draw();
        root.append(chipBar, list);
      }

      function renderCards(root, data) {
        const items = Array.isArray(data.items) ? data.items : [];
        const groups = ["All", ...new Set(items.map((i) => i.group).filter(Boolean))];
        let activeGroup = "All";
        const chipBar = el("div", { class: "chip-bar" });
        const list = el("div", { style: "display:flex;flex-direction:column;gap:10px" });

        function draw() {
          if (groups.length > 2) {
            chipBar.replaceChildren(
              ...groups.map((g) =>
                el("button", {
                  type: "button",
                  class: "chip",
                  "aria-pressed": String(activeGroup === g),
                  text: g,
                  onClick: () => { activeGroup = g; draw(); },
                })
              )
            );
          }
          list.replaceChildren();
          for (const it of items) {
            if (activeGroup !== "All" && it.group !== activeGroup) continue;
            list.appendChild(
              el(
                "article",
                { class: "card" },
                el(
                  "div",
                  { style: "display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap" },
                  el("strong", { text: String(it.title || "") }),
                  it.badge && el("span", { class: "pill", text: String(it.badge) })
                ),
                it.body && el("div", { style: "color:var(--fg-2);white-space:pre-wrap;font-size:0.82rem", text: String(it.body) })
              )
            );
          }
          notifyParentHeight();
        }
        draw();
        if (groups.length > 2) root.appendChild(chipBar);
        root.appendChild(list);
      }

      function renderForm(root, payload) {
        const fields = Array.isArray(payload.data?.fields) ? payload.data.fields : [];
        const state = {};
        const controls = [];

        for (const f of fields) {
          const key = f.name || f.label;
          state[key] = f.default ?? (f.type === "boolean" ? false : f.options?.[0] ?? "");

          if (f.type === "boolean") {
            const cb = el("input", {
              type: "checkbox",
              checked: Boolean(state[key]),
              onChange: (e) => { state[key] = e.target.checked; },
            });
            controls.push(el("label", { class: "toggle-line" }, el("strong", { text: f.label || key }), cb));
          } else if (f.type === "select" || Array.isArray(f.options)) {
            const id = \`f_\${key}\`;
            const sel = el(
              "select",
              { id, onChange: (e) => { state[key] = e.target.value; } },
              ...(f.options || []).map((opt) => el("option", { value: opt, text: opt, selected: String(state[key]) === String(opt) }))
            );
            controls.push(el("div", { class: "form-field" }, el("label", { for: id, text: f.label || key }), sel));
          } else {
            const id = \`f_\${key}\`;
            const inp = el("input", {
              id,
              type: f.type === "number" ? "number" : "text",
              value: state[key],
              placeholder: f.placeholder || "",
              onInput: (e) => { state[key] = f.type === "number" ? Number(e.target.value) : e.target.value; },
            });
            controls.push(el("div", { class: "form-field" }, el("label", { for: id, text: f.label || key }), inp));
          }
        }

        const submitBtn = el("button", {
          type: "button",
          class: "btn btn-primary",
          text: payload.data?.submitLabel || "Send Selection to Agent",
          onClick: async () => {
            const compactArr = fields.map((f) => state[f.name || f.label]);
            const encoded = toBase64Url(JSON.stringify(compactArr));
            const formId = payload.formId || "0";
            const startParam = \`ui_\${formId}_\${encoded}\`;
            const tg = window.Telegram?.WebApp;

            // Zero-server 1-tap Telegram deep-link return when payload fits 64-char start param
            if (payload.botUsername && startParam.length <= 64) {
              const link = \`https://t.me/\${payload.botUsername}?start=\${startParam}\`;
              if (tg?.openTelegramLink) {
                tg.openTelegramLink(link);
                setTimeout(() => tg.close?.(), 150);
              } else {
                location.href = link;
              }
              return;
            }

            // Fallback for long free-text responses or sandbox demos: copy slash command
            const cmd = \`/form_\${formId} \${JSON.stringify(state)}\`;
            try {
              await navigator.clipboard.writeText(cmd);
              toast("Copied /form payload \u2014 paste & send in your Telegram chat!");
            } catch {
              toast(\`Prepared: \${cmd.slice(0, 72)}\u2026\`);
            }
          },
        });

        root.appendChild(el("div", { class: "card" }, ...controls, submitBtn));
      }

      let activeEmbedFrame = null;

      function resolveViewerTheme() {
        const explicit = document.documentElement.dataset.theme;
        if (explicit === "light" || explicit === "dark") return explicit;
        const tgScheme = window.Telegram?.WebApp?.colorScheme;
        if (tgScheme === "light" || tgScheme === "dark") return tgScheme;
        return window.matchMedia?.("(prefers-color-scheme: light)")?.matches ? "light" : "dark";
      }

      function buildAntigravityIframeDoc(rawHtml, theme) {
        const isLight = theme === "light";
        const themeStyle = \`<style data-ag-viewer-theme>
:root {
  color-scheme: \${isLight ? "light" : "dark"};
  --background: \${isLight ? "#ffffff" : "#0d1117"};
  --content: \${isLight ? "#ffffff" : "#0d1117"};
  --card: \${isLight ? "#f8fafc" : "#161b22"};
  --sidebar: \${isLight ? "#f1f5f9" : "#11161d"};
  --card-border: \${isLight ? "#e2e8f0" : "rgba(240,246,252,0.14)"};
  --border: \${isLight ? "#cbd5e1" : "rgba(240,246,252,0.16)"};
  --foreground: \${isLight ? "#0f172a" : "#e6edf3"};
  --muted-foreground: \${isLight ? "#64748b" : "#8b949e"};
  --placeholder: \${isLight ? "#94a3b8" : "#6e7681"};
  --code-foreground: \${isLight ? "#0369a1" : "#79c0ff"};
  --primary: \${isLight ? "#0284c7" : "#38bdf8"};
  --primary-foreground: \${isLight ? "#ffffff" : "#08121f"};
  --secondary: \${isLight ? "#f1f5f9" : "#21262d"};
  --secondary-foreground: \${isLight ? "#0f172a" : "#e6edf3"};
  --accent: \${isLight ? "#0284c7" : "#58a6ff"};
  --link: \${isLight ? "#0284c7" : "#58a6ff"};
  --success: \${isLight ? "#16a34a" : "#3fb950"};
  --warning: \${isLight ? "#ca8a04" : "#d29922"};
  --error: \${isLight ? "#dc2626" : "#f85149"};
  --chart-1: \${isLight ? "#0284c7" : "#38bdf8"};
  --chart-2: \${isLight ? "#7c3aed" : "#a78bfa"};
  --chart-3: \${isLight ? "#059669" : "#34d399"};
  --chart-4: \${isLight ? "#d97706" : "#fbbf24"};
  --chart-5: \${isLight ? "#dc2626" : "#f87171"};
  --chart-6: \${isLight ? "#db2777" : "#fb7185"};
}
html, body {
  margin: 0;
  padding: 0;
  background: var(--background);
  color: var(--foreground);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  font-size: 14px;
  overflow-x: clip;
}
body { padding: 12px !important; box-sizing: border-box; }
</style>\`;
        const bridgeScript = \`<script>
(function(){
  function postH(){
    var h = Math.max(120, Math.ceil(Math.max(document.body ? document.body.scrollHeight : 0, document.documentElement ? document.documentElement.scrollHeight : 0)));
    try { window.parent.postMessage({ type: "ag-embed-height", height: h }, "*"); } catch (e) {}
  }
  window.addEventListener("load", function(){ setTimeout(postH, 60); setTimeout(postH, 260); });
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(postH).observe(document.documentElement);
  }
  setTimeout(postH, 120);
  window.addEventListener("message", function(ev){
    var m = ev.data;
    if (!m || m.type !== "ag-embed-theme") return;
    document.documentElement.classList.toggle("light", m.theme === "light");
    document.documentElement.classList.toggle("dark", m.theme !== "light");
    window.dispatchEvent(new Event("themechange"));
    postH();
  });
})();
<\\\\/script>\`;
        let doc = String(rawHtml || "");
        if (/<head\\b[^>]*>/i.test(doc)) {
          doc = doc.replace(/<head\\b[^>]*>/i, (m) => \`\${m}\\n\${themeStyle}\`);
        } else if (/<html\\b[^>]*>/i.test(doc)) {
          doc = doc.replace(/<html\\b[^>]*>/i, (m) => \`\${m}\\n<head>\${themeStyle}</head>\`);
        } else {
          doc = \`<!DOCTYPE html><html class="\${isLight ? "light" : "dark"}"><head><meta charset="utf-8">\${themeStyle}</head><body>\${doc}</body></html>\`;
        }
        if (/<html\\b/i.test(doc) && !/<html\\b[^>]*\\bclass\\s*=/i.test(doc)) {
          doc = doc.replace(/<html\\b/i, \`<html class="\${isLight ? "light" : "dark"}"\`);
        }
        if (/<\\/body>/i.test(doc)) {
          doc = doc.replace(/<\\/body>/i, \`\${bridgeScript}\\n</body>\`);
        } else {
          doc += bridgeScript;
        }
        return doc;
      }

      function extractPlainTextFromHtml(html) {
        const cleaned = String(html || "")
          .replace(/<script\\b[\\s\\S]*?<\\/script>/gi, "")
          .replace(/<style\\b[\\s\\S]*?<\\/style>/gi, "");
        const tmp = document.createElement("div");
        tmp.innerHTML = cleaned;
        return (tmp.textContent || "").replace(/[ \\t]+/g, " ").replace(/\\n{3,}/g, "\\n\\n").trim();
      }

      function renderHtmlArtifact(root, data) {
        const rawHtml = String(data.html || "");
        let currentTheme = resolveViewerTheme();

        const frame = el("iframe", {
          class: "embed-frame",
          sandbox: "allow-scripts",
          referrerpolicy: "no-referrer",
          title: data.fileName || "Interactive HTML Artifact",
        });
        frame.srcdoc = buildAntigravityIframeDoc(rawHtml, currentTheme);
        activeEmbedFrame = frame;

        const themeBtn = el("button", {
          type: "button",
          class: "btn",
          text: currentTheme === "dark" ? "\u2600\uFE0F Light" : "\u{1F319} Dark",
          onClick: () => {
            currentTheme = currentTheme === "dark" ? "light" : "dark";
            themeBtn.textContent = currentTheme === "dark" ? "\u2600\uFE0F Light" : "\u{1F319} Dark";
            frame.srcdoc = buildAntigravityIframeDoc(rawHtml, currentTheme);
          },
        });

        const copyBtn = el("button", {
          type: "button",
          class: "btn",
          text: "\u{1F4CB} Copy Text",
          onClick: async () => {
            const plain = extractPlainTextFromHtml(rawHtml);
            try {
              await navigator.clipboard.writeText(plain);
              toast("Copied card text to clipboard");
            } catch {
              toast("Copy requires HTTPS clipboard permission");
            }
          },
        });

        root.append(
          el("div", { class: "toolbar" }, themeBtn, copyBtn),
          el("div", { class: "embed-frame-wrap" }, frame)
        );
      }

      async function boot() {
        try {
          window.Telegram?.WebApp?.ready?.();
          window.Telegram?.WebApp?.expand?.();
        } catch {}

        const root = document.getElementById("v-root");
        const toastEl = document.getElementById("v-toast");
        toastEl.hidden = true;
        root.replaceChildren();

        try {
          const payload = await decodeHashPayload();
          if (!payload) {
            document.getElementById("v-title").textContent = "Bridge for Telegram Viewer";
            document.getElementById("v-sub").textContent = "Open an interactive card from your Telegram bot to view rich tables, charts, diffs, or forms.";
            document.getElementById("v-kind").textContent = "READY";
            notifyParentHeight();
            return;
          }
          document.getElementById("v-title").textContent = payload.title || "Interactive View";
          document.getElementById("v-sub").textContent = payload.summary || "Generated by Antigravity \xB7 Local Zero-Server View";
          document.getElementById("v-kind").textContent = String(payload.kind || "ui").toUpperCase();

          if (payload.kind === "table") renderTable(root, payload.data || {});
          else if (payload.kind === "chart") renderChart(root, payload.data || {});
          else if (payload.kind === "diff") renderDiff(root, payload.data || {});
          else if (payload.kind === "form") renderForm(root, payload);
          else if (payload.kind === "html") renderHtmlArtifact(root, payload.data || {});
          else renderCards(root, payload.data || {});
        } catch (err) {
          document.getElementById("v-title").textContent = "Could not decode view";
          root.appendChild(el("div", { class: "card", text: String(err?.message || err) }));
        }
        notifyParentHeight();
      }

      window.addEventListener("hashchange", () => {
        boot();
      });

      window.addEventListener("message", (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "ag-embed-height" && activeEmbedFrame && ev.source === activeEmbedFrame.contentWindow) {
          const nextH = Math.max(120, Math.min(3200, Number(msg.height) || 260));
          activeEmbedFrame.style.height = \`\${nextH}px\`;
          notifyParentHeight();
          return;
        }
        if (msg.type === "tg-set-theme" && (msg.theme === "dark" || msg.theme === "light")) {
          document.documentElement.dataset.theme = msg.theme;
          const m = document.querySelector('meta[name="color-scheme"]');
          if (m) m.content = msg.theme;
          try {
            activeEmbedFrame?.contentWindow?.postMessage({ type: "ag-embed-theme", theme: msg.theme }, "*");
          } catch {}
        } else if (msg.type === "tg-load-hash" && typeof msg.hash === "string") {
          if (location.hash !== msg.hash) {
            history.replaceState(null, "", msg.hash);
          }
          boot();
        }
      });

      if (typeof ResizeObserver !== "undefined") {
        const shell = document.querySelector(".shell");
        if (shell) new ResizeObserver(() => notifyParentHeight()).observe(shell);
      }

      boot();
    </script>
  </body>
</html>
`;var mn=2400;async function fn(){let e=[];for await(let t of process.stdin)e.push(t);let n=Buffer.concat(e).toString("utf8").trim();if(!n)return{};try{return JSON.parse(n)}catch{return{}}}function xt(e={}){process.stdout.write(JSON.stringify(e)+`
`)}function hn(e,n){let u={run_command:"Running command",edit_file:"Editing file",write_file:"Writing file",read_file:"Reading file",search_web:"Searching web",invoke_subagent:"Running subagent",call_mcp_tool:"Calling MCP tool"}[e]||`Running ${e||"tool"}`;return e==="run_command"&&n?.toolSummary?`\u2699\uFE0F ${n.toolSummary}`:(e==="edit_file"||e==="write_file"||e==="read_file")&&n?.Path?`\u{1F4DD} ${u}: ${ue.basename(n.Path)}`:`\u2699\uFE0F ${u}...`}async function gn(e,n){let t=n.conversationId;if(!t)return{};let u=Q(e),i=n.cwd||n.workspacePaths?.[0]||"",o=i?ue.basename(i):`Session ${t.slice(0,8)}`;J(e,a=>{let c=a.sessions[t]||{};return a.sessions[t]={...c,id:t,title:c.title||o,cwd:i,workspacePaths:n.workspacePaths||c.workspacePaths||[],projectId:n.projectId||process.env.ANTIGRAVITY_PROJECT_ID||c.projectId||"",modelName:n.modelName||c.modelName||"",status:"active",lastActiveAt:new Date().toISOString()},a});let r=ce(u,t);if(!r||!u.enabled)return{};let s=_e(u,r)==="off"?" Voice replies are OFF (text-only \u2014 do not call telegram_send with ttsText unless explicitly asked).":"";return{injectSteps:[{systemMessage:{systemMessage:`[Telegram Bridge] Linked to "${r.label}". Your final reply auto-delivers to Telegram on turn end (no tool call needed).${s}`}}]}}async function vn(e,n){let t=n.conversationId;if(!t)return{};let u=Q(e);if(!u.enabled||!le(u)||!u.events.liveProgress)return{};let o=se(e).sessions[t];if(!o?.progressMessageId||!o.progressChatId)return{};let r=u.events.progressThrottleMs||3e3;if(Date.now()-(o.lastProgressAt||0)<r)return{};let l=hn(n.toolCall?.name,n.toolCall?.args);return await Se(u.botToken,{chatId:o.progressChatId,messageId:o.progressMessageId,text:`<i>${b(l)}</i>`}),J(e,s=>(s.sessions[t]&&(s.sessions[t].lastProgressAt=Date.now(),s.sessions[t].status="running"),s)),{}}async function bn(e,n){if(!n.error)return{};let t=Q(e);if(!t.enabled||!le(t)||!t.events.errorAlerts)return{};let u=n.conversationId,i=ce(t,u);if(!i&&!t.events.notifyAllErrors)return{};let o=i?{chatId:i.chatId,threadId:i.threadId}:xe(t);if(!o)return{};let r=n.toolCall?.name||"tool",l=String(n.error).slice(0,300),s=Ae(t);return await de(t.botToken,{chatId:o.chatId,threadId:o.threadId,disableNotification:s,text:`\u{1F7E1} <b>Tool error</b> in <code>${b(r)}</code>
<pre>${b(l)}</pre>`}),Ee(e,{kind:"tool_error_alert",direction:"out",chatId:o.chatId,threadId:o.threadId,conversationId:u,summary:`${r}: ${l.slice(0,100)}`,tokens:0}),{}}async function yn(e,n){let t=n.conversationId;if(!t)return{};let u=Q(e),o=se(e).sessions[t]||{};if(J(e,h=>{let y=h.sessions[t]||{id:t};return h.sessions[t]={...y,id:t,cwd:n.cwd||y.cwd||"",modelName:n.modelName||y.modelName||"",status:n.terminationReason==="ERROR"?"error":"idle",lastActiveAt:new Date().toISOString()},h}),!u.enabled||!le(u))return{};if(n.terminationReason==="USER_CANCELED")return o.progressMessageId&&o.progressChatId&&(await ee(u.botToken,{chatId:o.progressChatId,messageId:o.progressMessageId}),J(e,h=>(h.sessions[t]&&(h.sessions[t].progressMessageId=null),h))),{};let r=ce(u,t),l=n.terminationReason==="ERROR"||!!n.error;if(!(r&&r.autoReply!==!1&&u.events.autoReplyOnStop||!r&&l&&u.events.notifyAllErrors||!r&&!l&&u.events.notifyAllCompletions))return{};let a=r?{chatId:String(r.chatId),threadId:r.threadId??null}:xe(u);if(!a)return{};let c=yt(n.transcriptPath);if(c?.stepIndex!=null&&o.lastRepliedStep===c.stepIndex&&!l)return{};let d=[],g="",p=[],C=u.events.agentEmbedMode||"photo_miniapp",v=u.events.agentEmbedTheme==="light"?"light":"dark";if(l){let h=n.error||c?.error||n.terminationReason||"Execution error";d=[`\u{1F534} <b>Agent stopped (${b(n.terminationReason||"ERROR")})</b>
<pre>${b(String(h).slice(0,1200))}</pre>`]}else if(c?.content){let h=!r&&o.title?`**\u2705 ${o.title}**

`:"",y=Ue(c.content);for(let z of y.embeds.slice(0,Ne)){let m=Le(z.src,e);m.ok&&p.push(m)}y.cleanMarkdown?(g=`${h}${y.cleanMarkdown}`,d=K(g)):p.length>0&&C==="off"?(g=`${h}${p.map(z=>z.readableText||z.title).filter(Boolean).join(`

`)}`,d=K(g)):y.embeds.length>0&&p.length===0?(g=`${h}${y.embeds.map(z=>`\u{1F5BC} \`${ue.basename(z.filePath||z.src)}\``).join(`
`)}`,d=K(g)):h&&p.length===0&&(d=K(h))}else if(o.progressMessageId)d=["\u2705 Done."];else return{};let S=!l&&C!=="off"?p:[];if(d.length===0&&S.length===0)return{};let j=n.cwd||o.cwd||"",ie=!l&&u.events.smartActionButtons!==!1,H=!l&&u.events.paginatedReplies!==!1,L=ie&&g?Xe(g,{hasCwd:!!j}):null,I=null,M=null;!l&&(H&&d.length>1||L&&L.kind!=="plain")&&(I={id:pn.randomBytes(4).toString("hex"),conversationId:t,chatId:a.chatId,threadId:a.threadId,pages:H?d:[d[0]],rawMarkdown:g,cwd:j,smart:L,createdAt:new Date().toISOString()},M=Ye(I,0),H&&d.length>1&&(d=[d[0]]));let T=Ae(u)||!l&&u.events.silentInfo&&!r,_=[],E=_e(u,r),$=g||S.map(h=>h.readableText||h.title).filter(Boolean).join(". "),q=!l&&!!$&&!o.voiceSentInTurn&&(E==="always"||E==="only"||E==="auto"&&!!o.lastInputWasVoice),W=!String(a.chatId).startsWith("-")&&a.threadId==null,ge=C==="photo_miniapp"||C==="photo",ve=C==="photo_miniapp"||C==="miniapp",V=[],ze=[];try{for(let m of S){let f=He({html:m.html,title:m.title,summary:m.fileName,fileName:m.fileName,botUsername:u.botInfo?.username||"",theme:v}),x=ve?Ke(f):"",F=ve&&x.length<=Ge,w=F?W?{text:"\u2728 Open Interactive View",web_app:{url:x}}:{text:"\u2728 Open Interactive View",url:x}:null,R=null;if(ge){let O=await Ze(m.html,{theme:v,dataDir:e}).catch(()=>({ok:!1}));O?.ok&&O.path&&(R=O.path,ze.push(O.path))}V.push({emb:m,payloadObj:f,previewHtml:Qe(f),miniAppBtn:w,needsStandaloneHtml:ve&&!F,pngPath:R})}if(q&&E==="only"){let m=Fe($,700);if(m.length>=4){await we(u.botToken,{chatId:a.chatId,threadId:a.threadId,action:"record_voice"}).catch(()=>{});let f=await Te({text:m,config:u}).catch(()=>({ok:!1}));if(f?.ok&&f.path)try{o.progressMessageId&&o.progressChatId===a.chatId&&await ee(u.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{});let x=`\u{1F399} ${b(m.slice(0,220))}${m.length>220?"\u2026":""}`,F=await te(u.botToken,f.sendKind||"voice",{chatId:a.chatId,filePath:f.path,caption:x,threadId:a.threadId,disableNotification:T});F.ok&&F.result?.message_id&&(_.push(F.result.message_id),d=[])}finally{ne.rmSync(f.path,{force:!0})}}}let h=!1,y=V.length===1?V[0]:null;if(!!y?.pngPath&&d.length<=1&&(d.length===0||d[0].length<=950)&&!(I&&(I.pages?.length||1)>1)){o.progressMessageId&&o.progressChatId===a.chatId&&(await ee(u.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{}),h=!0);let m=[];M?.inline_keyboard&&m.push(...M.inline_keyboard),y.miniAppBtn&&m.push([y.miniAppBtn]);let f=m.length>0?{inline_keyboard:m}:null,x=await te(u.botToken,"photo",{chatId:a.chatId,filePath:y.pngPath,caption:d[0]||"",threadId:a.threadId,replyToMessageId:o.replyToMessageId||null,disableNotification:T,replyMarkup:f});if(x.ok&&x.result?.message_id&&(_.push(x.result.message_id),d=[],V.length=0,y.needsStandaloneHtml)){let F=JSON.stringify(y.payloadObj).replace(/<\/script>/gi,"<\\/script>"),w=he.replace("/* __INLINE_PAYLOAD_SLOT__ */",()=>`window.__INLINE_UI_PAYLOAD__ = ${F};`),R=await pe(u.botToken,{chatId:a.chatId,threadId:a.threadId,buffer:Buffer.from(w,"utf8"),fileName:y.emb.fileName||`card_${Date.now()}.html`,mimeType:"text/html;charset=utf-8",caption:`\u2728 <b>${b(y.emb.title)}</b> (Interactive HTML)`,disableNotification:!0});R.ok&&R.result?.message_id&&_.push(R.result.message_id)}}!h&&o.progressMessageId&&o.progressChatId===a.chatId&&(d.length===1?(await Se(u.botToken,{chatId:a.chatId,messageId:o.progressMessageId,text:d[0],replyMarkup:M})).ok&&(_.push(o.progressMessageId),d=[]):await ee(u.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{}));for(let m=0;m<d.length;m++){let f=m===d.length-1,x=await de(u.botToken,{chatId:a.chatId,threadId:a.threadId,text:d[m],disableNotification:T||m>0,replyToMessageId:m===0&&o.replyToMessageId||null,replyMarkup:f?M:null});x.ok&&x.result?.message_id&&_.push(x.result.message_id)}for(let m=0;m<V.length;m++){let f=V[m],x=_.length===0&&m===0,F=f.miniAppBtn?ht([[f.miniAppBtn]]):null;if(f.pngPath){let w=await te(u.botToken,"photo",{chatId:a.chatId,filePath:f.pngPath,caption:`\u{1F5BC} <b>${b(f.emb.title)}</b>`,threadId:a.threadId,replyToMessageId:x&&o.replyToMessageId||null,disableNotification:T||!x,replyMarkup:F});if(w.ok&&w.result?.message_id&&_.push(w.result.message_id),f.needsStandaloneHtml){let R=JSON.stringify(f.payloadObj).replace(/<\/script>/gi,"<\\/script>"),O=he.replace("/* __INLINE_PAYLOAD_SLOT__ */",()=>`window.__INLINE_UI_PAYLOAD__ = ${R};`),be=await pe(u.botToken,{chatId:a.chatId,threadId:a.threadId,buffer:Buffer.from(O,"utf8"),fileName:f.emb.fileName||`card_${Date.now()}.html`,mimeType:"text/html;charset=utf-8",caption:`\u2728 <b>${b(f.emb.title)}</b> (Interactive HTML)`,disableNotification:!0});be.ok&&be.result?.message_id&&_.push(be.result.message_id)}}else if(f.needsStandaloneHtml){let w=JSON.stringify(f.payloadObj).replace(/<\/script>/gi,"<\\/script>"),R=he.replace("/* __INLINE_PAYLOAD_SLOT__ */",()=>`window.__INLINE_UI_PAYLOAD__ = ${w};`),O=await pe(u.botToken,{chatId:a.chatId,threadId:a.threadId,buffer:Buffer.from(R,"utf8"),fileName:f.emb.fileName||`card_${Date.now()}.html`,mimeType:"text/html;charset=utf-8",caption:f.previewHtml,disableNotification:T||!x});O.ok&&O.result?.message_id&&_.push(O.result.message_id)}else{let w=await de(u.botToken,{chatId:a.chatId,threadId:a.threadId,text:f.previewHtml,disableNotification:T||!x,replyToMessageId:x&&o.replyToMessageId||null,replyMarkup:F});w.ok&&w.result?.message_id&&_.push(w.result.message_id)}}if(q&&E!=="only"){let m=Fe($,650);if(m.length>=4){await we(u.botToken,{chatId:a.chatId,threadId:a.threadId,action:"record_voice"}).catch(()=>{});let f=await Te({text:m,config:u}).catch(()=>({ok:!1}));if(f?.ok&&f.path)try{let x=await te(u.botToken,f.sendKind||"voice",{chatId:a.chatId,filePath:f.path,threadId:a.threadId,disableNotification:T});x.ok&&x.result?.message_id&&_.push(x.result.message_id)}finally{ne.rmSync(f.path,{force:!0})}}}}finally{for(let h of ze)ne.rmSync(h,{force:!0})}return J(e,h=>{I&&(h.decks[I.id]=I),h.stats.messagesOut+=_.length,h.stats.hookDeliveries+=1,h.stats.estimatedTokensSaved+=mn;let y=h.sessions[t]||{id:t};y.progressMessageId=null,y.replyToMessageId=null,y.lastInputWasVoice=!1,y.voiceSentInTurn=!1,c?.stepIndex!=null&&(y.lastRepliedStep=c.stepIndex),h.sessions[t]=y;for(let z of _)h.messageMap[`${a.chatId}:${z}`]={conversationId:t,routeId:r?.id||null,threadId:a.threadId,ts:Date.now()};return h}),Ee(e,{kind:l?"stop_error_delivered":"stop_reply_delivered",direction:"out",chatId:a.chatId,threadId:a.threadId,routeId:r?.id||null,conversationId:t,summary:(g||p[0]?.title||c?.content||n.error||"Delivered").slice(0,120),tokens:0}),{}}async function Cn(){let e=process.argv[2]||"",n=We(process.argv.slice(3),{recordPointer:!0}),t=await fn(),u={};e==="session-start"?u=await gn(n,t):e==="pre-tool"?u=await vn(n,t):e==="post-tool"?u=await bn(n,t):e==="stop"&&(u=await yn(n,t)),xt(u)}function En(){if(!process.argv[1])return!1;try{return ne.realpathSync(ue.resolve(process.argv[1]))===ne.realpathSync(_t(import.meta.url))}catch{return ue.resolve(process.argv[1])===_t(import.meta.url)}}En()&&Cn().catch(()=>{xt({}),process.exit(0)});export{yn as handleStop};
