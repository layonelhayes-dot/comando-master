# KSI — Master Ecosystem Audit (Baseline)
**Data:** 2026-12-11  
**Versão:** 0.1 — diagnóstico inicial baseado em evidências  
**Repositório:** `layonelhayes-dot/comando-master`  
**Branch de auditoria:** `ksi/master-audit-execution-2026-12-11`  
**Head auditado:** `0756dedcdaac8ba1b5b9cfc40d6a245d1c486e7c`

> Este documento é uma linha de base auditável, não uma declaração de conclusão do ecossistema. Percentuais são estimativas conservadoras e serão atualizados após testes adicionais e correções. Nenhuma operação de merge, deploy, migração ou alteração de produção foi executada durante esta auditoria.

## 1. Escopo e rastreabilidade

### Repositórios acessíveis
- `comando-master`: repositório central da KSI.
- `molde-master`: projeto adjacente; não representa um dos 13 componentes.
- `oi-welcome-hub`: projeto adjacente; não foi identificado como componente KSI.
- O projeto Supabase `Controle` existe e está ativo, mas não há repositório GitHub `Controle` instalado nesta conexão.
- `pdv-loja-paqueta` não foi localizado entre os repositórios GitHub acessíveis nesta sessão.

### Estado das branches/PRs
- `main`: `9490db603fcf39d88fdf9cc34c269a45868ac277`; ainda não contém as consolidações das PRs e contém três arquivos adicionados por engano, alvo da PR #48.
- PR #42: aberta, Draft, não mesclada; fase 1, independente.
- PR #43: aberta, Draft, não mesclada; fase 2, deriva de `main`.
- PR #44: aberta, Draft, não mesclada; redesign de interface, deriva do head da PR #43 (`20034dbc...`).
- PR #45: aberta, Draft, não mesclada; correções de interface/cofres, deriva do head da PR #44 (`207501c4...`).
- PR #46: aberta, Draft, não mesclada; auditoria-mestre, deriva do head da PR #45 (`0756dedc...`).
- Grafo correto: #43 → #44 → #45 → #46. A PR #42 é uma linha de trabalho independente. Não mesclar/rebasear automaticamente.
- A branch histórica `android/local-native-app` continua existente em `66ea1be1...`. O arquivo Kotlin `MainActivity.kt` tem o mesmo blob SHA da branch auditada, mas o workflow nessa branch tem versão diferente/mais antiga; o builder fixa o dispatch nela. É risco de deriva de pipeline, não falha funcional comprovada.
- Não mesclar PRs nem reescrever histórico durante a consolidação sem autorização.

### Evidência de código
- Árvore da branch auditada: 327 arquivos.
- 12 migrations Supabase no repositório e 12 versões correspondentes registradas no projeto Supabase.
- 10 módulos de especialistas com contratos/implementações TypeScript; KS-DB e KS-F permanecem marcados como `development-only`.
- A KSI e o STINGER estão integrados a uma Edge Function central, mas o fluxo de execução ainda não é um worker persistente.

## 2. Método de estimativa

Percentual estimado considera cinco dimensões:
- Implementação e cobertura funcional: 25%.
- Funcionamento comprovado: 25%.
- Integração com o ecossistema: 20%.
- Segurança e controle de permissões: 15%.
- Testes, documentação e rastreabilidade: 15%.

Uma interface ou função isolada não conta como funcionalidade concluída. Recursos que dependem de credenciais, hardware, serviços externos ou drivers reais recebem pontuação parcial até serem testados. Os valores abaixo são estimativas arredondadas em múltiplos de 5, não métricas automatizadas.

## 3. Matriz inicial de metas

| Componente | Atual estimado | Meta oficial | Diferença | Evidência / principal limite |
|---|---:|---:|---:|---|
| KSI | 75% | 95% | 20 pp | UI, auth owner-only, Supabase, sessões, cofres e bridge nativa; falta validação física, sincronização offline completa e observabilidade integrada. |
| STINGER | 70% | 95% | 25 pp | Chat, análise, GitHub, PR/CI, provedores, aprovações e histórico; execução síncrona, sem worker/heartbeat/retomada automática. |
| KS-C | 55% | 90% | 35 pp | Android debug/AAB, iOS archive unsigned e Tauri Windows; geração de ícones corrigida e pipeline iOS/Windows passou no run 48791167326. Falta intake/build genérico por SHA e validação física/assinatura. |
| KS-BT | 50% | 95% | 45 pp | Planejamento e avaliação de testes, CI e suíte automatizada; não executa projetos externos em runner isolado próprio. |
| KS-3D | 40% | 90% | 50 pp | Primitivas box/esfera/cilindro/cone e exportação OBJ/STL; sem editor, importação, materiais ou pipeline 3D integrado. |
| KS-T | 35% | 95% | 60 pp | Avaliação determinística de candidatos e relatórios; não há pesquisa autônoma contínua com fontes, datas e evidências verificadas. |
| KS-S | 50% | 95% | 45 pp | Scanner estático local, redaction, Gitleaks e Security Scan; não equivale a monitoramento contínuo, DAST ou resposta automatizada. |
| KS-V | 35% | 95% | 60 pp | Manifestos SHA-256, verificação de integridade e preflight de restauração; sem backup externo versionado/assinado e restauração real validada. |
| KS-I | 35% | 95% | 60 pp | Agregação determinística, gargalos e percentis; sem coleta/telemetria operacional persistente abrangente. |
| KS-N | 40% | 95% | 55 pp | Validação HTTPS, DNS, endereços e redirects, permissões e retry; sem camada universal de conectores/webhooks com execução e telemetria. |
| KS-Ts | 30% | 90% | 60 pp | Ledger local em centavos e limites orçamentários; sem persistência financeira integrada, reconciliação e relatórios completos. |
| KS-F | 35% | 90% | 55 pp | Validação de nomes/refs/caminhos, snapshots, diff e plano de commit; adaptador Git é contrato, não execução operacional. |
| KS-DB | 35% | 90% | 55 pp | Validação de schema e SQL parametrizado para PostgreSQL/SQLite; sem driver conectado, migrações executadas ou operação liberada. |

