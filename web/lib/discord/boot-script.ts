import { BASE_PATH } from "@/lib/base-path";

/**
 * Discord opens an Activity at `/`, but the site is built for a sub-path, so the address is corrected before the
 * router reads it. Discord's launch parameters are kept for the SDK, which needs them again after a full reload.
 */
export const DISCORD_BOOT_SCRIPT = `(function(){var l=location;if(!/\\.discordsays\\.com$/.test(l.hostname))return;var b=${JSON.stringify(BASE_PATH)},k="discord-launch",q=l.search;try{if(/[?&]frame_id=/.test(q))sessionStorage.setItem(k,q);else{var s=sessionStorage.getItem(k);if(s)q=q?s+"&"+q.slice(1):s}}catch(e){}var p=b&&l.pathname.indexOf(b)!==0?b+l.pathname:l.pathname;if(p!==l.pathname||q!==l.search)history.replaceState(history.state,"",p+q+l.hash)})()`;
