const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const exportsModel={};new Function('exports',ts.transpileModule(fs.readFileSync('lib/task-readable-text.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exportsModel);
const {taskReadableText}=exportsModel;
const restore=blocks=>blocks.map(block=>block.source).join('');

test('presentation parsing preserves every source character, line ending, number and emoji',()=>{
 for(const source of ['', '  ', '\n', '\r\n', 'Título\r\n\r\n1) 🎬 Gravar.\r\n2) Rever.\r\n', '\t- Um\n  continuação\n\nFim.', '😀 Ação\n • pão\rQuantidade: 1.25 kg\r\n\r\n'])assert.equal(restore(taskReadableText(source)),source);
});

test('explicit paragraphs, headings and ordered or bulleted steps receive distinct blocks',()=>{
 const source='Preparar o material.\n\nIngredientes:\n- 120 g de frango\n- 1 wrap\n\nPreparação:\n1) Separar os ingredientes.\n2) Gravar os planos.\n  Manter o enquadramento.\n\nConfirmar o vídeo.';
 const blocks=taskReadableText(source),visible=blocks.filter(block=>block.kind!=='gap');
 assert.deepEqual(visible.map(block=>block.kind),['paragraph','heading','list','heading','list','paragraph']);
 assert.equal(visible[2].ordered,false);assert.deepEqual(visible[2].items.map(item=>item.marker),['-','-']);
 assert.equal(visible[4].ordered,true);assert.equal(visible[4].items[1].content,'Gravar os planos.\n  Manter o enquadramento.');assert.equal(restore(blocks),source);
});

test('ordinary prose, times, decimals and URLs are never turned into invented steps or headings',()=>{
 const prose='Às 18:00 preparar 1.25 kg. A versão 2.1 mantém-se. Ver https://exemplo.pt/1.2?passo=3.0. Depois, confirmar.\nhttps://exemplo.pt/:\n12:30\n2026. Foi o ano indicado.\n-2 graus não é um item.';
 const blocks=taskReadableText(prose);assert.equal(blocks.length,1);assert.equal(blocks[0].kind,'paragraph');assert.equal(blocks[0].source,prose);
});

test('single newlines preserve prose, and only explicit line-start markers create lists',()=>{
 const prose='Ler a proposta.\nPreparar uma resposta, sem inferir envio.\nConfirmar com João Pedro.';
 assert.deepEqual(taskReadableText(prose),[{kind:'paragraph',source:prose}]);
 const mixed=taskReadableText('1. Primeiro\n2. Segundo\nTexto normal.\n• Material\n* Referência');
 assert.deepEqual(mixed.map(block=>block.kind),['list','paragraph','list']);assert.equal(mixed[0].items.length,2);assert.equal(mixed[2].items.length,2);
});

test('HTML, scripts and Markdown remain literal content; no executable representation is produced',()=>{
 const source='<script>globalThis.pwned=true</script>\n<img src=x onerror=alert(1)>\n\n[Nome](javascript:alert(1))\n# Título literal';
 assert.equal(restore(taskReadableText(source)),source);assert(taskReadableText(source).every(block=>block.kind==='paragraph'||block.kind==='gap'));
});
