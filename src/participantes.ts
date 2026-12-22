import { Participante, PessoaItem, ItemEscala } from './tipos';

// Who takes part in each item — same rules as the website's lib/participantes.ts.
// No Electron or Supabase here, so it can be tested on its own (tests/).

type NomeMembro = (id?: number | null) => string | undefined;

/** One row of dbEventoCargos: one person in a role (the names are joined on online fetches). */
export interface Cargo {
  funcao_id: number;
  pessoa_id?: number | null;
  pessoa_nome?: string | null;
  substituto_id?: number | null;
  membro?: { nome: string } | null;
  substituto?: { nome: string } | null;
}

export interface PessoaFuncao {
  /** Member id (to find the nickname); null for someone from outside. */
  id: number | null;
  nome: string;
}

/** Everyone who has each role, in the order of the rows. Empty places are left out. */
export function pessoasPorFuncao(cargos: Cargo[], nomeMembro: NomeMembro): Map<number, PessoaFuncao[]> {
  const mapa = new Map<number, PessoaFuncao[]>();
  for (const c of cargos) {
    const substituto = c.substituto_id ? c.substituto?.nome ?? nomeMembro(c.substituto_id) : undefined;
    const nome = substituto || c.membro?.nome || nomeMembro(c.pessoa_id) || c.pessoa_nome;
    if (!nome) continue;
    const pessoa = { id: (substituto ? c.substituto_id : c.pessoa_id) ?? null, nome };
    mapa.set(c.funcao_id, [...(mapa.get(c.funcao_id) ?? []), pessoa]);
  }
  return mapa;
}

/** Participants of an item — from the JSON column, or built from the old single-person columns. */
function participantesDoItem(item: ItemEscala, nomeMembro: NomeMembro): Participante[] {
  if (Array.isArray(item.participantes)) return item.participantes;
  if (item.pessoa_id || item.pessoa_nome) {
    return [{
      pessoa_id: item.pessoa_id ?? null,
      nome: item.membro?.nome ?? nomeMembro(item.pessoa_id) ?? item.pessoa_nome ?? null,
      substituto_id: item.substituto_id ?? null,
      substituto_nome: item.substituto?.nome ?? nomeMembro(item.substituto_id) ?? null,
    }];
  }
  return [];
}

/**
 * Everyone in the item. A link to a role gives everyone who has it. When several
 * participants link to the same role (e.g. "canta" and "piano", both Louvor), each
 * takes one person and the last takes the rest.
 */
export function pessoasDoItem(
  item: ItemEscala, porFuncao: Map<number, PessoaFuncao[]>, nomeMembro: NomeMembro, alcunhas: Map<number, string>,
): PessoaItem[] {
  const lista = participantesDoItem(item, nomeMembro);
  return lista.flatMap((p, i) => {
    let pessoas: { id?: number | null; nome?: string | null }[];
    if (p.funcao_id) {
      const antes = lista.slice(0, i).filter(x => x.funcao_id === p.funcao_id).length;
      const ultimo = !lista.slice(i + 1).some(x => x.funcao_id === p.funcao_id);
      pessoas = (porFuncao.get(p.funcao_id) ?? []).slice(antes, ultimo ? undefined : antes + 1);
    } else {
      pessoas = [p.substituto_id ? { id: p.substituto_id, nome: p.substituto_nome } : { id: p.pessoa_id, nome: p.nome }];
    }
    return pessoas.flatMap(({ id, nome }) => (nome
      ? [{ nome, papel: p.papel || null, alcunha: (id && alcunhas.get(id)) || null }]
      : []));
  });
}

/** Text shown for a person, e.g. "Ana (canta)". */
export const textoPessoa = (p: PessoaItem) => (p.papel ? `${p.nome} (${p.papel})` : p.nome);
