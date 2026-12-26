const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const highlightsPath = path.join(__dirname, "../..", "grammars", "javascript-highlights.scm");

describe("WASM Tree-sitter JavaScript grammar", () => {
  let editor;
  let languageMode;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-javascript");
  });

  afterEach(() => editor?.destroy());

  async function setUp(text) {
    editor = await lumine.workspace.open("structural-highlights.js");
    editor.setText(text);
    languageMode = editor.getBuffer().languageMode;
    await editor.whenGrammarSettled();
  }

  function scopesAt(row, text, occurrence = 0) {
    const line = editor.lineTextForBufferRow(row);
    let column = -1;
    for (let i = 0; i <= occurrence; i++) column = line.indexOf(text, column + 1);
    assert.notEqual(column, -1);
    return editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
  }

  function capturesForRows(startRow, endRow) {
    const options =
      startRow == null
        ? undefined
        : {
            startPosition: new Point(startRow, 0),
            endPosition: new Point(endRow, 0),
          };
    const layer = languageMode.rootLanguageLayer;
    return layer.queries.highlightsQuery.captures(layer.tree.rootNode, options);
  }

  it("passes grammar tests", async () => {
    await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.js"), /\/\//);
  });

  it("keeps unbounded containers leaf-rooted and bounded context structural", () => {
    const query = fs.readFileSync(highlightsPath, "utf8").replaceAll("\r\n", "\n");

    assert.ok(
      !query.includes('(formal_parameters\n  "(" @punctuation.definition.parameters.begin'),
    );
    assert.ok(!query.includes("(formal_parameters\n  ["));
    assert.ok(!query.includes("(formal_parameters\n  (rest_pattern"));
    assert.ok(!query.includes("(formal_parameters\n  (assignment_pattern"));
    assert.doesNotMatch(query, /^\((?:object_pattern|array_pattern)\b/m);
    assert.ok(!query.includes('(arguments\n  "(" @punctuation.definition.arguments.begin'));
    assert.ok(!query.includes('(object\n  "{" @punctuation.definition.object.begin'));
    assert.ok(!query.includes('(array\n  "[" @punctuation.definition.array.begin'));
    assert.ok(!query.includes('(array_pattern\n  "[" @punctuation.definition.array.begin'));
    assert.ok(query.includes("(#is? test.childOfType formal_parameters)"));
    assert.ok(query.includes("(#is? test.childOfType arguments)"));
    assert.ok(query.includes("(#is? test.childOfType object)"));
    assert.ok(query.includes('("[" @punctuation.definition.array.begin.bracket.square.js'));
    assert.ok(query.includes('(subscript_expression\n  "["'));
    assert.ok(!query.includes('"," @punctuation.separator.array.comma.js'));
    assert.ok(query.includes("(#is? test.childOfType string)"));
    assert.ok(!query.includes("(template_string\n  (escape_sequence)"));
    assert.ok(query.includes('(#is? test.childOfType "string template_string")'));
    assert.doesNotMatch(query, /\(jsx_(?:opening|closing|self_closing)_element\s+(?:name:|["(])/);
    assert.ok(query.includes("(#is? test.field name)"));
    assert.ok(
      query.includes(
        '(#is? test.childOfType "jsx_opening_element jsx_closing_element jsx_self_closing_element")',
      ),
    );
    assert.ok(
      query.includes(
        '((hash_bang_line) @comment.line.shebang.js\n  (#set! adjust.endBeforeFirstMatchOf "\\\\r?$"))',
      ),
    );
  });

  it("preserves string, regex, container, and JSX scopes", async () => {
    await setUp(`function declared(a, b) {
  const object = {shorthand, key: [value]};
  const computed = {[key]: value};
  const indexed = object[index];
  const [head, ...tail] = values;
  return invoke(object);
}
const single = 's';
const double = "d";
const template = \`t\${value}\`;
const regex = /ab+/gi;
const element = <Namespace.Widget ns:prop={value} />;
const emptySingle = '';
const emptyDouble = "";
const emptyTemplate = \`\`;`);

    assert.ok(
      scopesAt(0, "(").includes("punctuation.definition.parameters.begin.bracket.round.js"),
    );
    assert.ok(scopesAt(0, ")").includes("punctuation.definition.parameters.end.bracket.round.js"));
    assert.ok(scopesAt(1, "{").includes("punctuation.definition.object.begin.bracket.curly.js"));
    assert.ok(scopesAt(1, "}").includes("punctuation.definition.object.end.bracket.curly.js"));
    assert.ok(scopesAt(1, "[").includes("punctuation.definition.array.begin.bracket.square.js"));
    assert.ok(scopesAt(1, "]").includes("punctuation.definition.array.end.bracket.square.js"));
    assert.ok(scopesAt(1, "shorthand").includes("entity.other.attribute-name.shorthand.js"));
    assert.ok(
      scopesAt(2, "[").includes("punctuation.definition.computed-property.begin.bracket.square.js"),
    );
    assert.ok(
      scopesAt(2, "]").includes("punctuation.definition.computed-property.end.bracket.square.js"),
    );
    assert.ok(
      scopesAt(3, "[").includes("punctuation.definition.subscript.begin.bracket.square.js"),
    );
    assert.ok(scopesAt(3, "]").includes("punctuation.definition.subscript.end.bracket.square.js"));
    assert.ok(scopesAt(4, "[").includes("punctuation.definition.array.begin.bracket.square.js"));
    assert.ok(scopesAt(4, "]").includes("punctuation.definition.array.end.bracket.square.js"));
    assert.ok(scopesAt(4, ",").includes("punctuation.separator.comma.js"));
    assert.ok(!scopesAt(4, ",").includes("punctuation.separator.array.comma.js"));
    assert.ok(scopesAt(5, "(").includes("punctuation.definition.arguments.begin.bracket.round.js"));
    assert.ok(scopesAt(5, ")").includes("punctuation.definition.arguments.end.bracket.round.js"));
    assert.ok(scopesAt(7, "'", 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(7, "'", 1).includes("punctuation.definition.string.end.js"));
    assert.ok(scopesAt(8, '"', 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(8, '"', 1).includes("punctuation.definition.string.end.js"));
    assert.ok(scopesAt(9, "`", 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(9, "`", 1).includes("punctuation.definition.string.end.js"));
    assert.ok(scopesAt(10, "/", 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(10, "/", 1).includes("punctuation.definition.string.end.js"));
    assert.ok(scopesAt(11, "Namespace.Widget").includes("entity.name.tag.jsx.js"));
    assert.ok(!scopesAt(11, "Namespace.Widget").includes("support.other.object.js"));
    assert.ok(scopesAt(11, "ns:").includes("meta.attribute-namespace.jsx.js"));
    assert.ok(scopesAt(12, "'", 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(12, "'", 1).includes("punctuation.definition.string.end.js"));
    assert.ok(scopesAt(13, '"', 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(13, '"', 1).includes("punctuation.definition.string.end.js"));
    assert.ok(scopesAt(14, "`", 0).includes("punctuation.definition.string.begin.js"));
    assert.ok(scopesAt(14, "`", 1).includes("punctuation.definition.string.end.js"));
  });

  it("keeps leaf-rooted captures viewport-local", async () => {
    await setUp(`function declared(
  first,
  second,
) {
  return invoke(
    first,
    second,
  );
}`);

    const parameterCaptures = capturesForRows(2, 4).filter((capture) =>
      capture.name.startsWith("punctuation.definition.parameters."),
    );
    assert.deepEqual(
      parameterCaptures.map((capture) => capture.node.startPosition.row),
      [3],
    );
    assert.equal(
      parameterCaptures.every((capture) => capture.node.startPosition.row >= 2),
      true,
    );

    const argumentCaptures = capturesForRows(6, 8).filter((capture) =>
      capture.name.startsWith("punctuation.definition.arguments."),
    );
    assert.deepEqual(
      argumentCaptures.map((capture) => capture.node.startPosition.row),
      [7],
    );
    assert.equal(
      argumentCaptures.every((capture) => capture.node.startPosition.row >= 6),
      true,
    );
  });

  it("does not duplicate comma captures inside large arrays", async () => {
    const values = Array.from({ length: 1600 }, (_, index) => index).join(",");
    await setUp(`const values = [${values}];`);

    const commaCaptures = capturesForRows(0, 1).filter((capture) =>
      capture.name.startsWith("punctuation.separator"),
    );
    assert.equal(commaCaptures.length, 1599);
    assert.equal(
      commaCaptures.every((capture) => capture.name === "punctuation.separator.comma.js"),
      true,
    );
  });

  it("bounds raw work inside a 6000-row object parent", async () => {
    const lines = ["const value = {"];
    for (let i = 0; i < 6000; i++) lines.push(`  key_${i}: value_${i},`);
    lines.push("};");
    await setUp(lines.join("\r\n"));

    const tileCaptures = capturesForRows(2998, 3004);
    assert.ok(tileCaptures.length <= 80);
  });

  it("bounds raw work inside a 6000-row formal-parameters parent", async () => {
    const lines = ["function benchmark("];
    for (let i = 0; i < 6000; i++) {
      lines.push(`  value_${i}${i === 5999 ? "" : ","}`);
    }
    lines.push(") {}");
    await setUp(lines.join("\r\n"));

    const tileCaptures = capturesForRows(2998, 3004);
    assert.ok(tileCaptures.length <= 64);
    assert.equal(
      tileCaptures
        .filter((capture) => capture.name.startsWith("variable.parameter"))
        .every(
          (capture) =>
            capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
        ),
      true,
    );
  });

  it("bounds raw work inside a 6000-row template string parent", async () => {
    const lines = ["const value = `"];
    for (let i = 0; i < 6000; i++) lines.push(`  value_${i} = \${value};`);
    lines.push("`;");
    await setUp(lines.join("\r\n"));

    const tileCaptures = capturesForRows(2998, 3004);
    assert.ok(tileCaptures.length <= 72);
    const substitutions = tileCaptures.filter((capture) =>
      capture.name.startsWith("punctuation.section.embedded."),
    );
    assert.ok(substitutions.length > 0);
    assert.equal(
      substitutions.every(
        (capture) =>
          capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
      ),
      true,
    );
  });

  it("bounds raw work inside a 6000-attribute JSX opening tag", async () => {
    const lines = ["const element = <Component"];
    for (let i = 0; i < 6000; i++) lines.push(`  property_${i}={value_${i}}`);
    lines.push(">content</Component>;");
    await setUp(lines.join("\r\n"));
    assert.equal(languageMode.tree.rootNode.hasError, false);

    const startRow = 2998;
    const endRow = startRow + 6;
    const tileCaptures = capturesForRows(startRow, endRow);
    assert.ok(tileCaptures.length <= 96);
    assert.equal(
      tileCaptures
        .filter(({ name }) => !name.startsWith("meta."))
        .every(({ node }) => node.startPosition.row >= startRow && node.startPosition.row < endRow),
      true,
    );
  });

  it("bounds raw work inside 6000-row destructuring patterns", async () => {
    const objectLines = ["const {"];
    for (let i = 0; i < 6000; i++) objectLines.push(`  key_${i}: value_${i},`);
    objectLines.push("} = source;");
    await setUp(objectLines.join("\r\n"));

    let tileCaptures = capturesForRows(2998, 3004);
    assert.ok(tileCaptures.length <= 100);
    assert.equal(
      tileCaptures
        .filter((capture) => capture.name.includes("assignment.destructuring"))
        .every(
          (capture) =>
            capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
        ),
      true,
    );

    const arrayLines = ["const ["];
    for (let i = 0; i < 6000; i++) arrayLines.push(`  value_${i},`);
    arrayLines.push("] = source;");
    await setUp(arrayLines.join("\r\n"));

    tileCaptures = capturesForRows(2998, 3004);
    assert.ok(tileCaptures.length <= 64);
    assert.equal(
      tileCaptures
        .filter((capture) => capture.name.includes("assignment.destructuring"))
        .every(
          (capture) =>
            capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
        ),
      true,
    );
  });
});
