#!/usr/bin/env node
import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
import An from"node:crypto";import ae from"node:fs";import te from"node:path";import{fileURLToPath as Ft}from"node:url";import{execFile as jt,spawn as Mt}from"node:child_process";import Ze from"node:crypto";import D from"node:fs";import Y from"node:os";import x from"node:path";import{fileURLToPath as Ut}from"node:url";import{promisify as Lt}from"node:util";import Nt from"node:os";import O from"node:path";var Pt=new Set([".env",".netrc",".npmrc",".pypirc","id_rsa","id_ed25519","credentials.json"]),Ot=/\.(pem|key|p12|pfx)$/i;function De(e,i=""){let t=O.resolve(String(e||"")),n=Nt.homedir(),u=O.basename(t).toLowerCase();if(i&&String(i).trim()){let r=O.resolve(String(i)),l=r.endsWith(O.sep)?r:r+O.sep;if(t.startsWith(l)&&u==="config.json")return"Refusing to send Telegram Bridge config.json (contains bot token)."}let o=[O.join(n,".ssh"),O.join(n,".aws"),O.join(n,".gnupg"),O.join(n,".kube"),O.join(n,".gemini","config","config.json")];for(let r of o){let l=O.resolve(r);if(t===l||t.startsWith(l+O.sep))return`Refusing to send sensitive credential path (${O.basename(l)}).`}return Pt.has(u)||u.startsWith(".env.")||Ot.test(u)?`Refusing to send sensitive file (${u}).`:null}var qt=Lt(jt),Le=262144,He=5,Ve=4,Zt="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js",Ht=new Set([".html",".htm"]),Je=new Set([".png",".jpg",".jpeg",".webp",".gif"]),qe=/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g,$e=/<script\b[^>]*\bsrc\s*=\s*["']https:\/\/www\.gstatic\.com\/antigravity\/web\/dev\/tailwindcss\.min\.js["'][^>]*>\s*<\/script>/gi,Vt=/<agent-embed\b([^>]*?)(?:\/>|>\s*<\/agent-embed>)/gi,Jt={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",middot:"\xB7",bull:"\u2022",rarr:"\u2192",larr:"\u2190",uarr:"\u2191",darr:"\u2193",harr:"\u2194",mdash:"\u2014",ndash:"\u2013",hellip:"\u2026",times:"\xD7",plusmn:"\xB1",check:"\u2713",cross:"\u2717"};function Wt(e="dark"){let i=e==="light";return`:root{color-scheme:${i?"light":"dark"};${i?`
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
html,body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;font-size:14px;color:var(--foreground);}`}function We(e){return String(e||"").replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,(i,t)=>{if(t.startsWith("#x")||t.startsWith("#X")){let n=Number.parseInt(t.slice(2),16);return Number.isFinite(n)&&n>0?String.fromCodePoint(n):i}if(t.startsWith("#")){let n=Number.parseInt(t.slice(1),10);return Number.isFinite(n)&&n>0?String.fromCodePoint(n):i}return Jt[t.toLowerCase()]??i})}function Gt(e){let i=String(e||"").match(/\b(?:src|file|path|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i);return i?(i[1]||i[2]||i[3]||"").trim():""}function le(e){let i=String(e||"").trim();if(!i)return null;if(/^file:\/\//i.test(i))try{let t=new URL(i);return t.hash="",t.search="",Ut(t)}catch{return null}return/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(i)&&!/^[a-zA-Z]:[\\/]/.test(i)?null:(i=i.split("#")[0].split("?")[0],x.resolve(i))}function Ge(e){let i=String(e||"");if(!i||!/\.(?:png|jpe?g|webp|gif)\b/i.test(i))return[];let t=i.replace(/```[\s\S]*?```/g," ");t=t.replace(/`[^`\n]+`/g," ");let n=new Set,u=[],o;for(qe.lastIndex=0;(o=qe.exec(t))!==null;){let r=o[1]==="!",l=String(o[2]||"").trim(),s=String(o[3]||"").trim().replace(/^<|>$/g,"");if(!/^(?:file:\/\/|\/|[a-zA-Z]:[\\/])/i.test(s))continue;let a=le(s);if(!a)continue;let c=x.extname(a).toLowerCase();Je.has(c)&&(n.has(a)||(n.add(a),u.push({label:l,src:s,filePath:a,ext:c,isMarkdownImage:r})))}return u}function Ke(e,i="",t=10*1024*1024){let n=le(e);if(!n)return{ok:!1,error:"Invalid or non-local image path."};let u=De(n,i);if(u)return{ok:!1,blocked:!0,error:u};let o=x.extname(n).toLowerCase();if(!Je.has(o))return{ok:!1,blocked:!0,error:`Unsupported image extension (${o||"none"}).`};let r;try{r=D.statSync(n)}catch{return{ok:!1,error:`Image not found: ${x.basename(n)}`}}return!r.isFile()||r.size<=0?{ok:!1,error:"Image path is empty or not a regular file."}:r.size>t?{ok:!1,error:`Image exceeds ${Math.round(t/(1024*1024))} MB limit.`}:{ok:!0,filePath:n,fileName:x.basename(n),ext:o,bytes:r.size}}function Xe(e){let i=String(e||"");if(!i||!/<agent-embed\b/i.test(i))return{cleanMarkdown:i,embeds:[]};let t=[],n=a=>{let c=t.length;return t.push(a),`\0AGCODE${c}\0`},u=i.replace(/```[\s\S]*?```/g,a=>n(a));u=u.replace(/`[^`\n]+`/g,a=>n(a));let o=[];return{cleanMarkdown:u.replace(Vt,(a,c)=>{let d=Gt(c);if(!d)return a;let h=le(d);return o.push({raw:a,src:d,filePath:h}),""}).replace(/\u0000AGCODE(\d+)\u0000/g,(a,c)=>t[Number(c)]||"").replace(/\n{3,}/g,`

`).trim(),embeds:o}}function Ye(e,i=""){let t=le(e);if(!t)return{ok:!1,error:"Invalid or non-local HTML embed path."};let n=De(t,i);if(n)return{ok:!1,blocked:!0,error:n};let u=x.extname(t).toLowerCase();if(!Ht.has(u))return{ok:!1,blocked:!0,error:`Refusing to read non-HTML embed file (${x.basename(t)}). Only .html/.htm allowed.`};let o;try{o=D.statSync(t)}catch{return{ok:!1,error:`HTML artifact not found: ${x.basename(t)}`}}if(!o.isFile())return{ok:!1,error:"HTML embed path is not a regular file."};if(o.size>Le)return{ok:!1,error:`HTML artifact exceeds ${Math.round(Le/1024)} KB limit.`};try{let r=D.readFileSync(t,"utf8"),l=x.basename(t),s=Qe(r,l),a=ce(r);return{ok:!0,filePath:t,fileName:l,html:r,title:s,readableText:a,bytes:o.size}}catch(r){return{ok:!1,error:`Failed to read HTML artifact: ${r?.message||r}`}}}function ce(e,i=1400){let t=String(e||"");if(!t.trim())return"";t=t.replace(/<!--[\s\S]*?-->/g,"").replace(/<script\b[\s\S]*?<\/script>/gi,"").replace(/<style\b[\s\S]*?<\/style>/gi,"").replace(/<noscript\b[\s\S]*?<\/noscript>/gi,"").replace(/<head\b[\s\S]*?<\/head>/gi,""),t=t.replace(/<br\s*\/?>/gi,`
`).replace(/<\/(?:div|p|section|article|header|footer|aside|main|nav|li|tr|h[1-6]|blockquote|pre)>/gi,`
`).replace(/<hr\b[^>]*\/?>/gi,`
`).replace(/<\/(?:td|th)>/gi," \xB7 ").replace(/<[^>]+>/g," "),t=We(t);let u=t.split(`
`).map(o=>o.replace(/[ \t\r]+/g," ").replace(/\s+·\s*$/,"").trim()).filter(Boolean).join(`
`);return u.length<=i?u:u.slice(0,Math.max(0,i-1)).trimEnd()+"\u2026"}function Qe(e,i="Interactive Card"){let t=String(e||"").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);if(t){let r=We(t[1]).replace(/\s+/g," ").trim();if(r)return r.slice(0,96)}let u=ce(e,200).split(`
`)[0]?.trim();return u?u.slice(0,96):String(i||"Interactive Card").replace(/\.html?$/i,"").replace(/[_-]+/g," ").trim()||"Interactive Card"}function Kt(e,{theme:i="dark",inlineTailwindJs:t="",forIframe:n=!1}={}){let u=String(e||""),o=i==="light";if(t){let s=t.replace(/<\/script>/gi,"<\\/script>");u=u.replace($e,()=>`<script>/* cached tailwindcss */
${s}</script>`)}let r=n?"html,body{margin:0;padding:0;background:var(--background);overflow-x:clip;}":`html{background:var(--background)!important;margin:0!important;padding:0!important;}
body{background:var(--background)!important;color:var(--foreground)!important;margin:0!important;padding:14px!important;display:flow-root!important;min-height:0!important;box-sizing:border-box!important;}`,l=`<style data-ag-bridge-theme>${Wt(i)}
${r}</style>`;return/<head\b[^>]*>/i.test(u)?u=u.replace(/<head\b[^>]*>/i,s=>`${s}
${l}`):/<html\b[^>]*>/i.test(u)?u=u.replace(/<html\b[^>]*>/i,s=>`${s}
<head>${l}</head>`):u=`<!DOCTYPE html><html class="${o?"light":"dark"}"><head><meta charset="utf-8">${l}</head><body>${u}</body></html>`,/<html\b[^>]*\bclass\s*=/i.test(u)?u=u.replace(/<html\b([^>]*?)\bclass\s*=\s*(["'])([^"']*)\2/i,(s,a,c,d)=>{let p=[d.replace(/\b(?:light|dark)\b/g,"").trim(),o?"light":"dark"].filter(Boolean).join(" ");return`<html${a}class=${c}${p}${c}`}):/<html\b/i.test(u)&&(u=u.replace(/<html\b/i,`<html class="${o?"light":"dark"}"`)),u}function Xt(e=""){let i=[],t=e||process.env.TELEGRAM_BRIDGE_BROWSER_PATH||"";if(t&&i.push(t),process.platform==="darwin")i.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/Applications/Chromium.app/Contents/MacOS/Chromium","/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge","/Applications/Brave Browser.app/Contents/MacOS/Brave Browser","/Applications/Arc.app/Contents/MacOS/Arc");else if(process.platform==="win32"){let n=process.env.PROGRAMFILES||"C:\\Program Files",u=process.env["PROGRAMFILES(X86)"]||"C:\\Program Files (x86)",o=process.env.LOCALAPPDATA||"";i.push(x.join(n,"Google","Chrome","Application","chrome.exe"),x.join(u,"Google","Chrome","Application","chrome.exe"),x.join(o,"Google","Chrome","Application","chrome.exe"),x.join(n,"Microsoft","Edge","Application","msedge.exe"),x.join(u,"Microsoft","Edge","Application","msedge.exe"),x.join(n,"BraveSoftware","Brave-Browser","Application","brave.exe"))}else i.push("/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/usr/bin/chromium-browser","/snap/bin/chromium","/usr/bin/microsoft-edge","/usr/bin/brave-browser");for(let n of i)if(n&&D.existsSync(n))return n;try{let n=[x.join(Y.homedir(),"Library","Caches","ms-playwright"),x.join(Y.homedir(),".cache","ms-playwright")];for(let u of n){if(!D.existsSync(u))continue;let o=D.readdirSync(u).filter(r=>r.startsWith("chromium-")).sort().reverse();for(let r of o){let l=process.platform==="darwin"?[x.join(u,r,"chrome-mac-arm64","Google Chrome for Testing.app","Contents","MacOS","Google Chrome for Testing"),x.join(u,r,"chrome-mac","Chromium.app","Contents","MacOS","Chromium")]:[x.join(u,r,"chrome-linux","chrome")];for(let s of l)if(D.existsSync(s))return s}}}catch{}return null}async function Yt(e="",{allowFetch:i=!0}={}){let t=e?x.join(e,"cache"):x.join(Y.tmpdir(),"tg-bridge-cache"),n=x.join(t,"tailwindcss.min.js");try{if(D.existsSync(n)&&D.statSync(n).size>5e4)return D.readFileSync(n,"utf8")}catch{}if(!i)return"";try{let u=await fetch(Zt,{signal:AbortSignal.timeout(8e3)});if(!u.ok)return"";let o=await u.text();if(o.length<5e4)return"";D.mkdirSync(t,{recursive:!0,mode:448});let r=`${n}.${process.pid}.${Ze.randomBytes(3).toString("hex")}.tmp`;return D.writeFileSync(r,o,{mode:384}),D.renameSync(r,n),o}catch{return""}}async function Qt(e,i){return new Promise((t,n)=>{let u="",o=setTimeout(()=>{s(),n(new Error("Timed out waiting for headless browser DevTools endpoint"))},i),r=a=>{u+=a.toString("utf8");let c=u.match(/DevTools listening on (ws:\/\/(?:\[::1\]|127\.0\.0\.1|localhost):(\d+)\/[^\s]+)/);c&&(s(),t({wsUrl:c[1],port:Number(c[2])}))},l=a=>{s(),n(new Error(`Browser exited early (code ${a}): ${u.slice(0,200)}`))},s=()=>{clearTimeout(o),e.stderr?.off("data",r),e.off("exit",l)};e.stderr?.on("data",r),e.on("exit",l)})}async function en({browserPath:e,wrappedHtml:i,width:t,deviceScaleFactor:n,timeoutMs:u,outPath:o,tmpProfileDir:r}){let l=Mt(e,["--headless=new","--disable-gpu","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--disable-extensions","--disable-sync","--metrics-recording-only","--no-first-run","--mute-audio","--hide-scrollbars","--disable-crash-reporter","--disable-breakpad","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0",`--user-data-dir=${r}`,"about:blank"],{stdio:["ignore","ignore","pipe"]}),s=null;try{let{port:a}=await Qt(l,Math.min(8e3,u)),c=null;for(let z=0;z<15;z++){try{let C=await fetch(`http://127.0.0.1:${a}/json/list`,{signal:AbortSignal.timeout(3e3)});if(C.ok){let A=await C.json();if(c=A.find(F=>F.type==="page"&&F.webSocketDebuggerUrl)||A[0]||null,c?.webSocketDebuggerUrl)break}}catch{}await new Promise(C=>setTimeout(C,80))}if(!c?.webSocketDebuggerUrl)throw new Error("No page target exposed by headless browser");s=new WebSocket(c.webSocketDebuggerUrl),await new Promise((z,C)=>{let A=setTimeout(()=>C(new Error("CDP WebSocket open timeout")),3e3);s.addEventListener("open",()=>{clearTimeout(A),z()}),s.addEventListener("error",F=>{clearTimeout(A),C(new Error(F?.message||"CDP WebSocket error"))})});let d=1,h=new Map,p=(z,C={})=>new Promise((A,F)=>{let R=d++,w=setTimeout(()=>{h.delete(R),F(new Error(`CDP timeout: ${z}`))},u);h.set(R,{resolve:A,reject:F,timer:w}),s.send(JSON.stringify({id:R,method:z,params:C}))});s.addEventListener("message",z=>{let C;try{C=JSON.parse(String(z.data))}catch{return}if(C.id&&h.has(C.id)){let A=h.get(C.id);h.delete(C.id),clearTimeout(A.timer),C.error?A.reject(new Error(C.error.message||"CDP error")):A.resolve(C.result);return}if(C.method==="Fetch.requestPaused"&&C.params?.requestId){let A=String(C.params.request?.url||"");/^(?:data:|about:|blob:)/i.test(A)?p("Fetch.continueRequest",{requestId:C.params.requestId}).catch(()=>{}):p("Fetch.failRequest",{requestId:C.params.requestId,errorReason:"BlockedByClient"}).catch(()=>{})}}),await p("Page.enable"),await p("Fetch.enable",{patterns:[{urlPattern:"*"}]}),await p("Emulation.setDeviceMetricsOverride",{width:t,height:900,deviceScaleFactor:n,mobile:!1});let v=(await p("Page.getFrameTree")).frameTree?.frame?.id;if(!v)throw new Error("Missing main frameId");await p("Page.setDocumentContent",{frameId:v,html:i});let T=(await p("Runtime.evaluate",{awaitPromise:!0,returnByValue:!0,expression:`(async () => {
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
      })()`}))?.result?.value||{width:t,height:420},B=Number(T.width)||t,U=Number(T.height)||420;await p("Emulation.setDeviceMetricsOverride",{width:B,height:U,deviceScaleFactor:n,mobile:!1});let J=await p("Page.captureScreenshot",{format:"png",clip:{x:0,y:0,width:B,height:U,scale:1},captureBeyondViewport:!0});if(!J?.data)throw new Error("Empty screenshot buffer from CDP");let I=Buffer.from(J.data,"base64");return D.writeFileSync(o,I,{mode:384}),{ok:!0,path:o,width:B*n,height:U*n,bytes:I.length,renderer:"cdp"}}finally{try{s?.close()}catch{}try{l.kill("SIGKILL")}catch{}}}async function tn({browserPath:e,wrappedHtml:i,width:t,deviceScaleFactor:n,timeoutMs:u,outPath:o,tmpProfileDir:r}){let l=x.join(r,"card.html");D.writeFileSync(l,i,{mode:384});try{await qt(e,["--headless=new","--disable-gpu","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--disable-extensions","--no-first-run","--disable-crash-reporter","--disable-breakpad","--hide-scrollbars","--host-resolver-rules=MAP * ~NOTFOUND",`--user-data-dir=${r}`,`--window-size=${t},520`,`--force-device-scale-factor=${n}`,"--virtual-time-budget=2000",`--screenshot=${o}`,`file://${l}`],{timeout:u})}catch(a){if(!D.existsSync(o)||D.statSync(o).size<100)throw a}if(!D.existsSync(o))throw new Error("Headless CLI did not write PNG output");let s=D.statSync(o);if(s.size<100)throw new Error("Headless CLI produced empty PNG");return{ok:!0,path:o,width:t*n,height:520*n,bytes:s.size,renderer:"cli"}}async function et(e,{theme:i="dark",width:t=720,deviceScaleFactor:n=2,dataDir:u="",timeoutMs:o=12e3,browserPath:r="",allowTailwindFetch:l=!0}={}){let s=Xt(r);if(!s)return{ok:!1,error:"No local Chromium/Chrome/Edge browser found for PNG rendering."};let a=$e.test(String(e||""));$e.lastIndex=0;let c="";a&&(c=await Yt(u,{allowFetch:l}));let d=Kt(e,{theme:i,inlineTailwindJs:c,forIframe:!1}),h=Ze.randomBytes(6).toString("hex"),p=x.join(Y.tmpdir(),`tg-embed-cdp-${h}`),$=x.join(Y.tmpdir(),`tg-embed-cli-${h}`),v=x.join(Y.tmpdir(),`tg-embed-${h}.png`);D.mkdirSync(p,{recursive:!0,mode:448});try{if(typeof WebSocket=="function")try{return await en({browserPath:s,wrappedHtml:d,width:t,deviceScaleFactor:n,timeoutMs:o,outPath:v,tmpProfileDir:p})}catch{}return D.mkdirSync($,{recursive:!0,mode:448}),await tn({browserPath:s,wrappedHtml:d,width:t,deviceScaleFactor:n,timeoutMs:o,outPath:v,tmpProfileDir:$})}catch(y){return D.rmSync(v,{force:!0}),{ok:!1,error:y?.message||String(y)}}finally{for(let y of[p,$])try{D.rmSync(y,{recursive:!0,force:!0,maxRetries:4,retryDelay:50})}catch{}}}function tt({html:e,title:i="",summary:t="",fileName:n="card.html",botUsername:u="",theme:o="dark"}){return{v:1,kind:"html",title:i||Qe(e,n),summary:t||"Interactive HTML Artifact",botUsername:u,data:{html:String(e||""),fileName:String(n||"card.html"),theme:o==="light"?"light":"dark"}}}function b(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function nt(e){return b(e).replace(/"/g,"&quot;")}function Se(e){if(!e)return"";let i=String(e),t=[],n=o=>{let r=t.length;return t.push(o),`\0TGPH${r}\0`},u=i.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g,(o,r,l)=>{let s=l.replace(/\n$/,""),a=r?` class="language-${nt(r)}"`:"";return n(`<pre><code${a}>${b(s)}</code></pre>`)});return u=u.replace(/`([^`\n]+)`/g,(o,r)=>n(`<code>${b(r)}</code>`)),u=u.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(o,r,l)=>/^https?:\/\//i.test(l)||/^tg:\/\//i.test(l)?n(`<a href="${nt(l)}">${b(r)}</a>`):n(`<code>${b(r)}</code>`)),u=b(u),u=u.replace(/^#{1,6}\s+(.+)$/gm,"<b>$1</b>"),u=u.replace(/(?:^&gt; ?.*(?:\n|$))+/gm,o=>`<blockquote>${o.trimEnd().split(`
