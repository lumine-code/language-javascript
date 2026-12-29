const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const inspection = require.resolve("../../spec/helpers/grammar-inspection");
describe("JavaScript native console method scopes", () => {
  let editor;

  beforeEach(async (t) => {
    for (const method of ["openExternal", "openPath", "showItemInFolder", "openApplication"])
      t.mock.method(lumine.shell, method, async () => {});
    t.mock.method(lumine.application, "openWindow", async () => {});
    const pack = await lumine.packages.activatePackage("language-javascript");
    await pack.resourceLoadPromise;
    editor = await lumine.workspace.open();
    editor.setGrammar(pack.grammars.find((grammar) => grammar.scopeName === "source.js"));
  });

  afterEach(() => editor?.destroy());

  async function scopesFor(method) {
    editor.setText(`console.${method}();\n`);
    assert.equal(await editor.whenGrammarSettled(), true);
    assert.equal(await editor.analyzeSyntax(inspection, "hasError"), false);
    const [scope] = await editor.getScopeDescriptorsForBufferPositions([[0, 9]]);
    return scope.getScopesArray();
  }

  it("recognizes group, groupEnd and info as separate built-in console methods", async () => {
    for (const method of ["group", "groupEnd", "info"])
      assert.ok((await scopesFor(method)).includes("support.function.builtin.console.js"));
  });

  it("does not recognize a groupinfo concatenation as a built-in method", async () => {
    assert.ok(!(await scopesFor("groupinfo")).includes("support.function.builtin.console.js"));
  });

  it("retains the ordinary log built-in scope", async () => {
    assert.ok((await scopesFor("log")).includes("support.function.builtin.console.js"));
  });
});
