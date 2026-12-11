# KSI — MASTER ECOSYSTEM AUDIT & EXECUTION REPORT

**Data do corte:** 11/12/2026 10:56–11:15 BRT  
**Repositório central:** layonelhayes-dot/comando-master  
**Branch de auditoria:** ksi/master-audit-execution-2026-12-11  
**Head de código validado:** 40985540c143e857e959d3cffc156b17ee95e3f6  
**PR de trabalho:** https://github.com/layonelhayes-dot/comando-master/pull/46 — aberta, Draft, sem merge.

> Este é o relatório consolidado. O arquivo KSI-MASTER-ECOSYSTEM-AUDIT-2026-12-11.md permanece como diário cronológico de evidências e execuções.

## 1. Resultado executivo

A KSI possui uma base de produto real: interface central, autenticação por owner, integração com GitHub, Edge Function, cofre de credenciais, histórico de projetos, execução de alterações em branches/PRs, fundamentos dos 13 componentes e pipelines de build Android, Windows e iOS.

Mas o ecossistema ainda não está consolidado operacionalmente. As lacunas mais importantes são:

1. O backend Edge implantado está desatualizado em relação à branch de desenvolvimento.
2. O STINGER ainda executa dentro da requisição HTTP; existe tabela e função SQL de claim, mas não há worker operacional, heartbeat ou recuperação automática.
3. Os módulos especialistas têm código e testes, porém não estão conectados ao fluxo de produção do STINGER.
4. O STINGER não consegue analisar ou alterar a infraestrutura completa do próprio repositório: seu filtro de arquivos e allowlist de escrita excluem wrappers, scripts, migrations e workflows.
5. A aprovação de execução vincula projeto, branch, pedido e contexto, mas não vincula o SHA exato do código analisado.
6. O KS-C já possui um planejador de intake que exige SHA imutável, mas ainda não executa o checkout/build genérico de projetos criados pelo STINGER.
7. A branch main ainda contém um .env que aponta para o projeto Supabase Controle, não para o projeto KSI.
8. O repositório central é público, expondo o código-fonte e o histórico.

**P0:** nenhum vazamento de segredo privado foi confirmado. O .env examinado contém URL, project ref e chave publishable, não service_role. As tabelas internas verificadas não concedem SELECT a anon/authenticated. Existem, porém, itens P1 que bloqueiam a consolidação.

## 2. Escopo e cobertura efetivamente verificados

| Repositório/serviço | Inventário verificado | Resultado e limite |
|---|---:|---|
| comando-master — branch de auditoria | 277 arquivos, 51 diretórios, 328 entradas no tree | Revisados os 59 arquivos TS/TSX específicos da aplicação, 25 arquivos de Edge Functions, 12 migrations, workflows e configurações centrais. Os 46 componentes UI genéricos e todos os testes não foram lidos linha a linha; os testes foram executados em CI. |
| comando-master — main | 93 arquivos, 17 diretórios, 110 entradas | Não contém a consolidação das PRs #43–#46. Mantém .env apontando para Controle e três arquivos de trabalho que a PR #48 propõe retirar. |
| molde-master — main | 520 arquivos, 43 diretórios, 563 entradas | Revisão estrutural, documentação, migrations, configuração e PR #1. Não foi feita auditoria funcional linha a linha de todos os 520 arquivos; CI atual não foi validado. |
| oi-welcome-hub — main | 77 arquivos, 9 diretórios | Projeto Lovable genérico, sem relação técnica comprovada com a KSI; excluído das metas dos 13 componentes. |
| pdv-loja-paqueta | Não acessível | Não foi listado na conexão GitHub atual. |
| Supabase KSI | 12 migrations; Edge Functions command-center e ksi-access | Consulta read-only de projeto, funções, RLS, grants, membros, tarefas e advisors. |

Não foram feitas alterações em serviços Supabase, dados, credenciais reais, billing ou hardware. Nenhum merge ou deploy foi realizado.

## 3. Matriz das metas oficiais

Percentuais são estimativas conservadoras de capacidade funcional, integração, segurança e validação — não linhas de código nem status de deploy. Nenhum componente atingiu sua meta.

