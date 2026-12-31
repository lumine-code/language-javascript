const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

describe("language-javascript conservative indentation", () => {
  let editor;

  beforeEach(async () => {
    const pack = await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
    for (const grammar of pack.grammars) {
      if (grammar.queryPaths?.indentsQuery) await grammar.getQuery("indentsQuery");
    }
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.js"));
    editor.update({ tabLength: 2, softTabs: true });
  });

  afterEach(() => editor?.destroy());

  async function setText(source) {
    editor.setText(source);
    assert.equal(await editor.whenGrammarSettled(), true);
  }

  async function enter(source, expected, row = 0) {
    await setText(source);
    editor.setCursorBufferPosition([row, Infinity]);
    editor.insertText("\n", { autoIndent: true, autoIndentNewline: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(row + 1), " ".repeat(expected), source);
    assert.equal(editor.getCursorBufferPosition().column, expected, source);
  }

  it("aligns the closing brace of a long block independently of object braces", async () => {
    const lines = [
      "  function read() {",
      "    const options = {",
      "          key: 42,",
      "         };",
      ...Array.from({ length: 256 }, () => "    use(options);"),
      "        finish();",
      "         }",
    ];
    await setText(lines.join("\n"));
    await editor.autoIndentBufferRows(3, 3);
    assert.equal(editor.lineTextForBufferRow(3), "        };");
    const last = lines.length - 1;
    await editor.autoIndentBufferRows(last, last);
    assert.equal(editor.lineTextForBufferRow(last), "  }");
  });

  it("keeps the closing brace query independent of the number of statements", () => {
    const query = fs.readFileSync(
      path.resolve(__dirname, "../../grammars/javascript-indents.scm"),
      "utf8",
    );
    assert.doesNotMatch(query, /\(statement_block\s+"}"\s+@match\b/);
  });

  it("keeps ambiguous continuations at the current indentation by default", async () => {
    for (const source of [
      "if (ready)",
      "else",
      "const value = test ?",
      "const value = first &&",
      "const value = first ||",
    ]) {
      await enter(source, 0);
    }
  });

  it("still indents unambiguous delimiters and balances one-line constructs", async () => {
    for (const source of ["function run() {", "const values = [", "run("]) await enter(source, 2);
    for (const source of [
      "function run() {}",
      "const value = { nested: [] };",
      "// {",
      "const value = '{';",
    ])
      await enter(source, 0);
  });

  it("keeps a brace on its own line aligned with the conditional", async () => {
    await setText("if (ready)\n{\nrun();\n}");
    await editor.autoIndentBufferRows(0, 3);
    assert.equal(editor.getText(), "if (ready)\n{\n  run();\n}");
  });

  it("uses the same function indentation with or without embedded-language delimiters", async () => {
    for (const prefix of [
      "// comment",
      "/** API */",
      "const value = `template`;",
      "const value = a / b;",
    ]) {
      await enter(prefix + "\nfunction show() {\n}", 2, 1);
    }
  });

  it("keeps unfinished template text separate from recovered code delimiters", async () => {
    for (const source of ["const value = `{", "const value = `text {", "const value = `["])
      await enter(source, 0);
    await enter("function run() {\n  const value = `{", 2, 1);
    await enter("const value = `text`; function run() {", 2);
    await enter("const value = `${run(", 2);
  });

  it("opens case bodies only after a label ending at its colon", async () => {
    for (const label of ["case 1:", "default:"]) {
      await enter("switch (value) {\n  " + label, 4, 1);
      await enter("switch (value) {\n  " + label + " run();", 2, 1);
      await enter("switch (value) {\n  " + label + " run();\n}", 2, 1);
    }
  });

  it("uses the JSX owner's margin after multiline tags", async () => {
    await enter('const node = <div\n  prop="value">', 2, 1);
    await enter('const node = <div\n  prop="value"\n  >', 2, 2);
    await enter('const node = <div\n  prop="value" />', 0, 1);
    await enter('const node = <div\n  prop="value"\n/>', 0, 2);
  });

  it("keeps JSX attributes indented while typing their self-closing delimiter", async () => {
    for (const [source, row, expected] of [
      ['const node = <div\n  prop="value" ', 1, '  prop="value" />'],
      ['const node = <div\n  prop="value"\n  ', 2, "/>"],
    ]) {
      await setText(source);
      editor.setCursorBufferPosition([row, Infinity]);
      for (const character of "/>") {
        await editor.insertText(character, { autoIndent: true, autoDecreaseIndent: true });
        await editor.whenGrammarSettled();
      }
      assert.equal(editor.lineTextForBufferRow(row), expected);
    }
  });

  it("dedents a closing brace typed after Enter", async () => {
    await enter("function run() {", 2);
    editor.insertText("}", { autoIndent: true, autoDecreaseIndent: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(1), "}");
  });

  it("reindents complete switch labels but leaves ordinary words alone", async () => {
    for (const [word, indent] of [
      ["case", 2],
      ["default", 2],
      ["value", 6],
      ["łódź", 6],
      ["συν", 6],
    ]) {
      await setText("switch (value) {\n      " + word.slice(0, -1) + "\n}");
      editor.setCursorBufferPosition([1, Infinity]);
      await editor.insertText(word.at(-1), { autoDecreaseIndent: true });
      await editor.whenGrammarSettled();
      assert.equal(editor.lineTextForBufferRow(1), " ".repeat(indent) + word);
    }
  });

  it("keeps Unicode names separate from a closing JSX tag after a template", async () => {
    const source = "const title = `Δ`;\nconst view = <Box>\n    {ł}\n    </Box";
    await setText(source);
    editor.setCursorBufferPosition([2, 6]);
    await editor.insertText("ódź", { autoDecreaseIndent: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(2), "    {łódź}");
    editor.setCursorBufferPosition([3, Infinity]);
    await editor.insertText(">", { autoDecreaseIndent: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(3), "</Box>");
    editor.undo();
    editor.undo();
    assert.equal(editor.getText(), source);
  });

  it("balances inline JSX and aligns a completed nested tag to its opener", async () => {
    await enter("const view = <Box></Box>;", 0);
    await setText("const view = <Box>\n  <Row>\n        {value}\n        </Ro");
    editor.setCursorBufferPosition([3, Infinity]);
    await editor.insertText("w", { autoDecreaseIndent: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(3), "        </Row");
    await editor.insertText(">", { autoDecreaseIndent: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(3), "  </Row>");
  });

  it("keeps indented expressions next to a tagged template and respects its delimiters", async () => {
    const prefix = "const color = css`body { color: red; }`;\nfunction show() {\n      result";
    await setText(prefix + "\n}");
    editor.setCursorBufferPosition([2, Infinity]);
    const expression = " = data.items[0] + call('ok');";
    for (const token of [" = ", "data", ".", "items", "[", "0", "]", " + ", "call", "('ok');"]) {
      await editor.insertText(token, { autoDecreaseIndent: true });
    }
    await editor.whenGrammarSettled();
    assert.equal(editor.getText(), prefix + expression + "\n}");
  });

  it("keeps speculative indentation available as an explicit preference", async () => {
    lumine.config.set("language-javascript.indentation.indentAfterBracelessIf", true);
    try {
      await enter("if (ready)", 2);
    } finally {
      lumine.config.unset("language-javascript.indentation.indentAfterBracelessIf");
    }
  });

  it("preserves whitespace inside multiline literals and comments when reindenting", async () => {
    const source =
      "function run() {\n  const text = `head\n       literal {\n raw }\n`;\n  /* comment\n       aligned\n  */\n}";
    await setText(source);
    const before = editor.getText().split("\n");
    await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
    for (const row of [2, 3, 4, 6, 7]) {
      assert.equal(editor.lineTextForBufferRow(row), before[row], String(row));
    }
  });
});