## 4. Diagnóstico por componente

### KSI — ecossistema e plataforma
**Existe:** interface React/TanStack, autenticação com verificação server-side do owner, persistência local, sessões por projeto, integrações Supabase, catálogo de plugins, cofres separados KSI/projeto, ponte Capacitor e rotas de diagnóstico/build.  
**Limites:** validação física Android/Windows/iOS não comprovada; sincronização offline transacional permanece planejada; a rota principal contém grande concentração de UI/estado em um arquivo extenso; a revogação individual de credenciais foi adicionada na PR #46 e passou pelo build web/type-check do head atual; ainda falta teste integrado com Storage real. A tela de plugins não oferece teste para Tavily/Browserless.  
**Próximo:** modularizar sem redesenhar, concluir testes de dispositivo, implementar revogação explícita, fechar observabilidade e sincronização.

### STINGER — executor central
**Existe:** chat, análise, fallback de provedores, leitura de árvores GitHub, alterações limitadas, branches/PRs, consulta de CI, reparo limitado, arquivos, navegador e aprovação server-issued de uso único vinculada a owner/repositório/branch/pedido/contexto.  
**Limites:** o caminho `execute` cria registro em `stinger_tasks` e executa dentro da requisição da Edge Function. Estados `queued`, `retry_wait` e `checkpointed`, índice de fila e a função SQL `ksi_claim_stinger_task(uuid, integer)` com `FOR UPDATE SKIP LOCKED` existem. A função de claim é restrita a `service_role`, mas nenhum worker ativo foi localizado que a invoque, renove lease, grave checkpoints incrementais e retome após reinício. O `task-history` reconcilia leases expirados somente quando o usuário abre o histórico, marcando a tarefa como `failed`; isso não é recuperação automática. A inferência real com credenciais do owner ainda não foi validada.  
**Próximo:** separar submissão e execução, worker durável, claim atômico, heartbeat, idempotência, retries limitados, cancelamento e recuperação verificável.

### KS-C — empacotamento
**Existe:** Capacitor Android, APK/AAB debug, archive iOS unsigned, Tauri Windows, manifestos de proveniência e um template Android Kotlin declarativo.  
**Limites:** o builder atual gera apps nativos declarativos de 1–12 telas, não compila arbitrariamente um repositório criado pelo STINGER. A página do builder fixa `comando-master` e a branch legada `android/local-native-app`. O job Windows falhou no comando de ícones por imagem de origem não quadrada. Nenhum artefato está assinado para distribuição comercial.  
**Próximo:** corrigir ícones, validar build Windows, implementar intake por commit SHA imutável e runner isolado, assinatura e instalação/atualização física.

### KS-BT — testes e validação
**Existe:** criação de planos, normalização de casos/resultados, agrupamento de falhas, avaliação de evidências e CI.  
**Limites:** a biblioteca analisa resultados fornecidos; não é um executor de testes externo. Não há runner isolado próprio para projetos não confiáveis nem validação completa de desempenho/estabilidade em dispositivos.  
**Próximo:** contratos de execução, runners isolados, artefatos de evidência, cobertura e regressão por projeto.

### KS-3D — recursos tridimensionais
**Existe:** geometria procedural limitada (box, esfera, cilindro, cone), validação de malhas e exportação OBJ/ASCII STL, com limites de tamanho e testes.  
**Limites:** não foi localizado editor visual integrado, importação de formatos, materiais, texturas, rigging, animação ou integração com engine 3D.  
**Próximo:** definir pipeline e formatos prioritários antes de adicionar recursos.

### KS-T — pesquisa tecnológica
**Existe:** avaliação determinística de candidatos, score explicável, custo, licença, manutenção, compatibilidade e segurança.  
**Limites:** o módulo não executa pesquisa externa nem garante evidência de fontes atuais; a avaliação depende de dados fornecidos.  
**Próximo:** ingestão de fontes com URL/data, comparação, confiança, expiração de evidência e aprovação humana antes da integração.

### KS-S — segurança
**Existe:** redaction, varredura estática de fontes, normalização de achados, Gitleaks em histórico e workflow de segurança.  
**Limites:** scanner heurístico não substitui SAST/DAST/pentest; não há monitoramento contínuo abrangente nem política de resposta automatizada.  
**Próximo:** inventário de ativos, varreduras periódicas, SBOM, gestão de vulnerabilidades e alertas rastreáveis.

### KS-V — proteção de ativos
**Existe:** manifestos SHA-256, verificação de integridade, limites de arquivos e pré-validação de planos de restauração.  
**Limites:** hash não comprova origem/autenticidade; não há backup externo versionado, assinatura dos manifestos, restauração executável ou teste periódico de recuperação.  
**Próximo:** snapshots imutáveis, assinatura, cópias separadas e exercícios de restauração.

### KS-I — inteligência
**Existe:** agregação de eventos, análise de gargalos e latência p50/p95.  
**Limites:** funções determinísticas recebem eventos; não foi comprovada coleta contínua, armazenamento histórico, dashboards e recomendações alimentadas por telemetria real.  
**Próximo:** padronizar eventos, origem, retenção, métricas e painéis.

### KS-N — integrações
**Existe:** validação de endpoint HTTPS, hosts privados, DNS, cadeia de redirects, permissões e backoff.  
**Limites:** validação não é integração funcional; a execução de conectores e webhooks ainda depende de adapters e controles de egress no ambiente real.  
**Próximo:** contratos de conectores, health checks, webhooks assinados, retries, circuit breaker e logs sem segredos.

### KS-Ts — finanças
**Existe:** registros locais de receita/despesa em centavos, resumo e limiar de orçamento.  
**Limites:** sem persistência financeira integrada, centros de custo, consumo real de APIs, conciliação e relatórios completos.  
**Próximo:** modelo financeiro, persistência e coleta de custos sem contratar serviços pagos.