| Componente | Atual estimado | Meta | Diferença | Estado |
|---|---:|---:|---:|---|
| KSI | 75% | 95% | 20 p.p. | Parcial |
| STINGER | 70% | 95% | 25 p.p. | Parcial |
| KS-C | 55% | 90% | 35 p.p. | Parcial |
| KS-BT | 50% | 95% | 45 p.p. | Parcial |
| KS-3D | 40% | 90% | 50 p.p. | Parcial |
| KS-T | 35% | 95% | 60 p.p. | Parcial |
| KS-S | 50% | 95% | 45 p.p. | Parcial |
| KS-V | 35% | 95% | 60 p.p. | Parcial |
| KS-I | 35% | 95% | 60 p.p. | Parcial |
| KS-N | 40% | 95% | 55 p.p. | Parcial |
| KS-Ts | 30% | 90% | 60 p.p. | Parcial |
| KS-F | 35% | 90% | 55 p.p. | Fundação / development-only |
| KS-DB | 35% | 90% | 55 p.p. | Fundação / development-only |

### Critérios usados

- Implementação real e completa: 25%.
- Funcionamento verificável: 25%.
- Integração com KSI/STINGER e demais componentes: 20%.
- Segurança e governança: 15%.
- Testes, documentação e rastreabilidade: 15%.

Interface visual, registro em catálogo ou função isolada não contam como integração operacional. Os percentuais não foram aumentados por builds isolados nem por funcionalidades ainda não conectadas ao runtime.

## 4. Diagnóstico individual dos 13 componentes

### KSI — Kinetic Solutions Interface

**Existe:** interface Command Center; menu lateral com áreas dos componentes; seletor de projetos; sessões separadas por projeto; chat; modos; integração com Supabase/GitHub; catálogo de plugins; cofre global KSI e cofre por projeto; persistência local; fluxo de aprovação antes da execução. O Android Capacitor usa appName KSI, carrega o bundle local (sem server.url remoto) e disponibiliza Preferences/Filesystem/Camera/Device/Network/Notifications. O snapshot local sincroniza com Supabase Auth user_metadata por outbox offline, com limite de 150 KB; o login é e-mail/senha, mas a autorização é por role=owner/status=approved em ksi_members, sem allowlist de e-mail.

**Funciona em CI:** build web, testes, autenticação e chamadas Edge conforme os testes atuais. A interface final usa preto/grafite, aço/prata e vermelho; o símbolo DIABLO aprovado não foi alterado.

**Lacunas:** o backend Edge implantado não está em paridade; a main ainda aponta para o Supabase Controle; o repositório é público; o mapa de nós representa provedores/infraestrutura, não os 13 componentes; a rota principal concentra cerca de 1.483 linhas; o fluxo de modos não corresponde integralmente à decisão aprovada. O histórico arquivado conserva no máximo 5 projetos, 8 mensagens por projeto e 1.000 caracteres por mensagem; o snapshot completo tem limite de 150 KB. A sincronização usa user_metadata, não um repositório de histórico dedicado. A tabela stinger_project_memory está vazia e não há ação de produção que a utilize.

**Próximo:** consolidar branch/versão do produto, paridade do backend, runtime dos componentes, modularização gradual da interface e decisão do proprietário sobre visibilidade privada.

### STINGER

**Existe:** análise de repositório; leitura de arquivos; consulta a CI; uso de OpenAI, Gemini e Nemotron; geração de alterações; validação de arquivos; criação de branch e PR; aprovação server-issued de uso único para execute; histórico persistente em stinger_tasks.

**Lacunas críticas:** execução síncrona na Edge Function; sem worker/heartbeat/checkpoint/retomada; task-orchestration.ts não é importado pelo handler; task-history altera tarefas expiradas apesar de estar classificado como read-only; a aprovação não inclui commit SHA (o digest contém projeto, branch, pedido e contexto); o projeto comando-master é fixado pela UI na branch android/local-native-app; a seleção de arquivos limita leitura a src/supabase e alguns arquivos de raiz; a escrita fica limitada a src e supabase/functions, até 8 arquivos, sem workflows, wrappers, scripts, migrations ou package files.

**Próximo:** serviço worker durável; máquina de estados realmente aplicada; leitura de toda a árvore relevante; allowlists explícitas por domínio; aprovação ligada ao SHA; retries, lease renewal, checkpoints, cancelamento e trilha de auditoria.

### KS-C — KSI Capacitor

**Existe:** contratos de build; bridge nativa; runtime; API pública com capabilities; builder de aplicativo nativo declarativo de 1 a 12 telas; intake planner que valida repositório e SHA completo de 40 caracteres; pipelines Android, Windows e iOS.

