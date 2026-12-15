import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {parseArgs} from 'node:util'
const {chromium} = createRequire(import.meta.url)('playwright')
const {values:o}=parseArgs({options:{
  host:{type:'string',default:'both'},sha:{type:'string'},widths:{type:'string',default:'320,390,1366'},
  only:{type:'string',default:'home,plans,deep,video'},tag:{type:'string',default:'run'},shots:{type:'boolean',default:false}
}})
assert(/^(staging|prod|both)$/.test(o.host) && /^[a-z0-9-]+$/.test(o.tag) && (!o.sha || /^[0-9a-f]{40}$/.test(o.sha)))
const hosts={staging:'https://staging.slop.tech',prod:'https://slop.tech'}
const heights={320:700,390:844,768:1024,1366:860}
const widths=o.widths.split(',').map(Number), tests=o.only.split(',')
assert(widths.every(w=>Object.hasOwn(heights,w)) && tests.every(t=>['home','plans','deep','video'].includes(t)))
const prefix='./receipts/slop-recheck112.'+o.tag
const report={started:new Date(),hosts:{},checks:[],passed:false}
const save=()=>writeFile(prefix+'.json',JSON.stringify(report,null,2)+'\n')
const links={feed:'https://feed.dev/', cash:'https://slop.cash/',operator:'https://app.slop.cash/'}
const reference={"feed":"7fcb18b688339a5e0e2eeebb70990a3d19cda33a","cash":"82d95fe18063eeafbf064b59a46af3834d916fdd","operator":"16c339553a2d28d6144f56dde97de640fefb1b55"}
const browser=await chromium.launch({channel:'chrome',headless:true,env:Object.fromEntries(['PATH','HOME','TMPDIR','LANG'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))})
async function health(origin) {
  const ctx=await browser.newContext()
  try {
    const response=await ctx.request.get(origin+'/api/v1/health',{maxRedirects:0,timeout:12000})
    assert.equal(response.status(),200)
    const sha=response.headers()['x-commit-sha']
    assert.match(sha,/^[0-9a-f]{40}$/)
    if (o.sha) assert.equal(sha,o.sha)
    return sha
  }finally{await ctx.close()}
}
async function run(host,width,test) {
  const origin=hosts[host], problems=[], blocked=[], started=Date.now()
  const item={host,width,test,problems,blocked,passed:false}
  report.checks.push(item)
  const context=await browser.newContext({viewport:{width,height:test==='deep'?830:860},locale:'en-US',serviceWorkers:'block',reducedMotion:'no-preference'})
  context.setDefaultTimeout(15000)
  context.setDefaultNavigationTimeout(25000)
  const at=step=>{item.step=step;console.log(host,width,test,step)}
  const pending=Promise.withResolvers()
  let closed=false
  const packs=new Set()
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin==='https://static.cloudflareinsights.com'&&url.pathname.startsWith('/beacon.min.js/')&&request.method()==='GET')return route.continue()
    if((url.origin===origin||url.origin==='https://cloudflareinsights.com')&&url.pathname.startsWith('/cdn-cgi/rum')){
      item.analyticsOmitted=(item.analyticsOmitted??0)+1
      return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}})
    }
    const safe=['GET','HEAD'].includes(request.method()) && (
      (url.origin===origin && (!url.pathname.startsWith('/auth/') || url.pathname==='/auth/get-session') && !/^\/(hooks|api\/v1\/tools)\b/.test(url.pathname)) ||
      (url.origin==='https://api.surplusintelligence.ai' && url.pathname.startsWith('/api/markets/')))
    if(!safe){blocked.push([request.method(),url.hostname,url.pathname]);return route.abort('blockedbyclient')}
    if(test==='home' && url.pathname==='/auth/get-session'){await pending.promise}
    if(!closed)await route.continue()
  })
  context.on('page',p=>p.on('pageerror',e=>{if(!closed)problems.push('exception '+e.message.slice(0,180))}))
  context.on('response',r=>{
    const u=new URL(r.url())
    if(closed||u.origin!==origin)return
    if(r.status()>=400)problems.push('HTTP '+r.status()+' '+u.pathname)
    if(u.pathname.endsWith('.pack')&&r.ok())packs.add(u.pathname)
  })
  const page=await context.newPage()
  const go=async path=>{
    const r=await page.goto(origin+path,{waitUntil:'domcontentloaded'})
    assert.equal(r?.status(),200)
    assert.equal(new URL(page.url()).origin,origin)
  }
  const fit=async()=>{const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);assert(overflow<=1,'horizontal overflow '+overflow)}
  const shot=async name=>{if(o.shots)await page.screenshot({path:prefix+'.'+host+'-'+width+'-'+test+'-'+name+'.png'})}
  const role=(kind,name)=>page.getByRole(kind,{name,exact:true})
  const prompt=page.locator('#app-brief'),brief='Build a kayak rental with weekly passes'
  const add=async()=>{await prompt.fill(brief);await page.locator('input[aria-label="Add files"]').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('Two boats')});await role('button','Remove notes.txt').waitFor()}
  const checkDraft=async()=>{await prompt.waitFor();assert.equal(await prompt.inputValue(),brief);await role('button','Remove notes.txt').waitFor()}
  try {
    at('start')
    if(test==='home'){
      const start=page.waitForRequest(r=>new URL(r.url()).pathname==='/auth/get-session')
      const done=page.waitForResponse(r=>new URL(r.url()).pathname==='/auth/get-session')
      await Promise.all([start,go('/')])
      at('edit while session pending')
      await add()
      pending.resolve()
      assert.equal((await done).status(),200)
      await role('link','Sign in').first().waitFor()
      await checkDraft()
      await fit();await shot('home')
      const animations=async normal=>page.waitForFunction(n=>{
        const count=document.getAnimations().filter(a=>/^(assemble|trace|guides)$/.test(a.animationName)).length
        return n ? count>0 : count===0
      },normal)
      await animations(true)
      await page.emulateMedia({reducedMotion:'reduce'})
      await animations(false)
      await checkDraft()
      item.pendingDraft=true
    }
    if(test==='plans'){
      await go('/pricing')
      const prices=async (pro,business)=>{
        await page.locator('output[aria-label="Pro price"]').waitFor()
        assert.deepEqual(await Promise.all(['Pro','Business'].map(p=>page.locator('output[aria-label="'+p+' price"]').innerText())),[pro,business])
        await fit();at(pro+' / '+business)
      }
      await prices('$25','$50')
      await page.getByRole('button',{name:/^Annual/}).click()
      await prices('$250','$500')
      await page.locator('[aria-label="Workspace plans"] select').selectOption('200')
      await prices('$500','$1,000');await shot('annual')
      const target='/start?plan=Business&points=200&cadence=year'
      const business=page.locator('[aria-label="Business plan"]').getByRole('link',{name:'Get started'})
      assert.equal(await business.getAttribute('href'),target)
      await business.click();await page.waitForURL(origin+target)
      at('sign-in choices and return')
      const doors=async()=>{
        await Promise.all(['Google','GitHub','Email me a link'].map(label=>role('button',label).waitFor()))
        assert.equal(await role('button','Apple').count(),0);await fit()
      }
      await doors()
      await role('link','Sign in').first().click()
      await page.waitForURL(origin+target+'&mode=in')
      await role('button','Sign in with passkey').waitFor()
      await page.reload({waitUntil:'domcontentloaded'})
      await role('button','Sign in with passkey').waitFor()
      await doors()
      await role('link','Sign up').first().click()
      await page.waitForURL(origin+target);await doors()
      await go(target+'&plan=Pro')
      const signin=role('link','Sign in').first()
      await signin.waitFor()
      const restored=new URL(await signin.getAttribute('href'),origin)
      assert(!restored.searchParams.has('plan'),'ambiguous plans carried into sign in')
      item.offer=target
    }
    if(test==='video'){
      await go('/')
      const video=page.locator('#how video')
      const wait=async(stage,state)=>page.waitForFunction(({stage,state})=>{
        const v=document.querySelector('#how video')
        if(!v||!v.src.endsWith('/'+stage+'.mp4'))return false
        if(v.error)throw new Error('Video decode failed '+stage+' '+v.error.message)
        return state==='playing'? !v.paused && v.currentTime>0:v[state]
      },{stage,state})
      const motion=async reduced=>page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'})
      await video.scrollIntoViewIfNeeded()
      await wait('chat','playing')
      await motion(true);await wait('chat','paused')
      await motion(false);await wait('chat','playing')
      await motion(true);await wait('chat','paused')
      await page.reload({waitUntil:'domcontentloaded'})
      await video.scrollIntoViewIfNeeded();await wait('chat','paused')
      for(const name of ['Chat','Plan','Design','Build','Publish']){
        at(name)
        await page.locator('#how').getByRole('button',{name:new RegExp(name)}).click()
        await video.scrollIntoViewIfNeeded()
        await wait(name.toLowerCase(),'playing')
        if(name==='Design')await shot('how')
      }
      await video.evaluate(v=>{v.playbackRate=8})
      await wait('publish','ended');await motion(false);await wait('chat','playing');await fit()
      item.motionSwitch=true
    }
    if(test==='deep'){
      await go('/')
      await add()
      const showcase=page.locator('#made'),gallery=page.locator('#made:focus')
      item.records={}
      await fit()
      for (const [id, name, query, screen, role, control] of [
        ["feed", "The Feed", "prediction market", "Markets", "button", /^Predictions/],
        ["cash", "slop.cash", "points", "How it works", "link", "Use the contributor skill"],
        ["operator", "Sloperator", "repository", "Maintainer", "button", "Follow a repository"],
      ]) {
        at("open " + name);
        await showcase.getByRole("link", { name: "Explore " + name }).click();
        const app = page.getByTitle(name + " guest app", { exact: true });
        await app.waitFor({ timeout: 15000 });
        const tabs = page.getByRole("navigation", { name: "Workspace" });
        const open = async (stage) => {
          at(name + " · " + stage);
          await tabs.getByRole("link", { name: stage, exact: true }).click();
          await tabs.locator('[aria-current="page"]').filter({ hasText: stage }).waitFor({ timeout: 15000 });
        };
        const link = (label) => page.getByRole("link", { name: label, exact: true });

        await open("Chat");
        await page.getByRole("textbox", { name: "Search project stories" }).fill(query);
        await page.getByRole("button", { name: "Search stories" }).click();
        const story = page.getByRole("link", { name: /^Read story ·/ });
        const [, , path, line] = (await story.getAttribute("href", { timeout: 15000 })).split("/");
        const title = await page.getByRole("heading", { level: 3 }).first().innerText();
        await story.click();

        at(name + " · read the matching story");
        await page.getByRole("article").getByRole("heading", { name: title }).waitFor({ timeout: 15000 });
        await open("Plan");
        const source = await link("Source").getAttribute("href");
        if (id === "cash") {
          at("follow a story across slop.cash plans");
          await page.goto(new URL("#plan/file/spec%2Ffrontend%2FrecordPages.md/1", page.url()).href);
          await page.getByRole("button", { name: "members who chose to be named" }).first().click();
          await page.waitForURL(/publicRecords\.md\/139$/, { timeout: 15000 });
          await page.getByRole("article").getByRole("heading", { name: "Name a paid member on the earnings board only with their consent" }).waitFor({ timeout: 15000 });
        } else if (id === "operator") {
          at("read the referenced section in Sloperator research");
          await page.goto(new URL("#plan/prd/378", page.url()).href);
          await page.getByRole("button", { name: "open problem", exact: true }).click();
          await page.getByRole("article").getByRole("heading", { name: "13. Open problems", exact: true }).waitFor({ timeout: 15000 });
          if (!(await link("Source").getAttribute("href")).endsWith("/research.md#L643")) throw new Error("Research link lost its section");
          await link("Full document").click();
          await page.getByRole("button", { name: "Open problems", exact: true }).click();
          await page.waitForURL(/research\.md\/643$/, { timeout: 15000 });
        }

        await open("Design");
        const picker = page.getByRole("combobox", { name: "Start screen" });
        if (id === "cash") {
          at("navigate within the contributor prototype");
          await picker.selectOption({ label: "Projects" });
          const cash = app.contentFrame();
          await cash.getByRole("link", { name: "How It Works", exact: true }).first().click();
          await cash.getByRole("link", { name: control }).first().waitFor({ timeout: 15000 });
          const scenarios=cash.getByRole("button", { name: /^Scenarios/ });
          await scenarios.waitFor();
          await scenarios.press("Enter");
          await cash.getByRole("complementary", { name: "Prototype scenario controls" }).getByRole("combobox").first().selectOption("#home");
          await cash.getByRole("link", { name: control }).first().waitFor({ state: "hidden", timeout: 15000 });
          await cash.getByRole("link", { name: "How It Works", exact: true }).first().waitFor({ timeout: 15000 });
        } else {
          at(name + " · navigate between screens in a standalone preview");
          await picker.selectOption({ label: id === "feed" ? "Social feed" : "Browser demo" });
          const popupErrors = [];
          page.once("popup", (preview) => {
            preview.on("pageerror", (e) => popupErrors.push(String(e)));
            preview.on("console", (m) => { if (m.type() === "error") popupErrors.push(m.text()); });
          });
          const [popup] = await Promise.all([
            page.waitForEvent("popup"),
            link("Open preview in a new tab").click(),
          ]);
          try {
            const frame = popup.getByTitle(name, { exact: true }).contentFrame();
            if (id === "feed") await frame.getByRole("button", { name: /^Prototype:/ }).click();
            await frame.getByRole("link", { name: id === "feed" ? "markets.html" : "Back to overview" }).click();
            await popup.getByRole("heading", { name: name + " · " + (id === "feed" ? "Markets" : "Website") }).waitFor({ timeout: 15000 });
            if (id === "feed") await frame.getByRole("button", { name: /^Predictions/ }).first().waitFor({ timeout: 15000 });
            else await frame.getByRole("link", { name: /Download/ }).first().waitFor({ timeout: 15000 });
          } finally {
            await popup.close();
          }
          if (popupErrors.length) throw new Error(popupErrors[0]);
        }
        await picker.selectOption({ label: screen });
        const action = app.contentFrame().getByRole(role, { name: control }).first();
        await action.waitFor({ timeout: 15000 });
        const faq = app.contentFrame().getByRole("link", { name: "project", exact: true });
        const projectsInView = async () => {
          await app.contentFrame().getByRole("heading", { name: "Projects", exact: true }).waitFor({ timeout: 15000 });
          const home = await (await app.elementHandle()).contentFrame();
          await home.waitForFunction(() => {
            const section = document.getElementById("projects")?.getBoundingClientRect();
            return window.guestLocation.hash === "#projects" && scrollY > 0 && section?.top < innerHeight && section.bottom > 0;
          }, undefined, { timeout: 15000 });
        };
        if (id === "cash") {
          at("follow the contributor FAQ to the Projects section");
          const before = page.url();
          await faq.click();
          await page.waitForURL(/#design\/app\/\d+\/projects$/, { timeout: 15000 });
          await projectsInView();
          at("go back to the contributor FAQ");
          await page.goBack();
          await page.waitForURL(before, { timeout: 15000 });
          await faq.waitFor({ timeout: 15000 });
          await action.waitFor({ timeout: 15000 });
        }

        await shot('design-'+id);
        await open("Build");
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 15000 }),
          link("Save verification record").click(),
        ]);
        const record = JSON.parse(await readFile(await download.path(), "utf8"));
        if (download.suggestedFilename() !== id + "-verification.json" || record.name !== name) throw new Error("Wrong project's verification record");
        if (record.pack.pack !== "accepted" || record.pack.sha !== record.sha || !record.verification.checks.length) throw new Error("Missing build evidence");
        assert.equal(record.sha, reference[id]);
        item.records[id] = {sha:record.sha, checks:record.verification.checks.length};
        if (id === "feed") {
          const receipt=record.applicationCheck
          assert.ok(receipt)
          const expected=JSON.parse(await readFile('apps/web/src/screens/guest/feed-build.json','utf8'))
          assert.deepEqual(receipt,expected)
          assert.equal(receipt.source,record.sha)
          assert.equal(receipt.model,"scripted")
          assert.equal(receipt.expectations,17)
          assert.equal(receipt.apiChecks.length,receipt.expectations)
          assert.equal(receipt.preview.sha,receipt.sha)
          assert.equal(receipt.preview.private,true)
          assert.equal(receipt.preview.providers,"simulated")
          assert.equal(receipt.preview.api,"post")
          assert.equal(await link("View run").getAttribute('href'),receipt.run)
          await page.getByText("The public preview serves the web build only.",{exact:false}).waitFor()
          await page.getByText("simulated providers",{exact:false}).waitFor()
          item.records[id].application={expectations:receipt.expectations,private:true,model:receipt.model,run:receipt.run}
        } else {
          assert.equal(record.applicationCheck,undefined)
          assert.equal(await link("View run").count(),0)
        }

        const repo = "https://github.com/" + record.repo;
        if (source !== repo + "/blob/" + record.sha + "/" + decodeURIComponent(path) + "#L" + line) throw new Error("Plan and build disagree on the story source");

        await open("Publish");
        if (await link("Repository").getAttribute("href") !== repo + "/tree/" + record.sha) throw new Error("Published source differs from the build");
        if (await link(new URL(links[id]).hostname).getAttribute("href") !== links[id]) throw new Error("Wrong public project");
        await link("View app").click();
        await action.waitFor({ timeout: 15000 });
        if (id === "cash") {
          at("return from the contributor plan to the Projects section");
          await faq.click();
          await page.waitForURL(/#design\/app\/\d+\/projects$/, { timeout: 15000 });
          const projects = page.url();
          await link("Home plan").click();
          await link("View Home").click();
          await page.waitForURL(projects, { timeout: 15000 });
          await projectsInView();
        }
        if (id === "feed") {
          at("switch to Sloperator and revisit both examples through browser history");
          const feed = page.url();
          const project = page.getByRole("combobox", { name: "Project", exact: true });
          await project.selectOption("operator");
          const operator = page.getByTitle("Sloperator guest app", { exact: true });
          await operator.waitFor({ timeout: 15000 });
          await page.goBack();
          await page.waitForURL(feed, { timeout: 15000 });
          await app.waitFor({ timeout: 15000 });
          await page.goForward();
          await operator.waitFor({ timeout: 15000 });
        }
        await link("All projects").first().click();
        await gallery.waitFor({ timeout: 15000 });
        await checkDraft();
        await fit();
      }
      for (const id of Object.keys(reference))for(const file of ['workspace','app','prototype'])assert(packs.has('/guest/'+id+'/'+file+'.pack'),'missing guest pack '+id+'/'+file)
      item.packs=[...packs]
    }
    assert.deepEqual(problems,[])
    assert.deepEqual(blocked,[])
    item.passed=true;at('passed')
  }catch(e){
    item.failure=String(e.stack??e).slice(0,1400)
    console.error(host,width,test,item.step,item.failure)
    await shot('failure').catch(()=>{})
  }finally{
    pending.resolve();closed=true;item.elapsed=Date.now()-started;await context.close();await save()
  }
}
try{
  const selected=o.host==='both'?Object.keys(hosts):[o.host]
  for(const host of selected){
    const info=report.hosts[host]={}
    info.start=await health(hosts[host])
    console.log(host,'sha',info.start)
    for(const width of widths)for(const test of tests)await run(host,width,test)
    info.end=await health(hosts[host])
    assert.equal(info.start,info.end,'deployment changed during run')
  }
  assert.equal(new Set(Object.values(report.hosts).map(v=>v.start)).size,1,'release SHA disagreement across hosts')
  report.passed=report.checks.length===selected.length*widths.length*tests.length && report.checks.every(c=>c.passed)
}catch(e){
  report.failure=String(e.stack??e).slice(0,1400)
  console.error(report.failure)
}finally{
  await browser.close();report.ended=new Date();await save()
}
console.log(report.passed?'PASS':'FAIL',report.checks.filter(c=>c.passed).length+'/'+report.checks.length,prefix+'.json')
if(!report.passed)process.exitCode=1

