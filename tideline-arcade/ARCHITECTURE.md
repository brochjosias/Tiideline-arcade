# Architecture

## Integração entre React e PixiJS

React controla a navegação entre menu, opções, carregamento, partida e resultado. Também renderiza formulários, abas, tabelas de ranking e histórico, HUD semântico e diálogo de pausa.

PixiJS renderiza a arena de combate: água, ilhas, navios, indicadores de vida, projéteis e explosões. `PixiArena` cria uma aplicação Pixi por partida ativa e a destrói ao desmontar a tela. A inicialização é assíncrona e o cleanup também cobre a montagem e desmontagem adicionais do React Strict Mode.

A arena usa um mundo lógico fixo de 1280 × 720. Um `ResizeObserver` redimensiona e centraliza o mundo no canvas, mantendo as coordenadas e regras de colisão iguais em desktop e mobile. O canvas respeita a densidade de pixels do dispositivo, limitada para controlar o custo de renderização.

`Assets` carrega as texturas de jogador, inimigos, projétil e explosões antes de começar. As texturas são reutilizadas entre partidas. Se o carregamento falhar, a partida não inicia e a interface permite tentar novamente.

## Ciclo da simulação

`GameSimulation`, em `src/game/simulation.ts`, mantém o estado contínuo do combate sem depender do React ou do PixiJS. Ele controla jogador, inimigos, projéteis, explosões, vida, pontuação, cronômetro e cooldowns.

A simulação avança em passos de tempo de até 50 ms. O tempo acumulado por atualização do ticker é limitado e dividido em passos menores quando necessário. Isso reduz a dependência da taxa de quadros para movimentação, dano, spawns e cooldowns.

O ticker do PixiJS atualiza as posições e aparências dos objetos em cada frame. O React recebe apenas snapshots compactos do HUD algumas vezes por segundo, sem renderização React por frame. A pausa interrompe as chamadas à simulação e suspende cronômetro, cooldowns, movimento e spawns.

Uma partida recebe um snapshot tipado da configuração vigente. Os valores de balanceamento ficam centralizados em `src/game/config.ts`, incluindo duração, intervalo e distribuição dos spawns, vida, velocidades, dano, alcance e cooldowns. As Options expõem duração de 60 a 180 segundos e intervalo de spawn de 1 a 30 segundos.

## Input, inimigos e colisões

`GameInputController` é criado apenas durante a partida. Ele converte teclas pressionadas em comandos mantidos e os controles de toque usam os mesmos comandos. O estado de input é limpo ao pausar, perder foco, abandonar ou desmontar a partida, evitando movimento acumulado ao retomar.

Os spawns usam uma seed para tornar a seleção reproduzível nos testes. Chasers e Shooters alternam. O sistema tenta pontos nas bordas que estejam fora das ilhas e suficientemente afastados do jogador.

Navios e ilhas usam colisões circulares. O movimento resolve os eixos X e Y separadamente, permitindo deslizar ao longo de obstáculos sem atravessá-los. Projéteis avançam por velocidade e tempo de vida; ao atingir arena, ilha ou alvo, aplicam dano uma única vez e são removidos. Projéteis também são removidos ao expirar ou sair dos limites.

Inimigos sem vida são removidos da simulação para que parem de disparar, causar dano e participar de colisões. O Chaser explode ao colidir com o jogador, causa dano e não concede pontos. Pontos são concedidos uma vez quando o jogador destrói um inimigo.

A pausa manual e a perda de foco interrompem a simulação. O jogo exige uma ação explícita para retomar.

## Áudio e feedback

`src/game/audio.ts` reproduz os WAVs fornecidos para disparos, impactos, explosões, pausa, retomada e encerramento. O loop de ambiente marítimo toca durante a partida. A opção de áudio persiste em `localStorage`.

A reprodução é solicitada em ações do usuário ou em eventos observados pela arena. Restrições de autoplay do navegador são capturadas e não interrompem a partida. O perfil de áudio é desligado por padrão apenas nos testes de desempenho.

## Persistência local