**Validado:** Android APK/AAB debug; Windows MSI; iOS XCArchive sem assinatura. O intake planner é somente planejamento: não busca o repositório, não faz checkout isolado e não despacha o build genérico. O builder visual continua fixo em comando-master/android/local-native-app e gera uma especificação Android própria, não um projeto arbitrário.

**Próximo:** ligar intake por SHA a checkout isolado, análise de stack, runner por plataforma, proveniência, callback ao STINGER e assinatura release preparada para credenciais do proprietário.

### KS-BT — KSI Build & Testing

**Existe:** testes unitários, contratos de validação, avaliação de resultados, preservação de evidências e redação de conteúdo sensível. O nome oficial KSI Build & Testing foi corrigido.

**Validado:** 52 arquivos de teste e 349 testes aprovados no workflow atual; lint, npm audit, type-check, testes KS-C, type-check da Edge Function e build web aprovados.

**Lacunas:** KS-BT ainda não é um runner isolado de projetos arbitrários; avalia planos/resultados, mas não coordena uma sandbox completa de testes unitários, integração, E2E, regressão, performance e validação de artefatos.

### KS-3D — KSI 3D

**Existe:** operações locais de geometria/malha e exportação OBJ/STL, com validações básicas.

**Lacunas:** sem editor 3D completo, renderer, pipeline de assets, importação/exportação ampla, integração com engine ou validação visual em projeto real.

### KS-T — KSI Transformium

**Existe:** contratos e funções locais de avaliação/priorização de candidatos tecnológicos.

**Lacunas:** sem pesquisa externa autônoma comprovada, coleta/citação de fontes, comparação de preços/termos, análise de compatibilidade executável ou fluxo completo de aprovação. Nenhuma tecnologia deve ser incorporada sem aprovação do usuário.

### KS-S — KSI Sentinel

**Existe:** verificações locais, validação de entradas, redação de segredos, controles de owner e workflows de secret scan/dependency audit.

**Lacunas:** sem monitoramento contínuo, SAST/DAST abrangente, auditoria de dependências Rust/Gradle, detecção comportamental, alertas persistentes ou resposta automática.

### KS-V — KSI Vault

**Existe:** armazenamento privado de integrações, criptografia AES-GCM, separação de namespace KSI/projeto e manifests SHA-256.

**Lacunas:** backup/restore automatizado, assinatura de manifests, versionamento imutável, rotação de chave, teste de recuperação e política formal de retenção.

### KS-I — KSI Intelligence

**Existe:** funções locais de agregação e análise de métricas/eventos.

**Lacunas:** sem pipeline persistente de telemetria, histórico confiável, dashboards de desempenho, previsões ou recomendações baseadas em dados operacionais reais.

### KS-N — KSI Nexus

**Existe:** integração de provedores, validação de endpoints, HTTP guards, roteamento e configuração de secrets.

**Lacunas:** adapters uniformes, webhooks, retries/circuit breaker, monitoramento de saúde ponta a ponta e contratos de integração versionados. O backend implantado ainda não reconhece o novo escopo dos cofres. A conexão OpenAI Developers reportada anteriormente redireciona ao navegador e retorna erro ao voltar à KSI; não há evidência de resolução. A pesquisa de novos plugins de desenvolvimento continua pendente de avaliação KS-T.

### KS-Ts — KSI Treasury

**Existe:** funções locais de cálculo e resumo financeiro.

**Lacunas:** sem ledger persistente, medição de uso real por provedor, conciliação, orçamento enforceable, alertas ou relatórios históricos.

### KS-F — KSI Forge

**Existe:** contratos e planos de operações de repositório/versionamento.

**Lacunas:** sem adapter próprio operacional de GitHub, política de branches, gestão de releases, proveniência e recuperação integradas. A integração GitHub atual está concentrada no STINGER, não no KS-F. Permanece development-only.

### KS-DB — KSI Database

**Existe:** planejamento SQL, validação de identificadores, parâmetros e controles de operações destrutivas.

**Lacunas:** sem driver/adapters operacionais, migração executável, backup/restore e validação de integridade ponta a ponta. Permanece development-only.

## 5. Banco de dados, autorização e backend implantado

