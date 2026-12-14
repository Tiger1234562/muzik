// Builds the single-file app (index.html) from src/.
//   node build.mjs          → writes index.html
//   node build.mjs --check  → fails if index.html is not up to date with src/
//   node build.mjs --test out/index.html → test build: exposes app internals on window.__T
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import vm from "node:vm";
const root=dirname(fileURLToPath(import.meta.url)),src=join(root,"src");
const build=()=>readFileSync(join(src,"index.html"),"utf8").replace(/^@@include (\S+)\n/gm,(_,f)=>readFileSync(join(src,f),"utf8"));
const args=process.argv.slice(2),out=build();
// every file in src/css and src/js has to be included exactly once
{const t=readFileSync(join(src,"index.html"),"utf8"),inc=[...t.matchAll(/^@@include (\S+)$/gm)].map(m=>m[1]);
 const all=["css","js"].flatMap(d=>readdirSync(join(src,d)).map(f=>d+"/"+f));
 const bad=[...all.filter(f=>!inc.includes(f)).map(f=>"not included: "+f),...inc.filter((f,i)=>inc.indexOf(f)!=i).map(f=>"included twice: "+f)];
 if(bad.length){console.error(bad.join("\n"));process.exit(1)}}
// syntax check of the app script, so a broken build never reaches the phone
{const m=out.match(/<script>\n([\s\S]*?)<\/script>/);try{new vm.Script(m[1],{filename:"app.js"})}catch(e){console.error("app script does not parse: "+e.message+"\n"+(e.stack||"").split("\n").slice(0,3).join("\n"));process.exit(1)}}
if(args[0]=="--check"){
  if(readFileSync(join(root,"index.html"),"utf8")!==out){console.error("index.html is out of date: run node build.mjs");process.exit(1)}
  console.log("index.html is up to date");
}else if(args[0]=="--test"){
  const hook=readFileSync(join(root,"tests","hook.js"),"utf8").trim();
  const i=out.lastIndexOf("</script>"),j=out.lastIndexOf("}",i);
  writeFileSync(args[1],out.slice(0,j)+hook+"\n"+out.slice(j));console.log("test build → "+args[1]);
}else{writeFileSync(join(root,"index.html"),out);console.log("index.html built")}
