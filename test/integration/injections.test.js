const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const layerInspection = require.resolve("../../spec/helpers/content-edit-inspection");
const inspection = require.resolve("../../spec/helpers/grammar-inspection");
const { Range } = require("lumine");

describe("JavaScript Tree-sitter injections", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-regex");
    await lumine.packages.activatePackage("language-javascript");
  });

  async function editorFor(text) {
    const editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.js"));
    editor.setText(text);
    await editor.whenGrammarSettled();
    return editor;
  }

  const layersFor = (editor) => editor.analyzeSyntax(layerInspection, "layers");
  async function regexLayers(editor) {
    const layers = await layersFor(editor);
    return layers.filter(({ scopeName }) => scopeName === "source.regexp");
  }
  async function scopesAt(editor, target) {
    let point = target;
    if (typeof target === "string") {
      const index = editor.getText().indexOf(target);
      assert.notEqual(index, -1, target);
      point = editor.getBuffer().positionForCharacterIndex(index);
    }
    const [scope] = await editor.getScopeDescriptorsForBufferPositions([point]);
    return scope.getScopesArray();
  }

  async function expectExactLink(editor, url) {
    const index = editor.getText().indexOf(url);
    const buffer = editor.getBuffer();
    const range = new Range(
      buffer.positionForCharacterIndex(index),
      buffer.positionForCharacterIndex(index + url.length),
    );
    const links = await editor.analyzeSyntax(inspection, "hyperlinks");
    assert.deepEqual(links, [range.serialize()]);
    assert.deepEqual(
      await editor.bufferRangeForScopeAtPosition(".markup.underline.link", range.start),
      range,
    );
    assert.ok(!(await scopesAt(editor, range.end)).includes("markup.underline.link.hyperlink"));
    return range;
  }

  it("keeps only the URL linked when a TeX command makes JSDoc malformed", async () => {
    await lumine.packages.activatePackage(packagePath("language-hyperlink"));
    const url = "https://example.com/manual.pdf?q=1&part=2#section";
    const editor = await editorFor(
      String.raw`/** Documentation: \href{${url}}{Caltrans, chapter 8} */` +
        "\nconst after = true;",
    );
    try {
      const jsdoc = await editor.analyzeSyntax(inspection, "jsdoc");
      assert.equal(jsdoc.hasError, true);
      await expectExactLink(editor, url);
      assert.ok(!(await scopesAt(editor, "Caltrans")).includes("markup.underline.link.hyperlink"));
      assert.ok(
        !(await scopesAt(editor, "const after")).includes("markup.underline.link.hyperlink"),
      );
    } finally {
      editor.destroy();
    }
  });

  it("retains the description injection without duplicate links in valid JSDoc", async () => {
    await lumine.packages.activatePackage(packagePath("language-hyperlink"));
    const url = "https://example.com/docs";
    const editor = await editorFor(`/** Read ${url}. */\nfunction example() {}`);
    try {
      const jsdoc = await editor.analyzeSyntax(inspection, "jsdoc");
      assert.equal(jsdoc.hasError, false);
      assert.equal(jsdoc.descriptions, 1);
      await expectExactLink(editor, url);
    } finally {
      editor.destroy();
    }
  });

  it("replaces the fallback link injection when malformed JSDoc is repaired and restored", async () => {
    await lumine.packages.activatePackage(packagePath("language-hyperlink"));
    const url = "https://example.com/manual.pdf?q=1&part=2#section";
    const editor = await editorFor(String.raw`/** Documentation: \href{${url}}{Manual} */`);
    const jsdoc = () => editor.analyzeSyntax(inspection, "jsdoc");
    try {
      assert.equal((await jsdoc()).hasError, true);
      let range = await expectExactLink(editor, url);
      editor.transact(() => {
        editor
          .getBuffer()
          .delete(new Range(range.end, range.end.translate([0, "}{Manual}".length])));
        editor.getBuffer().delete(new Range(range.start.translate([0, -6]), range.start));
      });
      await editor.whenGrammarSettled();
      assert.equal((await jsdoc()).hasError, false);
      range = await expectExactLink(editor, url);
      editor.transact(() => {
        editor.getBuffer().insert(range.end, "}{Manual}");
        editor.getBuffer().insert(range.start, String.raw`\href{`);
      });
      await editor.whenGrammarSettled();
      assert.equal((await jsdoc()).hasError, true);
      await expectExactLink(editor, url);
      assert.ok(!(await scopesAt(editor, "Manual")).includes("markup.underline.link.hyperlink"));
    } finally {
      editor.destroy();
    }
  });

  async function annotationEditor() {
    await lumine.packages.activatePackage(packagePath("language-hyperlink"));
    await lumine.packages.activatePackage(packagePath("language-todo"));
    return editorFor(
      "/** TODO https://example.com/docs */\n// TODO https://example.com/code\n// ordinary comment\nconst plain = 'ordinary string';",
    );
  }

  it("keeps JSDoc annotations in their static description rules", async (t) => {
    // The static rule index is private to the live injection point.
    const execution = lumine.grammars.syntaxExecution;
    t.after(() => {
      lumine.grammars.syntaxExecution = execution;
    });
    lumine.grammars.syntaxExecution = "inline";
    const editor = await annotationEditor();
    try {
      const layers = editor.languageMode.getAllInjectionLayers();
      const annotations = layers.filter((layer) =>
        ["text.hyperlink", "text.todo"].includes(layer.grammar.scopeName),
      );
      assert.equal(annotations.length, 4);
      assert.equal(
        annotations.every((layer) => layer.injectionPoint.patternIndex !== undefined),
        true,
      );
    } finally {
      editor.destroy();
    }
  });

  it("resolves JSDoc annotations without duplicate comment layers", async () => {
    const editor = await annotationEditor();
    try {
      const layers = await layersFor(editor);
      for (const scope of ["text.hyperlink", "text.todo"]) {
        assert.equal(layers.filter(({ scopeName }) => scopeName === scope).length, 2, scope);
      }
      assert.ok((await scopesAt(editor, "TODO")).includes("storage.type.class.todo"));
      assert.ok(
        (await scopesAt(editor, "https://example.com/docs")).includes(
          "markup.underline.link.hyperlink",
        ),
      );
    } finally {
      editor.destroy();
    }
  });

  it("injects the shared regex grammar", async () => {
    const editor = await editorFor("const pattern = /^([a-z]+)$/;");

    assert.ok((await scopesAt(editor, "^")).includes("keyword.control.anchor.regexp"));
    assert.ok(
      (await scopesAt(editor, "[")).includes("punctuation.definition.character-class.begin.regexp"),
    );
    assert.ok((await scopesAt(editor, "+")).includes("keyword.operator.quantifier.regexp"));
  });

  it("aggregates regex patterns into bounded injection layers", async () => {
    const source = Array.from(
      { length: 300 },
      (_, index) => `const pattern_${index} = /^value_${index}+$/;`,
    ).join("\n");
    const editor = await editorFor(source);
    const patterns = await regexLayers(editor);

    assert.equal(patterns.length, 3);
    assert.deepEqual(
      patterns.map((layer) => layer.ranges.length).sort((a, b) => b - a),
      [128, 128, 44],
    );
    for (const index of [127, 128, 255, 256, 299]) {
      const offset = editor.getText().indexOf(`value_${index}+`) + `value_${index}`.length;
      const position = editor.getBuffer().positionForCharacterIndex(offset);
      assert.ok((await scopesAt(editor, position)).includes("keyword.operator.quantifier.regexp"));
    }
  });

  it("isolates unfinished patterns and combines them once repaired", async () => {
    const editor = await editorFor("const partial = /(/;\nconst safe = /x+/;\nconst other = /y*/;");
    assert.equal((await regexLayers(editor)).length, 2);
    assert.ok(!(await scopesAt(editor, "const safe")).includes("meta.group.capturing.regexp"));
    assert.ok((await scopesAt(editor, "+")).includes("keyword.operator.quantifier.regexp"));
    const buffer = editor.getBuffer();
    const index = editor.getText().indexOf("(");
    buffer.setTextInRange(
      [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 1)],
      "()",
    );
    await editor.whenGrammarSettled();
    assert.equal((await regexLayers(editor)).length, 1);
    assert.ok(!(await scopesAt(editor, "const safe")).includes("meta.group.capturing.regexp"));
  });

  it("checks literal flags before combining patterns", async () => {
    const editor = await editorFor(
      "const partial = /x/gg;\nconst safe = /y+/;\nconst other = /z*/;",
    );
    assert.equal((await regexLayers(editor)).length, 2);
    const buffer = editor.getBuffer();
    const index = editor.getText().indexOf("gg");
    buffer.setTextInRange(
      [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 2)],
      "g",
    );
    await editor.whenGrammarSettled();
    assert.equal((await regexLayers(editor)).length, 1);
  });

  it("keeps very large patterns outside synchronous combination validation", async () => {
    const editor = await editorFor(`const large = /${"a".repeat(17000)}/;\nconst safe = /x+/;`);
    const patterns = await regexLayers(editor);
    assert.equal(patterns.length, 2);
  });

  it("preserves literal boundaries around legacy escapes and numeric backreferences", async () => {
    for (const separator of ["; const b = ", ";\nconst b = "]) {
      for (const [first, second] of [
        [String.raw`\x`, "41"],
        [String.raw`\c`, "A"],
        [String.raw`(a)\1`, "1"],
      ]) {
        const editor = await editorFor(
          `const a = /${first}/${separator}/${second}/; const safe = /z+/;`,
        );
        const index = editor.getText().indexOf("const b");
        const position = editor.getBuffer().positionForCharacterIndex(index);
        assert.ok(
          !(await scopesAt(editor, position)).includes(
            "constant.character.escape.backslash.regexp",
          ),
        );
        const patterns = await regexLayers(editor);
        assert.equal(patterns.length, 2);
        editor.destroy();
      }
    }
  });

  it("isolates grammar features that cannot safely share regex recovery", async () => {
    for (const literal of [String.raw`/[[a-z]--[aeiou]]/v`, "/(?<ż>a)/u", String.raw`/\k<ż>/`]) {
      const editor = await editorFor(`const a = ${literal}; const safe = /x+/;`);
      const patterns = await regexLayers(editor);
      assert.equal(patterns.length, 2);
      assert.ok(
        !(await scopesAt(editor, "const safe")).includes("meta.group.capturing.named.regexp"),
      );
      editor.destroy();
    }
  });

  it("injects JSDoc into documentation comments", async () => {
    const editor = await editorFor("/** @param {string} name */\nfunction greet(name) {}");

    assert.ok((await scopesAt(editor, "@param")).includes("keyword.other.tag.jsdoc.js"));
  });

  it("keeps template fragments together and rechecks the tag outside their content", async () => {
    for (const name of ["language-html", "language-css"]) {
      await lumine.packages.activatePackage(packagePath(name));
    }
    const editor = await editorFor("const view = HTML`<section>${name}</section>`;");
    try {
      let layers = await layersFor(editor);
      assert.equal(layers.length, 1);
      assert.equal(layers[0].scopeName, "text.html.basic");
      assert.equal(layers[0].ranges.length, 2);
      assert.ok(!(await scopesAt(editor, "name")).includes("text.html.basic"));
      const buffer = editor.getBuffer();
      const index = editor.getText().indexOf("HTML");
      buffer.setTextInRange(
        [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 4)],
        "css",
      );
      await editor.whenGrammarSettled();
      layers = await layersFor(editor);
      assert.equal(layers.length, 1);
      assert.equal(layers[0].scopeName, "source.css");
      assert.equal(layers[0].ranges.length, 2);
    } finally {
      editor.destroy();
    }
  });

  it("preserves tag mapping precedence, nested tag calls and multiline member guards", async () => {
    await lumine.packages.activatePackage(packagePath("language-css"));
    const editor = await editorFor(
      "const first = styled.graphql`color: red;`;\nconst second = css(options)`a{}`;\nconst excluded = styled\n.div`a{}`;",
    );
    try {
      const layers = await layersFor(editor);
      assert.equal(layers.length, 2);
      assert.deepEqual(
        layers.map((layer) => layer.scopeName),
        ["source.css", "source.css"],
      );
      assert.ok((await scopesAt(editor, "color")).includes("source.css"));
    } finally {
      editor.destroy();
    }
  });

  it("removes an innerHTML injection after its property changes", async () => {
    await lumine.packages.activatePackage(packagePath("language-html"));
    const editor = await editorFor("element.innerHTML = `<b>${name}</b>`;");
    try {
      assert.equal((await layersFor(editor)).length, 1);
      const buffer = editor.getBuffer();
      const index = editor.getText().indexOf("innerHTML");
      buffer.setTextInRange(
        [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 9)],
        "textContent",
      );
      await editor.whenGrammarSettled();
      assert.equal((await layersFor(editor)).length, 0);
    } finally {
      editor.destroy();
    }
  });
});

const packagePath = (name) => {
  const sibling = path.resolve(__dirname, "../../..", name);
  return fs.existsSync(sibling) ? sibling : name;
};