- Projeto KSI consultado: yhesbpspjprmeuehxwyp; PostgreSQL 17.12; 12 migrations registradas.
- Edge Function command-center implantada: versão 160, verify_jwt=true, atualizada em 08/12/2026. O código remoto não contém resolveIntegrationScope, credential-revoke, approvalId/ksi_operation_approvals nem o fluxo stinger_tasks existente na branch #46.
- Edge Function ksi-access versão 64: cadastro público retorna HTTP 410; provisionamento é controlado pelo proprietário; verify_jwt=true.
- Consulta read-only: 1 membro owner/approved e 1 member/pending. A identidade do owner não foi comparada com dados pessoais do usuário.
- Cinco tabelas internas sem policy RLS não concedem SELECT a anon nem authenticated. O aviso do advisor, isoladamente, não demonstra exposição.
- stinger_tasks está vazia. ksi_claim_stinger_task existe, usa FOR UPDATE SKIP LOCKED, lease de 15–900 segundos, search_path vazio, não é SECURITY DEFINER e concede EXECUTE apenas a service_role. Nenhum worker foi localizado.
- Leaked-password protection está desabilitada no plano atual; 12 índices aparecem como nunca usados. Nenhuma configuração, índice ou plano foi alterado.

**Conclusão:** migrations e código versionado estão mais avançados que o bundle Edge implantado. A paridade só poderá ser concluída após testes de contrato e deploy expressamente autorizado.

## 6. Repositórios, branches e pull requests

| PR | Finalidade | Estado | Observação |
|---|---|---|---|
| #42 | Auditoria inicial Fase 1 | Aberta, Draft | Independente, base main. |
| #43 | Consolidação de especialistas Fase 2 | Aberta, Draft, mergeable=false | Base main; 207 arquivos alterados. Precisa resolver conflitos antes de integrar. |
| #44 | Redesign industrial | Aberta, Draft | Base na branch da #43. |
| #45 | Correções mobile/menu/identidade e cofres | Aberta, Draft | Base na branch da #44. |
| #46 | Auditoria mestre, correções e validações | Aberta, Draft | Branch ativa; base na #45; não mesclada. |
| #47 | Segunda implementação de remoção de credenciais | Aberta, Draft, mergeable=false | Baseada em SHA antigo da #46; duplica credential-revoke e falha no caminho ksic/templates/native-android. Não incorporar em paralelo. |
| #48 | Reverter três arquivos adicionados por engano à main | Aberta, Draft | Não remove o .env. |
| #19 | Remoção antiga do .env | Aberta, Draft | Base antiga da main; a correção está na linha #46. |
| molde-master #1 | Corrigir Android SDK e validação PagBank | Aberta, Draft | CI ainda inconclusivo. |

A linha segura de integração é #43 → #44 → #45 → #46, após resolver a #43. A #42 é independente. A #47 é redundante; a #48 é uma correção de integridade da main. Nenhuma PR foi mesclada.

## 7. Diagnóstico dos repositórios adjacentes

### molde-master

É um produto independente gerenciado pela KSI, não um componente. Possui 520 arquivos, 73 migrations/snapshots/journal entries e backend Lovable próprio (ref qgenattmdendwyoogirw), não o projeto Supabase KSI. O README informa que cada cliente recebe backend/Auth/Storage/hospedagem/APK independentes e que o APK depende de API TanStack Start hospedada para operações protegidas.

A PR #1 remove o POST que criava chave PagBank durante validação de token e corrige a instalação do Android SDK. O workflow validate-master.yml falhou sem jobs/logs acessíveis pela API; o workflow Android não executa em pull request. O relatório de 05/12 registra 419 testes aprovados naquele snapshot, mas não foi reexecutado agora. A auditoria funcional completa dos 520 arquivos continua pendente.

### oi-welcome-hub

77 arquivos; projeto Lovable genérico, sem integração KSI comprovada. Não entra nas metas dos 13 componentes.

### Outros

pdv-loja-paqueta não está acessível nesta conexão. O Supabase Controle está ativo, mas não há repositório GitHub com esse nome visível.

## 8. Decisões e propostas anteriores preservadas

### Decisões aprovadas

