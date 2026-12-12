# KSI — Master Ecosystem Audit | Parte 4/4

**Checkpoint:** 2026-12-11  
**Branch:** `ksi/phase3-execution-2026-12-11`  
**PR:** [#51](https://github.com/layonelhayes-dot/comando-master/pull/51) — Draft, aberta, não mesclada  
**Último SHA com CI integral aprovado:** `7f30afb07869ee17441e941429d73f4e5c2b27a8`  
**Commits posteriores auditados:** `afd440f9706177650de1d41fcaa7e46b3d650705`, `a407dc147ab69254121aa69296bb6b9d3a26aa76`, `800fedc35dd39b37b6603c946fd2e92b560e3be9` e `c3bd42fa55cdb473cc980418f28b47ecc2564d08`. Incluem a correção/novos testes KS-N e atualizações documentais; o CI integral não foi repetido nesses commits. O Security Scan passou no commit `afd440f9706177650de1d41fcaa7e46b3d650705`.  
**Baseline:** `20a0964f5119921ce6ffb4426ffb2dfe630725c9`

## 1. Conclusão executiva

A auditoria diagnóstica dos 13 componentes está consolidada e há avanços de implementação na branch. A revisão no SHA `7f30afb07869ee17441e941429d73f4e5c2b27a8` passou nos workflows de validação web/Edge e Android. A suíte passou com 56 arquivos e 386 testes. O scan Gitleaks também passou. Os builds Android debug e iOS unsigned foram gerados; o MSI Windows permanece em compilação na última consulta. Isso comprova os testes e builds executados, mas **não comprova integração operacional de ponta a ponta nem conclusão das metas individuais**.

Não houve merge, deploy, alteração no Supabase de produção, operação destrutiva, contratação ou ativação operacional de KS-DB/KS-F. A PR permanece Draft.

## 2. Matriz de metas

Os percentuais abaixo são as estimativas de implementação registradas na Parte 2, mantidas como baseline conservadora. Não foram recalculados para cima porque os testes de CI não comprovam todas as capacidades de cada componente, nem a integração em produção.

| Componente | Meta | Estado estimado | Diferença | Bloqueio principal |
|---|---:|---:|---:|---|
| KSI | 95% | 75% | 20 p.p. | Persistência completa, modos, runtime integral, paridade do backend e integração E2E |
| STINGER | 95% | 70% | 25 p.p. | Worker executável, retomada, cancelamento, idempotência ponta a ponta e operação durável |
| KS-C | 90% | 55% | 35 p.p. | Build genérico por SHA, release assinado e teste físico |
| KS-BT | 95% | 50% | 45 p.p. | Serviço runner isolado real; hoje há contrato/plano, não sandbox executora |
| KS-3D | 90% | 40% | 50 p.p. | Editor, renderer, importação ampla, materiais e pipeline |
| KS-T | 95% | 35% | 60 p.p. | Busca externa rastreável, fonte autenticada e atualização automatizada |
| KS-S | 95% | 50% | 45 p.p. | Monitoramento contínuo, resposta a incidentes e SAST/DAST abrangentes |
| KS-V | 95% | 35% | 60 p.p. | Backup automatizado, armazenamento confiável, restore real e gestão de chaves |
| KS-I | 95% | 35% | 60 p.p. | Instrumentação dos 13 componentes, retenção e análise histórica |
| KS-N | 95% | 40% | 55 p.p. | Transporte HTTP que fixa IP validado, adapters, webhooks e circuit breaker |
| KS-Ts | 90% | 30% | 60 p.p. | Ledger persistente, consumo real, billing e conciliação |
| KS-F | 90% | 35% | 55 p.p. | Adapter Git concreto e operações isoladas; development-only |
| KS-DB | 90% | 35% | 55 p.p. | Driver, isolamento, migrações e validação de banco real; development-only |

**Interpretação:** diferença é meta menos estimativa atual. Os percentuais são estimativas de maturidade de implementação, não taxas de aprovação dos testes.

## 3. Evidências de CI no SHA validado

### Workflow: KSI pull request validation

- Run: [48874572002](https://github.com/layonelhayes-dot/comando-master/actions/runs/48874572002)
- Resultado: **success**
- Type-check da Edge Function STINGER: aprovado.
- Compilação do template Android KS-C: aprovada.
- Web tests e production build: aprovados.
- Testes Vitest: **56 arquivos aprovados; 378 testes aprovados; 0 falhas**.
- Deno file-processing helpers: **18 testes aprovados; 0 falhas**.
- npm audit do app principal: **0 vulnerabilidades**.
- Build web: concluído.

### Workflow: Build KSI Android APK

- Run: [48874572176](https://github.com/layonelhayes-dot/comando-master/actions/runs/48874572176)
- Resultado: **success**
- Testes da aplicação: 56 arquivos / 386 testes aprovados.
- APK debug e AAB debug gerados e enviados como artefatos.
- Verificação do APK: pacote `com.commandcenter.mobile`, Activity de entrada e recursos de ícone presentes.
- A instalação e o teste visual em dispositivo físico ainda não foram realizados.
- O audit do pacote de build identifica um advisory high em `node-tar` no caminho de ferramenta de build Capacitor; a auditoria separada de dependências runtime não encontrou vulnerabilidades. O workflow registra essa distinção e não empacota esse pacote como dependência runtime.

### Evidências no checkpoint mais recente — SHA `7f30afb07869ee17441e941429d73f4e5c2b27a8`

- KSI PR validation — [run 48900851945](https://github.com/layonelhayes-dot/comando-master/actions/runs/48900851945): **success**. Type-check STINGER Edge, lint, scripts de auditoria, type-check dos módulos, 56 arquivos / 386 testes Vitest, testes KS-C nativos e build web passaram.
- KS-C template Android independente compilado e verificado no mesmo run.
- Security Scan — [run 48900847871](https://github.com/layonelhayes-dot/comando-master/actions/runs/48900847871): **success**, Gitleaks no histórico completo.
- Android — [run 48900851938](https://github.com/layonelhayes-dot/comando-master/actions/runs/48900851938): **success**. APK debug e AAB debug gerados, verificados e enviados, com manifesto de proveniência. Artefatos disponíveis por 14 dias após a geração.
- iOS — run [48900847926](https://github.com/layonelhayes-dot/comando-master/actions/runs/48900847926): **success**. Archive XCFramework/Xcode `.xcarchive` unsigned gerado, identidade do bundle conferida e proveniência enviada. Não é distribuição assinada.
- Windows — run [48900847926](https://github.com/layonelhayes-dot/comando-master/actions/runs/48900847926): **success**. Testes do host nativo, compilação MSI, verificação do instalador e upload concluídos. Artefato `ksi-windows-msi` enviado; SHA-256 do artefato ZIP: `e94bfeb6540962a8391dedb6bf856d564797fb43184081147844b5800bfeaeca`.

### Hardening adicional KS-I e KS-V no SHA atual

- KS-I substitui somas de durações por média incremental nas métricas gerais, gargalos e distribuição de latência. Teste com múltiplos valores `Number.MAX_SAFE_INTEGER` confirma que a média não ultrapassa o limite seguro.
- KS-V gera par ECDSA P-256 com chave privada não exportável; a chave pública permanece exportável para publicação/verificação.
- KS-V exige curva P-256 e uso criptográfico compatível, normaliza apenas campos conhecidos do manifesto assinado e limita o manifesto a 1.000 entradas, 2 MiB por tamanho declarado e 512 KiB serializados antes da verificação criptográfica. Entradas malformadas/excessivas retornam inválido sem propagar exceção.
- Testes novos cobrem chave privada não exportável, rejeição de P-384, manifestos acima do limite e durações extremas. O type-check e a suíte completa de 386 testes passaram.

### Advertências restantes

- Warnings de peer dependencies no Deno.
- Warnings de `flatDir` no Gradle.
- Warning de tamanho de chunk no Vite.
- O warning de `node-tar` na dependência de build exige acompanhamento e atualização planejada, sem upgrade automático que possa quebrar o toolchain.

## 4. Alterações registradas na branch

| Área | Arquivos principais | Implementação | Validação |
|---|---|---|---|
| Runtime KSI | `src/lib/specialists/runtime.ts`, `registry.ts`, `index.ts` | Dispatcher local, grants por operação e eventos sem payload sensível | Testes Vitest aprovados |
| STINGER | `command-executor.ts`, `stinger-task-contracts.ts`, `supabase/functions/command-center/**` | Aprovação vinculada ao SHA, histórico de leitura pura e contratos de lease/checkpoint | Testes e type-check aprovados; worker real não provisionado |
| KS-C | `android-wrapper/**`, `ks-c/**`, workflows | Build Android e verificação de pacote/launcher | APK/AAB debug compilados; sem teste físico/assinatura |
| KS-BT | `ks-bt-runner.ts` | Plano de execução por SHA, perfil de stack, argumentos e validação de resultado | Testes de contrato aprovados; não executa sandbox |
| KS-3D | `ks-3d.ts` | Transformação, espelhamento, composição, bounds e exportação | Testes geométricos aprovados |
| KS-T | `ks-t.ts` | Confiança conservadora para referências não verificadas | Testes aprovados |
| KS-S | políticas, runtime e workflows | Gates e controles de autorização | CI de segurança aprovado; monitoramento contínuo pendente |
| KS-V | `ks-v.ts` | Manifestos assinados ECDSA e preflight de restore | Testes criptográficos aprovados; backup/restore real pendente |
| KS-I | migration `202612110003_ksi_operational_events.sql`, Edge Function | Esquema e leitura de eventos; instrumentação de execução STINGER | Type-check aprovado; migration não aplicada em produção |
| KS-N | `ks-n.ts` | Validação DNS/IP fixado e cadeia de redirects | Testes de contrato aprovados; adapter de transporte real ausente |
| KS-Ts | `ks-ts.ts` | Valores em centavos, moedas separadas, limites e validações | Testes aprovados; ledger persistente pendente |
| KS-F | `registry.ts` e contratos | Mantido bloqueado em development-only | Testes runtime comprovam bloqueio |
| KS-DB | `ks-db.ts`, `ks-db-plan-validation.test.ts` | Gramática SQL restrita aos formatos dos builders e correspondência de parâmetros | Testes aprovados no CI; sem driver/conexão; development-only |

## 5. Segurança e limitações

- O validador KS-DB aceita somente formas SQL restritas produzidas pelos builders e valida parâmetros/placeholders. Isso não substitui isolamento do driver; nenhum driver real foi ativado.
- Aprovações STINGER são vinculadas ao projeto, branch, SHA, request e contexto; a execução consulta novamente o head antes de prosseguir.
- As primitivas SQL de lease/checkpoint do worker existem como migration, mas não há worker provisionado nem migration aplicada em produção.
- KS-N valida a correspondência entre endereço conectado e DNS previamente validado, mas não existe ainda um adapter HTTP universal que garanta o socket conectado ao IP fixado. Não declarar conectores SSRF-safe.
- KS-V assina manifestos com chave fornecida pelo chamador; a gestão segura e recuperação da chave não está implementada.
- KS-I persiste eventos de execução STINGER somente depois de a migration ser aplicada. Não há instrumentação de todos os componentes.
- KS-DB e KS-F continuam `development-only`.
- Nenhuma credencial privada foi incluída neste documento.

## 6. Fases e estado

| Fase | Estado comprovado |
|---|---|
| 0 — Diagnóstico e planejamento | Concluída documentalmente |
| 1 — Correções estruturais | Parcial; CI atual verde, divergência de backend/configuração ainda pendente |
| 2 — KSI/STINGER | Parcial; runtime, aprovação SHA e código-fonte do worker implementados; serviço externo e migrations ainda não ativados |
| 3 — KS-C | Parcial; build Android debug no CI, assinatura/hardware pendentes |
| 4 — KS-BT | Parcial; contrato de runner, sem executor sandbox real |
| 5 — KS-S/KS-V | Parcial; controles e assinatura de manifestos, sem monitoramento/backup real |
| 6 — KS-I/KS-T | Parcial; telemetria inicial e avaliação conservadora, sem crawler/histórico abrangente |
| 7 — KS-N/KS-DB | Parcial; validações e contratos, sem transporte fixado/driver real |
| 8 — KS-Ts/KS-F | Parcial; cálculo local e contratos, sem ledger/adapter Git |
| 9 — KS-3D | Parcial; geometria offline, sem editor/renderer |
| 10 — Validação geral | CI do SHA validado passou; integração E2E e hardware não concluídos |
| 11 — Intervenção do proprietário | Pendente |

## 7. Intervenções externas realmente necessárias

1. **Decidir a visibilidade do repositório** (público ou privado). A auditoria não muda isso automaticamente.
2. **Disponibilizar hardware físico** para testar Android/Windows/iOS, permissões, bridge, persistência e launcher.
3. **Fornecer certificados/perfis de assinatura** para builds de distribuição.
4. **Disponibilizar credenciais ausentes** apenas quando um teste de integração específico precisar delas; não inserir credenciais em documentação ou código.
5. **Aprovar tecnologias externas** antes da incorporação pelo KS-T.
6. **Autorizar explicitamente** qualquer merge, deploy, release, alteração de produção/Supabase ou operação sensível depois dos gates.
7. **Disponibilizar acesso ao repositório `pdv-loja-paqueta`** somente se ele fizer parte do escopo desta auditoria.

Nenhuma dessas ações impede continuar o desenvolvimento local em branches e a validação automatizada.

## 8. Próximas tarefas autônomas

1. Rever e fechar gaps do runtime e dos grants dos especialistas.
2. Implementar testes adicionais de contrato para aprovação SHA e migrações sem aplicá-las em produção.
3. Código do worker implementado; falta executar testes de recuperação e provisionar um ambiente isolado somente depois da autorização do proprietário.
4. Implementar adapter KS-N com socket pinning apenas se o runtime suportar controle de conexão e redirect seguro; até lá, manter o bloqueio.
5. Completar a validação de regressões e manter CI verde em cada atualização.
6. Atualizar matriz de percentuais apenas quando novas evidências funcionais justificarem.

## 9. Estado de operações

- Merge em `main`: não realizado.
- Deploy: não realizado.
- Migrações Supabase de produção: não aplicadas.
- Alterações em serviços externos: não realizadas.
- Operações destrutivas: não realizadas.
- Releases comerciais assinadas: não geradas.

**Conclusão:** a revisão de código no SHA indicado passou nos workflows automatizados e os artefatos Android debug foram gerados. A auditoria não certifica o ecossistema como 95%/90% concluído: os 13 componentes ainda têm lacunas operacionais documentadas e a integração real de ponta a ponta não foi demonstrada.


## 10. Verificação somente leitura do Supabase

Projeto `yhesbpspjprmeuehxwyp` consultado sem executar DDL, migration ou alteração de configuração.

- Projeto está `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Edge Function `command-center` está ativa na versão 160; `ksi-access` está ativa na versão 64.
- A leitura do bundle da Edge Function falhou no serviço de inspeção (erro interno ao recuperar bundle); portanto não foi possível comparar o código implantado linha a linha.
- Histórico remoto de migrations termina em `20261210005235`.
- As migrations novas desta branch — `202612110001_stinger_approval_bind_head_sha.sql`, `202612110002_stinger_durable_worker_primitives.sql` e `202612110003_ksi_operational_events.sql` — **não estão aplicadas** no projeto consultado.
- A tabela remota `ksi_operation_approvals` ainda não possui `head_sha`; `stinger_tasks` ainda não possui `lease_token`; `ksi_operational_events` ainda não existe. O código que depende dessas estruturas não pode ser considerado pronto para produção.
- As tabelas `ksi_access_requests`, `ksi_operation_approvals`, `ksi_signup_rate_limits`, `stinger_project_memory` e `stinger_tasks` têm RLS habilitado, nenhuma policy e privilégios somente para `postgres` e `service_role`. O advisor reporta isso como INFO; a ACL confirma que não há grants diretos para `anon` ou `authenticated`, compatível com o uso server-only atual.
- O Supabase Security Issues reporta **Leaked Password Protection Disabled**. É um aviso real de configuração do Auth e não foi alterado remotamente.

**Bloqueio:** as migrations e a configuração Auth afetam o projeto externo. Não foram aplicadas/alteradas porque isso ultrapassa a autorização para mudanças somente em branch. A intervenção do proprietário será necessária antes de ativar as novas capacidades no ambiente Supabase.



## 11. Revalidação incremental do checkpoint mais recente

**Commit de referência consultado:** `6b493ba6a629f746fe877b6ba5b7d66e40de8336`.

- KSI pull request validation — run [48897499248](https://github.com/layonelhayes-dot/comando-master/actions/runs/48897499248): **success**. Os três jobs concluíram: template Android KS-C, type-check/helpers da Edge Function STINGER e testes/build web. O job web executou lint, auditoria de dependências, scripts de auditoria, type-check dos módulos e testes automatizados.
- KSI Security Scan — run [48897491339](https://github.com/layonelhayes-dot/comando-master/actions/runs/48897491339): **success**. Checkout do histórico completo e Gitleaks concluídos sem falha do workflow.
- Build KSI Android APK — run [48897499263](https://github.com/layonelhayes-dot/comando-master/actions/runs/48897499263): **em andamento na última consulta**. O build chegou à etapa de compilação do APK; AAB, upload e verificação de proveniência ainda estavam pendentes. Não declarar artefato concluído até o job terminar.
- A alteração defensiva mais recente do KS-N (entrada nula/malformada e testes correspondentes) está incluída no checkpoint consultado; a validação PR acima passou após essa alteração.

Este checkpoint acrescenta evidência de CI e scan de histórico, mas não altera os limites de produção: migrations Supabase continuam não aplicadas, worker e sandbox não foram provisionados, KS-N ainda não tem transporte HTTP real com socket pinning, e nenhum merge/deploy foi executado.


## 12. Continuação autônoma — checkpoint `7f30afb07869ee17441e941429d73f4e5c2b27a8`

- Commits adicionais nesta branch: `b89777b26a4e7d088770450470a619b21a69bdc7`, `80bdd5770607049e1efd69036a37c67032f80ac7`, `53df95f5942999c7060ff693711e1fd633a4081e` e `7f30afb07869ee17441e941429d73f4e5c2b27a8`.
- Alterações limitadas aos módulos KS-I/KS-V e seus testes.
- A PR #51 permanece Draft, aberta e não mesclada.
- Nenhuma migration Supabase foi aplicada; nenhuma configuração Auth foi alterada; nenhum deploy, release assinado ou operação destrutiva foi executada.
- O artefato MSI Windows foi compilado, verificado e enviado. A validação física continua pendente.


## Checkpoint adicional — integração do worker persistente STINGER

**Branch:** `ksi/phase3-execution-2026-12-11`  
**SHA de código validado:** `7929f9cead4604f54557528cc8c980368c778885`

- Worker Node implementado em `stinger-worker/worker.mjs`, sem dependências externas de runtime.
- Polling da fila persistente via PostgREST com service-role; claim atômico via `ksi_claim_stinger_task`.
- Endpoint interno `worker-process` exige a credencial service-role exata em `Authorization: Bearer` e `apikey`, além do segredo independente `STINGER_WORKER_SECRET`; valida lease/token e aprovação consumida vinculada a projeto/branch/SHA/digest.
- Heartbeat de lease e finalização protegida por token.
- Cliente KSI acompanha o resultado via `task-status`; fila assíncrona é opt-in e permanece desligada por padrão.
- Bloqueio de payload de solicitação/contexto que contenha credenciais detectáveis antes do consumo da aprovação.
- Testes CI: 56 arquivos / 386 testes Vitest; 3 testes de contrato do worker; type-check Edge, lint, type-check dos especialistas, testes KS-C nativos e build web aprovados.
- Security Scan no SHA imediatamente anterior `99affc62e2f5e5bef72f0f86fcccab0bc01ca9e0` aprovado. A validação PR no SHA `7929f9c...` aprovou os testes de código e template Android; o workflow separado de APK estava ainda compilando na última consulta.

**Limite importante:** o worker de polling está implementado no repositório, mas não provisionado no Render. A Edge Function atual continua sendo o executor do trabalho e não oferece execução ilimitada. Não há checkpoints intermediários do executor nem replay automático após efeito externo incerto.

**Ações reservadas ao proprietário:** aplicar migrations 001–003, implantar a Edge Function atualizada, cadastrar o mesmo segredo forte na Edge Function e no Render, provisionar o Background Worker e habilitar `STINGER_ASYNC_WORKER_ENABLED=true` somente depois do teste de saúde. O serviço Render pode gerar custo recorrente.

Nenhuma migration remota, deploy, criação de serviço, alteração Auth, merge ou release assinado foi realizada nesta fase.


## Checkpoint de hardening de autenticação do worker — 2026-12-11

- Revisão identificou que o handler interno verificava o segredo próprio do worker, mas não comparava a credencial service-role recebida nos cabeçalhos.
- Corrigido para exigir `Authorization: Bearer` e `apikey` iguais à service-role key configurada no servidor, além de `x-stinger-worker-secret` independente. As três comparações usam igualdade de tempo constante para valores de mesmo comprimento; ambos os segredos permanecem exclusivamente server-side.
- Adicionado `worker-auth.ts` e teste Deno cobrindo credenciais válidas, bearer inválido, apikey inválida, segredo inválido e segredo ausente.
- O workflow de validação passou a executar esse teste Deno. A verificação de tipos da Edge Function no primeiro checkpoint pós-alteração passou; a validação integral, Android e security scan do HEAD mais recente ainda precisam concluir.
- O README do worker e este contrato foram corrigidos para refletir o mecanismo real, sem alegar autenticação JWT de usuário na rota interna.


## Continuação autônoma — hardening KS-S e backup KS-V

**Checkpoint de código:** `86561f300716ec6e571ac5b7de477c8e31354474` (documentação e código adicionais podem avançar depois deste SHA).

### KS-S — Sentinel
- Expandida a detecção heurística local para tokens GitHub fine-grained, npm, PyPI, Stripe, SendGrid, JWTs literais e cabeçalhos PEM de chave privada.
- Novas famílias de tokens são redigidas antes de evidências/relatórios serem retornados.
- Testes sintéticos verificam detecção e ausência dos valores literais na saída.
- Limites e natureza heurística permanecem; não substitui Gitleaks nem prova ausência de segredos.

### KS-V — Vault
- Implementado pacote de backup portátil criptografado com AES-256-GCM.
- Chave derivada por PBKDF2-SHA-256 (310.000 iterações), salt aleatório de 128 bits, nonce de 96 bits e AAD vinculada à versão do formato.
- Importação verifica autenticação criptográfica e revalida o manifesto SHA-256 antes de devolver arquivos em memória.
- Dispatcher local e runtime central expõem `encrypt-backup` e `decrypt-backup` com permissão de leitura.
- Passphrase não é armazenada; o usuário precisa guardá-la separadamente. Nenhum upload, armazenamento em nuvem ou escrita automática de arquivos foi adicionado.

### CI
- No checkpoint `df86794c5f47a80a52b58bce7a295928fc6f9c95`, Security Scan passou; a validação integral da PR ainda estava em andamento e não é evidência para o código KS-V criptográfico subsequente.
- No checkpoint `86561f300716ec6e571ac5b7de477c8e31354474`, workflows PR de validação e Android foram enfileirados; ainda sem resultado final no momento desta atualização.
- Não declarar os novos testes KS-S/KS-V aprovados até o workflow do HEAD mais recente concluir.

Nenhum merge, deploy, migration remota, alteração Auth ou ativação de infraestrutura foi realizado.


## Revalidação aprovada — KS-S, KS-V e dispatcher — 2026-12-12

**HEAD:** `acb04e266219e401e702d511a1cf7c1a3db550ac`

- KSI pull request validation — run [48906893464](https://github.com/layonelhayes-dot/comando-master/actions/runs/48906893464): **success**.
  - 56 arquivos de teste Vitest aprovados; **393 testes aprovados, zero falhas**.
  - Type-check dos módulos especialistas aprovado.
  - Lint STINGER aprovado.
  - 3 testes de contrato do worker Node aprovados.
  - 17 testes nativos KS-C aprovados.
  - Build web de produção aprovado.
  - Type-check da Edge Function STINGER e testes Deno de helpers/auth aprovados.
- KSI Security Scan — run [48906887872](https://github.com/layonelhayes-dot/comando-master/actions/runs/48906887872): **success**, com checkout do histórico completo e Gitleaks aprovado.
- Testes KS-V: 13 aprovados, incluindo criptografia/descriptografia AES-256-GCM, round-trip, integridade, passphrase incorreta, ciphertext alterado e parâmetros inválidos.
- Testes KS-S: 10 aprovados, incluindo novas famílias de tokens e redação de bloco PEM completo.
- O job de APK Android ainda estava em execução na última consulta; não declarar APK/AAB gerado até concluir.
- Nenhum merge, deploy, migration remota, alteração Auth ou operação destrutiva foi executada.

Ajustes descobertos pela própria CI foram corrigidos antes desta aprovação: dispatcher KS-V que caía indevidamente no ramo de operação desconhecida, mensagem do limite de entrada e regex multiline para redação integral de chaves PEM.


## Revalidação e executor isolado KS-BT — 2026-12-12

**HEAD validado:** `3350044069ebc6637da8db7ad0acb4f440f348b9`  
**PR:** #51 — Draft, aberta e não mesclada.

### KS-BT — mudanças implementadas

- `ks-bt-runner.ts`: planos de execução vinculados a repositório e SHA exatos; perfis offline; gate de entrega que exige evidências de build, testes e segurança no mesmo SHA e bloqueia falhas, evidências incompletas e achados críticos/altos.
- `ks-bt-sandbox/workspace.mjs`: staging de checkout limpo e verificado por origem GitHub + SHA; copia somente arquivos rastreados no Git; exclui `.git` e arquivos não rastreados; recusa symlinks, submodules, entradas de índice não mescladas, caminhos de credenciais e conteúdo com padrões conhecidos de segredos; limite de 20.000 arquivos e 250 MiB.
- `ks-bt-sandbox/runner.mjs`: adaptador Node server-side para Docker; exige digest imutável configurado por plataforma; `--pull=never`; rede desativada; root filesystem somente leitura; UID/GID 65532; capabilities removidas; no-new-privileges; 4 GiB RAM, 2 CPUs, 128 PIDs; tmpfs de 2 GiB; somente workspace montado como gravável; ambiente do Docker client reduzido a PATH/HOME; sem credenciais herdadas; logs limitados e redigidos; container nomeado e etiquetado por job.
- `cleanupSandboxWorkspace`: limpeza restrita a diretório UUID diretamente dentro do workspace root privado.
- Testes Node do adaptador e staging: **12 aprovados**.
- O plano TypeScript foi alinhado com rede `none`; Node aceita somente npm + package-lock na primeira imagem; Gradle aceita wrapper Unix; perfis pnpm/Yarn/Bun e wrapper Windows permanecem explicitamente recusados até imagens offline validadas.

### Validação no HEAD

- KSI pull request validation — run [48910212358](https://github.com/layonelhayes-dot/comando-master/actions/runs/48910212358): **success**.
  - 56 arquivos Vitest aprovados; **399 testes aprovados, zero falhas**.
  - 3 testes de contrato do worker STINGER aprovados.
  - 12 testes KS-BT sandbox/staging aprovados.
  - Type-check da Edge Function STINGER, type-check dos especialistas, lint e build web aprovados.
  - Template Android KS-C compilado e verificado.
- KSI Security Scan — run [48910204691](https://github.com/layonelhayes-dot/comando-master/actions/runs/48910204691): **success**, Gitleaks aprovado.
- Build KSI Android — run [48910212250](https://github.com/layonelhayes-dot/comando-master/actions/runs/48910212250): **success**. APK debug, AAB debug e manifesto de proveniência foram gerados e enviados.
  - APK: `command-center-debug-apk`, SHA-256 `03bf745d903fb48d209ae43105d9bdd587964fe5c2f20fe87fcaa56f5edae821`.
  - AAB: `command-center-debug-aab`, SHA-256 `0c6ee274efa19963954c5c42526b43118760ca853f28dae63b115365f7f38389`.
  - Manifesto: `ksi-android-build-provenance`.
  - Artefatos expiram em 2026-12-26. São builds debug, não releases assinadas.

### Limites que permanecem — não declarar KS-BT operacional

- Os testes do adaptador usam Docker mockado; nenhum container real foi iniciado ou validado nesta execução.
- Não existe ainda worker KS-BT provisionado, fila/tabela persistente, endpoint autenticado de submissão/status/cancelamento, parser de relatórios por framework, coletor/upload de artefatos ou integração visual na KSI.
- Nenhuma imagem OCI de produção foi criada/assinada/publicada; os digests por plataforma ainda precisam ser configurados em ambiente server-side.
- O host de produção ainda precisa de quota de disco por job, isolamento VM/host dedicado, monitor de containers órfãos e TTL cleanup. O adaptador não substitui essas proteções.
- O resultado Docker de baixo nível ainda precisa ser convertido em resultado normalizado de testes e evidências antes de alimentar o gate de entrega.

### Segurança e operações

- Nenhuma migration Supabase foi aplicada.
- Nenhuma Edge Function foi implantada.
- Nenhum worker Render foi provisionado.
- Nenhuma chave, segredo ou service-role foi criada ou inserida.
- Nenhum merge, deploy, release assinado ou operação destrutiva foi executada.

**Conclusão:** o KS-BT agora tem um adaptador de execução em contêiner com staging e controles fail-closed implementados e testados por contrato. Isso representa avanço concreto de código, mas ainda não constitui um serviço de sandbox em produção nem comprova isolamento real de containers.