### KS-F — projetos e versionamento
**Existe:** validação de nomes, refs e caminhos, snapshots, diff e plano de commit com aprovação.  
**Limites:** o adaptador Git é interface; não há execução isolada de Git pelo componente. STINGER já usa API GitHub diretamente, então a futura integração deve evitar duplicar a mesma responsabilidade.  
**Próximo:** definir fronteira KS-F/STINGER e implementar adapter isolado, somente após autorização operacional.

### KS-DB — banco de dados
**Existe:** contratos de schema, validação de identificadores, planos SQL parametrizados, migração e verificação de autorização.  
**Limites:** sem driver conectado; permanece corretamente `development-only`. A função de execução exige driver e contexto de permissão, mas não foi localizado driver real autorizado.  
**Próximo:** manter bloqueado até existir ambiente isolado, backup, plano de rollback e autorização específica.

## 5. Evidências Supabase — projeto KSI

- Projeto `yhesbpspjprmeuehxwyp`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, plano Free.
- 12 migrations registradas no banco, correspondentes às 12 migrations presentes na branch auditada.
- Edge Functions `command-center` e `ksi-access` estão ativas com `verify_jwt=true` (versões 160 e 64 no momento da consulta).
- A recuperação do bundle da Edge Function `command-center` falhou na primeira tentativa, mas a revalidação posterior conseguiu obter o código implantado: versão 160, `verify_jwt=true`, SHA de bundle `3727591364f0a88ef23328ade8ca8b82437aa06b62145c745c85f601e5448deb`. O bundle importa `validateIntegrationProject`, mas não `resolveIntegrationScope`; não contém `credential-revoke`, referências ao ledger `ksi_operation_approvals` ou `approvalId`, nem o fluxo `stinger_tasks` presente na branch atual. A divergência de backend está confirmada, não apenas sem hash: o deploy continua anterior às mudanças recentes. O metadado reporta `updated_at=2026-12-08T12:09:35Z`. Não publicar a função sem aprovação explícita.
- A branch `main` ainda mantém `.env` versionado. O arquivo contém somente URL/identificador e chave publishable do Supabase, sem service-role ou chave privada; porém seu project ref é `aspolxkuiqniaaivagta` (projeto **Controle**), enquanto o projeto KSI ativo correto é `yhesbpspjprmeuehxwyp`. É uma divergência de configuração capaz de apontar o app para o backend errado, não um segredo vazado. A PR #46 remove `.env` e mantém `.env.example` com placeholders, mas isso ainda não chegou à `main`.
- Tabelas públicas da KSI estão com RLS habilitado.
- `ksi_access_requests`, `ksi_operation_approvals`, `ksi_signup_rate_limits`, `stinger_project_memory` e `stinger_tasks` não têm policies, mas também não concedem SELECT a `anon` ou `authenticated`; permanecem service-only. Não criar policies públicas para silenciar o advisor.
- O cofre `ksi-integration-vault` está privado, com limite de 20 KB e MIME JSON.
- Entre as extensões de infraestrutura consultadas, somente `supabase_vault` está instalada. `pg_cron`, `pg_net`, `pgmq` e `pgsodium` estão disponíveis no catálogo, mas `installed_version` é nulo; o schema `cron` não existe e não há agendador STINGER ativo. Nenhuma extensão foi instalada.
- `ksi_members` contém um owner aprovado e um membro pendente; não houve exclusão ou alteração de contas.
- `stinger_tasks` está vazio no banco consultado; a persistência foi verificada estruturalmente, não por histórico de tarefas reais.
- Advisor de segurança: leaked-password protection desabilitado. A documentação oficial informa disponibilidade a partir do plano Pro; a organização está no Free. Não houve upgrade nem alteração de billing.
- Advisor de performance sinaliza 12 índices sem uso; não remover índices sem volume de dados e análise de workload.

## 6. CI e artefatos observados

No head `0756dedc...`:
- KSI pull request validation: sucesso.
- Android build: sucesso; APK/AAB debug e manifestos de proveniência.
- Security Scan: sucesso.
- O último workflow multiplataforma observado é do SHA `7eb40ea2...`; iOS concluiu com archive unsigned e Windows falhou na geração de ícones.
- O SHA `0756dedc...` alterou apenas a Edge Function em relação a `7eb40ea2...`; não houve novo build multiplataforma. O defeito do ícone continua pendente.
- Não há assinatura de produção nem validação física dos artefatos.

## 7. Pendências consolidadas por prioridade

### P0 — crítica
**Nenhuma vulnerabilidade crítica foi confirmada nas evidências acessíveis nesta linha de base.** O scan Gitleaks passou; as tabelas KSI têm RLS; tabelas sem policies não concedem SELECT a clientes; o cofre de integrações é privado. A paridade de backend ainda é uma pendência P1, não uma falha confirmada.

### P1 — muito alta
- **P1-01 — Paridade de backend:** divergência confirmada entre o bundle implantado (versão 160, atualizado em 08/12) e a branch #46: faltam escopos separados, aprovação server-issued, revogação e tarefas persistentes. Preparar release e testes de contrato; deploy depende de aprovação explícita. Responsável: KSI/KS-N.
- **P1-02 — Fila STINGER:** implementar worker, claim atômico, heartbeat, checkpoints incrementais, retry, cancelamento e recuperação; hoje a execução ocorre na requisição. A execução atual usa branch aleatória (`ksi/agent-<uuid>`), então a retomada precisa de branch determinística por task ID e reconciliação de PR/commit para evitar duplicação após timeout.
- **P1-04 — Intake genérico KS-C:** substituir dependência de branch fixa por repositório/commit SHA imutável, checkout isolado e build sem modificar origem. Responsável: KS-C/STINGER.
- **P1-05 — Grafo de PRs:** documentar e normalizar a sequência #43 → branch-base da #45 → mudanças subsequentes, sem mesclar automaticamente.
- **P1-07 — Verificação de owner:** manter owner-only e confirmar que o único owner aprovado é a conta correta; o registro pendente não deve receber privilégios.
- **P1-08 — Testes físicos:** validar APK instalado, persistência após reinício, bridge, rede, permissões e comportamento offline; validar Windows em máquina real.
- **P1-09 — Integração operacional dos especialistas:** os dez módulos possuem funções e testes, mas o dispatcher local não tem call sites de produção na UI nem na Edge Function. Criar contrato compartilhado e roteamento explícito pelo STINGER, com permissões, limites e evidências; não contabilizar módulos como operacionais antes de teste ponta a ponta.
- **P1-10 — Branch de trabalho KSI:** a rota principal fixa o projeto comando-master na branch histórica android/local-native-app para análise, leitura e execução. Definir seleção explícita de branch/SHA por projeto e migração segura; não trocar automaticamente o destino de escrita do STINGER.
- **P1-11 — Leitura com efeito colateral:** task-history está classificada como read-only, mas altera tarefas com lease expirado para failed. Separar consulta de reconciliação e testar concorrência antes de implementar o worker.
- **P1-12 — Configuração Supabase da main:** o .env versionado aponta para o projeto Controle, não para o projeto KSI. Remover a configuração rastreada e manter placeholders; a correção está na linha de trabalho #46, mas ainda não chegou à main.
- **P1-13 — Exposição de propriedade intelectual:** comando-master está público. Avaliar mudança para privado e revisar permissões/histórico; decisão de visibilidade permanece com o proprietário e não será executada automaticamente.