- KSI significa Kinetic Solutions Interface e representa o ecossistema completo; STINGER é o executor central. Os componentes não devem ser descritos como agentes genéricos.
- Uso pessoal da KSI; não exigir allowlist de e-mail. Manter owner gate server-side.
- Credenciais KSI e credenciais de projetos ficam em cofres separados. Plugins é catálogo, não cofre. Credenciais enviadas ao STINGER pertencem ao projeto ativo.
- KS-T pesquisa e recomenda; nenhuma tecnologia externa é incorporada sem aprovação do usuário. Após aprovação, STINGER executa.
- KS-DB e KS-F continuam sem operações reais até existirem drivers/adapters isolados, permissões, backup/rollback e aprovação específica.
- KSI deve ser app nativo instalado, não apenas web preview/atalho; combinar armazenamento local e Supabase.
- Identidade industrial/mecânica inspirada em Transformers: A Era da Extinção e Stinger. Paleta aprovada: preto/grafite, aço/prata fosco e vermelho. Logo original e símbolo DIABLO não devem ser redesenhados sem pedido.
- Menu lateral aprovado inclui Plugins, KS-3D, KS-Ts, Projetos/Forge, Segurança, Vault, Intelligence, Integrações, Database, Testes e Pesquisa tecnológica.
- Seletor de projeto separado do chat; credenciais por projeto ao lado do seletor; conversas separadas por projeto; controles no menu; preservar layout mobile aprovado. Detalhes aprovados: menu de três linhas menor; conversa/notificações/visibilidade/configurações dentro do menu; seletor de projeto acima das mensagens e chave ao lado; composer mais alto; modo dentro do composer; microfone/envio reposicionados com o teclado; tamanho do seletor de modo constante; ícone + prata fosco ao lado do DIABLO; símbolo DIABLO sem redesenho; logo KSI original transparente e usada no ícone do app. A logo representa Stinger.
- Não fazer merge, deploy, release, operação destrutiva, ação financeira ou alteração externa sensível sem autorização explícita. Priorizar soluções gratuitas/open source.

### Regras de interação STINGER aprovadas anteriormente

- Conversar: Gemini apenas.
- Analisar: ChatGPT/OpenAI apenas.
- Criar: Gemini + ChatGPT/OpenAI, com parecer consolidado antes de qualquer escrita.
- Só executar mudanças no repositório depois da confirmação explícita; durante execução, ativar visualmente os nós de execução.
- DIABLO é modo de análise crítica via ChatGPT; preservar seu símbolo.

**Estado no código:** o fluxo de análise usa OpenAI, Gemini e também Nemotron; a análise consolida pareceres, mas não é uma discussão iterativa entre dois agentes. O modo Conversar chama STINGER/provider chain em vez de Gemini-only; Analisar também chama a cadeia com Gemini/Nemotron/OpenAI. A visualização de nós é apenas status de provedores, não prova de integração dos 13 componentes. O modo Planejar existe no código, mas não aparece na decisão original de três modos.

### Roadmap anterior e sequência atual

Roadmap aceito: consolidar KSI/STINGER/KS-C → KS-BT → KS-T → KS-3D. A solicitação atual também inclui KS-Ts/KS-F/KS-DB na fase complementar; eles entram depois das dependências, mas KS-F/KS-DB permanecem development-only até segurança e autorização.

Outras propostas ainda não executadas: worker independente, automação de recuperação, telemetria estratégica, backup/restore, pesquisa contínua com fontes, pipeline 3D avançado, relatórios financeiros e vídeo institucional da missão KSI de apoiar MEIs. Essas propostas não devem ser declaradas implementadas.

## 9. Lista geral de pendências priorizada

### P0 — crítica

Nenhuma vulnerabilidade crítica com exposição comprovada foi confirmada nesta auditoria. Manter monitoramento; não interpretar isso como ausência de riscos P1.

### P1 — muito alta

