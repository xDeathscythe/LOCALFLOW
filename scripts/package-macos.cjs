// Builds release/LocalFlow-<version>-macOS-<arch>/LocalFlow.app from the release shell and the staged host runtime.
// Python and models are not bundled: the app uses the virtual environment and models in the profile
// (~/Library/Application Support/LocalFlow/runtime), which scripts/install-macos.sh prepares.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
if(process.platform!=='darwin')throw Error('package-macos.cjs builds the macOS app; use package-windows.cjs on Windows.');
const root=path.resolve(__dirname,'..'),pkg=require('../package.json'),version=pkg.version;
const releaseDir=path.join(root,'release'),name=`LocalFlow-${version}-macOS-${process.arch}`;
const output=path.join(releaseDir,name),staging=path.join(releaseDir,`.${name}-staging-${process.pid}`);
const app=path.join(staging,'LocalFlow.app'),contents=path.join(app,'Contents'),resources=path.join(contents,'Resources');
const run=(command,args)=>execFileSync(command,args,{stdio:'inherit'});
fs.mkdirSync(path.join(contents,'MacOS'),{recursive:true});
fs.mkdirSync(resources,{recursive:true});

function copy(from,to=from){
  const source=path.join(root,from);if(!fs.existsSync(source))throw Error('Missing macOS payload: '+from);
  fs.cpSync(source,path.join(resources,to),{recursive:true,verbatimSymlinks:true,filter:file=>!['__pycache__','.cache','.DS_Store','.bin'].includes(path.basename(file))&&!file.endsWith('.pyc')});
  console.log('MACOS_PAYLOAD',to);
}

// The Swift helpers (keyboard and paste, screen text) are rebuilt whenever their source is newer.
for(const [source,binary] of [['macos-input.swift','localflow-input'],['macos-ocr.swift','localflow-ocr']]){
  const helper=path.join(root,'runtime/tools',binary),helperSource=path.join(root,'scripts',source);
  if(fs.existsSync(helper)&&fs.statSync(helper).mtimeMs>=fs.statSync(helperSource).mtimeMs)continue;
  fs.mkdirSync(path.dirname(helper),{recursive:true});
  run('swiftc',['-O',helperSource,'-o',helper]);
}

const shell=path.join(root,'src-tauri/target/release/localflow-desktop');
if(!fs.existsSync(shell))throw Error('Build the release shell first: npx tauri build --no-bundle');
fs.copyFileSync(shell,path.join(contents,'MacOS/LocalFlow'));
fs.chmodSync(path.join(contents,'MacOS/LocalFlow'),0o755);

for(const directory of ['desktop','host','bin','backend','tts','licenses','extensions','docs'])copy(directory);
for(const file of fs.readdirSync(path.join(root,'assets')).filter(file=>fs.statSync(path.join(root,'assets',file)).isFile()))copy('assets/'+file);
copy('assets/tts/README.md');
execFileSync(process.execPath,[path.join(root,'scripts/stage-speakers.mjs')],{stdio:'inherit',windowsHide:true});
copy('runtime/speakers/wespeaker.onnx','assets/wespeaker.onnx');
copy('runtime/print-math','assets/print-math');
copy('runtime/dependency-notices','licenses/dependencies');
for(const file of ['LICENSE','README.md','THIRD_PARTY_NOTICES.md','scripts/install-tts-macos.sh','scripts/prepare-tts-models.py','scripts/enable-whisper-single-pass-macos.sh'])copy(file);
copy('runtime/node/node');
copy('runtime/tools/localflow-input');
copy('runtime/tools/localflow-ocr');
copy('runtime/tools/cloudflared');
if(fs.existsSync(path.join(root,'runtime/tools/uv')))copy('runtime/tools/uv');
copy('runtime/native-host/node_modules','node_modules');
copy('runtime/native-host/manifest.json','host-manifest.json');
// Browser tools use Playwright's headless shell; the full Chromium download is not needed.
const browserSpecs=require('../node_modules/playwright-core/browsers.json').browsers;
for(const browser of ['chromium-headless-shell','ffmpeg']){
  const spec=browserSpecs.find(entry=>entry.name===browser);if(!spec)throw Error('Missing Playwright component: '+browser);
  copy(`runtime/browsers/${browser.replaceAll('-','_')}-${spec.revision}`);
}
fs.writeFileSync(path.join(resources,'package.json'),JSON.stringify({name:'localflow',version,type:'module',license:'MIT'}));

