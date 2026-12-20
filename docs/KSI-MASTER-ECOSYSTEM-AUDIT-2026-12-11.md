# KSI — Master Ecosystem Audit (Baseline)
**Data:** 2026-12-11  
**Versão:** 0.1 — diagnóstico inicial baseado em evidências  
**Repositório:** `layonelhayes-dot/comando-master`  
**Branch de auditoria:** `ksi/master-audit-execution-2026-12-11`  
**Head auditado:** `0756dedcdaac8ba1b5b9cfc40d6a245d1c486e7c`

> Este documento é uma linha de base auditável, não uma declaração de conclusão do ecossistema. Percentuais são estimativas conservadoras e serão atualizados após testes adicionais e correções. Nenhuma operação de merge, deploy, migração ou alteração de produção foi executada durante esta auditoria.

> **Atualização de identidade (2026-12-20):** o componente anteriormente denominado KS-3D foi renomeado oficialmente para **KS-O — KSI OMNIA**. As medições e descrições deste documento, produzido em 2026-12-11, permanecem como registro histórico do escopo e da implementação observados naquela data; não representam a visão ampliada atual nem afirmam que as novas capacidades já estejam implementadas.

## 1. Escopo e rastreabilidade

### Repositórios acessíveis
- `comando-master`: repositório central da KSI.
- `molde-master`: projeto adjacente; não representa um dos 13 componentes.
- `oi-welcome-hub`: projeto adjacente; não foi identificado como componente KSI.
- O projeto Supabase `Controle` existe e está ativo, mas não há repositório GitHub `Controle` instalado nesta conexão.
- `pdv-loja-paqueta` não foi localizado entre os repositórios GitHub acessíveis nesta sessão.

### Estado das branches/PRs
- `main`: `ff8e1ef0b9d9dd7c72346bd9de4bb98d89701672`; ainda não contém as consolidações das PRs.
- PR #42: aberta, Draft, não mesclada.
- PR #43: aberta, Draft, não mesclada; branch de consolidação deriva de `main`.
- PR #45: aberta, Draft, não mesclada; head `0756dedcdaac8ba1b5b9cfc40d6a245d1c486e7c`, base `ksi/interface-redesign-2026-12-11`.
- A base da PR #45 está 19 commits à frente do head da PR #43; a PR #45 é uma camada posterior, não uma substituição da PR #43.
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
| KS-C | 55% | 90% | 35 pp | Android debug/AAB, iOS archive unsigned, Tauri Windows; sem intake/build genérico de qualquer repo e Windows falha na geração de ícones. |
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
**Limites:** validação física Android/Windows/iOS não comprovada; sincronização offline transacional permanece planejada; a rota principal contém grande concentração de UI/estado em um arquivo extenso; credenciais não têm ação de revogação na UI; a tela de plugins não oferece teste para Tavily/Browserless.  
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
- A recuperação do bundle da Edge Function `command-center` falhou com erro interno do serviço; a correspondência exata entre código implantado e branch GitHub permanece não verificada. O metadado de deploy reporta `updated_at=2026-12-08T12:09:35Z`, anterior às migrations e ao código de aprovação de 10/12; tratar paridade de backend como prioridade até obter hash/fonte implantada.
- A branch `main` ainda mantém `.env` versionado. A auditoria de segurança documentada na branch de consolidação identificou somente URL/identificador e chave pública Supabase, sem service-role ou chave privada; a remoção e `.env.example` existem na linha de trabalho, mas ainda não chegaram à `main`.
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
- **P1-01 — Paridade de backend:** comparar código implantado do Command Center com o código versionado e migrations. O bundle implantado não pôde ser recuperado e o metadado de deploy é anterior às migrations recentes. Responsável: KSI/KS-N. Critério: fonte/hash implantado e testes de contrato.
- **P1-02 — Fila STINGER:** implementar worker, claim atômico, heartbeat, checkpoints incrementais, retry, cancelamento e recuperação; hoje a execução ocorre na requisição. A execução atual usa branch aleatória (`ksi/agent-<uuid>`), então a retomada precisa de branch determinística por task ID e reconciliação de PR/commit para evitar duplicação após timeout.
- **P1-03 — KS-C Windows:** corrigir geração de ícones e validar MSI + testes nativos. Critério: workflow Windows verde e artefato com SHA/proveniência.
- **P1-04 — Intake genérico KS-C:** substituir dependência de branch fixa por repositório/commit SHA imutável, checkout isolado e build sem modificar origem. Responsável: KS-C/STINGER.
- **P1-05 — Grafo de PRs:** documentar e normalizar a sequência #43 → branch-base da #45 → mudanças subsequentes, sem mesclar automaticamente.
- **P1-06 — Reprodutibilidade:** auditar os três lockfiles (root, Android e Windows), instalar com modo frozen e verificar a mesma árvore em CI.
- **P1-07 — Verificação de owner:** manter owner-only e confirmar que o único owner aprovado é a conta correta; o registro pendente não deve receber privilégios.
- **P1-08 — Testes físicos:** validar APK instalado, persistência após reinício, bridge, rede, permissões e comportamento offline; validar Windows em máquina real.

