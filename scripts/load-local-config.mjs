import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const globalFields = {};
const indiaFields = {};
let section = 'global';
let key = null;

for (const rawLine of readFileSync(new URL('../../Config', import.meta.url), 'utf8').split(/\r?\n/)) {
  const trimmed = rawLine.trim();
  if (!trimmed) continue;

  if (/^india$/i.test(trimmed)) {
    section = 'india';
    key = null;
    continue;
  }

  const target = section === 'india' ? indiaFields : globalFields;
  const match = rawLine.match(/^\s*([^:=]+)\s*[:=]\s*(.*)$/);
  if (match) {
    key = match[1].trim();
    target[key] = match[2].trim();
  } else if (key && !target[key]) {
    target[key] = trimmed;
    key = null;
  }
}

const values = {
  AMAZON_CLIENT_ID: globalFields['Client id'],
  AMAZON_CLIENT_SECRET: globalFields['Client secret'],
  AMAZON_REFRESH_TOKEN_NA: globalFields['Mexico, Canada, United States'],
  AMAZON_REFRESH_TOKEN_EU: globalFields['Belgium, United Kingdom'],
};
if (Object.values(values).some((v) => !v)) {
  throw new Error('Config is missing required Amazon credentials.');
}

const walmartId = globalFields['Walmart client id'] ?? globalFields['Walmart Client ID'];
const walmartSecret =
  globalFields['Walmart client secret'] ?? globalFields['Walmart Client Secret'] ?? globalFields['ClientSecret'];
if (walmartId || walmartSecret) {
  if (!walmartId || !walmartSecret) {
    throw new Error('Config needs both Walmart client ID and client secret.');
  }
  values.WALMART_CLIENT_ID = walmartId;
  values.WALMART_CLIENT_SECRET = walmartSecret;
}

const inClientId = indiaFields['Client identifier'] ?? indiaFields['Client id'];
const inClientSecret = indiaFields['Client secret'];
const inRefresh = indiaFields['India'];
if (inClientId || inClientSecret || inRefresh) {
  if (!inClientId || !inClientSecret || !inRefresh) {
    throw new Error('Config India section needs Client identifier, Client secret, and India refresh token.');
  }
  values.AMAZON_CLIENT_ID_IN = inClientId;
  values.AMAZON_CLIENT_SECRET_IN = inClientSecret;
  values.AMAZON_REFRESH_TOKEN_IN = inRefresh;
}

const vendorRefresh = indiaFields['Amazon Now'] ?? globalFields['Amazon Now'];
if (vendorRefresh) {
  values.AMAZON_REFRESH_TOKEN_VENDOR = vendorRefresh;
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