### P2 — alta
- **P2-01 — Credenciais:** revogação por provedor e escopo implementada na branch #46; policy classifica a ação como crítica e a UI exige confirmação. Falta teste de integração com Storage real e validação no backend implantado; permanecem pendentes testes de conexão para Tavily/Browserless.
- **P2-02 — Cofre Supabase por projeto:** permitir configuração controlada no painel do projeto, mantendo credenciais administrativas fora do chat/modelo.
- **P2-03 — Infraestrutura do worker:** aproveitar a tabela existente e a função SQL `ksi_claim_stinger_task` já implementada; criar worker isolado, heartbeat, checkpoint e agendamento. Não instalar `pg_cron`/`pg_net`/`pgmq` sem demonstrar necessidade. Agendamento e extensão em produção exigem aprovação/deploy.
- **P2-04 — KS-BT runner:** executar testes em ambiente isolado com evidências reproduzíveis.
- **P2-05 — KS-S:** SAST/DAST, SBOM, alertas e resposta.
- **P2-06 — KS-V:** backups versionados, assinados e restauração ensaiada.
- **P2-07 — KS-I:** telemetria persistente e dashboard.
- **P2-08 — KS-N:** adapters reais, webhooks e observabilidade.
- **P2-09 — KS-T:** pesquisa com fontes verificáveis e validade temporal.
- **P2-10 — KS-Ts:** persistência e relatórios financeiros.
- **P2-11 — Documentação:** reconciliar docs de 09/12 com o estado de 11/12; há texto de lockfiles e estado de componentes que não reflete a árvore atual.
- **P2-12 — Auth hardening:** leaked-password protection está desabilitado no plano Free; a documentação Supabase o disponibiliza a partir do Pro. Manter como hardening pendente, sem upgrade/billing automático.
- **P2-13 — Aprovação de operações críticas:** credencial-save/revoke e outras ações críticas ainda usam o booleano confirmedCritical enviado pelo cliente. A UI exige confirmação, mas o servidor deve evoluir para aprovações server-issued de uso único nas operações sensíveis, sem confundir confirmação visual com autorização robusta.
- **P2-14 — PR de credenciais duplicada:** PR #47 adiciona integration-remove em paralelo ao credential-revoke já existente na #46 e está baseada em SHA antigo. Consolidar uma única implementação; não mesclar as duas.
- **P2-15 — Validação do molde-master:** investigar a falha de validate-master.yml sem jobs/logs expostos e executar testes/build em ambiente apropriado; não considerar os 419 testes do relatório de 05/12 como validação atual.

### P3 — média
- **P3-00 — KS-C Builder:** migrar o dispatch do workflow nativo da branch histórica para uma referência versionada/selecionável, depois que a sequência de PRs for consolidada; hoje o template Kotlin é idêntico, mas o YAML do workflow diverge.
- **P3-01 — KSI UI:** modularizar a rota principal sem alterar o layout aprovado.
- **P3-02 — KSI:** sincronização offline transacional e resolução de conflitos.
- **P3-03 — KS-3D:** importação, edição visual e pipeline de assets.
- **P3-04 — KS-F/KS-DB:** adapters isolados, somente após pré-requisitos e autorização.
- **P3-05 — Plugins:** status visual deve refletir também provedores configurados por env server-side, não apenas objetos listados no vault.
- **P3-06 — Arquitetura da interface:** a rota principal concentra 1.483 linhas de UI/estado/fluxo; modularizar por domínio sem alterar o layout industrial aprovado.
- **P3-07 — Visualização de componentes:** os nós principais exibem provedores/infraestrutura (Gemini, ChatGPT, Supabase, GitHub e KS-C), não o inventário dos 13 componentes. Manter essa visualização como mapa de integrações ou criar visão separada dos componentes; não usá-la como evidência de integração funcional.

### P4 — baixa
- Otimização de índices após observar workload real.
- Redução de duplicação em documentação e contratos.
- Melhorias de UX para histórico, evidências e relatórios.

### P5 — futura
- Pipeline multimídia completo (voz/áudio/vídeo).
- Ferramentas 3D avançadas, animação e materiais.
- Previsões estratégicas e otimização financeira avançada.

## 8. Plano de execução revisado

1. **Fase 0 — Diagnóstico:** concluir auditoria de código, banco, branches, docs e workflows; produzir baseline versionada.
2. **Fase 1 — Correções estruturais:** resolver CI Windows, docs inconsistentes, lockfiles e contratos de integração; preservar interfaces existentes.
3. **Fase 2 — KSI/STINGER:** worker persistente, checkpoints, recuperação, auditoria e paridade do backend.
4. **Fase 3 — KS-C:** intake genérico por SHA, runner isolado, Android/iOS/Windows, artefatos e assinatura preparada.
5. **Fase 4 — KS-BT:** runners, testes de integração/e2e/regressão e evidências.
6. **Fase 5 — KS-S/KS-V:** segurança contínua, backup e restauração.
7. **Fase 6 — KS-I/KS-T:** telemetria e pesquisa com fontes.
8. **Fase 7 — KS-N:** adapters, APIs e webhooks.
9. **Fase 8 — KS-Ts/KS-F/KS-DB:** persistência e adapters isolados; KS-F/KS-DB permanecem desativados até autorização.
10. **Fase 9 — KS-3D:** pipeline 3D conforme escopo priorizado.
11. **Fase 10 — Validação integrada:** regressão, segurança, builds e metas por componente.
12. **Fase 11 — Intervenção manual:** credenciais, planos/contas, assinatura, hardware e aprovações finais.