`).map(l=>l.replace(/^&gt; ?/,"")).join(`
`)}</blockquote>
`),u=u.replace(/\*\*([^*\n]+)\*\*/g,"<b>$1</b>"),u=u.replace(/(?<![\w])__([^_\n]+)__(?![\w])/g,"<b>$1</b>"),u=u.replace(/~~([^~\n]+)~~/g,"<s>$1</s>"),u=u.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g,"<i>$1</i>"),u=u.replace(/\u0000TGPH(\d+)\u0000/g,(o,r)=>t[Number(r)]||""),u.trim()}function ie(e,i=3900){let t=String(e||"").trim();if(!t)return[];if(Se(t).length<=i)return[Se(t)];let n=Math.floor(i*.78),u=[],o=t.split(`
`),r=[],l=!1,s="",a=()=>{if(r.length===0)return;let c=r.join(`
`);l&&(c+="\n```");let d=Se(c);if(d.length<=i)u.push(d);else{let h=b(c);for(let p=0;p<h.length;p+=i)u.push(h.slice(p,p+i))}r=l?[`\`\`\`${s}`]:[]};for(let c of o){let d=c.match(/^```([a-zA-Z0-9_+-]*)/);if(r.join(`
`).length+c.length+1>n&&r.length>0&&a(),c.length>n)for(let p=0;p<c.length;p+=n)r.push(c.slice(p,p+n)),p+n<c.length&&a();else r.push(c);d&&(l?(l=!1,s=""):(l=!0,s=d[1]||""))}return a(),u.filter(Boolean)}import ue from"node:fs";import it from"node:os";import j from"node:path";var de=j.join(it.homedir(),".gemini",".telegram-bridge-datadir"),nn=j.join(it.homedir(),".gemini","antigravity","plugin_data","telegram-bridge");function pe(e){return typeof e=="string"&&e.trim().length>0&&!e.includes("${")}function un(e=[]){for(let i=0;i<e.length;i++){let t=e[i];if(t==="--data-dir"&&i+1<e.length)return e[i+1];if(t.startsWith("--data-dir="))return t.slice(11)}return null}function rn(){try{let e=ue.readFileSync(de,"utf8").trim();if(pe(e))return e}catch{}return null}function on(e){try{ue.mkdirSync(j.dirname(de),{recursive:!0});let i=`${de}.${process.pid}.tmp`;ue.writeFileSync(i,e+`
`,{mode:384}),ue.renameSync(i,de)}catch{}}function ut(e=process.argv.slice(2),i={}){let{recordPointer:t=!1}=i,n=null,u=!1;if(pe(process.env.TG_BRIDGE_DATA_DIR))n=j.resolve(process.env.TG_BRIDGE_DATA_DIR);else{let o=un(e);if(pe(o))n=j.resolve(o),u=!0;else if(pe(process.env.PLUGIN_DATA))n=j.resolve(process.env.PLUGIN_DATA),u=!0;else{let r=rn();n=r?j.resolve(r):nn}}return ue.mkdirSync(n,{recursive:!0,mode:448}),t&&u&&!process.env.TG_BRIDGE_DATA_DIR&&on(n),n}function re(e){return{dataDir:e,configPath:j.join(e,"config.json"),statePath:j.join(e,"state.json"),eventsPath:j.join(e,"events.jsonl"),lockPath:j.join(e,"poller.lock.json"),uploadsDir:j.join(e,"uploads")}}import an from"node:zlib";var sn="https://zyr3x.github.io/antigravity-telegram-bridge/view.html",rt=7500;function ln(e){let i=JSON.stringify(e);return an.deflateRawSync(Buffer.from(i,"utf8"),{level:9}).toString("base64url")}function ot(e,i=sn){let t=ln(e);return`${i}#p=${t}`}function at(e,{hasCwd:i=!1}={}){let t=String(e||"");if(!t.trim())return{kind:"plain",options:[],isPlan:!1,isChange:!1};let n=/^#{1,3}\s*(?:📋\s*)?(?:IMPLEMENTATION\s+)?PLAN\b/im.test(t)||/\bimplementation_plan\.md\b/i.test(t),u=[],o=/^(?:[-*•]|\d+\.)\s*\*{0,2}(Option\s+[A-D1-4]|Variant\s+[A-D1-4]|Вариант\s+[А-ГA-D1-4])(?:\s*[:—–-]\s*|\*{0,2}\s*[:—–-]\s*)([^\n]+)/gim,r;for(;(r=o.exec(t))!==null&&u.length<4;){let a=r[1].trim(),c=r[2].replace(/\*+/g,"").trim(),d=c?`${a}: ${c.slice(0,22)}${c.length>22?"\u2026":""}`:a;u.push({buttonText:d.slice(0,34),replyValue:`${a} (${c.slice(0,80)})`})}let l=i&&(/^#{1,3}\s*(?:📝\s*CHANGE|🏁\s*DONE|🐛\s*BUG)\b/im.test(t)||/\*\*Changed:\*\*/i.test(t));return{kind:u.length>=2?"clarify":n?"plan":l?"change":"plain",options:u,isPlan:n,isChange:l}}function st(e,i=0){let t=[],n=e.pages?.length||1;if(n>1){let o=[];i>0&&o.push({text:"\u25C0 Prev",callback_data:`sui:pg:${e.id}:${i-1}`}),o.push({text:`\u{1F4C4} ${i+1} / ${n}`,callback_data:`sui:noop:${e.id}`}),i<n-1&&o.push({text:"Next \u25B6",callback_data:`sui:pg:${e.id}:${i+1}`}),t.push(o)}if(e.smart?.options?.length>=2)for(let o=0;o<e.smart.options.length;o+=2)t.push(e.smart.options.slice(o,o+2).map((r,l)=>({text:`\u{1F518} ${r.buttonText}`,callback_data:`sui:opt:${e.id}:${o+l}`})));else e.smart?.isPlan&&t.push([{text:"\u2705 Proceed",callback_data:`sui:plan_ok:${e.id}`},{text:"\u270F\uFE0F Revise",callback_data:`sui:plan_rev:${e.id}`}]);let u=[];return e.smart?.isChange&&e.cwd&&u.push({text:"\u{1F4CA} Git Diff",callback_data:`sui:diff:${e.id}`}),(n>1||e.smart?.isPlan)&&u.push({text:"\u{1F4E5} Full .md",callback_data:`sui:dl:${e.id}`}),u.length>0&&t.push(u),t.length>0?{inline_keyboard:t}:null}function lt(e){let{kind:i,title:t,summary:n,data:u={}}=e,r=[`${{table:"\u{1F4CA}",chart:"\u{1F4C8}",diff:"\u{1F9E9}",cards:"\u{1F5C2}",form:"\u{1F39B}",html:"\u{1F5BC}"}[i]||"\u2728"} <b>${b(t||"Interactive View")}</b>`];if(n&&r.push(b(n)),i==="table"){let l=Array.isArray(u.columns)?u.columns:[],s=Array.isArray(u.rows)?u.rows:[];r.push(""),r.push(`<i>${s.length} row(s) \xB7 ${l.length} column(s)</i>`);for(let a of s.slice(0,3)){let c=Array.isArray(a)?a:l.map(d=>a?.[d]??"");r.push(`\u2022 <code>${b(c.slice(0,3).join(" \u2502 ").slice(0,80))}</code>`)}s.length>3&&r.push(`<i>\u2026 +${s.length-3} more in Interactive UI</i>`)}else if(i==="chart"){let l=Array.isArray(u.items)?u.items:[],s=Math.max(1,...l.map(a=>Number(a.value)||0));r.push("");for(let a of l.slice(0,5)){let c=Number(a.value)||0,d="\u2588".repeat(Math.max(1,Math.round(c/s*10)));r.push(`<code>${d.padEnd(10,"\u2591")}</code> <b>${b(a.label)}</b>: ${b(a.displayValue??c)}`)}}else if(i==="diff"){let l=Array.isArray(u.files)?u.files:[],s=l.reduce((c,d)=>c+(d.additions||0),0),a=l.reduce((c,d)=>c+(d.deletions||0),0);r.push(""),r.push(`<i>${l.length} file(s) \xB7 +${s} / -${a}</i>`);for(let c of l.slice(0,4))r.push(`\u2022 <code>${b(c.name)}</code> (<b>+${c.additions||0}</b> / <b>-${c.deletions||0}</b>)`)}else if(i==="cards"){let l=Array.isArray(u.items)?u.items:[];r.push("");for(let s of l.slice(0,4)){let a=s.badge?` [${b(s.badge)}]`:"";r.push(`\u2022 <b>${b(s.title||"Item")}</b>${a}${s.body?` \u2014 ${b(String(s.body).slice(0,70))}`:""}`)}}else if(i==="form"){let l=Array.isArray(u.fields)?u.fields:[];r.push(""),r.push(`<i>${l.length} interactive field(s) \u2014 open below to configure &amp; submit</i>`)}else if(i==="html"){let l=ce(u.html||"",700);if(l){let s=l.split(`
`).filter(a=>a.trim()&&a.trim()!==String(t||"").trim()).slice(0,6);if(s.length>0){r.push("");for(let a of s)r.push(b(a.slice(0,140)))}}}return r.join(`
`)}import vt from"node:crypto";import q from"node:fs";import bt from"node:path";var ct=250,dt=500,pt=100,mt=60,ft=50,ht=40,gt=40;function cn(){return{schemaVersion:2,botToken:"",botInfo:null,admins:[],enabled:!0,pollingPaused:!1,defaultModel:"inherit",uploadsDir:"",events:{autoReplyOnStop:!0,liveProgress:!0,errorAlerts:!0,smartActionButtons:!0,paginatedReplies:!0,forumTopicHub:!0,agentEmbedMode:"photo_miniapp",agentEmbedTheme:"dark",voiceReplyOnVoice:!0,voiceReplyMode:"auto",acceptIncomingVoice:!0,notifyAllCompletions:!1,notifyAllErrors:!1,silentInfo:!0,progressThrottleMs:3e3,maxFileSizeMb:20,quietHours:{enabled:!1,start:"23:00",end:"08:00"}},tts:{provider:"auto",voice:"auto",geminiApiKey:""},routes:[]}}function dn(){return{schemaVersion:2,offset:0,pairing:null,sessions:{},messageMap:{},inbox:[],pendingAsks:{},decks:{},pendingForms:{},availableModels:null,modelsUpdatedAt:null,stats:{messagesIn:0,messagesOut:0,localCommandsHandled:0,hookDeliveries:0,estimatedTokensSaved:0,errors:0,startedAt:new Date().toISOString()},daemon:{pid:null,owner:null,startedAt:null,lastHeartbeat:null,status:"stopped",lastError:null}}}function pn(e){let i=cn();return!e||typeof e!="object"?i:{...i,...e,events:{...i.events,...e.events||{},quietHours:{...i.events.quietHours,...e.events?.quietHours||{}}},tts:{...i.tts,...e.tts||{}},admins:Array.isArray(e.admins)?e.admins:[],routes:Array.isArray(e.routes)?e.routes:[]}}function yt(e){let i=dn();return!e||typeof e!="object"?i:{...i,...e,sessions:e.sessions&&typeof e.sessions=="object"?e.sessions:{},messageMap:e.messageMap&&typeof e.messageMap=="object"?e.messageMap:{},inbox:Array.isArray(e.inbox)?e.inbox:[],pendingAsks:e.pendingAsks&&typeof e.pendingAsks=="object"?e.pendingAsks:{},decks:e.decks&&typeof e.decks=="object"?e.decks:{},pendingForms:e.pendingForms&&typeof e.pendingForms=="object"?e.pendingForms:{},availableModels:Array.isArray(e.availableModels)?e.availableModels:null,modelsUpdatedAt:e.modelsUpdatedAt||null,stats:{...i.stats,...e.stats||{}},daemon:{...i.daemon,...e.daemon||{}}}}function mn(e,i,t=384){q.mkdirSync(bt.dirname(e),{recursive:!0});let n=`${e}.${process.pid}.${vt.randomBytes(4).toString("hex")}.tmp`;q.writeFileSync(n,JSON.stringify(i,null,2)+`
`,{mode:t}),q.renameSync(n,e)}function Ct(e){try{let i=q.readFileSync(e,"utf8");return JSON.parse(i)}catch{return null}}function oe(e){let{configPath:i}=re(e);return pn(Ct(i))}function me(e){let{statePath:i}=re(e);return yt(Ct(i))}function fn(e,i){let{statePath:t}=re(e),n=yt(i),u=Object.entries(n.messageMap);u.length>dt&&(u.sort((a,c)=>(c[1]?.ts||0)-(a[1]?.ts||0)),n.messageMap=Object.fromEntries(u.slice(0,dt)));let o=Object.entries(n.sessions);o.length>pt&&(o.sort((a,c)=>String(c[1]?.lastActiveAt||"").localeCompare(String(a[1]?.lastActiveAt||""))),n.sessions=Object.fromEntries(o.slice(0,pt))),n.inbox.length>mt&&(n.inbox=n.inbox.slice(0,mt));let r=Object.entries(n.pendingAsks);r.length>ft&&(r.sort((a,c)=>String(c[1]?.createdAt||"").localeCompare(String(a[1]?.createdAt||""))),n.pendingAsks=Object.fromEntries(r.slice(0,ft)));let l=Object.entries(n.decks);l.length>ht&&(l.sort((a,c)=>String(c[1]?.createdAt||"").localeCompare(String(a[1]?.createdAt||""))),n.decks=Object.fromEntries(l.slice(0,ht)));let s=Object.entries(n.pendingForms);return s.length>gt&&(s.sort((a,c)=>String(c[1]?.createdAt||"").localeCompare(String(a[1]?.createdAt||""))),n.pendingForms=Object.fromEntries(s.slice(0,gt))),mn(t,n,384),n}function Q(e,i){let t=me(e),n=i(t)||t;return fn(e,n)}function H(e,i){let{eventsPath:t}=re(e);q.mkdirSync(bt.dirname(t),{recursive:!0});let n={id:vt.randomBytes(6).toString("hex"),ts:new Date().toISOString(),...i};q.appendFileSync(t,JSON.stringify(n)+`
`,{mode:384});try{if(q.statSync(t).size>160*1024){let o=q.readFileSync(t,"utf8").split(`
`).filter(Boolean);if(o.length>ct){let r=o.slice(-ct).join(`
`)+`
`,l=`${t}.${process.pid}.tmp`;q.writeFileSync(l,r,{mode:384}),q.renameSync(l,t)}}}catch{}return n}function fe(e){return!!(e?.botToken&&e.admins?.length>0)}function we(e,i=null){let t=new Set(["off","auto","always","only"]);if(i?.voiceMode&&t.has(i.voiceMode))return i.voiceMode;if(e?.events?.voiceReplyOnVoice===!1&&(!e?.events?.voiceReplyMode||e.events.voiceReplyMode==="auto"))return"off";let n=e?.events?.voiceReplyMode;return t.has(n)?n:"auto"}function he(e,i){return i&&e.routes.find(t=>t.conversationId===i)||null}function Be(e){let i=e.routes.find(t=>t.mode==="interactive");return i?{chatId:String(i.chatId),threadId:i.threadId??null}:e.admins.length>0?{chatId:String(e.admins[0].chatId||e.admins[0].id),threadId:null}:null}function ke(e,i=new Date){let t=e?.events?.quietHours;if(!t?.enabled||!t.start||!t.end)return!1;let n=l=>{let[s,a]=String(l).split(":").map(Number);return Number.isNaN(s)||Number.isNaN(a)?null:s*60+a},u=n(t.start),o=n(t.end);if(u===null||o===null)return!1;let r=i.getHours()*60+i.getMinutes();return u<=o?r>=u&&r<o:r>=u||r<o}import Et from"node:fs";import At from"node:path";var hn="https://api.telegram.org",_t=3;function Ie(e,i=""){let t=String(e??"");return i&&(t=t.split(i).join("[REDACTED]")),t.replace(/bot\d{5,15}:[A-Za-z0-9_-]{10,}/g,"bot[REDACTED]")}function Fe(e,i){return new Promise((t,n)=>{if(i?.aborted)return n(i.reason||new Error("Aborted"));let u=setTimeout(t,e);i?.addEventListener("abort",()=>{clearTimeout(u),n(i.reason||new Error("Aborted"))},{once:!0})})}async function V(e,i,t=null,n={}){let{timeoutMs:u=15e3,signal:o=null,isFormData:r=!1}=n,l=`${hn}/bot${e}/${i}`,s=null;for(let a=0;a<_t;a++){let c=new AbortController,d=setTimeout(()=>c.abort(new Error(`Timeout after ${u}ms`)),u),h=()=>c.abort(o.reason||new Error("Aborted"));o?.addEventListener("abort",h,{once:!0});try{let p={method:t?"POST":"GET",signal:c.signal};t&&(r?p.body=t:(p.headers={"Content-Type":"application/json"},p.body=JSON.stringify(t)));let $=await fetch(l,p),v=await $.text(),y=null;try{y=JSON.parse(v)}catch{y={ok:!1,description:v||`HTTP ${$.status}`}}if($.ok&&y?.ok)return{ok:!0,result:y.result};s=y?.description||`HTTP ${$.status}`;let T=y?.error_code||$.status;if(T===429){let B=Number(y?.parameters?.retry_after||2**a);await Fe(Math.min(B,30)*1e3,o);continue}if(T>=500){await Fe(1e3*2**a,o);continue}return{ok:!1,errorCode:T,error:Ie(s,e),raw:y}}catch(p){if(o?.aborted)return{ok:!1,aborted:!0,error:"Aborted"};s=Ie(p?.message||String(p),e),a<_t-1&&await Fe(1e3*2**a,o)}finally{clearTimeout(d),o?.removeEventListener("abort",h)}}return{ok:!1,error:Ie(s||"Unknown Telegram API error",e)}}async function ge(e,{chatId:i,text:t,threadId:n=null,parseMode:u="HTML",disableNotification:o=!1,replyToMessageId:r=null,replyMarkup:l=null}){let s={chat_id:i,text:t};u&&u.toLowerCase()!=="none"&&(s.parse_mode=u),n!=null&&n!==""&&(s.message_thread_id=Number(n)),o&&(s.disable_notification=!0),r&&(s.reply_parameters={message_id:Number(r),allow_sending_without_reply:!0}),l&&(s.reply_markup=l);let a=await V(e,"sendMessage",s);return!a.ok&&s.parse_mode&&/can't parse entities/i.test(a.error||"")?(delete s.parse_mode,V(e,"sendMessage",s)):a}async function Te(e,{chatId:i,messageId:t,text:n,parseMode:u="HTML",replyMarkup:o=null}){let r={chat_id:i,message_id:Number(t),text:n};u&&u.toLowerCase()!=="none"&&(r.parse_mode=u),o&&(r.reply_markup=o);let l=await V(e,"editMessageText",r);return!l.ok&&/message is not modified/i.test(l.error||"")?{ok:!0,unchanged:!0}:!l.ok&&r.parse_mode&&/can't parse entities/i.test(l.error||"")?(delete r.parse_mode,V(e,"editMessageText",r)):l}async function ee(e,{chatId:i,messageId:t}){return V(e,"deleteMessage",{chat_id:i,message_id:Number(t)})}async function ze(e,{chatId:i,action:t="typing",threadId:n=null}){let u={chat_id:i,action:t};return n!=null&&n!==""&&(u.message_thread_id=Number(n)),V(e,"sendChatAction",u,{timeoutMs:8e3})}var xt={photo:{method:"sendPhoto",field:"photo",mime:"image/png"},voice:{method:"sendVoice",field:"voice",mime:"audio/ogg"},audio:{method:"sendAudio",field:"audio",mime:"audio/mpeg"},video:{method:"sendVideo",field:"video",mime:"video/mp4"},video_note:{method:"sendVideoNote",field:"video_note",mime:"video/mp4"},document:{method:"sendDocument",field:"document",mime:"application/octet-stream"}};function gn(e,i){let t=At.extname(e||"").toLowerCase();return{".ogg":"audio/ogg",".opus":"audio/ogg",".mp3":"audio/mpeg",".m4a":"audio/mp4",".wav":"audio/wav",".aiff":"audio/aiff",".flac":"audio/flac",".mp4":"video/mp4",".webm":"video/webm",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp"}[t]||i}async function G(e,i,{chatId:t,filePath:n,caption:u="",threadId:o=null,disableNotification:r=!1,parseMode:l="HTML",title:s="",replyMarkup:a=null,replyToMessageId:c=null}){if(!Et.existsSync(n))return{ok:!1,error:`File not found: ${n}`};let d=Et.readFileSync(n),h=At.basename(n),p=async(T,B)=>{let U=xt[T]||xt.document,J=gn(h,U.mime),I=new FormData;return I.append("chat_id",String(t)),I.append(U.field,new Blob([d],{type:J}),h),T==="audio"&&s&&I.append("title",String(s).slice(0,120)),B.caption&&(I.append("caption",String(B.caption).slice(0,1024)),B.parseMode&&B.parseMode.toLowerCase()!=="none"&&I.append("parse_mode",B.parseMode)),o!=null&&o!==""&&I.append("message_thread_id",String(o)),B.replyToMessageId&&I.append("reply_to_message_id",String(B.replyToMessageId)),r&&I.append("disable_notification","true"),a&&I.append("reply_markup",JSON.stringify(a)),V(e,U.method,I,{timeoutMs:9e4,isFormData:!0})},$=i,v={caption:u,parseMode:l,replyToMessageId:c},y=await p($,v);if(!y.ok&&v.replyToMessageId&&/replied? message|message to be replied not found/i.test(y.error||"")&&(v={...v,replyToMessageId:null},y=await p($,v)),!y.ok&&v.caption&&v.parseMode&&/can't parse entities|caption is too long/i.test(y.error||"")){let T=String(v.caption).replace(/<[^>]+>/g,"").slice(0,1024);v={...v,caption:T,parseMode:"none"},y=await p($,v)}return!y.ok&&$==="photo"&&/PHOTO_INVALID_DIMENSIONS|IMAGE_PROCESS_FAILED|PHOTO_EXT_INVALID|FILE_TOO_BIG/i.test(y.error||"")&&($="document",y=await p($,v)),y}async function ve(e,{chatId:i,buffer:t,fileName:n,mimeType:u="text/plain;charset=utf-8",caption:o="",threadId:r=null,disableNotification:l=!1,parseMode:s="HTML",replyMarkup:a=null}){let c=new FormData;return c.append("chat_id",String(i)),c.append("document",new Blob([t],{type:u}),n),o&&(c.append("caption",o.slice(0,1024)),s&&s.toLowerCase()!=="none"&&c.append("parse_mode",s)),r!=null&&r!==""&&c.append("message_thread_id",String(r)),l&&c.append("disable_notification","true"),a&&c.append("reply_markup",JSON.stringify(a)),V(e,"sendDocument",c,{timeoutMs:6e4,isFormData:!0})}function Dt(e){if(!Array.isArray(e)||e.length===0)return null;let i=e.map(t=>(Array.isArray(t)?t:[t]).filter(n=>n&&n.text&&(n.callback_data||n.url||n.web_app?.url)).map(n=>n.web_app?.url?{text:String(n.text),web_app:{url:String(n.web_app.url)}}:n.url?{text:String(n.text),url:String(n.url)}:{text:String(n.text),callback_data:String(n.callback_data).slice(0,64)})).filter(t=>t.length>0);return i.length>0?{inline_keyboard:i}:null}import Re from"node:fs";import $t from"node:path";function St(e){try{return Re.readFileSync(e,"utf8").split(`
`).filter(Boolean)}catch{return[]}}function wt(e){try{return JSON.parse(e)}catch{return null}}function vn(e,i){let t=$t.dirname(e),n=$t.join(t,"transcript_full.jsonl");if(!Re.existsSync(n))return null;let u=St(n);for(let o=u.length-1;o>=0;o--){let r=wt(u[o]);if(r&&r.step_index===i)return r}return null}function Bt(e){if(!e||!Re.existsSync(e))return null;let i=St(e);if(i.length===0)return null;let t=null,n=null,u=0,o=0,r=null;for(let l=i.length-1;l>=0;l--){let s=wt(i[l]);if(s){if(s.type==="USER_INPUT")break;if(s.type==="PLANNER_RESPONSE"&&(typeof s.input_tokens=="number"&&(u+=s.input_tokens),typeof s.output_tokens=="number"&&(o+=s.output_tokens),!r&&s.model&&(r=s.model),!n&&s.error&&(n=s.error),!t&&typeof s.content=="string"&&s.content.trim().length>0)){let a=s;if(Array.isArray(s.truncated_fields)&&s.truncated_fields.includes("content")&&typeof s.step_index=="number"){let c=vn(e,s.step_index);c&&typeof c.content=="string"&&c.content.length>=s.content.length&&(a=c)}t={stepIndex:a.step_index??null,content:a.content.trim(),model:a.model||r,createdAt:a.created_at||null}}}}return!t&&!n?null:{stepIndex:t?.stepIndex??null,content:t?.content||"",error:n,model:t?.model||r,inputTokens:u,outputTokens:o,createdAt:t?.createdAt||new Date().toISOString()}}import{execFile as kt}from"node:child_process";import Ne from"node:crypto";import Z from"node:fs";import Pe from"node:os";import K from"node:path";import{promisify as bn}from"node:util";var be=bn(kt),It=new Set(["Kore","Puck","Charon","Aoede","Fenrir","Algenib","Gacrux","Sulafat","Enceladus","Leda","Orus","Zephyr"]);function yn(){let e=[process.env.FFMPEG_PATH,K.join(Pe.homedir(),"homebrew","bin","ffmpeg"),"/opt/homebrew/bin/ffmpeg","/usr/local/bin/ffmpeg","/usr/bin/ffmpeg","ffmpeg"].filter(Boolean);for(let i of e)if(i==="ffmpeg"||Z.existsSync(i))return i;return null}function Oe(e,i=700){let t=String(e||"");if(t=t.replace(/```[\s\S]*?```/g," "),t=t.replace(/\[([^\]]+)\]\((?:file|https?|customization):\/\/[^)]+\)/gi,(o,r)=>/^[a-z0-9_.-]+#L\d+/i.test(r.trim())?"":r),t=t.replace(/https?:\/\/\S+/gi,""),t=t.replace(/^\s*[-*•]\s*\*{0,2}(?:Ref|Docs|File|Changed)\s*:\*{0,2}.*$/gim,""),t=t.replace(/^#{1,6}\s*(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*)?(?:OK|ANSWER|DONE|DEPLOYED|CHANGE|BUG|PLAN|CLARIFY|PROGRESS|TESTS)\s*:?\s*/gimu,""),t=t.replace(/^#{1,6}\s*/gm,""),t=t.replace(/[*_`~]+/g,""),t=t.replace(/^\s*[-*•]\s+/gm,""),t=t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,""),t=t.replace(/\s+/g," ").trim(),t.length<=i)return t;let n=t.slice(0,i),u=Math.max(n.lastIndexOf(". "),n.lastIndexOf("! "),n.lastIndexOf("? "));return(u>i*.45?n.slice(0,u+1):n).trim()}async function ye(e,i=Pe.tmpdir()){let t=K.extname(e).toLowerCase();if(t===".ogg"||t===".opus")return{path:e,isTemp:!1,sendKind:"voice"};let n=yn();if(!n)return{path:e,isTemp:!1,sendKind:"audio"};let u=K.join(i,`tg_voice_${Date.now()}_${Ne.randomBytes(3).toString("hex")}.ogg`);try{if(await be(n,["-y","-loglevel","error","-i",e,"-vn","-c:a","libopus","-b:a","48k","-vbr","on","-application","voip","-ac","1","-ar","48000",u],{timeout:3e4}),Z.existsSync(u)&&Z.statSync(u).size>0)return{path:u,isTemp:!0,sendKind:"voice"}}catch{}return{path:e,isTemp:!1,sendKind:"audio"}}function Cn(e={}){let i=e?.tts?.geminiApiKey||process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY||"";return String(i).trim()}function En(e){if(!e||e==="auto")return"Kore";if(e.startsWith("voice_")||e.startsWith("voicekey_"))return e;for(let i of It)if(i.toLowerCase()===String(e).toLowerCase())return i;return"Kore"}async function _n({text:e,voice:i,style:t,apiKey:n,workDir:u}){let o={type:"text",text:e};t&&String(t).trim()&&(o.annotations=[{type:"speech_metadata",style:String(t).trim().slice(0,140)}]);let r={model:"gemini-3.8-flash-tts",store:!1,input:[{type:"user_input",content:[o]}],response_format:{type:"audio"},generation_config:{speech_config:[{voice:En(i)}]}},l=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":n},body:JSON.stringify(r),signal:AbortSignal.timeout(45e3)});if(!l.ok){let d=await l.text().catch(()=>"");throw new Error(`Gemini TTS HTTP ${l.status}: ${d.slice(0,200)}`)}let a=((await l.json()).steps||[]).filter(d=>d.type==="model_output").flatMap(d=>d.content||[]).filter(d=>d.type==="audio"&&d.data).pop();if(!a?.data)throw new Error("Gemini TTS response contained no audio data");let c=K.join(u,`tg_gemini_tts_${Date.now()}_${Ne.randomBytes(3).toString("hex")}.wav`);Z.writeFileSync(c,Buffer.from(a.data,"base64"),{mode:384});try{let d=await ye(c,u);return d.isTemp&&d.path!==c?(Z.rmSync(c,{force:!0}),{ok:!0,path:d.path,sendKind:d.sendKind,engine:"gemini-3.8-flash-tts"}):{ok:!0,path:c,sendKind:"audio",engine:"gemini-3.8-flash-tts"}}catch(d){throw Z.rmSync(c,{force:!0}),d}}async function xn({text:e,voice:i,workDir:t}){let n=/[А-Яа-яЁё]/.test(e),u=process.platform,o=`${Date.now()}_${Ne.randomBytes(3).toString("hex")}`;if(u==="darwin"&&Z.existsSync("/usr/bin/say")){let r=K.join(t,`tg_say_${o}.aiff`),l=i&&i!=="auto"&&!It.has(i)&&!i.startsWith("voice_")?i:n?"Milena":"Samantha";try{await be("/usr/bin/say",["-v",l,"-o",r,e],{timeout:3e4})}catch{await be("/usr/bin/say",["-o",r,e],{timeout:3e4})}let s=await ye(r,t);return s.isTemp&&s.path!==r?(Z.rmSync(r,{force:!0}),{ok:!0,path:s.path,sendKind:s.sendKind,engine:"macos-say-opus"}):{ok:!0,path:r,sendKind:"audio",engine:"macos-say"}}if(u==="win32"){let r=K.join(t,`tg_win_tts_${o}.wav`),l=["Add-Type -AssemblyName System.Speech;","$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",`$s.SetOutputToWaveFile('${r.replace(/'/g,"''")}');`,"$t = [Console]::In.ReadToEnd();","$s.Speak($t);","$s.Dispose();"].join(" ");await new Promise((a,c)=>{kt("powershell.exe",["-NoProfile","-NonInteractive","-Command",l],{timeout:3e4},h=>h?c(h):a()).stdin?.end(e,"utf8")});let s=await ye(r,t);return s.isTemp&&s.path!==r?(Z.rmSync(r,{force:!0}),{ok:!0,path:s.path,sendKind:s.sendKind,engine:"windows-tts-opus"}):{ok:!0,path:r,sendKind:"audio",engine:"windows-tts"}}for(let r of["espeak-ng","espeak"])try{let l=K.join(t,`tg_linux_tts_${o}.wav`);await be(r,["-v",n?"ru":"en","-w",l,e],{timeout:3e4});let s=await ye(l,t);return s.isTemp&&s.path!==l?(Z.rmSync(l,{force:!0}),{ok:!0,path:s.path,sendKind:s.sendKind,engine:`${r}-opus`}):{ok:!0,path:l,sendKind:"audio",engine:r}}catch{}return{ok:!1,error:"No TTS engine available. Set a Gemini API Key in Dashboard \u2192 Events (for gemini-3.8-flash-tts) or install espeak-ng/ffmpeg."}}async function je({text:e,voice:i="auto",style:t="",config:n={},workDir:u=Pe.tmpdir()}){let o=String(e||"").trim();if(!o)return{ok:!1,error:"Empty text for speech synthesis"};let r=n?.tts?.provider||"auto",l=Cn(n);if(l&&r!=="local")try{return await _n({text:o,voice:i!=="auto"?i:n?.tts?.voice||"Kore",style:t,apiKey:l,workDir:u})}catch(s){if(r==="gemini")return{ok:!1,error:s?.message||String(s)}}return xn({text:o,voice:i!=="auto"?i:n?.tts?.voice||"auto",workDir:u})}var Ce=`<!doctype html>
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
`;var Dn=2400;async function $n(){let e=[];for await(let t of process.stdin)e.push(t);let i=Buffer.concat(e).toString("utf8").trim();if(!i)return{};try{return JSON.parse(i)}catch{return{}}}function Tt(e={}){process.stdout.write(JSON.stringify(e)+`
`)}function Sn(e,i){let n={run_command:"Running command",edit_file:"Editing file",write_file:"Writing file",read_file:"Reading file",search_web:"Searching web",invoke_subagent:"Running subagent",call_mcp_tool:"Calling MCP tool"}[e]||`Running ${e||"tool"}`;return e==="run_command"&&i?.toolSummary?`\u2699\uFE0F ${i.toolSummary}`:(e==="edit_file"||e==="write_file"||e==="read_file")&&i?.Path?`\u{1F4DD} ${n}: ${te.basename(i.Path)}`:`\u2699\uFE0F ${n}...`}async function wn(e,i){let t=i.conversationId;if(!t)return{};let n=oe(e),u=i.cwd||i.workspacePaths?.[0]||"",o=u?te.basename(u):`Session ${t.slice(0,8)}`;Q(e,a=>{let c=a.sessions[t]||{};return a.sessions[t]={...c,id:t,title:c.title||o,cwd:u,workspacePaths:i.workspacePaths||c.workspacePaths||[],projectId:i.projectId||process.env.ANTIGRAVITY_PROJECT_ID||c.projectId||"",modelName:i.modelName||c.modelName||"",status:"active",lastActiveAt:new Date().toISOString()},a});let r=he(n,t);if(!r||!n.enabled)return{};let s=we(n,r)==="off"?" Voice replies are OFF (text-only \u2014 do not call telegram_send with ttsText unless explicitly asked).":"";return{injectSteps:[{systemMessage:{systemMessage:`[Telegram Bridge] Linked to "${r.label}". Your final reply auto-delivers to Telegram on turn end (no tool call needed).${s}`}}]}}async function Bn(e,i){let t=i.conversationId;if(!t)return{};let n=oe(e);if(!n.enabled||!fe(n)||!n.events.liveProgress)return{};let o=me(e).sessions[t];if(!o?.progressMessageId||!o.progressChatId)return{};let r=n.events.progressThrottleMs||3e3;if(Date.now()-(o.lastProgressAt||0)<r)return{};let l=Sn(i.toolCall?.name,i.toolCall?.args);return await Te(n.botToken,{chatId:o.progressChatId,messageId:o.progressMessageId,text:`<i>${b(l)}</i>`}),Q(e,s=>(s.sessions[t]&&(s.sessions[t].lastProgressAt=Date.now(),s.sessions[t].status="running"),s)),{}}async function kn(e,i){if(!i.error)return{};let t=oe(e);if(!t.enabled||!fe(t)||!t.events.errorAlerts)return{};let n=i.conversationId,u=he(t,n);if(!u&&!t.events.notifyAllErrors)return{};let o=u?{chatId:u.chatId,threadId:u.threadId}:Be(t);if(!o)return{};let r=i.toolCall?.name||"tool",l=String(i.error).slice(0,300),s=ke(t);return await ge(t.botToken,{chatId:o.chatId,threadId:o.threadId,disableNotification:s,text:`\u{1F7E1} <b>Tool error</b> in <code>${b(r)}</code>
<pre>${b(l)}</pre>`}),H(e,{kind:"tool_error_alert",direction:"out",chatId:o.chatId,threadId:o.threadId,conversationId:n,summary:`${r}: ${l.slice(0,100)}`,tokens:0}),{}}async function In(e,i){let t=i.conversationId;if(!t)return{};let n=oe(e),o=me(e).sessions[t]||{};if(Q(e,g=>{let E=g.sessions[t]||{id:t};return g.sessions[t]={...E,id:t,cwd:i.cwd||E.cwd||"",modelName:i.modelName||E.modelName||"",status:i.terminationReason==="ERROR"?"error":"idle",lastActiveAt:new Date().toISOString()},g}),!n.enabled||!fe(n))return{};if(i.terminationReason==="USER_CANCELED")return o.progressMessageId&&o.progressChatId&&(await ee(n.botToken,{chatId:o.progressChatId,messageId:o.progressMessageId}),Q(e,g=>(g.sessions[t]&&(g.sessions[t].progressMessageId=null),g))),{};let r=he(n,t),l=i.terminationReason==="ERROR"||!!i.error;if(!(r&&r.autoReply!==!1&&n.events.autoReplyOnStop||!r&&l&&n.events.notifyAllErrors||!r&&!l&&n.events.notifyAllCompletions))return{};let a=r?{chatId:String(r.chatId),threadId:r.threadId??null}:Be(n);if(!a)return{};let c=Bt(i.transcriptPath);if(c?.stepIndex!=null&&o.lastRepliedStep===c.stepIndex&&!l)return{};let d=[],h="",p=[],$=[],v=n.events.agentEmbedMode||"photo_miniapp",y=n.events.agentEmbedTheme==="light"?"light":"dark",T=Math.min(20,Math.max(1,Number(n.events.maxFileSizeMb)||10))*1024*1024;if(l){let g=i.error||c?.error||i.terminationReason||"Execution error";d=[`\u{1F534} <b>Agent stopped (${b(i.terminationReason||"ERROR")})</b>
<pre>${b(String(g).slice(0,1200))}</pre>`]}else if(c?.content){let g=!r&&o.title?`**\u2705 ${o.title}**

`:"",E=Xe(c.content);for(let k of E.embeds.slice(0,He)){let N=Ye(k.src,e);N.ok?p.push(N):H(e,{kind:"embed_delivery_issue",direction:"out",chatId:a.chatId,threadId:a.threadId,conversationId:t,summary:`embed_load_failed (${te.basename(k.filePath||k.src||"card")}): ${String(N.error||"unknown").slice(0,140)}`,tokens:0})}if(v!=="off"){let k=Ge(E.cleanMarkdown);for(let N of k.slice(0,Ve)){let se=Ke(N.src,e,T);se.ok&&$.push({...se,label:N.label||se.fileName})}}E.cleanMarkdown?(h=`${g}${E.cleanMarkdown}`,d=ie(h)):p.length>0&&v==="off"?(h=`${g}${p.map(k=>k.readableText||k.title).filter(Boolean).join(`

`)}`,d=ie(h)):E.embeds.length>0&&p.length===0?(h=`${g}${E.embeds.map(k=>`\u{1F5BC} \`${te.basename(k.filePath||k.src)}\``).join(`
`)}`,d=ie(h)):g&&p.length===0&&(d=ie(g))}else if(o.progressMessageId)d=["\u2705 Done."];else return{};let B=!l&&v!=="off"?p:[],U=!l&&v!=="off"?$:[];if(d.length===0&&B.length===0&&U.length===0)return{};let J=i.cwd||o.cwd||"",I=!l&&n.events.smartActionButtons!==!1,z=!l&&n.events.paginatedReplies!==!1,C=I&&h?at(h,{hasCwd:!!J}):null,A=null,F=null;!l&&(z&&d.length>1||C&&C.kind!=="plain")&&(A={id:An.randomBytes(4).toString("hex"),conversationId:t,chatId:a.chatId,threadId:a.threadId,pages:z?d:[d[0]],rawMarkdown:h,cwd:J,smart:C,createdAt:new Date().toISOString()},F=st(A,0),z&&d.length>1&&(d=[d[0]]));let R=ke(n)||!l&&n.events.silentInfo&&!r,w=[],ne=we(n,r),Ee=h||B.map(g=>g.readableText||g.title).filter(Boolean).join(". "),Me=!l&&!!Ee&&!o.voiceSentInTurn&&(ne==="always"||ne==="only"||ne==="auto"&&!!o.lastInputWasVoice),zt=!String(a.chatId).startsWith("-")&&a.threadId==null,Rt=v==="photo_miniapp"||v==="photo",_e=v==="photo_miniapp"||v==="miniapp",W=[],Ue=[],xe=0,Ae=0;try{for(let f of B){let m=tt({html:f.html,title:f.title,summary:f.fileName,fileName:f.fileName,botUsername:n.botInfo?.username||"",theme:y}),_=_e?ot(m):"",P=_e&&_.length<=rt,S=P?zt?{text:"\u2728 Open Interactive View",web_app:{url:_}}:{text:"\u2728 Open Interactive View",url:_}:null,L=null;if(Rt){let M=await et(f.html,{theme:y,dataDir:e,timeoutMs:9e3}).catch(X=>({ok:!1,error:X?.message||String(X)}));M?.ok&&M.path?(L=M.path,Ue.push(M.path)):H(e,{kind:"embed_delivery_issue",direction:"out",chatId:a.chatId,threadId:a.threadId,conversationId:t,summary:`png_render_failed (${f.fileName}): ${String(M?.error||"unknown").slice(0,140)}`,tokens:0})}W.push({emb:f,payloadObj:m,previewHtml:lt(m),miniAppBtn:S,needsStandaloneHtml:_e&&!P,pngPath:L})}if(Me&&ne==="only"){let f=Oe(Ee,700);if(f.length>=4){await ze(n.botToken,{chatId:a.chatId,threadId:a.threadId,action:"record_voice"}).catch(()=>{});let m=await je({text:f,config:n}).catch(()=>({ok:!1}));if(m?.ok&&m.path)try{o.progressMessageId&&o.progressChatId===a.chatId&&await ee(n.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{});let _=`\u{1F399} ${b(f.slice(0,220))}${f.length>220?"\u2026":""}`,P=await G(n.botToken,m.sendKind||"voice",{chatId:a.chatId,filePath:m.path,caption:_,threadId:a.threadId,disableNotification:R});P.ok&&P.result?.message_id&&(w.push(P.result.message_id),d=[])}finally{ae.rmSync(m.path,{force:!0})}}}let g=!1,E=W.length===1?W[0]:null,k=!!E?.pngPath&&d.length<=1&&(d.length===0||d[0].length<=950)&&!(A&&(A.pages?.length||1)>1);if(k){o.progressMessageId&&o.progressChatId===a.chatId&&(await ee(n.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{}),g=!0);let f=[];F?.inline_keyboard&&f.push(...F.inline_keyboard),E.miniAppBtn&&f.push([E.miniAppBtn]);let m=f.length>0?{inline_keyboard:f}:null,_=await G(n.botToken,"photo",{chatId:a.chatId,filePath:E.pngPath,caption:d[0]||"",threadId:a.threadId,replyToMessageId:o.replyToMessageId||null,disableNotification:R,replyMarkup:m});if(_.ok&&_.result?.message_id){if(w.push(_.result.message_id),xe+=1,d=[],W.length=0,E.needsStandaloneHtml){let P=JSON.stringify(E.payloadObj).replace(/<\/script>/gi,"<\\/script>"),S=Ce.replace("/* __INLINE_PAYLOAD_SLOT__ */",()=>`window.__INLINE_UI_PAYLOAD__ = ${P};`),L=await ve(n.botToken,{chatId:a.chatId,threadId:a.threadId,buffer:Buffer.from(S,"utf8"),fileName:E.emb.fileName||`card_${Date.now()}.html`,mimeType:"text/html;charset=utf-8",caption:`\u2728 <b>${b(E.emb.title)}</b> (Interactive HTML)`,disableNotification:!0});L.ok&&L.result?.message_id&&w.push(L.result.message_id)}}else H(e,{kind:"embed_delivery_issue",direction:"out",chatId:a.chatId,threadId:a.threadId,conversationId:t,summary:`send_photo_combined_failed (${E.emb.fileName}): ${String(_.error||"unknown").slice(0,140)}`,tokens:0})}let N=[...U];if(!k&&W.length===0&&N.length===1&&N[0].ext!==".gif"&&d.length<=1&&(d.length===0||d[0].length<=950)&&!(A&&(A.pages?.length||1)>1)){!g&&o.progressMessageId&&o.progressChatId===a.chatId&&(await ee(n.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{}),g=!0);let f=N[0],m=await G(n.botToken,"photo",{chatId:a.chatId,filePath:f.filePath,caption:d[0]||`\u{1F5BC} <b>${b(f.label)}</b>`,threadId:a.threadId,replyToMessageId:o.replyToMessageId||null,disableNotification:R,replyMarkup:F});m.ok&&m.result?.message_id?(w.push(m.result.message_id),Ae+=1,d=[],N.length=0):H(e,{kind:"embed_delivery_issue",direction:"out",chatId:a.chatId,threadId:a.threadId,conversationId:t,summary:`send_screenshot_combined_failed (${f.fileName}): ${String(m.error||"unknown").slice(0,140)}`,tokens:0})}!g&&o.progressMessageId&&o.progressChatId===a.chatId&&(d.length===1?(await Te(n.botToken,{chatId:a.chatId,messageId:o.progressMessageId,text:d[0],replyMarkup:F})).ok&&(w.push(o.progressMessageId),d=[]):await ee(n.botToken,{chatId:a.chatId,messageId:o.progressMessageId}).catch(()=>{}));for(let f=0;f<d.length;f++){let m=f===d.length-1,_=await ge(n.botToken,{chatId:a.chatId,threadId:a.threadId,text:d[f],disableNotification:R||f>0,replyToMessageId:f===0&&o.replyToMessageId||null,replyMarkup:m?F:null});_.ok&&_.result?.message_id&&w.push(_.result.message_id)}for(let f=0;f<W.length;f++){let m=W[f],_=w.length===0&&f===0,P=m.miniAppBtn?Dt([[m.miniAppBtn]]):null;if(m.pngPath){let S=await G(n.botToken,"photo",{chatId:a.chatId,filePath:m.pngPath,caption:`\u{1F5BC} <b>${b(m.emb.title)}</b>`,threadId:a.threadId,replyToMessageId:_&&o.replyToMessageId||null,disableNotification:R||!_,replyMarkup:P});if(S.ok&&S.result?.message_id?(w.push(S.result.message_id),xe+=1):H(e,{kind:"embed_delivery_issue",direction:"out",chatId:a.chatId,threadId:a.threadId,conversationId:t,summary:`send_photo_failed (${m.emb.fileName}): ${String(S.error||"unknown").slice(0,140)}`,tokens:0}),m.needsStandaloneHtml){let L=JSON.stringify(m.payloadObj).replace(/<\/script>/gi,"<\\/script>"),M=Ce.replace("/* __INLINE_PAYLOAD_SLOT__ */",()=>`window.__INLINE_UI_PAYLOAD__ = ${L};`),X=await ve(n.botToken,{chatId:a.chatId,threadId:a.threadId,buffer:Buffer.from(M,"utf8"),fileName:m.emb.fileName||`card_${Date.now()}.html`,mimeType:"text/html;charset=utf-8",caption:`\u2728 <b>${b(m.emb.title)}</b> (Interactive HTML)`,disableNotification:!0});X.ok&&X.result?.message_id&&w.push(X.result.message_id)}}else if(m.needsStandaloneHtml){let S=JSON.stringify(m.payloadObj).replace(/<\/script>/gi,"<\\/script>"),L=Ce.replace("/* __INLINE_PAYLOAD_SLOT__ */",()=>`window.__INLINE_UI_PAYLOAD__ = ${S};`),M=await ve(n.botToken,{chatId:a.chatId,threadId:a.threadId,buffer:Buffer.from(L,"utf8"),fileName:m.emb.fileName||`card_${Date.now()}.html`,mimeType:"text/html;charset=utf-8",caption:m.previewHtml,disableNotification:R||!_});M.ok&&M.result?.message_id&&w.push(M.result.message_id)}else{let S=await ge(n.botToken,{chatId:a.chatId,threadId:a.threadId,text:m.previewHtml,disableNotification:R||!_,replyToMessageId:_&&o.replyToMessageId||null,replyMarkup:P});S.ok&&S.result?.message_id&&w.push(S.result.message_id)}}for(let f=0;f<N.length;f++){let m=N[f],_=w.length===0&&f===0,P=m.ext===".gif"?"document":"photo",S=await G(n.botToken,P,{chatId:a.chatId,filePath:m.filePath,caption:`\u{1F5BC} <b>${b(m.label)}</b>`,threadId:a.threadId,replyToMessageId:_&&o.replyToMessageId||null,disableNotification:R||!_});S.ok&&S.result?.message_id?(w.push(S.result.message_id),Ae+=1):H(e,{kind:"embed_delivery_issue",direction:"out",chatId:a.chatId,threadId:a.threadId,conversationId:t,summary:`send_screenshot_failed (${m.fileName}): ${String(S.error||"unknown").slice(0,140)}`,tokens:0})}if(Me&&ne!=="only"){let f=Oe(Ee,650);if(f.length>=4){await ze(n.botToken,{chatId:a.chatId,threadId:a.threadId,action:"record_voice"}).catch(()=>{});let m=await je({text:f,config:n}).catch(()=>({ok:!1}));if(m?.ok&&m.path)try{let _=await G(n.botToken,m.sendKind||"voice",{chatId:a.chatId,filePath:m.path,threadId:a.threadId,disableNotification:R});_.ok&&_.result?.message_id&&w.push(_.result.message_id)}finally{ae.rmSync(m.path,{force:!0})}}}}finally{for(let g of Ue)ae.rmSync(g,{force:!0})}return Q(e,g=>{A&&(g.decks[A.id]=A),g.stats.messagesOut+=w.length,g.stats.hookDeliveries+=1,g.stats.estimatedTokensSaved+=Dn;let E=g.sessions[t]||{id:t};E.progressMessageId=null,E.replyToMessageId=null,E.lastInputWasVoice=!1,E.voiceSentInTurn=!1,c?.stepIndex!=null&&(E.lastRepliedStep=c.stepIndex),g.sessions[t]=E;for(let k of w)g.messageMap[`${a.chatId}:${k}`]={conversationId:t,routeId:r?.id||null,threadId:a.threadId,ts:Date.now()};return g}),H(e,{kind:l?"stop_error_delivered":"stop_reply_delivered",direction:"out",chatId:a.chatId,threadId:a.threadId,routeId:r?.id||null,conversationId:t,summary:(h||p[0]?.title||$[0]?.label||c?.content||i.error||"Delivered").slice(0,120),embedsDelivered:xe,imagesDelivered:Ae,tokens:0}),{}}async function Fn(){let e=process.argv[2]||"",i=ut(process.argv.slice(3),{recordPointer:!0}),t=await $n(),n={};e==="session-start"?n=await wn(i,t):e==="pre-tool"?n=await Bn(i,t):e==="post-tool"?n=await kn(i,t):e==="stop"&&(n=await In(i,t)),Tt(n)}function Tn(){if(!process.argv[1])return!1;try{return ae.realpathSync(te.resolve(process.argv[1]))===ae.realpathSync(Ft(import.meta.url))}catch{return te.resolve(process.argv[1])===Ft(import.meta.url)}}Tn()&&Fn().catch(()=>{Tt({}),process.exit(0)});export{In as handleStop};
