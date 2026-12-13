import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const envPath = path.resolve(process.cwd(), '.env');
const examplePath = path.resolve(process.cwd(), '.env.example');

if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
  fs.copyFileSync(examplePath, envPath);
}

if (process.argv.includes('--check')) {
  console.log('setup-env ready:', envPath);
  process.exit(0);
}

const rl = readline.createInterface({ input, output });
console.log('====================================================================');
console.log('  ClariScope AI - Configure Google, Microsoft, GitHub & Gmail Email');
console.log('====================================================================');
console.log('Leave blank to keep existing value. Saved ONLY to local .env (git-ignored).\n');

const prompts = [
  ['GOOGLE_CLIENT_ID', 'Google OAuth Client ID (ends with .apps.googleusercontent.com)'],
  ['GOOGLE_CLIENT_SECRET', 'Google OAuth Client Secret (starts with GOCSPX-...)'],
  ['GMAIL_APP_PASSWORD', 'Gmail App Password for patilwork4@gmail.com (16 chars)'],
  ['MICROSOFT_CLIENT_ID', 'Microsoft Entra Client ID (UUID)'],
  ['MICROSOFT_CLIENT_SECRET', 'Microsoft Entra Client Secret'],
  ['GITHUB_CLIENT_ID', 'GitHub OAuth Client ID'],
  ['GITHUB_CLIENT_SECRET', 'GitHub OAuth Client Secret'],
  ['GEMINI_API_KEY', 'Gemini API Key'],
  ['GROQ_API_KEY', 'Groq API Key'],
];

const updates = new Map();
for (const [key, label] of prompts) {
  const ans = (await rl.question(`${label}: `)).trim();
  if (ans) updates.set(key, key === 'GMAIL_APP_PASSWORD' ? ans.replace(/\s+/g, '') : ans);
}
rl.close();

let lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
for (const [key, val] of updates.entries()) {
  let replaced = false;
  lines = lines.map((line) => {
    if (line.startsWith(`${key}=`)) {
      replaced = true;
      return `${key}=${val}`;
    }
    return line;
  });
  if (!replaced) lines.push(`${key}=${val}`);
}

fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
console.log('\n[DONE] Saved to .env! Restart start-clariscope.bat to apply.');
