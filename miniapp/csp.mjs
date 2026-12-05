import {createHash} from 'node:crypto';

// Content Security Policy for the Mini App, as a meta tag: GitHub Pages cannot send
// headers, and frame-ancestors does not work in a meta tag. Scripts come from this
// site, from Telegram's script, and from the one inline version check, which is
// allowed by its hash (so it must be hashed exactly as the build writes it).
// Styles: the app sets inline style attributes, so 'unsafe-inline' stays for styles
// only; scripts never get it.
export function policy(inlineScriptBody){
 const hash=createHash('sha256').update(inlineScriptBody,'utf8').digest('base64');
 return ["default-src 'self'",`script-src 'self' https://telegram.org 'sha256-${hash}'`,"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com","font-src 'self' https://fonts.gstatic.com","img-src 'self' data:","connect-src 'self'","worker-src 'self'","manifest-src 'self'","object-src 'none'","base-uri 'self'","form-action 'none'"].join('; ');
}
export function metaTag(policyText){
 return `<meta http-equiv="Content-Security-Policy" content="${policyText}">`;
}
