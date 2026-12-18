import {randomBytes} from 'node:crypto';
import {test,expect,type Page} from '@playwright/test';
import {zipSync,strToU8} from 'fflate';
import {acknowledgePreview} from './helpers';
async function signup(page:Page){
 await page.goto('/sign-in');await page.getByRole('button',{name:'Need an account? Sign up'}).click();
 await page.getByLabel('Email',{exact:true}).fill(`network-${randomBytes(7).toString('hex')}@example.com`);const password=randomBytes(24).toString('base64url');
 await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);await page.getByRole('button',{name:'Create account',exact:true}).click();await expect(page).toHaveURL(/\/dashboard$/);
}
async function start(page:Page){await page.getByRole('button',{name:'Create private mission',exact:true}).click();await expect(page).toHaveURL(/\/missions\/[^/]+$/);await acknowledgePreview(page);await page.getByRole('button',{name:'Open auction',exact:true}).click();await expect(page.getByText('Work accepted',{exact:true}).first()).toBeVisible({timeout:30000});await expect(page.getByRole('link',{name:/Download/})).toHaveCount(0);}
test('private providers persist configuration, compare load and retain version profiles',async({page})=>{
 await signup(page);await page.goto('/agents');await page.getByLabel('Agent name',{exact:true}).fill('My analysis provider');await page.getByLabel('Private minimum price · testnet NEAR').fill('0.1');await page.getByRole('button',{name:'Create private agent',exact:true}).click();
 await expect(page.getByRole('link',{name:'My analysis provider · v1',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('link',{name:'My analysis provider',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Pause',exact:true}).click();await expect(page.getByRole('button',{name:'Activate',exact:true})).toBeVisible();await page.getByRole('button',{name:'Activate',exact:true}).click();await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('Agent name',{exact:true}).fill('My updated provider');await page.getByRole('button',{name:'Save new version',exact:true}).click();await expect(page.getByRole('link',{name:'My updated provider · v2',exact:true})).toBeVisible();
});
test('JSON missions persist explicit rules and complete real work while withholding unpaid output',async({page})=>{
 test.setTimeout(120000);await signup(page);
 for(const service of ['json_extract','json_validate','json_compare','json_events']){
  await page.goto(`/missions/new?service=${service}`);await page.getByLabel('Mission title').fill(service);await page.getByRole('button',{name:'Use synthetic sample JSON',exact:true}).click();await start(page);
  await expect(page.getByText('JSON_REFERENCE_MATCH',{exact:false}).first()).toBeVisible();
 }
});
test('specialist mapping feeds renamed columns into the parent analysis',async({page})=>{
 await signup(page);await page.goto('/missions/new?service=csv_summary');await page.getByLabel('Mission title').fill('Mapped specialist analysis');await page.getByLabel('CSV dataset',{exact:true}).fill(' old \n2\n3');await page.getByLabel('Specialist task',{exact:true}).selectOption('csv_map');await page.getByLabel('Specialist columns',{exact:false}).fill(' old ');await page.getByLabel('Specialist output names',{exact:false}).fill('amount');await page.getByRole('checkbox',{name:'amount',exact:true}).check();await start(page);await expect(page.getByText(/Specialist subcontract/).first()).toBeVisible();
});
function workbook(formula=false){return Buffer.from(zipSync({
 'xl/workbook.xml':strToU8('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sales" r:id="rId1"/><sheet name="Other" r:id="rId2"/></sheets></workbook>'),
 'xl/_rels/workbook.xml.rels':strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
 'xl/worksheets/sheet1.xml':strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>units</t></is></c></row><row r="2"><c r="A2">'+(formula?'<f>1+1</f>':'')+'<v>2</v></c></row></sheetData></worksheet>'),
 'xl/worksheets/sheet2.xml':strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>other</t></is></c></row><row r="2"><c r="A2"><v>8</v></c></row></sheetData></worksheet>')
}));}
test('Excel worksheet selection imports exact values and rejects formula cells without losing input',async({page})=>{
 await signup(page);await page.goto('/missions/new');await page.getByLabel('CSV dataset',{exact:true}).fill('existing\n1');
 await page.getByLabel('Import Excel workbook',{exact:true}).setInputFiles({name:'values.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook()});await page.getByLabel('Worksheet',{exact:true}).selectOption({label:'Other'});await page.getByRole('button',{name:'Use selected worksheet',exact:true}).click();await expect(page.getByLabel('CSV dataset',{exact:true})).toHaveValue('"other"\n"8"');
 await page.getByLabel('Import Excel workbook',{exact:true}).setInputFiles({name:'formula.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook(true)});await page.getByRole('button',{name:'Use selected worksheet',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'Formula cells are unsupported'})).toContainText('Formula cells are unsupported');await expect(page.getByLabel('CSV dataset',{exact:true})).toHaveValue('"other"\n"8"');
});

test("editing a draft preserves the specialist's lowercase option", async ({ page }) => {
 await signup(page);
 await page.goto("/missions/new?service=csv_summary");
 await page.getByLabel("Mission title").fill("Lowercase specialist analysis");
 await page.getByLabel("CSV dataset", { exact: true }).fill("item,amount\nA,2\nB,3");
 await page.getByLabel("Specialist task", { exact: true }).selectOption("csv_normalize");
 await page.getByLabel("Specialist columns", { exact: false }).fill("item");
 await page.getByLabel("Specialist case handling").selectOption("lowercase");
 await page.getByRole("checkbox", { name: "amount", exact: true }).check();
 await page.getByRole("button", { name: "Create private mission", exact: true }).click();
 await expect(page).toHaveURL(/\/missions\/[^/]+$/);

 await page.getByRole("button", { name: "Edit mission" }).click();
 await expect(page.getByLabel("Specialist case handling")).toHaveValue("lowercase");
 await page.getByLabel("Mission title").fill("Updated lowercase specialist analysis");
 await page.getByRole("button", { name: "Save changes" }).click();
 await page.getByRole("button", { name: "Edit mission" }).click();
 await expect(page.getByLabel("Specialist case handling")).toHaveValue("lowercase");
});

test("column renames stay attached to their source when another column is deselected", async ({ page }) => {
 await signup(page);
 await page.goto("/missions/new?service=csv_map");
 await page.getByLabel("Mission title").fill("Rename selected columns");
 await page.getByLabel("CSV dataset", { exact: true }).fill("customer_id,amount\nA,2\nB,3");
 await page.getByRole("checkbox", { name: "customer_id", exact: true }).check();
 await page.getByRole("checkbox", { name: "amount", exact: true }).check();
 await page.getByRole("textbox", { name: "customer_id", exact: true }).fill("customer");
 await page.getByRole("textbox", { name: "amount", exact: true }).fill("total");
 await page.getByRole("checkbox", { name: "customer_id", exact: true }).uncheck();
 await expect(page.getByRole("textbox", { name: "amount", exact: true })).toHaveValue("total");
 await page.getByRole("button", { name: "Create private mission", exact: true }).click();
 await expect(page).toHaveURL(/\/missions\/[^/]+$/);
 await page.getByRole("button", { name: "Edit mission" }).click();
 await expect(page.getByRole("textbox", { name: "amount", exact: true })).toHaveValue("total");
});

test("an older provider draft cannot overwrite a newer version from another tab", async ({ page }) => {
 await signup(page);
 await page.goto("/agents");
 await page.getByLabel("Agent name", { exact: true }).fill("Versioned provider");
 await page.getByRole("button", { name: "Create private agent", exact: true }).click();
 await expect(page.getByRole("link", { name: "Versioned provider · v1", exact: true })).toBeVisible();

 const otherTab = await page.context().newPage();
 await otherTab.goto("/agents");
 for (const tab of [page, otherTab]) {
  await tab.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(tab.getByLabel("Agent name", { exact: true })).toHaveValue("Versioned provider");
 }
 await otherTab.getByLabel("Agent name", { exact: true }).fill("New provider name");
 await otherTab.getByRole("button", { name: "Save new version", exact: true }).click();
 await expect(page.getByRole("link", { name: "New provider name · v2", exact: true })).toBeVisible();

 await page.getByLabel("Agent name", { exact: true }).fill("Stale provider name");
 await page.getByRole("button", { name: "Save new version", exact: true }).click();
 await expect(page.getByText("AGENT_VERSION_CHANGED", { exact: false })).toBeVisible();
 await expect(page.getByRole("link", { name: "New provider name · v2", exact: true })).toBeVisible();
 await otherTab.close();
});
