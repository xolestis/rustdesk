import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: process.env.V6_BROWSER_PATH, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:21226/');
  await page.getByLabel('Identifiant', {exact:true}).fill('admin');
  await page.getByLabel('Mot de passe', {exact:true}).fill(process.env.V6_BROWSER_PASSWORD);
  await page.getByRole('button',{name:'Se connecter'}).click();
  await page.getByRole('heading',{name:'Supervision'}).waitFor();
  await page.getByRole('button',{name:'Appareils',exact:true}).click();
  const row = page.getByRole('row').filter({ hasText: '701116010' });
  assert.equal(await row.getByRole('link',{name:'Ouvrir RustDesk'}).getAttribute('href'), 'rustdesk://connect/701116010');
  await page.getByRole('button',{name:'Groupes',exact:true}).click();
  await page.getByText('Groupe LAB · 1',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Journaux',exact:true}).click();
  await page.getByRole('heading',{name:'Journaux et historique'}).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS | Chromium réel, accès supervision et journaux, groupes, URI de prise en main attendue');
} finally { await browser.close(); }