## 9. Intervenções que não podem ser resolvidas autonomamente

- Ativar leaked-password protection exige plano Pro ou superior segundo a documentação Supabase; não alterar plano nem billing sem aprovação.
- Fornecer/rotacionar credenciais e decidir quais provedores externos devem ser habilitados.
- Assinar builds com certificados/chaves de distribuição.
- Testar instalação e hardware físico.
- Aprovar integrações externas e operações sensíveis.
- Confirmar identidade do owner aprovado caso seja necessária mudança na associação de conta.

## 10. Restrições operacionais mantidas

- Sem merge, deploy, publicação, exclusão de dados, alteração de produção, mudança de billing ou contratação de serviço.
- KS-DB e KS-F continuam development-only.
- Toda tecnologia externa pesquisada pelo KS-T depende de aprovação antes de incorporação.
- Todo trabalho autônomo deve ocorrer em branch isolada, com testes e evidências.


## 11. Addendum de execução e validação — 2026-12-11

### Correções/achados adicionais
- O registry do KS-BT foi corrigido para exibir o nome oficial **KSI Build & Testing**, substituindo o rótulo incorreto “KSI Bot Tester”; o teste do registry foi atualizado para impedir regressão.
- A auditoria da migration confirmou que a função SQL `ksi_claim_stinger_task(uuid, integer)` já implementa claim atômico com `FOR UPDATE SKIP LOCKED`, lease limitado e execução exclusiva por `service_role`. Portanto, não é correto afirmar que o claim atômico está ausente: a lacuna é o worker/heartbeat/checkpoint/retomada que consome essa função.
- O workflow KS-C Cross-platform foi concluído com sucesso para iOS e Windows no run `48791167326`. O MSI Windows e o archive iOS unsigned foram publicados como artifacts de CI. Isso valida a pipeline, não assinatura comercial nem instalação física.
- No run `48791167258`, passaram build web, testes, type-check da Edge Function e compilação do template Android nativo. No run `48791167246`, Gitleaks no histórico passou.
- O artefato Windows é um MSI de CI; o archive iOS permanece sem assinatura. Não há evidência de instalação em dispositivo físico.
- A PR #46 continua Draft e sem merge. As validações acima correspondem ao SHA anterior às duas alterações de nomenclatura do KS-BT; é necessário aguardar nova CI no head atual antes de declarar a alteração validada.

### Escopo ainda não concluído
A linha de base cobre o repositório central e evidências disponíveis no Supabase, mas não prova auditoria de todos os arquivos de repositórios adjacentes inacessíveis, testes físicos, paridade do bundle implantado, worker ativo ou metas atingidas. Os percentuais da matriz permanecem estimativas, não status final.


### Execução adicional — revogação de credenciais
- Implementada a ação server-side `credential-revoke`, com validação de provedor e escopo, isolamento KSI/projeto e remoção via Supabase Storage API.
- Adicionada função cliente `revokeProjectIntegration`.
- O modal de credenciais agora apresenta ação **REVOGAR**, exige confirmação explícita e atualiza a lista após a remoção.
- Adicionado teste explícito de que `credential-revoke` exige confirmação do owner.
- Esta implementação está somente na branch/PR #46. Nenhuma credencial real foi removida. A validação completa do código atualizado ainda está pendente.


## 12. Registro de decisões e propostas anteriores

### Decisões oficiais preservadas
- **Identidade:** KSI significa **Kinetic Solutions Interface** e representa o ecossistema completo; STINGER é o executor central.
- **Responsabilidades:** KS-C cuida do empacotamento nativo; KS-BT de testes/validação; KS-3D de recursos tridimensionais; KS-T de pesquisa tecnológica; KS-S de segurança; KS-V de propriedade intelectual e recuperação; KS-I de inteligência; KS-N de integrações; KS-Ts de finanças; KS-F de repositórios/versionamento; KS-DB de dados.
- **Aprovação externa:** tecnologias avaliadas pelo KS-T não são incorporadas sem aprovação do usuário; depois da aprovação, o STINGER pode executar.
- **Segurança operacional:** KSI é de uso pessoal; não exigir autorização por e-mail como substituto do owner gate server-side.
- **Cofres:** credenciais KSI são isoladas das credenciais de cada projeto. Plugins são catálogo de ferramentas, não cofre. Credenciais recebidas pelo chat do STINGER pertencem ao repositório ativo.
- **Ativação controlada:** KS-DB e KS-F permanecem development-only até existirem drivers/adapters isolados, aprovação, backup/rollback e autorização específica.
- **Entrega nativa:** objetivo é APK nativo instalado em hardware, não apenas atalho/web preview. Builds debug e artefatos unsigned não equivalem a distribuição pronta.
- **Custo:** priorizar ferramentas gratuitas/open source; não contratar serviços, alterar planos ou gerar custos sem aprovação.
- **Preservação:** branches e PRs isoladas; sem merge, deploy, publicação, exclusão ou alterações externas sensíveis sem autorização.

### Decisões de interface aprovadas a preservar
- Linguagem visual industrial/mecânica, inspirada na KSI de *Transformers: A Era da Extinção* e no Stinger.
- Paleta aprovada para testes: preto/grafite, aço/prata fosco e vermelho; verde neon não é obrigatório nem dominante.
- Logo original sem fundo branco, integrada ao fundo; não redesenhar a marca nem o símbolo DIABLO aprovado.
- Menu retrátil compacto; controles de conversa, sino, visibilidade e configurações dentro do menu.
- Seletor de repositório acima das mensagens e separado do chat; conversas separadas por projeto.
- Modos dentro do compositor; não alterar o símbolo DIABLO nem fazer redesenho amplo durante correções funcionais.

