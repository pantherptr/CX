import { chromium } from '/Users/feqy/Downloads/velora/node_modules/playwright/index.mjs';
const b = await chromium.launch(); const p = await b.newPage({ viewport:{width:1080,height:1080} });
await p.goto('file:///Users/feqy/Downloads/velora/social/consegna-verificata.html'); await p.waitForTimeout(400);
await p.screenshot({ path:'/Users/feqy/Downloads/velora/social/consegna-verificata-1x1.png' }); await b.close();
