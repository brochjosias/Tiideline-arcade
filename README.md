# Tideline - Arcade Fleet Command

Shooter naval 2D para navegador, desenvolvido com React, TypeScript e PixiJS. Pilote um navio, desvie de ilhas e enfrente Chasers e Shooters. Ranking e histórico utilizam APIs simuladas pelo MSW.

**## Demo online**

[Jogar Tideline](https://tiideline-arcade.vercel.app/)

## Requisitos

- Node.js 20.19+ ou 22.12+
- pnpm 10.10.0
- Chromium para testes Playwright

## Instalação e execução

```bash
git clone https://github.com/brochjosias/Tiideline-arcade.git
cd tideline-arcade

corepack enable
corepack prepare pnpm@10.10.0 --activate

pnpm install
pnpm dev
```

Acesse o endereço local informado pelo Vite, normalmente http://localhost:5173.

Para instalação com validação exata do lockfile, utilize `pnpm install --frozen-lockfile`.

## Variáveis de ambiente

O projeto não exige variáveis de ambiente, arquivos `.env`, chaves de API ou serviços externos. Ranking e histórico utilizam mocks locais via MSW.

## Controles

| Ação                      | Teclado    |
| ------------------------- | ---------- |
| Avançar                   | `W` ou `↑` |
| Virar à esquerda          | `A` ou `←` |
| Virar à direita           | `D` ou `→` |
| Atirar para frente        | `Espaço`   |
| Disparar lateral esquerda | `J`        |
| Disparar lateral direita  | `K`        |
| Pausar ou retomar         | `Esc`      |

É possível combinar movimento e disparos simultaneamente. Em dispositivos móveis, utilize os controles na tela. Recomenda-se a orientação paisagem.

## Configuração de gameplay

Acesse **Options** no menu principal.

| Opção             | Valores                          |
| ----------------- | -------------------------------- |
| Game session time | 60, 90, 120, 150 ou 180 segundos |
| Enemy spawn time  | 1 a 30 segundos                  |
| Game sound        | Ativado ou desativado            |

As configurações são salvas no navegador e aplicadas a cada nova partida. O tempo conta apenas durante a simulação ativa. Intervalos menores aumentam a frequência de inimigos.

## Ranking e histórico

As abas **Ranking** e **Match History** utilizam Axios, TanStack Query e MSW.

Os registros confirmados e pendentes ficam armazenados localmente. Em caso de falha ou timeout, os envios podem ser repetidos por meio de `Retry pending`, sem duplicar partidas. Não existe servidor remoto ou compartilhamento entre dispositivos.

## Cenários de rede

Acesse **Options → Network scenarios** para selecionar o cenário de comportamento da API simulada. A seed controla a latência variável.

| Cenário                                  | Comportamento                                     |
| ---------------------------------------- | ------------------------------------------------- |
| Normal service                           | Consultas e envios bem-sucedidos                  |
| Empty lists                              | Ranking e histórico vazios                        |
| Slow service                             | Respostas lentas                                  |
| Variable latency                         | Latência variável e respostas fora de ordem       |
| Out-of-order responses                   | Página 1 demora 1,4 s; página 2 responde em 80 ms |
| Request timeout / Connection unavailable | Consultas excedem o timeout                       |
| HTTP 400 / HTTP 500                      | Erros HTTP simulados                              |
| Ranking error / History error            | Falha em uma consulta específica                  |
| Post timeout after save                  | Registro salvo, mas resposta excede o timeout     |
| Service unavailable                      | Falha nos envios até o serviço ser restaurado     |

### Reprodução de falhas

**Erro no ranking ou histórico**

1. Acesse **Options → Network scenarios**.
2. Selecione `Ranking error` ou `History error`.
3. Abra a aba correspondente no menu.
4. Utilize `Retry request` para repetir a consulta.

**Timeout após salvar**

1. Selecione `Post timeout after save`.
2. Inicie e conclua uma partida.
3. Confirme que o registro ficou pendente.
4. Restaure `Normal service`.
5. Utilize `Retry pending` e confirme que a partida aparece apenas uma vez.

**Serviço indisponível**

1. Selecione `Service unavailable`.
2. Conclua uma partida e confirme que o registro ficou pendente.
3. Restaure `Normal service` e reenvie o registro.

**Outros cenários:** selecione o comportamento desejado e execute a consulta ou ação correspondente no ranking ou histórico.

### Reset dos dados

Em **Options**:

- `Restore initial demo state`: limpa registros confirmados e pendentes, restaura o serviço normal e os dados iniciais.
- `Reset local game data`: também restaura as opções de gameplay e remove o último resultado salvo.

## Comandos de desenvolvimento e testes

| Comando                                       | Função                                      |
| --------------------------------------------- | ------------------------------------------- |
| `pnpm dev`                                    | Inicia o servidor de desenvolvimento        |
| `pnpm build`                                  | Verifica os tipos e gera a build em `dist/` |
| `pnpm preview`                                | Executa a build localmente                  |
| `pnpm lint`                                   | Executa o Oxlint                            |
| `pnpm typecheck`                              | Verifica os tipos TypeScript                |
| `pnpm exec playwright install chromium`       | Instala Chromium para Playwright            |
| `pnpm test:e2e`                               | Executa testes E2E desktop e mobile         |
| `pnpm test:e2e -- --project=chromium-desktop` | Executa testes desktop                      |
| `pnpm test:e2e -- --project=chromium-mobile`  | Executa testes mobile                       |
| `pnpm test:e2e:report`                        | Abre o relatório HTML da última execução    |

A suíte E2E utiliza um relógio de simulação controlável em desenvolvimento, preservando as regras reais de gameplay. Relatórios e artefatos são salvos em `reports/`.