### Propostas aprovadas ou em andamento, ainda não comprovadas como concluídas
- Execução independente do STINGER com fila persistente, worker, recuperação e checkpoints: a tabela e função SQL de claim atômico existem, mas o worker operacional ainda não foi localizado.
- Integração nativa Android/Windows e persistência local: há código e CI, mas falta validação física.
- Cofres separados KSI/projeto: implementados nas PRs #45/#46; revogação adicionada na PR #46, aguardando validação.
- Consolidação dos 13 componentes: contratos e testes existem, mas os níveis operacionais variam; não presumir que todos sejam agentes autônomos.
- Roadmap: consolidar KSI/STINGER/KS-C, depois KS-BT, KS-T e KS-3D; KS-DB/KS-F permanecem posteriores, respeitando dependências.

### Propostas futuras, ainda não aprovadas para incorporação
- Pesquisa externa contínua com coleta automática de fontes.
- Pipeline multimídia completo e recursos 3D avançados.
- Telemetria estratégica e previsões financeiras avançadas.
- Novos provedores, plugins e serviços externos que impliquem permissões, custos ou compartilhamento de dados.


### Atualização de validação — head `cad0cabe9b2c511306f77afb45b8679809845b90`
- Workflow `48793124997`: lint, auditoria de dependências, type-check dos módulos especializados, testes automatizados, testes KS-C e type-check da Edge Function concluídos com sucesso; build web concluído com sucesso.
- O job de compilação do template Android ainda estava em execução na última consulta; não declarar build Android aprovado até terminar.
- Security Scan `48793118243`: Gitleaks no histórico concluído com sucesso.
- A revogação de credenciais e a correção de nome KS-BT passaram pelos checks de código do head atual. A operação de revogação não foi executada contra credenciais reais.


## 13. Repositório de projeto vinculado — `molde-master`

Este repositório é um projeto gerenciado pela KSI, não um dos 13 componentes. Foi incluído na auditoria como repositório de projeto, mantendo sua autonomia comercial e de backend.

### Inventário verificado
- Repositório privado `layonelhayes-dot/molde-master`, branch `main` (`7d6f89fc...`), 563 arquivos no tree consultado nesta revalidação.
- Stack React 19, TypeScript, Vite/TanStack Start, Capacitor 7, PostgreSQL/Drizzle.
- 73 migrations SQL (`0000` a `0072`), 73 snapshots e 73 entradas no journal; sequência e contagem verificadas no tree e em `drizzle/migrations/meta/_journal.json`.
- O documento `docs/molde-mestre.md` dizia 72; a contagem foi corrigida para 73 na PR #1 do próprio repositório. O relatório V6 foi marcado como snapshot histórico de 72, sem afirmar que a migration 0072 foi aplicada no backend remoto.
- `.env` está versionado e contém somente variáveis de conexão pública Supabase (URL, project ref e publishable key); a inspeção de nomes de variáveis não encontrou service-role, senha, token privado, signing secret ou database URL. Ainda assim, o pacote de distribuição exclui `.env` e o repositório mantém `.env.example`. A ausência de segredo no arquivo atual não transforma `.env` versionado em boa prática.
- O README e o script de empacotamento explicitam que cada cliente recebe backend/Auth/Storage/hospedagem/APK independentes; não é SaaS multi-tenant. O script de pacote exclui vínculo Git, `.env`, configurações gerenciadas, credenciais, certificados e artefatos.
- O relatório técnico de 05/12 registra recursos existentes e testes dirigidos para lotes, folha e compras, mas não substitui uma nova execução integral de todos os testes nem comprova a aplicação de 73 migrations em backend novo.

### Falhas de CI e correção preparada
- O workflow `Build Android APK` falhou no run `48081804200` antes da instalação de dependências/build. O log confirma que `android-actions/setup-android@v3` tentou instalar `sdkmanager tools`, pacote que não existe mais.
- PR #1 (`molde-master`) remove a action antiga e configura o Android SDK diretamente, instalando `platform-tools`, `platforms;android-35` e `build-tools;35.0.0`; também corrige a contagem documental das migrations. PR aberta como Draft, sem merge: https://github.com/layonelhayes-dot/molde-master/pull/1.
- O workflow `validate-master.yml` também aparece como falha nos runs recentes, mas a API consultada não retornou jobs para esses runs; a causa permanece não diagnosticada. Não declarar o CI do projeto aprovado.
- O workflow de APK não é disparado por pull request; a correção do setup só poderá ser validada integralmente por execução autorizada do workflow após merge ou por uma rotina de smoke-test específica. Nenhum APK foi gerado nesta auditoria.

### Limite e próximos passos
- A auditoria do `molde-master` é estrutural/documental e baseada em tree, arquivos de configuração, migrations e evidências de CI; não é uma auditoria completa de cada uma das 520 entradas.
- Prioridade: resolver a falha de SDK, diagnosticar o workflow de validação sem jobs, executar testes/build com ambiente de CI e verificar a migration 0072 no backend correto antes de afirmar paridade.
- O projeto `pdv-loja-paqueta` não está acessível na instalação GitHub atual; o projeto Supabase chamado `Controle` não possui repositório GitHub correspondente disponível nesta conexão. Não presumir acesso aos dados/código desses projetos.


## 14. Execução incremental posterior — 2026-12-11

### KS-BT — evidência de testes
- A estrutura de KS-BT declarava `command` e `evidence` em `TestResult`, mas descartava esses campos durante a normalização e não os retornava em `evaluateTestPlan`.
- Corrigido na branch #46: preserva referências e comando no relatório de avaliação, limita o comando a 1.000 caracteres, exige referências não vazias e aplica `redactSecurityText` antes de retornar conteúdo.
- Dois testes novos cobrem preservação, redação de texto sensível, limite de comando e referências vazias.
- Workflow de validação `48794170519` passou em testes automatizados, lint, type-check de módulos, testes KS-C, build web, type-check/testes da Edge Function e build Android nativo, no head `e7136c84...`.
- Security Scan `48794165599` passou. A nomenclatura oficial KS-BT também está corrigida.