### P2 — alta
- **P2-01 — Credenciais:** a revogação por provedor e escopo foi implementada na branch da auditoria, com confirmação explícita no modal e policy server-side de operação crítica. Falta validação automatizada no head atual e teste de integração com o Storage real; permanecem pendentes testes de conexão para Tavily/Browserless.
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

### P3 — média
- **P3-00 — KS-C Builder:** migrar o dispatch do workflow nativo da branch histórica para uma referência versionada/selecionável, depois que a sequência de PRs for consolidada; hoje o template Kotlin é idêntico, mas o YAML do workflow diverge.
- **P3-01 — KSI UI:** modularizar a rota principal sem alterar o layout aprovado.
- **P3-02 — KSI:** sincronização offline transacional e resolução de conflitos.
- **P3-03 — KS-3D:** importação, edição visual e pipeline de assets.
- **P3-04 — KS-F/KS-DB:** adapters isolados, somente após pré-requisitos e autorização.
- **P3-05 — Plugins:** status visual deve refletir também provedores configurados por env server-side, não apenas objetos listados no vault.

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
- **Identidade:** KSI significa **Kinetic Solutions Interface** e representa o ecossistema completo; STINGER é o executor central, não o nome do ecossistema.
- **Responsabilidades:** KS-C cuida do empacotamento nativo; KS-BT de testes/validação; KS-3D de recursos tridimensionais; KS-T de pesquisa e avaliação tecnológica; KS-S de segurança; KS-V de propriedade intelectual e recuperação; KS-I de inteligência; KS-N de integrações; KS-Ts de finanças; KS-F de repositórios/versionamento; KS-DB de dados.
- **Aprovação externa:** tecnologias avaliadas pelo KS-T não são incorporadas sem aprovação do usuário; depois da aprovação, o STINGER pode executar.
- **Segurança operacional:** KSI é de uso pessoal; não exigir autorização por e-mail como substituto do owner gate server-side. A autorização real continua vinculada ao usuário/owner validado no backend.
- **Cofres:** credenciais do núcleo KSI são isoladas das credenciais de cada projeto. Plugins são catálogo de ferramentas, não o cofre. Credenciais recebidas pelo chat do STINGER devem ser associadas ao repositório ativo.
- **Ativação controlada:** KS-DB e KS-F permanecem development-only até existirem drivers/adapters isolados, controles de aprovação, backup/rollback e autorização específica.
- **Entrega nativa:** objetivo é APK nativo instalado em hardware, não apenas atalho/web preview. Builds debug e artefatos unsigned não equivalem a distribuição pronta.
- **Custo:** priorizar ferramentas gratuitas/open source e evitar serviços pagos obrigatórios; não contratar, mudar plano ou gerar custos sem aprovação.
- **Preservação:** branches e PRs isoladas; sem merge, deploy, publicação, exclusão ou alterações externas sensíveis sem autorização.

### Decisões de interface aprovadas a preservar
- Linguagem visual industrial/mecânica, inspirada na KSI de *Transformers: A Era da Extinção* e no Stinger.
- Paleta de teste aprovada: preto/grafite, aço/prata fosco e vermelho; verde neon não é obrigatório nem dominante.
- Logo original deve permanecer sem fundo branco e integrada ao fundo; não redesenhar a marca nem o símbolo DIABLO aprovado.
- Menu retrátil compacto; configurações, sino, visibilidade e conversa dentro do menu.
- Seletor de repositório acima das mensagens, separado do chat; conversas separadas por projeto.
- Controles de modo dentro do compositor; não alterar o símbolo DIABLO. Não fazer redesenho amplo durante correções funcionais.

