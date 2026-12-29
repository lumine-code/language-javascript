const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const inspection = require.resolve("../../spec/helpers/grammar-inspection");
const fs = require("fs");
const path = require("path");

const highlightsPath = path.join(__dirname, "../..", "grammars", "javascript-highlights.scm");

describe("WASM Tree-sitter JavaScript grammar", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-javascript");
  });

  afterEach(() => editor?.destroy());

  async function setUp(text) {
    editor = await lumine.workspace.open("structural-highlights.js");
    editor.setText(text);
    await editor.whenGrammarSettled();
  }

  function positionOf([row, text, occurrence]) {
    const line = editor.lineTextForBufferRow(row);
    let column = -1;
    for (let i = 0; i <= occurrence; i++) column = line.indexOf(text, column + 1);
    assert.notEqual(column, -1);
    return [row, column];
  }

  function rawCaptures(startRow, endRow) {
    return editor.analyzeSyntax(inspection, "highlights", {
      start: [startRow, 0],
      end: [endRow, 0],
    });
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

    const checks = [
      [0, "(", 0, "punctuation.definition.parameters.begin.bracket.round.js"],
      [0, ")", 0, "punctuation.definition.parameters.end.bracket.round.js"],
      [1, "{", 0, "punctuation.definition.object.begin.bracket.curly.js"],
      [1, "}", 0, "punctuation.definition.object.end.bracket.curly.js"],
      [1, "[", 0, "punctuation.definition.array.begin.bracket.square.js"],
      [1, "]", 0, "punctuation.definition.array.end.bracket.square.js"],
      [1, "shorthand", 0, "entity.other.attribute-name.shorthand.js"],
      [2, "[", 0, "punctuation.definition.computed-property.begin.bracket.square.js"],
      [2, "]", 0, "punctuation.definition.computed-property.end.bracket.square.js"],
      [3, "[", 0, "punctuation.definition.subscript.begin.bracket.square.js"],
      [3, "]", 0, "punctuation.definition.subscript.end.bracket.square.js"],
      [4, "[", 0, "punctuation.definition.array.begin.bracket.square.js"],
      [4, "]", 0, "punctuation.definition.array.end.bracket.square.js"],
      [4, ",", 0, "punctuation.separator.comma.js"],
      [4, ",", 0, "punctuation.separator.array.comma.js", false],
      [5, "(", 0, "punctuation.definition.arguments.begin.bracket.round.js"],
      [5, ")", 0, "punctuation.definition.arguments.end.bracket.round.js"],
      [7, "'", 0, "punctuation.definition.string.begin.js"],
      [7, "'", 1, "punctuation.definition.string.end.js"],
      [8, '"', 0, "punctuation.definition.string.begin.js"],
      [8, '"', 1, "punctuation.definition.string.end.js"],
      [9, "`", 0, "punctuation.definition.string.begin.js"],
      [9, "`", 1, "punctuation.definition.string.end.js"],
      [10, "/", 0, "punctuation.definition.string.begin.js"],
      [10, "/", 1, "punctuation.definition.string.end.js"],
      [11, "Namespace.Widget", 0, "entity.name.tag.jsx.js"],
      [11, "Namespace.Widget", 0, "support.other.object.js", false],
      [11, "ns:", 0, "meta.attribute-namespace.jsx.js"],
      [12, "'", 0, "punctuation.definition.string.begin.js"],
      [12, "'", 1, "punctuation.definition.string.end.js"],
      [13, '"', 0, "punctuation.definition.string.begin.js"],
      [13, '"', 1, "punctuation.definition.string.end.js"],
      [14, "`", 0, "punctuation.definition.string.begin.js"],
      [14, "`", 1, "punctuation.definition.string.end.js"],
    ];
    const descriptors = await editor.getScopeDescriptorsForBufferPositions(checks.map(positionOf));
    for (const [index, [row, text, occurrence, scope, expected = true]] of checks.entries()) {
      const scopes = descriptors[index].getScopesArray();
      assert.equal(
        scopes.includes(scope),
        expected,
        [row, text, occurrence, scope, scopes].join(" "),
      );
    }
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

    const parameterCaptures = (await rawCaptures(2, 4)).filter((capture) =>
      capture.name.startsWith("punctuation.definition.parameters."),
    );
    assert.deepEqual(
      parameterCaptures.map((capture) => capture.row),
      [3],
    );
    assert.equal(
      parameterCaptures.every((capture) => capture.row >= 2),
      true,
    );

    const argumentCaptures = (await rawCaptures(6, 8)).filter((capture) =>
      capture.name.startsWith("punctuation.definition.arguments."),
    );
    assert.deepEqual(
      argumentCaptures.map((capture) => capture.row),
      [7],
    );
    assert.equal(
      argumentCaptures.every((capture) => capture.row >= 6),
      true,
    );
  });

  it("does not duplicate comma captures inside large arrays", async () => {
    const values = Array.from({ length: 1600 }, (_, index) => index).join(",");
    await setUp(`const values = [${values}];`);

    const commaCaptures = (await rawCaptures(0, 1)).filter((capture) =>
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

    const tileCaptures = await rawCaptures(2998, 3004);
    assert.ok(tileCaptures.length <= 80);
  });

  it("bounds raw work inside a 6000-row formal-parameters parent", async () => {
    const lines = ["function benchmark("];
    for (let i = 0; i < 6000; i++) {
      lines.push(`  value_${i}${i === 5999 ? "" : ","}`);
    }
    lines.push(") {}");
    await setUp(lines.join("\r\n"));

    const tileCaptures = await rawCaptures(2998, 3004);
    assert.ok(tileCaptures.length <= 64);
    assert.equal(
      tileCaptures
        .filter((capture) => capture.name.startsWith("variable.parameter"))
        .every((capture) => capture.row >= 2998 && capture.row < 3004),
      true,
    );
  });

  it("bounds raw work inside a 6000-row template string parent", async () => {
    const lines = ["const value = `"];
    for (let i = 0; i < 6000; i++) lines.push(`  value_${i} = \${value};`);
    lines.push("`;");
    await setUp(lines.join("\r\n"));

    const tileCaptures = await rawCaptures(2998, 3004);
    assert.ok(tileCaptures.length <= 72);
    const substitutions = tileCaptures.filter((capture) =>
      capture.name.startsWith("punctuation.section.embedded."),
    );
    assert.ok(substitutions.length > 0);
    assert.equal(
      substitutions.every((capture) => capture.row >= 2998 && capture.row < 3004),
      true,
    );
  });

  it("bounds raw work inside a 6000-attribute JSX opening tag", async () => {
    const lines = ["const element = <Component"];
    for (let i = 0; i < 6000; i++) lines.push(`  property_${i}={value_${i}}`);
    lines.push(">content</Component>;");
    await setUp(lines.join("\r\n"));
    assert.equal(await editor.analyzeSyntax(inspection, "hasError"), false);

    const startRow = 2998;
    const endRow = startRow + 6;
    const tileCaptures = await rawCaptures(startRow, endRow);
    assert.ok(tileCaptures.length <= 96);
    assert.equal(
      tileCaptures
        .filter(({ name }) => !name.startsWith("meta."))
        .every(({ row }) => row >= startRow && row < endRow),
      true,
    );
  });

  it("bounds raw work inside 6000-row destructuring patterns", async () => {
    const objectLines = ["const {"];
    for (let i = 0; i < 6000; i++) objectLines.push(`  key_${i}: value_${i},`);
    objectLines.push("} = source;");
    await setUp(objectLines.join("\r\n"));

    let tileCaptures = await rawCaptures(2998, 3004);
    assert.ok(tileCaptures.length <= 100);
    assert.equal(
      tileCaptures
        .filter((capture) => capture.name.includes("assignment.destructuring"))
        .every((capture) => capture.row >= 2998 && capture.row < 3004),
      true,
    );

    const arrayLines = ["const ["];
    for (let i = 0; i < 6000; i++) arrayLines.push(`  value_${i},`);
    arrayLines.push("] = source;");
    await setUp(arrayLines.join("\r\n"));

    tileCaptures = await rawCaptures(2998, 3004);
    assert.ok(tileCaptures.length <= 64);
    assert.equal(
      tileCaptures
        .filter((capture) => capture.name.includes("assignment.destructuring"))
        .every((capture) => capture.row >= 2998 && capture.row < 3004),
      true,
    );
  });
});
