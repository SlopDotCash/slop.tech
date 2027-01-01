// spec/projects/index.md, "Story: Start a project from a prompt"
import { assert, it } from "@effect/vitest"
import { Layer, ManagedRuntime, Schema } from "effect"
import { createRoot } from "react-dom/client"
import { vi } from "vitest"
import { page } from "vitest/browser"
import "../src/main.css"
import Guest from "../src/screens/guest/Guest.tsx"

it('Inspect an isolated example (spec/projects/index.md, "Story: Start a project from a prompt")', async () => {
  const host = document.createElement("div")
  document.body.append(host)
  const root = createRoot(host)
  const runtime = ManagedRuntime.make(Layer.empty)
  const before = location.href
  const visit = async (hash: string, scope = "") => {
    const link = await vi.waitFor(
      () => {
        const target = host.querySelector<HTMLAnchorElement>(scope + 'a[href="' + hash + '"]')
        assert.ok(target)
        return target
      },
      { timeout: 8000 },
    )
    link.click()
    await vi.waitFor(() => {
      assert.equal(location.hash, hash)
      assert.ok(host.querySelector('nav a[aria-current="page"][href="' + hash + '"]'))
    })
  }
  const search = async (term: string, story: string) => {
    await visit("#chat")
    await page.getByRole("textbox", { name: "Search project stories" }).fill(term)
    await page.getByRole("button", { name: "Search stories" }).click()
    await visit(story)
  }
  try {
    for (const [project, term, story] of [
      ["operator", "ci", "#plan/file/spec%2Fapp%2Fmaintainer%2Fci.md/7"],
      ["cash", "ID", "#plan/file/spec%2Fcontracts%2FsolanaEscrow.md/130"],
      ["feed", "AI", "#plan/file/spec%2Fapp%2Findex.md/256"],
    ] as const) {
      root.render(<Guest key={project} project={project} runtime={runtime} />)
      if (project === "cash") {
        await vi.waitFor(() => assert.equal(host.querySelector<HTMLSelectElement>('select[aria-label="Project"]')?.value, project), { timeout: 8000 })
        assert.isNull(host.querySelector("iframe"))
        await visit("#design", "nav ")
      }
      await vi.waitFor(
        () => {
          assert.equal(host.querySelector<HTMLSelectElement>('select[aria-label="Project"]')?.value, project)
          const frame = host.querySelector("iframe")
          assert.ok(frame?.contentWindow)
          assert.throws(() => frame.contentWindow?.localStorage)
        },
        { timeout: 8000 },
      )
      for (const tab of ["#chat", "#plan", "#build"]) await visit(tab)
      const run = host.querySelector<HTMLAnchorElement>(project === "cash"
        ? 'a[href$="/guest/cash-build.json"]' : 'a[href*="/slop.tech/actions/runs/"]')
      const download = host.querySelector<HTMLAnchorElement>('a[download="' + project + '-verification.json"]')
      assert.ok(download)
      const record = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
        sha: Schema.String,
        applicationCheck: Schema.optional(Schema.Struct({
          run: Schema.String, source: Schema.String, sha: Schema.String, tree: Schema.String, model: Schema.String,
          apiChecks: Schema.Array(Schema.Unknown), preview: Schema.Struct({ sha: Schema.String, api: Schema.String, private: Schema.Boolean }),
        })),
      })))(decodeURIComponent(download.href.slice(download.href.indexOf(",") + 1)))
      if (project === "cash") {
        assert.equal(record.sha, "a18b17bda139e8982c429449cec56b779e018748")
        assert.include(host.textContent ?? "", "887 of 887")
        assert.include(host.textContent ?? "", "111 of 111 matched")
        assert.include(host.textContent ?? "", "Two points tests timed out.")
        assert.include(host.textContent ?? "", "The separate GitHub run timed out.")
        assert.ok(host.querySelector('a[href$="/slop.tech/actions/runs/49893418500"]'))
        assert.equal(run?.textContent?.trim(), "View receipt")
        assert.ok(host.querySelector('a[href$="/49224599571/job/151568394578"]'))
      }
      if (project === "feed" || project === "cash") {
        const checked = record.applicationCheck
        assert.ok(checked && run)
        assert.equal(run.href, checked.run)
        assert.equal(checked.source, record.sha)
        assert.equal(checked.model, "scripted")
        const feed = project === "feed"
        assert.equal(checked.tree, feed ? "8561cd201aabb0608fcede1f1b0864d54bfd05a7" : "85b22ddf8a33a597b0506ec9bb4f3150a3c66106")
        assert.equal(checked.apiChecks.length, feed ? 17 : 15)
        assert.deepEqual(checked.preview, { sha: checked.sha, private: true, api: feed ? "post" : "directory" })
        if (!feed) {
          assert.include(host.textContent ?? "", "Wallet settings still required sign-in")
          assert.notInclude(host.textContent ?? "", "received the live update")
        }
        assert.include(host.textContent ?? "", "simulated providers")
        const inspect = async (key = "") => {
          const hash = "#build/checks" + key
          const link = host.querySelector<HTMLAnchorElement>('article a[href="' + hash + '"]')
          assert.ok(link)
          link.click()
          await vi.waitFor(() => {
            assert.equal(location.hash, hash)
            assert.ok(host.querySelector('nav a[aria-current="page"][href="#build"]'))
            assert.ok(host.querySelector("article li code"))
          })
        }
        await inspect()
        const detail = host.querySelector("article")?.textContent ?? ""
        assert.notInclude(detail, "Request accepted")
        assert.include(detail, "×2")
        assert.equal(host.querySelectorAll('article a[href^="#plan/stories/"]').length, feed ? 4 : 5)
        if (feed) {
          assert.include(detail, "17 checks passed")
          assert.include(detail, "Sign-in required to post")
          assert.include(detail, "Read the saved conversation")
          assert.include(detail, "POST /api/posts · 201")
          await visit("#plan/stories/spec%2Fsocial%2Fposts.md/165", "article ")
          await inspect("/publish-and-reply")
          const story = host.querySelector("article")?.textContent ?? ""
          assert.include(story, "Publish and reply")
          assert.include(story, "Access denied")
          assert.include(story, "DELETE /api/posts/:id · 403")
          assert.notInclude(story, "/api/markets")
        } else {
          assert.include(detail, "15 checks passed")
          assert.include(detail, "Browse public projects")
          assert.include(detail, "Reject a reused sign-in")
          assert.include(detail, "GET /api/v1/notifications/email · 403")
          assert.notInclude(detail, "/api/posts")
          await visit("#plan/stories/spec%2Fbackend%2Faccounts.md/43", "article ")
          assert.ok(host.querySelector('article a[href="#build/checks/sign-in-once"]'))
          await inspect("/sign-out")
          const story = host.querySelector("article")?.textContent ?? ""
          assert.include(story, "Sign out")
          assert.include(story, "Sign-in required to read wallet settings")
          assert.include(story, "POST /api/v1/points/signout · 200")
          assert.notInclude(story, "/api/v1/projects")
        }
        await inspect()
        await visit("#build", "article ")
      } else {
        assert.isNull(host.querySelector('a[href="#build/checks"]'))
        assert.isNull(run)
        assert.isUndefined(record.applicationCheck)
      }
      for (const tab of ["#publish", "#design"]) await visit(tab)
      if (project === "operator") {
        await page.getByRole("combobox", { name: "Start screen" }).selectOptions("5")
        await page.getByRole("link", { name: "Website plan" }).click()
        await visit("#design/app/5", "article ")
        await search("PR", "#plan/file/spec%2Fapp%2Fmaintainer%2Fpr.md/9")
      }
      if (project === "feed") await search("reply", "#plan/file/spec%2Fsocial%2Fposts.md/165")
      await search(term, story)
      await visit(project === "operator" ? "#chat" : "#design", "nav ")
      if (project === "feed") {
        const width = window.innerWidth
        const height = window.innerHeight
        const picker = page.getByRole("combobox", { name: "Start screen" })
        try {
          for (const [scene, minimum] of [["2", 430], ["4", 538]] as const) {
            await picker.selectOptions(scene)
            const frame = await vi.waitFor(() => {
              assert.ok(host.querySelector('nav a[aria-current="page"][href="#design/app/' + scene + '"]'))
              const loaded = host.querySelector("iframe")
              assert.ok(loaded?.contentWindow)
              return loaded
            }, { timeout: 8000 })
            for (const pixels of [320, 390]) {
              await page.viewport(pixels, 830)
              const fits = () => {
                assert.isAtLeast(frame.clientWidth, minimum)
                const box = frame.getBoundingClientRect()
                assert.isAbove(box.height, 280)
                assert.isAtMost(box.right, pixels)
                assert.isAtLeast(box.left, 0)
              }
              await vi.waitFor(fits)
              await page.getByRole("button", { name: "100%", exact: true }).click()
              await vi.waitFor(() => assert.isAbove(frame.getBoundingClientRect().width, pixels))
              await page.getByRole("button", { name: "Fit", exact: true }).click()
              await vi.waitFor(fits)
              assert.strictEqual(host.querySelector("iframe"), frame)
            }
          }
        } finally {
          await page.viewport(width, height)
        }
      }
      if (project === "cash") {
        await page.getByRole("combobox", { name: "Start screen" }).selectOptions("2")
        await vi.waitFor(() => assert.ok(host.querySelector('nav a[aria-current="page"][href="#design/app/2"]')))
        const app = host.querySelector("iframe")
        assert.ok(app)
        const fetchPack = globalThis.fetch
        try {
          for (const [pack, hash] of [
            ["components", "#design/components"],
            ["states", "#design/components/frontend-account-control/frontend-account-control--default"],
          ] as const) {
            let downloads = 0
            globalThis.fetch = (input, init) => fetchPack(
              input === "/guest/cash/" + pack + ".pack" && ++downloads === 1 ? "/guest/operator/components.pack" : input, init,
            )
            await visit(hash)
            await page.getByRole("button", { name: "Try again" }).click()
            await vi.waitFor(() => assert.lengthOf(host.querySelectorAll("iframe"), 2), { timeout: 8000 })
            assert.equal(downloads, 2)
            assert.strictEqual(host.querySelector("iframe"), app)
          }
        } finally {
          globalThis.fetch = fetchPack
        }
        await visit("#design/app/2", "section ")
        assert.strictEqual(host.querySelector("iframe"), app)
        history.replaceState(history.state, "", "#design")
      }
    }
    await visit("#design/components")
    const disconnected = "#design/components/ui-agent-connect-card/ui-agent-connect-card--disconnected"
    await visit(disconnected)
    await vi.waitFor(() => assert.ok(host.querySelector('a[aria-current="page"][href="' + disconnected + '"]')))
    await visit("#plan/file/spec%2Fauth%2FagentGrant.md/1")
    await visit(disconnected, "article ")
    await vi.waitFor(
      () => {
        const frames = host.querySelectorAll("iframe")
        assert.equal(frames.length, 2)
        assert.ok(frames[1].contentWindow)
        assert.throws(() => frames[1].contentWindow?.localStorage)
      },
      { timeout: 8000 },
    )
  } finally {
    root.unmount()
    await runtime.dispose()
    host.remove()
    history.replaceState(history.state, "", before)
  }
}, 30000)
