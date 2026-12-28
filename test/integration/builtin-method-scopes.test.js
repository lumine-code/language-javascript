const { it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const builtins = [
  "Array.fromAsync",
  "JSON.rawJSON",
  "JSON.isRawJSON",
  "Math.f16round",
  "Object.groupBy",
  "Object.hasOwn",
];
const others = [
  "Array.fromSync",
  "JSON.rawJson",
  "Object.hasOwner",
  "local.hasOwn",
  "Math.f16rounding",
];

it("recognizes JavaScript static methods on their exact receiver", async (t) => {
  const pack = await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
  await pack.resourceLoadPromise;
  const editor = lumine.workspace.buildTextEditor();
  t.after(() => editor.destroy());
  editor.setGrammar(pack.grammars.find((grammar) => grammar.scopeName === "source.js"));
  const names = [...builtins, ...others];
  editor.setText(names.map((name) => name + "();").join("\n"));
  const expected = "support.function.builtin.js";
  const positions = names.map((name, row) => [row, name.indexOf(".") + 1]);
  async function check(first) {
    await editor.whenGrammarSettled();
    const descriptors = await editor.getScopeDescriptorsForBufferPositions(positions);
    for (const [row, name] of names.entries()) {
      const scopes = descriptors[row].getScopesArray();
      assert.equal(
        scopes.includes(expected),
        row === 0 ? first : row < builtins.length,
        `${name}: ${scopes.join(" ")}`,
      );
    }
  }
  await check(true);
  editor.getBuffer().setTextInRange(
    [
      [0, 0],
      [0, 5],
    ],
    "Other",
  );
  await check(false);
  assert.ok(editor.getBuffer().undo());
  await check(true);
});