### Molde Master — validação PagBank
- A auditoria encontrou que `validarTokenPagbank` fazia GET em `/public-keys/card` e, em HTTP 404, executava POST para criar uma chave pública. A documentação oficial define GET como consulta e POST como criação; o aplicativo mantém cartão manual e não utiliza criptografia de cartão no PagBank. Portanto, criar a chave durante uma simples validação de token era um efeito colateral desnecessário.
- PR #1 remove o POST automático: validação usa somente GET; 401/403 rejeitam o token; 404 significa que não há chave pública criada e é aceito para o fluxo Pix; outros erros permanecem falhas. Testes novos cobrem esses estados.
- Nenhum token real foi enviado e nenhuma chave pública foi criada durante a auditoria.
- A validação CI do `molde-master` continua inconclusiva: o workflow `validate-master.yml` aparece como falha sem jobs retornados pela API; o workflow APK não executa em pull requests. A alteração de SDK e os testes PagBank permanecem sem execução completa nessa instalação.

### Restauração de integridade de branches
- A PR #48 contém somente a remoção de três arquivos adicionados indevidamente a `main` durante uma atualização sem o parâmetro `branch`. Os arquivos e versões de trabalho permanecem preservados na PR #46.
- A PR #48 está Draft e não mesclada; até a aprovação/merge, a árvore de `main` ainda contém esses três arquivos. Não foi feito reset forçado nem merge automático.

## 14. Revalidação posterior — 2026-12-11

### 14.1 Paridade do backend implantado

- A Edge Function command-center implantada foi recuperada na versão 160. O código remoto não contém o escopo separado KSI/projeto (resolveIntegrationScope), a revogação credential-revoke, a validação server-issued de aprovação (approvalId/ksi_operation_approvals) nem o histórico persistente de tarefas que existem na branch #46.
- A Edge Function ksi-access versão 64 está ativa e retorna HTTP 410 para cadastro público; o código remoto explica que o acesso é provisionado pelo proprietário. Ambas as funções usam verify_jwt=true.
- Conclusão: a configuração Supabase contém migrations recentes, mas o backend Edge implantado não está em paridade com a branch atual. Isso bloqueia a validação de ponta a ponta de cofres separados, revogação e aprovação de execução. Nenhum deploy foi realizado.

### 14.2 Verificação de autorização e dados

- Consulta SQL read-only confirmou 1 membro owner/approved e 1 membro member/pending; nenhum privilégio foi alterado.
- As cinco tabelas internas sinalizadas pelo advisor RLS (ksi_access_requests, ksi_operation_approvals, ksi_signup_rate_limits, stinger_project_memory, stinger_tasks) não concedem SELECT a anon nem a authenticated. O aviso de RLS sem policy, isoladamente, não comprova exposição.
- A tabela stinger_tasks não contém tarefas no momento da consulta.
- A função SQL ksi_claim_stinger_task(uuid, integer) existe; usa FOR UPDATE SKIP LOCKED, limita lease a 15–900 segundos, tem search_path vazio, não é SECURITY DEFINER e concede EXECUTE somente a service_role. Não foi localizado worker que a consuma.
- O aviso de leaked-password protection continua ativo; 12 índices aparecem como nunca usados. Nenhum índice foi removido e nenhuma configuração de Auth foi alterada.

### 14.3 Achado adicional no fluxo STINGER

- A execução da branch cria a tarefa como running, atribui lease de 10 minutos e executa o trabalho dentro da própria requisição da Edge Function; depois marca completed ou failed. A fila durável ainda não tem worker, heartbeat, checkpoint incremental nem retomada automática.
- A ação task-history está classificada como read-only em operation-policy.ts, mas o handler atualiza tarefas com lease expirado para failed ao consultar o histórico. Isso faz uma leitura produzir mudança de estado e não representa recuperação automática. Corrigir a separação entre consulta e reconciliação antes de ativar worker.
- A função de claim SQL está corretamente restrita; a lacuna é o consumidor operacional e o desenho de recuperação, não a ausência do mecanismo atômico no banco.

### 14.4 Revalidação de CI e ajuste autônomo

- No head fd04891b: validação da PR #46 passou; 52 arquivos de teste e 349 testes passaram, ESLint, auditoria de dependências, type-check dos especialistas, testes KS-C, type-check da Edge Function e build web passaram. Security Scan passou.
- No commit e7136c84: KS-C Cross-platform Packaging passou em Windows e iOS. O Windows MSI foi gerado e verificado; o archive iOS foi gerado sem assinatura. A única alteração entre esse commit e fd04891b era documental, portanto o resultado cobre o código de empacotamento da PR #46.
- Foi identificada uma lacuna de gatilho: build-android-apk.yml só incluía branches KSI antigas e não executava o build Android para a branch de auditoria. O workflow foi atualizado na PR #46 para incluir ksi/** em push e pull_request.
- No novo head 655814df: o Security Scan passou; a validação da PR e o build KSI Android estavam em execução no momento deste registro. O build Android ainda não pode ser marcado como validado até concluir e publicar os artifacts.



- A correção da geração de ícones e os builds Windows/iOS deixaram de ser pendência P1: run 48794165391 terminou com ambos os jobs verdes e artifacts ksi-windows-msi (6,3 MB) e ksi-ios-unsigned-archive (7,5 MB). O iOS continua unsigned; nenhum teste físico foi feito.
- Os três lockfiles foram instalados/auditados com sucesso nos workflows da branch de consolidação; isso valida reprodutibilidade CI, não compatibilidade em hardware real.

### 14.5 Grafo de PRs e branches concorrentes

