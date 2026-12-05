import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const fields = {};
let key;
for (const line of readFileSync(new URL('../../Config', import.meta.url), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([^:=]+)\s*[:=]\s*(.*)$/);
  if (match) {
    key = match[1].trim();
    fields[key] = match[2].trim();
  } else if (key && !fields[key] && line.trim()) {
    fields[key] = line.trim();
    key = null;
  }
}

const values = {
  AMAZON_CLIENT_ID: fields['Client id'],
  AMAZON_CLIENT_SECRET: fields['Client secret'],
  AMAZON_REFRESH_TOKEN_NA: fields['Mexico, Canada, United States'],
  AMAZON_REFRESH_TOKEN_EU: fields['Belgium, United Kingdom'],
};
if (Object.values(values).some((v) => !v)) {
  throw new Error('Config is missing required Amazon credentials.');
}

const walmartId = fields['Walmart client id'] ?? fields['Walmart Client ID'];
const walmartSecret =
  fields['Walmart client secret'] ?? fields['Walmart Client Secret'] ?? fields['ClientSecret'];
if (walmartId || walmartSecret) {
  if (!walmartId || !walmartSecret) {
    throw new Error('Config needs both Walmart client ID and client secret.');
  }
  values.WALMART_CLIENT_ID = walmartId;
  values.WALMART_CLIENT_SECRET = walmartSecret;
}

const envLocalUrl = new URL('../.env.local', import.meta.url);
const existingLines = existsSync(envLocalUrl)
  ? readFileSync(envLocalUrl, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() && !Object.keys(values).some((k) => line.startsWith(`${k}=`)))
  : [];

const credentialLines = Object.entries(values).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
writeFileSync(envLocalUrl, [...existingLines, ...credentialLines].join('\n') + '\n');
console.log('Local server credentials loaded into .env.local. Values were not displayed.');
