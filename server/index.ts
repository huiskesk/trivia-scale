// Starts the game server. `npm start` builds the web pages and then runs this file.

import { startServer } from './app';

const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT) || 3000;

startServer({ port, dev })
  .then(({ port: actualPort, lanOrigin }) => {
    const replitDomain = process.env.REPLIT_DEV_DOMAIN;
    console.log('');
    console.log(`Trivia Scale is running${dev ? ' in dev mode' : ''}.`);
    if (replitDomain) {
      console.log(`  TV screen: https://${replitDomain}/host`);
    } else {
      console.log(`  TV screen: http://localhost:${actualPort}/host`);
      if (lanOrigin) console.log(`  Phones on the same Wi-Fi: scan the QR code on the TV, or open ${lanOrigin}/play`);
    }
    console.log('');
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
