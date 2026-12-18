import { test, expect } from '@playwright/test';
test('six additional services have reachable private brief destinations and fit mobile', async ({page}) => {
  const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  for(const title of ['Exact duplicate removal','Column selection and renaming','Rule-based row filter','Keyed dataset join','Derived numeric column','Period totals']) {
    const card=page.getByRole('heading',{name:title,exact:true}).locator('..');
    await expect(card).toBeVisible();
    await expect(card.getByRole('link')).toHaveAttribute('href',/\/missions\/new\?service=csv_/);
  }
  for(const width of [1440,768,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
  expect(errors).toEqual([]);
});
