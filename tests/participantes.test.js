// Who appears in each item (npm test). Made-up names only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pessoasDoItem, pessoasPorFuncao, textoPessoa } = require('../dist/participantes');

const MEMBROS = new Map([[1, 'Ana Exemplo'], [2, 'Bia Exemplo'], [3, 'Caio Exemplo'], [4, 'Duarte Exemplo']]);
const nomeMembro = (id) => MEMBROS.get(id);
const LOUVOR = 8, DIACONOS = 9, PREGADOR = 5;

const item = (dados) => ({ id: 1, evento_id: 1, ordem: 1, titulo: 'Momento', tipo: 'responsabilidade', ...dados });
const pessoas = (dados, cargos, alcunhas = new Map(), membro = nomeMembro) =>
  pessoasDoItem(item(dados), pessoasPorFuncao(cargos, membro), membro, alcunhas);
const textos = (...args) => pessoas(...args).map(textoPessoa);

const louvor = [{ funcao_id: LOUVOR, pessoa_id: 1 }, { funcao_id: LOUVOR, pessoa_id: 2 }];
const diaconos = [1, 2, 3, 4].map(pessoa_id => ({ funcao_id: DIACONOS, pessoa_id }));

test('uma função com 2 ou com 4 pessoas mostra todas, pela ordem das linhas', () => {
  const cargos = [diaconos[0], louvor[0], diaconos[1], diaconos[2], louvor[1], diaconos[3]];
  assert.deepEqual(textos({ participantes: [{ funcao_id: LOUVOR }] }, cargos), ['Ana Exemplo', 'Bia Exemplo']);
  assert.deepEqual(textos({ participantes: [{ funcao_id: DIACONOS }] }, cargos), [...MEMBROS.values()]);
});

test('participantes ligados à mesma função repartem as pessoas e o último fica com o resto', () => {
  const participantes = [{ funcao_id: DIACONOS, papel: 'porta' }, { nome: 'Convidada' }, { funcao_id: DIACONOS, papel: 'sala' }];
  assert.deepEqual(textos({ participantes }, diaconos),
    ['Ana Exemplo (porta)', 'Convidada', 'Bia Exemplo (sala)', 'Caio Exemplo (sala)', 'Duarte Exemplo (sala)']);
});

test('mais participantes do que pessoas: os que sobram não aparecem', () => {
  const participantes = [{ funcao_id: LOUVOR }, { funcao_id: LOUVOR }, { funcao_id: LOUVOR }];
  assert.deepEqual(textos({ participantes }, louvor), ['Ana Exemplo', 'Bia Exemplo']);
});

test('lugares vazios não contam e quem é de fora aparece', () => {
  const cargos = [{ funcao_id: LOUVOR }, { funcao_id: LOUVOR, pessoa_id: 1 }, { funcao_id: LOUVOR, pessoa_nome: 'Convidada' }];
  assert.deepEqual(textos({ participantes: [{ funcao_id: LOUVOR, papel: 'canta' }, { funcao_id: LOUVOR, papel: 'piano' }] }, cargos),
    ['Ana Exemplo (canta)', 'Convidada (piano)']);
  assert.deepEqual(textos({ participantes: [{ funcao_id: PREGADOR }] }, cargos), []);
});

test('cada pessoa com a sua alcunha; o substituto com a dele', () => {
  const alcunhas = new Map([[2, 'Bi'], [3, 'Cá'], [4, 'Du']]);
  const cargos = [{ funcao_id: LOUVOR, pessoa_id: 1 }, { funcao_id: LOUVOR, pessoa_id: 2, substituto_id: 3 }, { funcao_id: LOUVOR, pessoa_id: 4 }];
  assert.deepEqual(pessoas({ participantes: [{ funcao_id: LOUVOR }] }, cargos, alcunhas), [
    { nome: 'Ana Exemplo', papel: null, alcunha: null },
    { nome: 'Caio Exemplo', papel: null, alcunha: 'Cá' },
    { nome: 'Duarte Exemplo', papel: null, alcunha: 'Du' },
  ]);
});

test('online: os nomes vêm com as linhas', () => {
  const cargos = [
    { funcao_id: LOUVOR, pessoa_id: 1, membro: { nome: 'Ana Exemplo' }, substituto: null },
    { funcao_id: LOUVOR, pessoa_id: 2, membro: { nome: 'Bia Exemplo' }, substituto_id: 3, substituto: { nome: 'Caio Exemplo' } },
  ];
  assert.deepEqual(textos({ participantes: [{ funcao_id: LOUVOR }] }, cargos, new Map(), () => undefined), ['Ana Exemplo', 'Caio Exemplo']);
});

test('cultos antigos: uma pessoa por função ou só nas colunas antigas', () => {
  const cargos = [{ funcao_id: PREGADOR, pessoa_id: 1 }];
  assert.deepEqual(textos({ participantes: [{ funcao_id: PREGADOR }, { nome: 'Bia Exemplo', papel: 'canta' }, {}] }, cargos), ['Ana Exemplo', 'Bia Exemplo (canta)']);
  assert.deepEqual(textos({ pessoa_id: 1 }, []), ['Ana Exemplo']);
  assert.deepEqual(textos({ pessoa_id: 1, substituto_id: 2 }, []), ['Bia Exemplo']);
  assert.deepEqual(textos({ pessoa_nome: 'Convidada' }, []), ['Convidada']);
  assert.deepEqual(textos({}, cargos), []);
});