const accountConfig=path.join(root,'account-service.json');
const accountOrigin=process.env.LOCALFLOW_ACCOUNT_SERVICE_URL||(fs.existsSync(accountConfig)?JSON.parse(fs.readFileSync(accountConfig,'utf8')).serviceUrl:'');
if(accountOrigin){
  const url=new URL(accountOrigin);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Package a valid HTTPS LocalFlow account service origin.');
  fs.writeFileSync(path.join(resources,'account-service.json'),JSON.stringify({serviceUrl:url.origin},null,2));
}

// Icon from the 512 px logo; iconutil wants the standard iconset sizes.
const iconset=fs.mkdtempSync(path.join(os.tmpdir(),'localflow-icon-'))+'/LocalFlow.iconset';
fs.mkdirSync(iconset);
for(const size of [16,32,128,256,512])for(const scale of [1,2]){
  const pixels=size*scale,file=path.join(iconset,`icon_${size}x${size}${scale===2?'@2x':''}.png`);
  execFileSync('sips',['-z',String(pixels),String(pixels),path.join(root,'assets/localflow-logo-512.png'),'--out',file],{stdio:'ignore'});
}
run('iconutil',['-c','icns',iconset,'-o',path.join(resources,'LocalFlow.icns')]);
fs.rmSync(path.dirname(iconset),{recursive:true});

// Usage strings come from src-tauri/Info.plist, which development builds embed as well.
const usage=JSON.parse(execFileSync('plutil',['-convert','json','-o','-',path.join(root,'src-tauri/Info.plist')],{encoding:'utf8'}));
const info={
  CFBundleDevelopmentRegion:'en',CFBundleDisplayName:'LocalFlow',CFBundleExecutable:'LocalFlow',CFBundleIconFile:'LocalFlow',
  CFBundleIdentifier:require('../src-tauri/tauri.conf.json').identifier,CFBundleInfoDictionaryVersion:'6.0',CFBundleName:'LocalFlow',
  CFBundlePackageType:'APPL',CFBundleShortVersionString:version,CFBundleVersion:version,LSApplicationCategoryType:'public.app-category.productivity',
  LSMinimumSystemVersion:'11.0',NSHighResolutionCapable:true,NSSupportsAutomaticGraphicsSwitching:true,...usage,
};
const escape=value=>String(value).replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'})[c]);
const plist=value=>typeof value==='boolean'?`<${value}/>`:Array.isArray(value)?`<array>${value.map(plist).join('')}</array>`:typeof value==='object'?`<dict>${Object.entries(value).map(([key,item])=>`<key>${escape(key)}</key>${plist(item)}`).join('')}</dict>`:`<string>${escape(value)}</string>`;
fs.writeFileSync(path.join(contents,'Info.plist'),`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${Object.entries(info).map(([key,value])=>`  <key>${escape(key)}</key>\n  ${plist(value)}`).join('\n')}
</dict>
</plist>
`);
run('plutil',['-lint',path.join(contents,'Info.plist')]);

fs.writeFileSync(path.join(resources,'release-manifest.json'),JSON.stringify({version,platform:`macOS ${process.arch}`,shell:'Tauri 2 / system WKWebView',node:process.version,
  executableSha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(contents,'MacOS/LocalFlow'))).digest('hex')},null,2));

// A stable signing identity keeps macOS privacy permissions across updates; ad-hoc signing is the fallback.
const identity=process.env.LOCALFLOW_CODESIGN_IDENTITY||'-';
run('codesign',['--force','--deep','--sign',identity,app]);
run('codesign',['--verify','--deep','--strict',app]);

// Replace the previous build of this version only after the new one is complete.
const previous=path.join(releaseDir,`.${name}-previous-${process.pid}`);
if(fs.existsSync(output))fs.renameSync(output,previous);
fs.renameSync(staging,output);
if(path.dirname(previous)!==releaseDir)throw Error('Invalid release cleanup path.');
if(fs.existsSync(previous))fs.rmSync(previous,{recursive:true});
console.log('NATIVE_MACOS_RELEASE',path.join(output,'LocalFlow.app'));
