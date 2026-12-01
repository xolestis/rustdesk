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
  await page.locator('summary').filter({ hasText: /^Groupe LAB · 1$/ }).waitFor();
  await page.getByText('Poste LAB',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Carnets',exact:true}).click();
  await page.locator('summary').filter({ hasText: /^LAB book · 0$/ }).waitFor();
  await page.getByRole('button',{name:'Comptes',exact:true}).click();
  await page.locator('summary').filter({ hasText: /^tech-lab · Technicien · désactivé$/ }).waitFor();
  await page.getByRole('button',{name:'Journaux',exact:true}).click();
  await page.getByRole('heading',{name:'Journaux et historique'}).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS | Chromium réel, supervision, groupes, carnets et comptes, journaux et URI de prise en main');
} finally { await browser.close(); }