- PR #46 é a linha de auditoria/consolidação ativa, Draft e sem merge.
- PR #47 deriva de um SHA anterior da #46, adiciona uma segunda implementação de remoção de credenciais (integration-remove) enquanto a #46 já contém credential-revoke, e não é mergeable no estado consultado. Seu CI falhou porque tenta executar Gradle em ksic/templates/native-android, diretório inexistente; o caminho correto na #46 é ks-c/templates/native-android. Não incorporar as duas implementações em paralelo.
- PR #48 continua Draft e remove somente três arquivos adicionados acidentalmente à main; não remove o .env.
- PR #19 continua Draft e usa uma base antiga da main; a remoção de .env já está na linha de trabalho #46. Não mesclar PRs empilhadas ou antigas fora da ordem.
- A visibilidade do repositório comando-master é pública. Isso expõe código e histórico, embora o .env auditado contenha apenas configuração pública. A mudança de visibilidade é decisão do proprietário e não foi executada.

### 14.6 Repositórios adjacentes

- molde-master é um produto independente gerenciado pela KSI, não um dos 13 componentes. O README informa backend/Auth/Storage/hospedagem/APK independentes por cliente e dependência de API TanStack Start hospedada para operações protegidas; o APK não contém nem executa o servidor.
- O tree atual consultado tem 563 arquivos, com 73 migrations, 73 snapshots e 73 entradas no journal. O .env aponta para um endpoint Lovable/projeto qgenattmdendwyoogirw, não para o projeto KSI e não visível na lista atual de projetos Supabase desta conta.
- A PR #1 do molde-master está aberta, Draft e sem merge. Ela corrige o SDK Android e remove um POST que criava uma chave PagBank durante validação de token. O workflow validate-master.yml falhou repetidamente sem expor jobs/logs pela API; a causa ainda não foi identificada. O workflow Android não é executado em pull requests; não há APK novo nem validação de build pós-correção.
- O relatório técnico do molde-master de 05/12 registra 419 testes aprovados naquele snapshot, mas essa suíte não foi reexecutada nesta auditoria. A auditoria funcional integral de todos os 563 arquivos permanece pendente.
- oi-welcome-hub tem 86 arquivos e README de projeto Lovable genérico, sem referências à KSI ou integração comprovada; fica fora do escopo dos 13 componentes.
- pdv-loja-paqueta não está acessível nesta conexão. O projeto Supabase Controle existe e está ativo, mas não há repositório GitHub com esse nome visível.

### 14.7 Estado de execução e bloqueios

| ID | Tarefa | Responsável | Status | Evidência / próximo passo |
|---|---|---|---|---|
| AUD-01 | Inventário de repositórios, branches, PRs e árvores | KSI | Validado | #46, #47, #48, #19 e PR #1 do molde verificados |
| AUD-02 | Auditoria read-only do Supabase KSI | KSI / KS-DB / KS-S | Validado | 12 migrations, funções, RLS, grants, advisors e contagens |
| AUD-03 | Comparação do bundle Edge implantado com a branch | KSI / KS-N | Validado | Versão 160 diverge do código atual; deploy depende de aprovação |
| AUD-04 | Diagnóstico do STINGER durável | STINGER | Validado | Claim SQL existe; worker/heartbeat/checkpoint/retomada ausentes |
| AUD-05 | Auditoria individual dos 13 componentes | KSI | Baseline validada | Estimativas da seção 3; aprofundamento e execução por fase continuam |
| AUD-06 | Auditoria funcional integral do molde-master | KS-F / KS-BT | Parcial | 563 arquivos; relatório de 05/12 e PR #1 consultados; suíte atual não reexecutada |
| AUD-07 | Lockfiles e builds multiplataforma | KS-C / KS-BT | Validado | npm ci/audits e Windows MSI + iOS unsigned archive no run 48794165391 |
| AUD-08 | Correção do gatilho de APK para branches KSI | KS-C | Em validação | Novo workflow inclui ksi/**; build do head 2e6f4d em andamento |
| FIX-01 | Ampliar gatilhos do build Android KSI para branches KSI | KS-C | Em testes | Commit 655814df; build run 48797917234 em andamento |
| FIX-02 | Revalidar PR #46 após ajuste do workflow | KS-BT | Em testes | Run 48797917329 em andamento |
| EXT-01 | Publicar Edge Functions para paridade com a branch | KSI / KS-N | Bloqueado por aprovação | Não fazer deploy sem autorização explícita |
| EXT-02 | Instalar/testar APK e Windows em hardware real | KS-C / KS-BT | Bloqueado por hardware | Requer dispositivo e validação física |
| EXT-03 | Decidir visibilidade privada do repositório KSI | Proprietário / KS-S / KS-V | Bloqueado por decisão do proprietário | Repositório atual é público; não alterar sem aprovação |
| EXT-04 | Resolver falha de workflow do molde-master | KS-BT | Bloqueado por diagnóstico | API não expõe jobs/logs; investigar configuração de Actions sem presumir causa |

Nenhum merge, deploy, alteração de banco, remoção de credenciais reais, mudança de billing ou operação destrutiva foi executado nesta revalidação.
 
### 14.8 Integração real dos componentes especializados

- Foram examinados os 105 arquivos TypeScript/TSX de produção da árvore da branch, excluindo componentes UI genéricos. Não foi encontrado call site de produção para invokeSpecialistLocalOperation, listStingerSpecialists ou getStingerSpecialist fora do próprio módulo; a Edge Function command-center também não importa o catálogo local.
- O dispatcher documenta que só executa operações determinísticas locais e não faz rede, shell, filesystem, pagamentos, deploy ou escrita em repositórios. Os módulos KS-* não são agentes autônomos nem serviços independentes neste estado.
- O catálogo lista oito módulos como implemented e dois como development-only (KS-DB/KS-F). Esse campo descreve a presença de operações locais, não integração de runtime.
- A rota principal fixa android/local-native-app para análise, leitura de arquivos e execução do repositório comando-master. A seleção de projeto não oferece, neste fluxo, seleção explícita da branch de trabalho.
- A rota principal contém 1.483 linhas. A rede visual tem nós Gemini, KS-C, ChatGPT, Supabase e GitHub; isso representa provedores/infraestrutura, não os 13 componentes KSI.
- Essas constatações reforçam as estimativas conservadoras da matriz; nenhum percentual foi elevado por existir código ou interface isolada.