A partida ativa existe apenas na memória. Recarregar a página ou sair da tela de combate descarta a simulação em andamento. Uma partida abandonada não é enviada ao ranking nem ao histórico.

O navegador mantém os dados nas seguintes chaves versionadas:

- `tideline.options.v1`: duração e intervalo de spawn.
- `tideline.last-match.v1`: último resultado concluído e estado do registro.
- `tideline.confirmed-matches.v1`: registros confirmados pelo mock local.
- `tideline.pending-matches.v1`: envios aguardando confirmação ou nova tentativa.
- `tideline.network-scenario.v1`: cenário e seed de latência.
- `tideline.audio-enabled.v1`: preferência de áudio.
- `tideline.network-reset.v1`: versão do estado inicial do mock.

O armazenamento é local ao perfil do navegador; não é um ranking compartilhado entre usuários.

## Contratos, APIs e cache

Os contratos tipados estão em `src/data/contracts.ts`. Cada `MatchRecord` inclui `matchId`, jogador, data, pontuação, duração efetiva, motivo do encerramento e configuração usada. A resposta paginada contém itens, número da página, tamanho e total.

Axios acessa:

- `GET /api/ranking`
- `GET /api/history`
- `POST /api/matches`

O cliente Axios tem timeout configurado. MSW intercepta essas chamadas no navegador, tanto em desenvolvimento quanto na build publicada. Os handlers, fixtures e contratos são compartilhados.

TanStack Query mantém consultas separadas para ranking e histórico, com cache por página e configuração. O ranking considera apenas partidas com a mesma duração e intervalo de spawn, depois ordena por pontuação, data mais antiga, ID do jogador e ID da partida. O histórico mostra os registros do jogador atual, em ordem cronológica decrescente. Ao registrar uma partida, as duas consultas são invalidadas. Erros dessas APIs ficam restritos às abas e não impedem iniciar uma partida ou abrir Options.

## Registro pendente e idempotência

Ao encerrar uma partida, o cliente cria um `matchId` estável e grava o resultado no outbox local antes do primeiro POST. O mock grava o registro confirmado antes de responder. Um reenvio com o mesmo ID devolve o registro já salvo em vez de criar outra linha.

Se o cliente sofrer timeout depois de o mock salvar a partida, o item permanece pendente e pode ser reenviado após refresh. O mesmo fluxo permite recuperar registros quando o serviço está indisponível. O jogador pode iniciar outra partida enquanto há registros pendentes. Ao iniciar o app, os pendentes também podem ser reenviados.

## Testabilidade e profiling

Os testes de combate usam `?e2e=1` em desenvolvimento para controlar o relógio da simulação e inspecionar estado sem substituir as regras, inputs, colisões ou renderização reais. A falha de asset reproduzível também é restrita ao ambiente de desenvolvimento.

`pnpm profile` gera uma build de profiling separada, com instrumentação de contagem de entidades habilitada por `?profile=1`. Nessa build, a vida do jogador é elevada apenas para manter a medição de três minutos ativa; a build normal não inclui esse ajuste.

## Limitações conhecidas e decisões

- Os mocks e registros pertencem ao armazenamento local do navegador; não há backend remoto.
- O site precisa ser servido em HTTPS ou localhost para que o service worker do MSW seja registrado.
- A licença dos assets fornecidos não está explícita no repositório de origem. `LICENSES.md` registra a procedência e essa incerteza; a licença não foi presumida.
- No Chromium headless e hardware usados no perfil registrado, a média foi 16,99 FPS, abaixo do alvo de 60 FPS, com p95 de 66,7 ms entre frames. É necessário repetir a medição no ambiente de avaliação e investigar o caminho gráfico/GPU.
- O heap JavaScript pós-GC aumentou 0,67 MiB ao longo de cinco ciclos. Essa amostra curta não prova vazamento, mas também não mostra estabilização; uma medição mais longa é recomendada.
- O perfil registrado usou resolução de 1440 × 900, duração de 180 segundos e spawn a cada 30 segundos. O ajuste temporário de vida usado para manter a partida ativa está explicitado nos relatórios.
- Na orientação retrato em telas touch, o jogo continua utilizável e mostra recomendação de paisagem.