| ID | Componente | Situação / solução | Dependência | Critério de conclusão |
|---|---|---|---|---|
| P1-01 | KSI / KS-N | Edge Functions implantadas estão atrás da branch; preparar contrato e release de paridade. | Aprovação de deploy | Bundle implantado contém escopos, aprovação e tarefas atuais; testes de contrato passam. |
| P1-02 | STINGER | Criar worker durável para stinger_tasks com lease renewal, checkpoint, retry, cancelamento e retomada. | Arquitetura e runtime do worker | Tarefa sobrevive a timeout/restart e retoma sem duplicar side effects. |
| P1-03 | KSI / todos KS-* | Integrar os módulos ao runtime; hoje o dispatcher local não tem call sites de produção. | Contrato compartilhado e permissões | Cada componente chamado pelo STINGER com teste ponta a ponta e trilha. |
| P1-04 | STINGER / KS-F | Expandir leitura e edição controladas para ks-c, android-wrapper, desktop-wrapper, scripts, workflows e migrations. | Allowlist por domínio e testes | STINGER analisa e altera arquivos permitidos fora de src/ sem ampliar privilégios. |
| P1-05 | STINGER | Vincular aprovação server-issued ao SHA imutável do código analisado, não apenas ao nome da branch. | API GitHub e schema de aprovação | Execute rejeita SHA diferente do aprovado e registra SHA no task/evidence. |
| P1-06 | STINGER | Separar task-history (read-only) da reconciliação de leases; aplicar task-orchestration.ts no handler. | Testes concorrentes | Consultar histórico nunca altera estado; reconciliação tem ação/worker próprio. |
| P1-07 | KS-C | Conectar intake planner (repo + SHA completo) a checkout isolado, build matrix e callback. | GitHub Actions e runners | Projeto real do STINGER gera artefatos com SHA/hash/proveniência e retorno à KSI. |
| P1-08 | KSI / KS-F | Corrigir a configuração da main: .env aponta para Controle. | Integração ordenada das PRs | main deixa de rastrear .env e usa configuração de ambiente correta. |
| P1-09 | KSI / KS-S / KS-V | Decidir se comando-master deve ser privado; o repositório está público. | Decisão do proprietário | Visibilidade e permissões alinhadas à proteção de IP. |
| P1-10 | KSI / STINGER | Substituir branch fixa android/local-native-app por seleção explícita de branch e SHA por projeto. | UI/contrato de projeto | Análise e execução usam o mesmo commit aprovado. |
| P1-11 | KS-C / KS-BT | Testar APK instalado, bridge, persistência, rede e permissões em dispositivo real; testar Windows em máquina real. | Hardware | Relatórios físicos reproduzíveis e sem falhas críticas. |

### P2 — alta

| ID | Componente | Situação / solução | Critério de conclusão |
|---|---|---|---|
| P2-01 | KS-BT | Criar runner isolado para testes unitários, integração, E2E, regressão e validação de artefatos. | Runner reproduzível com evidências sanitizadas. |
| P2-02 | KS-S | Adicionar SAST/DAST, SBOM e análise de Gradle/Rust; manter secret scan e npm audit. | Relatórios automatizados por PR. |
| P2-03 | KS-V | Implementar backup versionado, assinatura de manifest, restore testado e rotação de chave. | Backup recuperável e verificado. |
| P2-04 | KS-I | Persistir eventos/métricas e gerar dashboards/recomendações com proveniência. | Métricas históricas reproduzíveis. |
| P2-05 | KS-N | Criar adapters, webhooks, health checks, retries e circuit breaker. | Contratos e testes por integração. |
| P2-06 | KS-Ts | Persistir ledger de custos/uso e impor orçamento/consentimento por provedor. | Custos reais conciliados e auditáveis. |
| P2-07 | KS-F | Criar adapter GitHub para branches, commits, tags, diffs, provenance e rollback. | Operações testadas em branch isolada. |
| P2-08 | KS-DB | Criar driver read-only primeiro, depois migrações e operações com aprovação. | Testes de isolamento/rollback; permanecer desativado até aprovação. |
| P2-09 | KS-3D | Desenvolver editor/renderer e pipeline de assets 3D. | Asset real importado, editado, exportado e validado. |
| P2-10 | KSI | Corrigir mapeamento dos modos: Conversar=Gemini, Analisar=ChatGPT, Criar=ambos. | Testes comprovam provider efetivamente chamado em cada modo. |
| P2-11 | KSI / KS-S | Estender aprovação server-issued para revogação e demais ações críticas; booleano do cliente não é autorização robusta. | Token de uso único por ação/escopo. |
| P2-12 | KS-N | Adicionar teste de conexão para Tavily e Browserless; hoje não possuem teste no modal. | Testes seguros com mensagens sanitizadas. |
| P2-13 | molde-master / KS-BT | Diagnosticar validate-master.yml sem jobs/logs e reexecutar testes/build. | CI verde com evidência. |
| P2-14 | KSI | Consolidar a PR #47 duplicada em uma única implementação; não mesclar endpoints concorrentes. | Uma ação de revogação, um teste e um contrato. |
| P2-15 | KSI / KS-V | Avaliar histórico completo por projeto e memória persistente dedicada; hoje o snapshot é limitado e stinger_project_memory está vazia/não utilizada. | Histórico recuperável sem truncamento inesperado, com RLS e limites. |
| P2-16 | KS-N / KS-T | Diagnosticar a conexão OpenAI Developers e avaliar novos plugins de desenvolvimento. | Conexão testada e custo/escopo/segurança documentados antes da integração. |

### P3 — média

