const $ = (id) => document.getElementById(id);
const api = window.definicoes;

function mostrarGuardado() {
  $('ok').classList.add('visivel');
  setTimeout(() => $('ok').classList.remove('visivel'), 1500);
}

async function guardar(dados) {
  await api.guardar(dados);
  mostrarGuardado();
  await carregar();
}

async function carregar() {
  const d = await api.obter();

  $('pasta').value = d.pastaCultos;
  $('modelo').value = d.ficheiroModelo;
  const det = $('detetado');
  if (d.detetado) {
    det.className = 'detetado';
    det.textContent = `✓ A usar: ${d.detetado.pastaCultos}  ·  modelo: ${d.detetado.modelo}`;
  } else {
    det.className = 'detetado falta';
    det.textContent = '⚠ Nenhuma pasta "Cultos" encontrada neste momento (disco desligado?).';
  }

  const sel = $('ecra');
  sel.innerHTML = '';
  const auto = new Option('Automático (segundo ecrã)', '');
  sel.add(auto);
  for (const e of d.ecras) sel.add(new Option(e.nome, String(e.id)));
  if (d.projectionDisplayId !== null && !d.ecras.some(e => e.id === d.projectionDisplayId)) {
    sel.add(new Option('Ecrã guardado (não ligado agora)', String(d.projectionDisplayId)));
  }
  sel.value = d.projectionDisplayId === null ? '' : String(d.projectionDisplayId);

  const sync = d.ultimaSincronizacao ? new Date(d.ultimaSincronizacao).toLocaleString('pt-PT') : 'nunca';
  $('offline-info').textContent = `Igreja guardada: ${d.igreja ?? '—'}. Última sincronização: ${sync}.` +
    (d.pendentes ? ` ${d.pendentes} alteração(ões) feitas offline por enviar.` : '');
  $('versao').textContent = `Versão ${d.versao}`;
  if (document.activeElement !== $('site')) $('site').value = d.sitePersonalizado ? d.site.replace(/^https:\/\//, '') : '';
  $('lja-endereco').value = d.louvorjaEndereco;
  $('lja-token').value = d.louvorjaToken;
  mostrarObs(d.obs);
}

// OBS / Streamlabs name card
function linhaUrl(url) {
  const linha = document.createElement('div');
  linha.className = 'linha';
  const campo = document.createElement('input');
  campo.type = 'text';
  campo.readOnly = true;
  campo.value = url;
  const b = document.createElement('button');
  b.textContent = 'Copiar';
  b.onclick = async () => {
    await api.copiar(url);
    b.textContent = 'Copiado ✓';
    setTimeout(() => { b.textContent = 'Copiar'; }, 1500);
  };
  linha.append(campo, b);
  return linha;
}

function mostrarObs(o) {
  $('obs-ativo').checked = o.ativo;
  $('obs-porta').value = o.porta;
  $('obs-rede').checked = o.rede;
  $('obs-nome-completo').checked = o.nomeCompleto;
  $('obs-urls').replaceChildren(...[o.url, ...o.urlsRede].map(linhaUrl));
  const r = $('obs-resultado');
  if (!o.ativo) {
    r.className = 'detetado falta';
    r.textContent = 'Desligado.';
  } else if (o.erro) {
    r.className = 'detetado falta';
    r.textContent = `⚠ ${o.erro}`;
  } else if (o.aFuncionar) {
    r.className = 'detetado';
    r.textContent = o.rede ? '✓ A funcionar, aberto aos outros computadores da rede.' : '✓ A funcionar (só neste computador).';
  } else {
    r.className = 'detetado falta';
    r.textContent = 'A arrancar…';
  }
}

$('escolher-pasta').onclick = async () => {
  const p = await api.escolherPasta();
  if (p) guardar({ pastaCultos: p });
};
$('limpar-pasta').onclick = () => guardar({ pastaCultos: '' });
$('escolher-modelo').onclick = async () => {
  const f = await api.escolherFicheiro();
  if (f) guardar({ ficheiroModelo: f });
};
$('limpar-modelo').onclick = () => guardar({ ficheiroModelo: '' });
$('ecra').onchange = (e) => guardar({ projectionDisplayId: e.target.value ? Number(e.target.value) : null });
$('logs').onclick = () => api.abrirLogs();
$('lja-endereco').onchange = (e) => guardar({ louvorjaEndereco: e.target.value });
$('lja-token').onchange = (e) => guardar({ louvorjaToken: e.target.value });
$('lja-testar').onclick = async () => {
  // Save what is typed first, in case the field still has focus
  await api.guardar({ louvorjaEndereco: $('lja-endereco').value, louvorjaToken: $('lja-token').value });
  const r = $('lja-resultado');
  r.className = 'detetado';
  r.textContent = 'A testar…';
  const t = await api.testarLouvorJA();
  r.className = t.ok ? 'detetado' : 'detetado falta';
  r.textContent = (t.ok ? '✓ ' : '⚠ ') + t.mensagem;
};
$('obs-ativo').onchange = (e) => guardar({ obsAtivo: e.target.checked });
$('obs-rede').onchange = (e) => guardar({ obsRede: e.target.checked });
$('obs-nome-completo').onchange = (e) => guardar({ obsNomeCompleto: e.target.checked });
$('obs-porta').onchange = (e) => {
  const p = Number(e.target.value);
  if (!Number.isInteger(p) || p < 1024 || p > 65535) {
    const r = $('obs-resultado');
    r.className = 'detetado falta';
    r.textContent = '⚠ A porta tem de ser um número entre 1024 e 65535.';
    return;
  }
  guardar({ obsPorta: p });
};
// Another church's installation
async function mudarSite() {
  const b = $('mudar-site');
  const res = $('site-resultado');
  b.disabled = true;
  res.className = 'detetado';
  res.textContent = 'A ligar…';
  const r = await api.mudarSite($('site').value);
  b.disabled = false;
  if (!r.ok) {
    res.className = 'detetado falta';
    res.textContent = `⚠ ${r.erro}`;
  } else if (r.reinicia) {
    b.disabled = true;
    res.textContent = `✓ Ligado a ${r.site}. O programa vai reiniciar…`;
  } else {
    res.textContent = `✓ Já está ligado a ${r.site}.`;
  }
}
$('mudar-site').onclick = mudarSite;
$('site').onkeydown = (e) => { if (e.key === 'Enter') mudarSite(); };

$('sincronizar').onclick = async () => {
  $('sincronizar').disabled = true;
  $('sincronizar').textContent = 'A sincronizar…';
  await api.sincronizar();
  $('sincronizar').disabled = false;
  $('sincronizar').textContent = 'Sincronizar agora';
  carregar();
};

carregar();
