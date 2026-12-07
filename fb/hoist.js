// cari pemanggilan langsung (saat skrip dimuat) ke fungsi yang baru dideklarasikan di berkas SESUDAHNYA
const a = require('../node_modules/acorn'), wk = require('../node_modules/acorn-walk'), fs = require('fs'), path = require('path');
const dir = process.argv[2], files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const declIn = {}, asts = {};
files.forEach((f, i) => { const ast = a.parse(fs.readFileSync(path.join(dir, f), 'utf8'), { ecmaVersion: 'latest' }); asts[f] = ast;
  for (const n of ast.body) { if (n.type === 'FunctionDeclaration') declIn[n.id.name] = i; if (n.type === 'VariableDeclaration') n.declarations.forEach(d => { if (d.id.type === 'Identifier') declIn[d.id.name] = i; }); if (n.type === 'ClassDeclaration') declIn[n.id.name] = i; } });
let bad = 0;
files.forEach((f, i) => {
  const refs = new Set();
  const visit = node => wk.recursive(node, null, {
    Function() {},
    CallExpression(n, st, c) {
      if (n.callee.type === 'FunctionExpression' || n.callee.type === 'ArrowFunctionExpression') c(n.callee.body, st); else c(n.callee, st);
      for (const x of n.arguments) { if ((x.type === 'ArrowFunctionExpression' || x.type === 'FunctionExpression') && n.callee.type === 'MemberExpression' && /^(forEach|map|filter|some|every|reduce|find)$/.test(n.callee.property.name || '')) c(x.body, st); else c(x, st); } },
    Identifier(n) { refs.add(n.name); },
  });
  for (const n of asts[f].body) { if (n.type === 'FunctionDeclaration') continue; visit(n); }
  for (const r of refs) if (declIn[r] != null && declIn[r] > i) { bad++; console.log(`${f}: memakai "${r}" yang dideklarasikan di ${files[declIn[r]]}`); }
});
console.log(bad ? `${bad} masalah urutan` : 'urutan berkas aman');