- Modularizar a rota principal (1.483 linhas) por domínio, preservando o layout aprovado.
- Separar a visualização de provedores/infraestrutura da visualização dos 13 componentes.
- Fazer o status de plugins refletir credenciais do vault e env server-side sem expor valores.
- Atualizar documentação e matriz de dependências sempre que um contrato mudar.

### P4 — baixa

- Tratar warnings de bundle/chunk size e atualizar dependências deprecated sem mudanças de arquitetura desnecessárias.
- Melhorar mensagens, observabilidade e UX de operações não críticas.

### P5 — futura

- Pesquisa contínua de tecnologias com fontes e aprovação.
- Pipeline 3D avançado e recursos multimídia.
- Inteligência estratégica/financeira preditiva.
- Vídeo institucional sobre a missão KSI de apoiar MEIs.

## 10. Plano de execução por fases

| Fase | Objetivo | Tarefas principais | Dependências / critério de saída |
|---|---|---|---|
| 0 — Diagnóstico | Fechar inventário e evidências | Completar auditoria do código restante, revisar propostas anteriores, resolver cobertura de repositórios acessíveis. | Relatório sem afirmações sem evidência; limites documentados. |
| 1 — Estrutura | Corrigir inconsistências e CI | Gatilhos Android, lockfiles, Windows, nome KS-BT, .env, PR graph, task-history, branch e SHA. | CI verde; nenhuma alteração destrutiva; contratos consistentes. |
| 2 — KSI/STINGER | Tornar execução confiável | Worker, estados, heartbeat, retry, checkpoint, approval SHA, integração real dos componentes e escopo de arquivos. | Tarefas retomáveis, auditáveis e aprovadas. |
| 3 — KS-C | Empacotar projetos reais | Intake por SHA, checkout isolado, runners Android/iOS/Windows, proveniência e callback. | Projeto real do STINGER gera artefatos rastreáveis. |
| 4 — KS-BT | Validar projetos e entregáveis | Runner isolado, testes unitários/integração/E2E/regressão, performance e validação de artefatos. | Relatórios reproduzíveis; gates de qualidade. |
| 5 — KS-S/KS-V | Segurança e preservação | SAST/DAST, SBOM, monitoramento, backups, restore, assinatura e rotação de chaves. | Testes de segurança e recuperação aprovados. |
| 6 — KS-I/KS-T | Inteligência e pesquisa | Telemetria persistente; pesquisa com fontes, custos, compatibilidade e aprovação. | Recomendações rastreáveis; incorporação só após aprovação. |
| 7 — KS-N | Integrações | Adapters, APIs, webhooks, health, retries, rate limits e circuit breaker. | Integrações com contrato, testes e monitoramento. |
| 8 — KS-Ts/KS-F/KS-DB | Complementares | Ledger financeiro, adapter GitHub, drivers/migrations com isolamento. | KS-F/KS-DB continuam development-only até autorização e rollback. |
| 9 — KS-3D | Tridimensional | Editor, renderer, pipeline de assets e compatibilidade. | Fluxo real de asset validado. |
| 10 — Integração geral | Validar ecossistema | Testes ponta a ponta, segurança, builds, recuperação, custo e metas. | Cada componente atinge meta ou tem bloqueio evidenciado. |
| 11 — Intervenção manual | Executar o que depende do proprietário | Credenciais, assinatura, hardware, visibilidade do repo, planos/contas, deploy e aprovações. | Somente ações que realmente exigem acesso/decisão do usuário. |

## 11. Execução já realizada nesta linha de trabalho

