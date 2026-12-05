import { app, autoUpdater, dialog, shell } from 'electron';
import { AUTO_UPDATE_ENABLED, PAGINA_TRANSFERENCIA, ULTIMA_VERSAO_API, UPDATE_SERVER_URL, USE_DEV } from './config';
import { gravar, ler } from './store';
import { atualizarUi, avisar, ctx, viva } from './contexto';

const INTERVALO = 4 * 60 * 60 * 1000;

/** Set while the user asked for a check from the menu — only then do we answer with dialogs. */
let verificacaoManual = false;
let avisoPendente = false;

function avisarAtualizacaoPronta() {
  // Never interrupt a projection — wait until it closes.
  if (viva(ctx.presentationWindow)) {
    avisoPendente = true;
    return;
  }
  avisoPendente = false;
  avisar('Atualização pronta', `A versão ${ctx.atualizacaoPronta} fica instalada da próxima vez que abrir o programa.`);
}

/** Call when the projection closes, to deliver a notice that was held back. */
export function aoFecharProjecao() {
  if (avisoPendente && ctx.atualizacaoPronta) avisarAtualizacaoPronta();
}

/**
 * Squirrel downloads updates in the background and applies them on the next
 * start, so there is no need to interrupt anyone: we only show a quiet
 * notification and a "Reiniciar para atualizar" menu item.
 */
// ---------------------------------------------------------------------------
// Mac (and Linux): no automatic updates — tell the user when a new version exists
// ---------------------------------------------------------------------------

/** "1.10.0" > "1.9.2" */
export function versaoMaior(a: string, b: string): boolean {
  const pa = a.split('.').map(n => parseInt(n) || 0);
  const pb = b.split('.').map(n => parseInt(n) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

async function ultimaVersao(): Promise<string> {
  const r = await fetch(ULTIMA_VERSAO_API, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  const d = await r.json() as { tag_name?: string };
  return String(d.tag_name || '').replace(/^v/, '');
}

async function oferecerTransferencia(versao: string) {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: 'Nova versão',
    message: `Há uma nova versão do Liturgia IASD (${versao}).`,
    detail: `Tem a ${app.getVersion()}. No Mac a atualização é manual: transfira o ficheiro .dmg da página que vai abrir e arraste a app para Aplicações, substituindo a antiga.`,
    buttons: ['Abrir página de transferência', 'Mais tarde'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) shell.openExternal(PAGINA_TRANSFERENCIA);
}

async function verificarVersaoManual(manual: boolean) {
  try {
    const versao = await ultimaVersao();
    if (!versaoMaior(versao, app.getVersion())) {
      if (manual) dialog.showMessageBox({ type: 'info', title: 'Atualizações', message: 'Já tem a versão mais recente.' });
      return;
    }
    // Automatic check: ask only once per version, and never over a projection
    if (!manual && (ler('versaoAvisada') === versao || viva(ctx.presentationWindow))) return;
    gravar('versaoAvisada', versao);
    await oferecerTransferencia(versao);
  } catch (e) {
    console.error('Erro ao verificar a versão:', e);
    if (manual) dialog.showMessageBox({ type: 'warning', title: 'Atualizações', message: 'Não foi possível verificar se há uma versão nova.', detail: (e as Error).message });
  }
}

export function iniciarAtualizacoes() {
  if (!AUTO_UPDATE_ENABLED && !USE_DEV && process.platform !== 'win32') {
    setTimeout(() => verificarVersaoManual(false), 15000);
    return;
  }
  if (!AUTO_UPDATE_ENABLED) {
    console.log('Atualizações automáticas desativadas (modo dev ou não-Windows).');
    return;
  }

  autoUpdater.setFeedURL({ url: UPDATE_SERVER_URL });

  autoUpdater.on('update-available', () => {
    console.log('Atualização disponível — a transferir em segundo plano.');
    if (verificacaoManual) {
      verificacaoManual = false;
      dialog.showMessageBox({ type: 'info', title: 'Atualização disponível', message: 'Há uma nova versão. Está a ser transferida em segundo plano; será avisado quando estiver pronta.' });
    }
  });

  autoUpdater.on('update-not-available', () => {
    console.log('A aplicação está atualizada.');
    if (verificacaoManual) {
      verificacaoManual = false;
      dialog.showMessageBox({ type: 'info', title: 'Atualizações', message: 'Já tem a versão mais recente.' });
    }
  });

  autoUpdater.on('update-downloaded', (_e, _notas, nome) => {
    console.log('Atualização transferida:', nome);
    ctx.atualizacaoPronta = nome || 'nova';
    atualizarUi();
    avisarAtualizacaoPronta();
  });

  autoUpdater.on('error', (erro) => {
    console.error('Erro nas atualizações:', erro);
    if (verificacaoManual) {
      verificacaoManual = false;
      dialog.showMessageBox({ type: 'warning', title: 'Atualizações', message: 'Não foi possível verificar se há atualizações.', detail: erro.message });
    }
  });

  setTimeout(() => autoUpdater.checkForUpdates(), 10000);
  setInterval(() => autoUpdater.checkForUpdates(), INTERVALO);
}

export function verificarAtualizacoesManual() {
  if (!AUTO_UPDATE_ENABLED && process.platform !== 'win32') {
    verificarVersaoManual(true);
    return;
  }
  if (!AUTO_UPDATE_ENABLED) {
    dialog.showMessageBox({ type: 'info', title: 'Atualizações', message: 'As atualizações automáticas só existem na versão instalada para Windows.' });
    return;
  }
  if (ctx.atualizacaoPronta) {
    dialog.showMessageBox({ type: 'info', title: 'Atualizações', message: `A versão ${ctx.atualizacaoPronta} já foi transferida. Reinicie o programa para a usar.` });
    return;
  }
  verificacaoManual = true;
  autoUpdater.checkForUpdates();
}

export function reiniciarParaAtualizar() {
  ctx.aSair = true;
  autoUpdater.quitAndInstall();
}
