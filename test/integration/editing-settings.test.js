const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const inspection = require.resolve("../../spec/helpers/grammar-inspection");

describe("javascript editing settings", () => {
  let editor;

  beforeEach(async () => {
    const pack = await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
    await pack.resourceLoadPromise;
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.js"));
    editor.update({ autoIndent: false });
    await editor.whenGrammarSettled();
  });

  afterEach(() => editor?.destroy());

  async function setText(text) {
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
  }

  it("selects private names together with their identifier prefix", async () => {
    await setText("class Value { #privateName = 1; }");
    editor.setCursorBufferPosition(
      editor.getBuffer().positionForCharacterIndex(editor.getText().indexOf("privateName") + 1),
    );
    editor.selectWordsContainingCursors();
    assert.equal(editor.getSelectedText(), "#privateName");
  });

  it("keeps explicit user word-boundary overrides authoritative", async () => {
    lumine.config.set("editor.nonWordCharacters", "$#-", { scopeSelector: ".source.js" });
    try {
      await setText("$value");
      editor.setCursorBufferPosition(
        editor.getBuffer().positionForCharacterIndex(editor.getText().indexOf("value") + 1),
      );
      editor.selectWordsContainingCursors();
      assert.equal(editor.getSelectedText(), "value");
    } finally {
      lumine.config.unset("editor.nonWordCharacters", { scopeSelector: ".source.js" });
    }
  });

  it("uses native JSX comments for markup rows and whole expression rows", async () => {
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.js"));
    for (const text of ["hello", "{value}"]) {
      const source = "const node = (\n  <div>\n    " + text + "\n  </div>\n);";
      await setText(source);
      editor.setCursorBufferPosition([2, 4]);
      const delimiters = await editor.getCommentDelimitersForBufferPosition([2, 4]);
      assert.equal(delimiters.line, undefined);
      assert.deepEqual(delimiters.block, ["{/*", "*/}"]);
      await editor.toggleLineCommentsInSelection();
      await editor.whenGrammarSettled();
      assert.match(editor.lineTextForBufferRow(2).trim(), /^\{\/\*/);
      assert.equal(await editor.analyzeSyntax(inspection, "hasError"), false);
      await editor.toggleLineCommentsInSelection();
      assert.equal(editor.getText(), source);
    }
  });

  it("uses ordinary JavaScript comments for code rows inside JSX braces", async () => {
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.js"));
    const source = "const node = (\n  <div prop={\n    value\n  } />\n);";
    await setText(source);
    editor.setCursorBufferPosition([2, 6]);
    const delimiters = await editor.getCommentDelimitersForBufferPosition([2, 6]);
    assert.equal(delimiters.line, "//");
    assert.deepEqual(delimiters.block, ["/*", "*/"]);
    await editor.toggleLineCommentsInSelection();
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(2), "    // value");
    assert.equal(await editor.analyzeSyntax(inspection, "hasError"), false);
    await editor.toggleLineCommentsInSelection();
    assert.equal(editor.getText(), source);
  });

  it("recognizes real node shebangs without claiming TypeScript runner names", () => {
    const grammar = editor.getGrammar();
    for (const text of [
      "#!/usr/bin/node",
      "#!/usr/bin/env node",
      "#!/usr/bin/env -S node --test\nrun()",
      "#!/usr/bin/node\r\nrun()",
      "#! /opt/node --test",
      "#!/usr/bin/env /opt/node",
      "#!/usr/bin/env -S /opt/node --test",
      "#!C:/tools/node.exe --test",
      "#!/usr/bin/env node.exe",
      "#!/usr/bin/env -S node.exe --test",
    ]) {
      assert.equal(lumine.grammars.grammarMatchesPrefix(grammar, text), true, text);
      assert.equal(
        lumine.grammars.selectGrammar("extensionless-runner", text).scopeName,
        "source.js",
        text,
      );
    }
    for (const text of [
      "#!/usr/bin/env ts-node\nrun()",
      "#!/usr/bin/not-node\nrun()",
      "#!/usr/bin/nodeish\nrun()",
      "#!/usr/bin/python /tmp/node",
      "#!/usr/bin/env printf node",
      "#!/bin/sh -c 'echo node '",
      "#!/usr/bin/env -S printf /tmp/node",
      "#!/usr/bin/env nodeish node",
      "#!/usr/bin/env node.exe-helper",
      "#!/usr/bin/env bun.exe",
      "#!/usr/bin/env deno.exe",
    ]) {
      assert.equal(lumine.grammars.grammarMatchesPrefix(grammar, text), false, text);
      assert.notEqual(
        lumine.grammars.selectGrammar("extensionless-runner", text).scopeName,
        "source.js",
        text,
      );
    }
  });

  it("preserves filename and explicit user associations independently of shebang arguments", () => {
    const text = "#!/usr/bin/python /tmp/node";
    assert.equal(lumine.grammars.selectGrammar("explicit.js", text).scopeName, "source.js");
    const previous = lumine.config.get("core.customFileTypes");
    lumine.config.set("core.customFileTypes", { ...previous, "source.js": ["user-runner"] });
    try {
      assert.equal(
        lumine.grammars.selectGrammar("explicit.user-runner", text).scopeName,
        "source.js",
      );
    } finally {
      if (previous === undefined) lumine.config.unset("core.customFileTypes");
      else lumine.config.set("core.customFileTypes", previous);
    }
  });

  it("keeps code comment metadata before final lexical captures on JSX constant leaves", async () => {
    for (const value of ["Infinity", "undefined", "null"]) {
      const source = `const node = (\n  <div>{\n    ${value}\n  }</div>\n);`;
      await setText(source);
      editor.setCursorBufferPosition([2, 5]);
      const [descriptor] = await editor.getScopeDescriptorsForBufferPositions([[2, 5]]);
      const scopes = descriptor.getScopesArray();
      assert.ok(scopes.includes("meta.embedded.code.jsx.js"));
      if (value === "Infinity") assert.ok(scopes.includes("constant.language.infinity.js"));
      assert.equal((await editor.getCommentDelimitersForBufferPosition([2, 5])).line, "//");
      await editor.toggleLineCommentsInSelection();
      await editor.whenGrammarSettled();
      assert.equal(editor.lineTextForBufferRow(2), `    // ${value}`);
      assert.equal(await editor.analyzeSyntax(inspection, "hasError"), false);
      await editor.toggleLineCommentsInSelection();
      assert.equal(editor.getText(), source);
    }
  });

  it("pairs JavaScript syntax while leaving prose smart quotes untouched", async () => {
    await lumine.packages.activatePackage("bracket-matcher");
    for (const [typed, expected] of [
      ["(", "()"],
      ["[", "[]"],
      ["{", "{}"],
      ['"', '""'],
      ["'", "''"],
      ["`", "``"],
      ["“", "“"],
      ["‘", "‘"],
    ]) {
      await setText("");
      // The pair policy uses the exact cursor scopes for this revision.
      await editor.getScopeDescriptorsForBufferPositions(editor.getCursorBufferPositions());
      await editor.insertText(typed);
      await editor.whenGrammarSettled();
      assert.equal(editor.getText(), expected, typed);
    }
  });
});
