/** Gera as variáveis dos avisos no celular, para o .env e o hPanel: npm run push:keys */
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY="${publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${privateKey}"`);
console.log(`CRON_SECRET="${randomBytes(32).toString("base64url")}"`);
