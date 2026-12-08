import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

const han = /\p{Script=Han}/u;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const json = (path) => JSON.parse(read(path));
const englishUi = json('src/i18n/en.json');

function visitSource(path, visitNode) {
  const tree = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true);
  function visit(node) {
    visitNode(node);
    ts.forEachChild(node, visit);
  }
  visit(tree);
}

function requireEnglish(catalogue, source, file) {
  if (!han.test(source)) return;
  const english = catalogue[source];
  if (!Object.hasOwn(catalogue, source) || !english?.trim() || han.test(english)) {
    console.error(`${file}: Missing English for ${JSON.stringify(source)}`);
    process.exitCode = 1;
  }
}

const guideDir = 'src/data/guides';
const catalogues = {
  guides: ['topics-core.json', 'topics-care.json', 'topics-support.json', 'media.json', 'sources.json']
    .map((file) => `${guideDir}/${file}`),
  timeline: [`${guideDir}/timeline.json`, `${guideDir}/dailyTips.ts`],
  reminders: ['src/data/babyReminders.ts'],
  schedule: ['src/data/healthSchedule.ts'],
};

for (const [group, paths] of Object.entries(catalogues)) {
  const catalogue = json(`src/i18n/${group}.en.json`);
  const check = (value, file) => {
    if (typeof value === 'string') requireEnglish(catalogue, value, file);
    else if (value && typeof value === 'object') Object.values(value).forEach((item) => check(item, file));
  };
  for (const path of paths) {
    if (path.endsWith('.json')) check(json(path), path);
    else visitSource(path, (node) => {
      if (ts.isStringLiteral(node)) check(node.text, path);
    });
  }
}

for (const file of readdirSync(new URL('../src', import.meta.url), { recursive: true })) {
  if (!/\.tsx?$/.test(file)) continue;
  const path = `src/${file}`;
  visitSource(path, (node) => {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== 't') return;
    const source = node.arguments[0];
    if (!source) return;
    if (ts.isStringLiteral(source)) requireEnglish(englishUi, source.text, path);
    if (ts.isConditionalExpression(source)) {
      for (const branch of [source.whenTrue, source.whenFalse]) {
        if (ts.isStringLiteral(branch)) requireEnglish(englishUi, branch.text, path);
      }
    }
  });
}

if (!process.exitCode) console.log('English translations cover the guides, timeline, reminders, health schedule and interface.');