| Item | Resultado | Evidência |
|---|---|---|
| Separação de credenciais KSI/projeto | Implementada na branch #45/#46; sem fallback global para projeto. | PR #45/#46. |
| Revogação de credenciais | Ação credential-revoke, UI de confirmação e teste de policy adicionados; nenhuma credencial real removida. | PR #46. |
| KS-BT | Evidências e comandos preservados com redação; nome oficial corrigido. | 52 arquivos/349 testes no CI. |
| Windows | MSI gerado e verificado em CI; sem assinatura. | Run 48794165391. |
| iOS | XCArchive gerado; sem assinatura. | Run 48794165391. |
| Android KSI | APK debug e AAB debug gerados; manifesto de proveniência disponível. | Run 48798833061. |
| Android workflow | Gatilhos ampliados para branches ksi/** em push e pull_request. | PR #46; build atual passou. |
| Segurança | Gitleaks/secret scan e npm audit passaram; sem service_role no .env examinado. | Run 48798819737 e validação #46. |

### Evidências de CI

- KSI validation: https://github.com/layonelhayes-dot/comando-master/actions/runs/48798833042 — 52 arquivos de teste, 349 testes aprovados; lint, npm audit, type-check, KS-C, Edge Function e build web aprovados.
- KSI Security Scan: https://github.com/layonelhayes-dot/comando-master/actions/runs/48798819737 — aprovado.
- Android APK/AAB debug: https://github.com/layonelhayes-dot/comando-master/actions/runs/48798833061 — aprovado; artifacts command-center-debug-apk (5.96 MB), command-center-debug-aab (5.54 MB) e ksi-android-build-provenance.
- Windows MSI + iOS unsigned archive: https://github.com/layonelhayes-dot/comando-master/actions/runs/48794165391 — ambos os jobs aprovados.

Esses resultados são builds de CI. Não comprovam assinatura release, instalação em hardware, operação offline real ou paridade do backend Edge implantado.

## 12. Pendências que realmente exigem o proprietário

1. Decidir se o repositório público comando-master deve passar a privado.
2. Autorizar deploy das Edge Functions depois dos testes de contrato.
3. Fornecer credenciais externas que ainda não estejam no vault, se necessárias.
4. Aprovar tecnologias externas avaliadas pelo KS-T.
5. Disponibilizar dispositivos físicos para testes Android/Windows e, se necessário, iOS.
6. Fornecer certificados/keystore/provisioning para builds release assinados.
7. Aprovar merges na ordem correta e qualquer alteração de produção.
8. Disponibilizar acesso ao repositório pdv-loja-paqueta, se ele fizer parte do escopo KSI.

Não são pendências do proprietário: correções internas, testes automatizados, documentação, refatorações reversíveis e desenvolvimento em branches isoladas.

## 13. Estado final deste checkpoint

- Fase 0: baseline técnica substancial concluída para o núcleo KSI/Supabase; auditoria funcional integral do molde-master e repositórios inacessíveis ainda não concluída.
- Fase 1: parcialmente executada; lockfiles, Windows, nomenclatura KS-BT e gatilho Android corrigidos/validados; pendências P1 estruturais permanecem.
- Fases 2–10: planejadas, com fundações já existentes; não declarar concluídas.
- Fase 11: lista restrita a decisões, credenciais, assinatura, hardware, deploy e merges.
- PR #46 continua Draft e sem merge. Nenhum deploy ou alteração em produção foi executado.

**Regra de continuidade:** preservar o trabalho atual; desenvolver em branch isolada; validar cada alteração; não ativar KS-F/KS-DB, não publicar, não assinar, não mesclar e não alterar serviços externos sem as autorizações definidas.

## Execução incremental — histórico STINGER somente leitura

- Corrigido o handler `task-history`: agora apenas consulta e retorna tarefas do usuário, sem alterar estados, checkpoints, evidências ou leases.
- A reconciliação de leases expirados foi removida dessa consulta. O worker/reconciliador deverá assumir essa responsabilidade em uma ação própria, idempotente e auditável; não se deve marcar execução como falha apenas por abrir o histórico.
- Adicionado teste de regressão estático que impede chamadas de mutação (`insert/update/upsert/delete/rpc`) dentro do bloco `task-history`.
- Arquivos: `supabase/functions/command-center/index.ts` e `src/test/stinger-task-orchestration.test.ts`.
- Status: implementado na branch `ksi/stinger-history-readonly-2026-12-11`; aguardando CI. Nenhum deploy.


## Execução incremental — aprovação STINGER vinculada ao SHA

- O digest de aprovação de execução agora inclui o SHA do commit da branch, além de projeto, branch, pedido e contexto.
- A emissão da aprovação resolve a branch efetiva (ou default branch) e registra o digest vinculado à revisão atual.
- A execução resolve novamente a revisão antes de consumir a aprovação. Se o SHA mudou, a aprovação não corresponde e a execução é bloqueada.
- A função de execução recebe o SHA aprovado e confere novamente antes de iniciar leitura/análise e antes das guardas de publicação existentes.
- O checkpoint da tarefa registra a branch e o SHA aprovado para rastreabilidade.
- Não exige migration nova: utiliza o campo request_digest já existente.
- Teste unitário adicional cobre a mudança de digest quando o SHA é diferente.
- Status: implementado na branch `ksi/stinger-approval-head-sha-2026-12-11`; aguardando CI. Nenhum deploy.
