import { copyFile, mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { convertPicture, needsConversion } from './picture-convert.mjs';

export const mimeTypes = {'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.avif':'image/avif','.svg':'image/svg+xml','.ico':'image/x-icon','.bmp':'image/bmp','.heic':'image/heic','.heif':'image/heif','.tif':'image/tiff','.tiff':'image/tiff','.pdf':'application/pdf','.mp4':'video/mp4','.m4v':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.mp3':'audio/mpeg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac','.ogg':'audio/ogg','.wav':'audio/wav','.html':'text/html','.md':'text/markdown','.zip':'application/zip','.txt':'text/plain','.csv':'text/csv'};
export async function storeUploads(root, files) {
  if (!Array.isArray(files) || !files.length || files.length > 30) throw new Error('Choose 1–30 files.');
  let total=0;
  const checked=files.map(file=>{
    if(typeof file?.name!=='string'||!file.name.trim()||!(file.data instanceof Uint8Array))throw new Error('Invalid file.');
    if(!file.data.length||file.data.length>50_000_000||(total+=file.data.length)>150_000_000)throw new Error('Files must be at most 50 MB each and 150 MB together.');
    const name=basename(file.name.replace(/\\/g,'/')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(-180);
    if(!name||name==='.'||name==='..')throw new Error('Invalid filename.');
    return {name,data:file.data};
  });
  return Promise.all(checked.map(async(file)=>{
    // HEIC and TIFF are stored as JPEG and PNG, which every web view shows.
    const converted=needsConversion(file.name)?await convertPicture(file.name,file.data).catch(()=>null):null,{name,data}=converted||file;
    const id=createHash('sha256').update(data).digest('hex').slice(0,32), directory=join(root,'imports',id);
    await mkdir(directory,{recursive:true});await writeFile(join(directory,name),data,{flag:'w'});
    return {name,url:`localflow-asset://${id}/${encodeURIComponent(name)}`,mime:mimeTypes[extname(name).toLowerCase()]||'application/octet-stream',size:data.length};
  }));
}
const LARGE=2_000_000_000;
/** Files chosen in the dialog: large ones (videos) are copied by path and never loaded into memory. */
export async function importUploadPaths(root, paths) {
  if(paths.length>30)throw new Error('Choose at most 30 files.');
  const sizes=await Promise.all(paths.map(async file=>{const info=await stat(file);if(!info.isFile()||!info.size||info.size>LARGE)throw new Error('Files must be at most 2 GB each.');return info.size;}));
  const result=[];
  for(const [index,file] of paths.entries()){
    if(sizes[index]<=20_000_000){result.push(...await storeUploads(root,[{name:basename(file),data:new Uint8Array(await readFile(file))}]));continue;}
    const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);
    const id=hash.digest('hex').slice(0,32),name=basename(file).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(-180),directory=join(root,'imports',id);
    await mkdir(directory,{recursive:true});await copyFile(file,join(directory,name));
    result.push({name,url:`localflow-asset://${id}/${encodeURIComponent(name)}`,mime:mimeTypes[extname(name).toLowerCase()]||'application/octet-stream',size:sizes[index]});
  }
  return result;
}