### Propostas aprovadas ou em andamento, mas ainda não comprovadas como concluídas
- Execução independente do STINGER com fila persistente, worker, recuperação e checkpoints: a tabela e função de claim SQL existem, mas o worker operacional ainda não foi localizado.
- Integração nativa Android/Windows e persistência local: há código e CI, mas falta validação física.
- Cofres separados KSI/projeto: implementados na branch #45/#46; revogação foi adicionada na branch #46, aguardando validação.
- Consolidação dos 13 componentes: contratos e testes existem, mas os níveis operacionais variam; não presumir que todos sejam agentes autônomos.
- KS-T e KS-3D devem seguir após consolidação das bases KSI/STINGER/KS-C e KS-BT, respeitando dependências reais.

### Propostas futuras, ainda não aprovadas para incorporação
- Pesquisa externa contínua com coleta automática de fontes.
- Pipeline multimídia completo e recursos 3D avançados.
- Telemetria estratégica e previsões financeiras avançadas.
- Novos provedores, plugins e serviços externos que impliquem permissões, custos ou compartilhamento de dados.


## 13. Atualização oficial — KS-O (KSI OMNIA)

Em 2026-12-20, o usuário aprovou a substituição do nome **KS-3D** por **KS-O — KSI OMNIA**. A posição do componente no roadmap permanece a mesma: **5º lugar**, sem alteração da sequência oficial.

### Identidade e propósito
O KS-O é um **estúdio virtual integrado de produção digital**, destinado a conduzir projetos desde a concepção até a produção e exportação de ativos e experiências. Não é apenas um modelador 3D nem uma interface para um único gerador externo.

### Escopo pretendido
- Criação e edição 2D: desenho, ilustração, composição e ativos visuais.
- Criação e edição 3D: geometria, escultura, materiais, texturas, objetos e personagens.
- Geração assistida por IA a partir de descrições e referências visuais.
- Animação, rigging, expressões, física, captura e transferência de movimento.
- Construção de cenários, ambientes e mundos.
- Voz, dublagem, áudio, efeitos sonoros e sincronização.
- Produção audiovisual: câmeras, vídeo, composição e efeitos visuais.
- Conteúdo interativo e ativos para jogos, simulações e aplicações.
- Gestão de projetos, bibliotecas de ativos, formatos e exportação.

### Diretrizes arquiteturais
- Compartilhar projetos, personagens, cenas, animações, áudio e ativos entre os diferentes domínios, evitando fluxos isolados.
- Desenvolver identidade, interface, formatos de projeto, orquestração e sistemas centrais próprios.
- Permitir motores e bibliotecas externos como dependências substituíveis, avaliadas pelo KS-T e incorporadas somente após aprovação do usuário quando houver integração externa.
- Não prometer independência completa de motor gráfico ou de modelos de IA na primeira versão; a independência será evolutiva e baseada em capacidade comprovada.
- Preservar a construção molecular/nanotecnológica como assinatura visual e capacidade de fabricação/transformação de objetos. Isso não reativa o antigo MCS nem autoriza restaurar overlays ou comportamentos de interface aposentados.
- STINGER coordena o desenvolvimento; KS-BT valida; KS-V protege os ativos; KS-T pesquisa e avalia tecnologias candidatas.

### Limites e critérios de honestidade
O escopo acima é a visão aprovada, não uma lista de funcionalidades já entregues. O catálogo da interface mantém o status **Em desenvolvimento**. A fundação e as capacidades devem ser entregues em etapas verificáveis, priorizando recursos gratuitos e sem gerar custos externos sem autorização explícita. O ambiente atual do usuário é Android, sem computador; ferramentas pesadas de criação desktop não podem ser tratadas como operáveis localmente até existir ambiente adequado.

### Compatibilidade durante a transição
O identificador interno legado `ks-3d` é mantido temporariamente no catálogo para não quebrar contratos e branches históricos que ainda o utilizam. O nome apresentado ao usuário passa a ser **KS-O**. A migração do identificador técnico será uma tarefa separada, precedida por auditoria de referências, APIs, dados persistidos, testes e branches ainda abertas.
