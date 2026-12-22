# Liturgia IASD Desktop

Wrapper Electron para a aplicação de gestão de liturgia da IASD, permitindo uma experiência nativa com suporte avançado para projeção multi-janela.

## 🚀 Funcionalidades

- **Painel de Controlo Nativo**: Interface otimizada para gestão da liturgia em tempo real.
- **Suporte Multi-Monitor**: Projeção direta em ecrãs secundários (projetores/TVs) sem molduras e em ecrã total.
- **Deteção Automática de Escala**: Identifica automaticamente qual o culto aberto através da URL e sincroniza com o Supabase.
- **Automação de PowerPoint**: Criação e abertura automática de apresentações PowerPoint em discos externos.
- **Deteção de Monitores**: Identifica automaticamente novos monitores conectados.
- **Persistência**: Lembra-se da configuração de ecrã preferida para projeção e da posição das janelas.
- **Menu Integrado**: Botão dinâmico "Culto" que aparece apenas quando há uma escala carregada.
- **Ecrã de projeção em falta**: Se o projetor escolhido não estiver ligado, abre noutro ecrã e avisa (sem janelas modais).
- **Atualizações discretas**: Transferidas em segundo plano e instaladas no próximo arranque; nunca interrompem a projeção.
- **Modo offline completo**: Guarda só a igreja aberta por último; permite correr o culto (controlo + projeção local) sem internet e envia as alterações quando a ligação voltar.
- **Definições** (Ficheiro › Definições…): pasta dos cultos, modelo do PowerPoint, ecrã de projeção e LouvorJA.
- **Tocar no LouvorJA**: no controlo, quando o item no ar tem música, o botão ▶ abre-a no LouvorJA pela API HTTP (no LouvorJA: Menu do Programa › Transmitir › Conectar Servidor; funciona com a API v1 do LouvorJA 26.11 e com a v2). Procura pelo número e pelo título do hino; se houver várias versões, deixa escolher e lembra a escolha.
- **Cartão de nome no OBS/Streamlabs**: no controlo, a secção "Cartão no OBS" mostra o nome de quem está a falar (lower third) na transmissão. Só aparece quando se carrega num nome (ou se escreve um à mão) e só desaparece com "Esconder", Esc ou o temporizador opcional; mudar de item na liturgia não mexe no cartão. Usa as cores da projeção da igreja. Ver [Cartão de nome no OBS](#-cartão-de-nome-no-obs--streamlabs).
- **Bandeja do sistema e registos**: ícone junto ao relógio e registos em `%APPDATA%\<app>\logs` (Ajuda › Abrir pasta de registos).
- **Windows e Mac**: ver [Mac](#-mac).

## 🍎 Mac

Cada release tem também `LiturgiaIASD-mac-arm64.dmg` (Macs com chip Apple: M1, M2, M3, M4…) e
`LiturgiaIASD-mac-x64.dmg` (Macs com Intel). São compilados no GitHub pelo workflow
[`.github/workflows/mac.yml`](.github/workflows/mac.yml) sempre que se publica uma release.

**Instalar:** abrir o `.dmg` e arrastar **Liturgia IASD** para **Aplicações**. A app não é assinada pela Apple, por isso
na primeira vez o macOS recusa abri-la: ir a **Definições do Sistema › Privacidade e Segurança**, descer até à mensagem
sobre o Liturgia IASD e carregar em **Abrir mesmo assim** (só é preciso uma vez).
Se o Mac disser que a app "está danificada", correr no Terminal:
`xattr -dr com.apple.quarantine "/Applications/Liturgia IASD.app"`.

**Diferenças em relação ao Windows:**
- Sem atualizações automáticas: ao arrancar (e em Ajuda › Verificar atualizações) avisa quando há versão nova e abre a página para transferir.
- As Definições estão no menu **Liturgia IASD › Definições…** (⌘,) e também em Ficheiro.
- O disco com as pastas `Cultos` e `Modelo` é procurado em `/Volumes`. O LouvorJA é para Windows: no Mac só serve se correr noutro computador na rede.

Para compilar só para testar: GitHub › Actions › **Versão para Mac** › Run workflow (com a tag vazia, os `.dmg` ficam em *Artifacts*).

## 🗂️ Estrutura do código (`src/`)

| Ficheiro | O que faz |
|---|---|
| `main.ts` | Arranque, eventos do Squirrel, IPC |
| `janelas.ts` | Painel, projeção (escolha do ecrã), controlo, definições, modo online/offline |
| `estado-culto.ts` | Culto aberto, comandos anterior/próximo, fila de alterações offline |
| `participantes.ts` | Quem aparece em cada item (várias pessoas por função), com a mesma regra do site; testes em `tests/` (`npm test`) |
| `offline-sync.ts` | Cópia offline da igreja escolhida |
| `powerpoint.ts` | Pasta do dia e ficheiro `.pptx` |
| `louvorja.ts` | Procurar e abrir/fechar músicas no LouvorJA (API v2) |
| `ligacao.ts` | Site/Supabase da igreja (Definições › Igreja / site, via `/api/ligacao` do site) |
| `obs.ts` | Servidor HTTP local do cartão de nome para o OBS/Streamlabs (`/overlay`, `/eventos`, `/estado`) |
| `updater.ts` / `menu.ts` / `logger.ts` / `store.ts` | Atualizações, menu + bandeja, registos, persistência |
| `offline/` | Página offline (`index.html`) e projeção offline (`present.html`) |

## 🎥 Cartão de nome no OBS / Streamlabs

A app serve uma página transparente em `http://127.0.0.1:7171/overlay` (porta em Ficheiro › Definições… › OBS / Streamlabs).

- **OBS Studio:** Fontes › **+** › **Navegador** › URL `http://127.0.0.1:7171/overlay`, largura e altura iguais às da cena (normalmente 1920×1080). Não mude o tamanho esticando a fonte na cena: use as propriedades da fonte, senão fica desfocado.
- **Streamlabs Desktop:** **+ Fonte** › **Browser Source** › o mesmo URL, 1920×1080.
- Ponha a fonte **no topo da cena**, para ficar por cima da câmara.
- O cartão ajusta-se ao tamanho da fonte e pode ocupar toda a largura menos uma margem; um nome que não caiba fica com a letra mais pequena (até metade) em vez de "…".
- Quem tiver **alcunha** no site (Membros) aparece no cartão com a alcunha. Os outros: os botões das pessoas põem no cartão só o primeiro e o último nome ("Daniel Oliveira Pereira" → "Daniel Pereira"; "João dos Santos", "Maria Sousa e Silva", "João Silva Filho" e títulos como "Pr." ficam corretos). Para o nome todo: Definições › OBS / Streamlabs › "Mostrar o nome completo". O nome escrito à mão vai sempre tal como está.
- Opcional no URL: `?pos=esquerda|centro|direita` e `?escala=1.0` (ex.: `/overlay?pos=direita&escala=0.8`).
- OBS noutro computador: ative "Permitir outros computadores na rede" nas Definições e use o URL com o IP que aparece lá (o Windows pode pedir para autorizar a app na firewall).

O servidor só lê: nenhum endereço HTTP mostra ou esconde o cartão, isso faz-se só no controlo. Se a app fechar, o cartão desaparece da transmissão ao fim de 5 s. `/estado` devolve o estado atual em JSON (útil para depurar).

## 🛠️ Instalação e Desenvolvimento

### Pré-requisitos
- [Node.js](https://nodejs.org/) (versão 18 ou superior recomendada)
- Git

### Configuração Inicial
```bash
# Instalar dependências
npm install
```

### Comandos Disponíveis

#### Desenvolvimento
- **`npm run dev`**: Inicia o servidor Next.js e abre a aplicação Electron
  - Ideal para testar mudanças em tempo real
  - Usa `http://localhost:3000`

- **`npm start`**: Compila TypeScript e inicia a aplicação
  - Usa a URL de produção (Vercel)
  - Sem hot-reload

- **`npm run build`**: Apenas compila o código TypeScript
  - Não cria executável

#### Distribuição

- **`npm run pack`**: Empacota a aplicação sem criar instalador
  - Gera apenas os arquivos da aplicação

- **`npm run dist`**: 🎯 **Cria o instalador final para distribuição**
  - **Windows** (executar no Windows):
    - ✅ `LiturgiaIASD-[version] Setup.exe` - Instalador Squirrel
    - ✅ `.zip` - Versão portátil
    - 📁 Localização: `out/make/squirrel.windows/x64/` e `out/make/zip/win32/x64/`
  
  - **Mac** (executar no Mac):
    - ✅ `Liturgia IASD-[version].dmg` - Instalador DMG
    - ✅ `.zip` - Versão portátil
    - 📁 Localização: `out/make/dmg/x64/` e `out/make/zip/darwin/x64/`

### 📦 Compilação para Diferentes Plataformas

#### Para Windows (no Windows)
```bash
npm run dist
```
**Requisitos:**
- Node.js instalado
- Ícone: `build/icon.ico` ✅ (já existe)

#### Para Mac (no Mac)
```bash
npm run dist
```
**Requisitos:**
- Node.js instalado
- Xcode Command Line Tools: `xcode-select --install`
- Ícone: `build/icon.icns` ⚠️ (precisa ser criado)

**Como criar icon.icns:**
```bash
# No Mac, a partir do icon.png
mkdir icon.iconset
sips -z 16 16     build/icon.png --out icon.iconset/icon_16x16.png
sips -z 32 32     build/icon.png --out icon.iconset/icon_16x16@2x.png
sips -z 32 32     build/icon.png --out icon.iconset/icon_32x32.png
sips -z 64 64     build/icon.png --out icon.iconset/icon_32x32@2x.png
sips -z 128 128   build/icon.png --out icon.iconset/icon_128x128.png
sips -z 256 256   build/icon.png --out icon.iconset/icon_128x128@2x.png
sips -z 256 256   build/icon.png --out icon.iconset/icon_256x256.png
sips -z 512 512   build/icon.png --out icon.iconset/icon_256x256@2x.png
sips -z 512 512   build/icon.png --out icon.iconset/icon_512x512.png
sips -z 1024 1024 build/icon.png --out icon.iconset/icon_512x512@2x.png
iconutil -c icns icon.iconset -o build/icon.icns
rm -rf icon.iconset
```

**⚠️ Nota sobre Cross-Compilation:**
- Não é possível compilar para Mac no Windows (e vice-versa) sem configuração adicional complexa
- Para distribuir em ambas plataformas:
  - Execute `npm run dist` no Windows → gera `.exe`
  - Execute `npm run dist` no Mac → gera `.dmg`

## 📦 Estrutura do Projeto

- `src/main.ts`: Lógica principal do Electron (gestão de janelas e ecrãs).
- `src/preload.ts`: Script de ponte seguro para exposição de APIs ao frontend.
- `build/`: Ativos de build (ícones e imagens).
- `forge.config.js`: Configuração do Electron Forge para packaging.

## 🌐 Integração
A aplicação aponta por defeito para:
- Desenvolvimento: `http://localhost:3000`
- Produção: `https://liturgia-iasd.vercel.app` (Abrantes, Tomar, Entroncamento)

Outras igrejas têm o seu próprio site e Supabase: em **Ficheiro › Definições… › Igreja / site** escreve-se o endereço do site
(ex.: `liturgia-lisboa.vercel.app`). A app pede ao site o Supabase em `/api/ligacao`, apaga a cópia offline e reinicia.
Vazio = site original. Guia completo: `NOVA-IGREJA.md` no repositório do site.

## 🔄 Auto-Update (Atualizações Automáticas)

A aplicação inclui um sistema de **auto-update** integrado usando Squirrel.Windows:

### ✨ Funcionalidades
- ✅ Verificação automática de atualizações (startup + a cada 4 horas)
- ✅ Download e instalação em background
- ✅ Notificação ao usuário quando pronto
- ✅ Verificação manual via menu: **Ajuda > Verificar Atualizações**
- ✅ Delta updates (baixa apenas diferenças entre versões)

### 📦 Como Funciona
```
App inicia → Verifica servidor → Nova versão? → Baixa em background → 
Notifica usuário → Reinicia → Atualizado! ✅
```

### ⚙️ Configuração
Para habilitar auto-updates em produção:

1. **Hospedar arquivos de update** (após `npm run dist`):
   - `RELEASES` (metadados)
   - `liturgia-iasd-[version]-full.nupkg` (pacote)

2. **Configurar URL no código** (`src/main.ts`):
   ```typescript
   const UPDATE_SERVER_URL = 'https://seu-servidor.com/updates';
   ```

3. **Opções de hospedagem:**
   - GitHub Releases (recomendado - grátis)
   - Vercel/Netlify
   - Servidor próprio

📖 **Guia completo:** Veja [AUTO_UPDATE_GUIDE.md](./AUTO_UPDATE_GUIDE.md) para instruções detalhadas.

## �️ Automação de PowerPoint

A aplicação permite a abertura ultra-rápida do PowerPoint do culto com um clique:

### Como Funciona
1. **Deteção**: Ao entrar numa escala (ex: `.../liturgia/evento/54`), a aplicação identifica a data do culto via Supabase.
2. **Menu**: Pressione `Alt` para ver o menu **"Culto > Abrir PowerPoint"**.
3. **Processamento**:
   - Procura um disco externo com as pastas `Cultos` e `Modelo`.
   - Se o ficheiro não existir, cria a pasta do dia e copia o modelo padrão.
   - Abre o ficheiro imediatamente no PowerPoint.

### Estrutura Necessária no Disco Externo
- `Modelo\`
  - `Apresentação para o Culto - Modelo.pptx` (Template base)
- `Cultos\` (A aplicação criará as subpastas aqui)

### Regras de Nomenclatura
- **Pasta:** `Cultos\{Ano}\{Mês}\{Dia}\`
  - Ex: `D:\Cultos\2026\Fevereiro\14\`
- **Ficheiro:** `DD-MM-AAAA.pptx`
  - Ex: `14-02-2026.pptx`
