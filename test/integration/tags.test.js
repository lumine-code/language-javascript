const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("JavaScript symbol queries", () => {
  let grammar;
  let editor;

  beforeEach(async () => {
    const pack = await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
    grammar = pack.grammars.find(({ scopeName }) => scopeName === "source.js");
  });

  afterEach(() => editor?.destroy());

  async function captures(text) {
    editor = await lumine.workspace.open();
    editor.setGrammar(grammar);
    editor.setText(text);
    await editor.whenGrammarSettled();
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    const groups = await editor.getGrammarQueryCaptureGroups("tagsQuery");
    return groups.find((group) => group.grammar === grammar).captures;
  }

  it("preserves declaration names, method context and call references after comments", async () => {
    const result = await captures(
      [
        "// class documentation",
        "class Example {",
        "  // method documentation",
        "  method() {}",
        "}",
        "// function documentation",
        "function declared() {}",
        "function* generated() {}",
        "// arrow documentation",
        "const arrow = () => {};",
        "// variable documentation",
        "var expression = function internal() {};",
        "called(); receiver.member(); new Constructed();",
      ].join("\n"),
    );
    assert.deepEqual(
      result.filter(({ name }) => name === "name").map(({ node }) => node.text),
      [
        "Example",
        "method",
        "declared",
        "generated",
        "arrow",
        "expression",
        "internal",
        "called",
        "member",
        "Constructed",
      ],
    );
    assert.deepEqual(
      result.filter(({ name }) => name.startsWith("definition.")).map(({ name }) => name),
      [
        "definition.class",
        "definition.method",
        "definition.function",
        "definition.function",
        "definition.function",
        "definition.function",
        "definition.function",
      ],
    );
    const method = result.find(({ name }) => name === "definition.method");
    assert.equal(
      method.setProperties["symbol.contextNode"],
      "parent.parent.parent.firstNamedChild",
    );
    assert.equal(result.filter(({ name }) => name === "reference.call").length, 2);
    assert.equal(result.filter(({ name }) => name === "reference.class").length, 1);
  });

  it("returns no captures for a comment tile before a distant declaration", async () => {
    const source = `${Array.from({ length: 3000 }, (_, i) => `// documentation ${i}\n`).join("")}function value() {}`;
    const language = await grammar.getLanguage();
    const query = await grammar.getQuery("tagsQuery");
    const parser = grammar.createParser(language);
    const tree = await parser.parse(source);
    try {
      assert.equal(tree.rootNode.hasError, false);
      assert.deepEqual(
        query.captures(tree.rootNode, {
          startPosition: { row: 1500, column: 0 },
          endPosition: { row: 1506, column: 0 },
        }),
        [],
      );
      assert.equal(query.didExceedMatchLimit(), false);
    } finally {
      parser.close();
    }
    const result = await captures(source);
    assert.deepEqual(
      result.map(({ name }) => name),
      ["definition.function", "name"],
    );
    assert.equal(result.find(({ name }) => name === "name").node.text, "value");
  });
});
