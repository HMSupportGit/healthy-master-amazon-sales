import type {Plugin} from 'vite';

// Keep the original error visible even when an extension/network failure
// breaks the overlay's optional source-map request. Do not map mapper errors
// again: instrumented fetch wrappers can emit a second rejected promise.
export function devDiagnostics():Plugin {
 return {
  name:'dashboard-dev-diagnostics',
  apply:'serve',
  enforce:'pre',
  transform(code,id){
   if(!id.replaceAll('\\','/').split('?')[0].endsWith('/vinext/dist/client/dev-error-overlay.js'))return;
   const marker='async function resolveBrowserStackTrace(stack) {';
   if(!code.includes(marker))throw new Error('Vinext error-overlay implementation changed; review the dev diagnostics guard.');
   return {code:code.replace(marker,`${marker}\n\tif (typeof stack === "string" && stack.includes("resolveBrowserStackTrace")) return { stack };`),map:null};
  }
 };
}
