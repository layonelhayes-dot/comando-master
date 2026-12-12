# KSI — Plano de execução autônoma (Parte 3/4)

**Data:** 2026-12-11  
**Base imutável:** `20a0964f5119921ce6ffb4426ffb2dfe630725c9`  
**Branch:** `ksi/phase3-execution-2026-12-11`  
**Origem:** PR #46, Draft; nenhuma integração em main.  
**Regra:** sem merge, deploy, alteração de serviço externo, operação destrutiva, contratação ou geração deliberada de custo.

## 1. Priorização consolidada

Não foi confirmada vulnerabilidade P0 com exposição ativa na auditoria. Os itens P0 permanecem como gates de segurança: qualquer segredo privado exposto, bypass de autorização, escrita fora do escopo ou execução SQL insegura interrompe a tarefa afetada e exige correção antes de continuar.

| ID | Prioridade | Responsável principal | Problema e solução | Arquivos/áreas-alvo | Dependências | Risco / impacto | Critério de conclusão |
|---|---|---|---|---|---|---|---|
| P0-01 | P0 | KS-S | Gate: detectar segredo privado, bypass de owner/approval ou escrita não autorizada; bloquear e corrigir antes de qualquer release. | `.env*`, `supabase/functions/**`, migrations, workflows | Nenhuma | Crítico / evita exposição e execução indevida | Scan, revisão de grants e testes negativos sem segredo privado exposto. |
| P0-02 | P0 | KS-DB | Gate: manter SQL/driver sem execução real até parser/allowlist estrita, parâmetros e isolamento estarem comprovados. | módulo KS-DB (localização a confirmar), testes e contratos | Driver isolado, KS-S, rollback | Crítico / impede execução de plano forjado | Casos adversariais aprovados; componente continua bloqueado para produção. |
| P1-01 | P1 | KSI / KS-N | Backend Edge implantado está atrás do código; documentar contrato/paridade e preparar release sem executar deploy. | `supabase/functions/command-center/**`, migrations, docs | Testes de contrato; autorização para deploy | Alto / evita divergência cliente-backend | Contratos versionados e checklist de deploy; produção não alterada. |
| P1-02 | P1 | STINGER | Execução síncrona sem worker durável; implementar worker com lease, heartbeat, checkpoint, retry limitado, cancelamento e retomada. | `supabase/functions/command-center/**`, `task-orchestration.ts`, migrations, worker novo | Contrato de tarefas; ambiente worker | Alto / execução recuperável | Testes de timeout/restart, idempotência e ausência de side effects duplicados. |
| P1-03 | P1 | KSI | Especialistas têm módulos, mas não call sites de runtime; integrar por contrato, capability e autorização. | dispatcher, catálogo, módulos `ks-*.ts`, testes | Padrão de runtime e permissões | Alto / módulos realmente utilizáveis | Cada módulo invocado pelo runtime com teste e trilha de auditoria. |
| P1-04 | P1 | STINGER | Escopo de leitura/escrita exclui wrappers, scripts, migrations e workflows; ampliar por allowlists de domínio, sem acesso irrestrito. | Edge Function, GitHub file/tree helpers, testes | KS-S; approval SHA | Alto / permite manutenção completa do repo com limites | Leitura/escrita autorizada por domínio; tentativas fora da allowlist rejeitadas. |
| P1-05 | P1 | STINGER | Aprovação não vincula SHA exato; incluir head SHA/digest imutável na emissão e consumo. | Edge Function, schema de approval, cliente, testes | API GitHub; migration se necessária | Alto / impede execução sobre código diferente | Alterar SHA após aprovação faz execute falhar; SHA fica na evidência. |
| P1-06 | P1 | STINGER | Consulta task-history reconcilia leases e altera estado; separar leitura pura de reconciliação. | Edge Function, `task-orchestration.ts`, testes | P1-02 | Alto / histórico confiável | Repetir consulta não altera banco; reconciliação explícita e testada. |
| P1-07 | P1 | KS-C | Intake por repo/SHA não faz checkout/build genérico; criar pipeline isolado e callback rastreável. | `ks-c/**`, `android-wrapper/**`, `desktop-wrapper/**`, workflows | STINGER SHA; runner; KS-BT | Alto / build de projetos reais | Build usa SHA informado e produz hash/proveniência/resultado. |
| P1-08 | P1 | KSI / KS-S | `main` rastreia `.env` com configuração do Supabase Controle; retirar apenas em branch de correção ordenada e manter placeholders. | `.env`, `.gitignore`, documentação, PR #48 | Revisar grafo de PRs | Alto / evita configuração incorreta | `main` deixa de rastrear configuração local; nenhum segredo ou dado é apagado de serviço. |
| P1-09 | P1 | KSI / KS-V | Repositório público expõe código e histórico; decisão de visibilidade pertence ao proprietário. | Configuração GitHub do repo | Decisão do proprietário | Alto / proteção de PI | Bloqueado até decisão explícita; nenhuma mudança autônoma. |
| P1-10 | P1 | KSI / STINGER | Builder fixa branch `android/local-native-app`; usar projeto, branch e SHA selecionados explicitamente. | UI builder, cliente, Edge Function, workflows | P1-05 | Alto / evita build da branch errada | Testes comprovam que build e análise usam o mesmo SHA aprovado. |
| P1-11 | P1 | KS-C / KS-BT | Builds CI não provam instalação física; testar Android/Windows/iOS em hardware. | APK, bridge, persistência, permissões | Dispositivos e certificados do proprietário | Alto / valida uso real | Relatórios reproduzíveis por dispositivo; bloqueado sem hardware. |
| P2-01 | P2 | KS-BT | Não há runner isolado para projetos externos; criar runner com limites e artefatos sanitizados. | `ks-bt/**`, workflows, sandbox | KS-C e isolamento | Alto / testes de projetos arbitrários | Execução reproduzível com logs/evidências e bloqueio de escape. |
| P2-02 | P2 | KS-S | Cobertura SAST/DAST/SBOM e auditoria Gradle/Rust incompleta; adicionar scanners gratuitos e gates. | workflows, Gradle, Cargo, package manifests | CI | Médio-alto / reduz risco de supply chain | Relatórios por PR e política de severidade documentada. |
| P2-03 | P2 | KS-V | Backup sem restore real, assinatura ou rotação; implementar cópias versionadas e exercício de recuperação. | `ks-v/**`, storage adapters, testes | Chaves e destino aprovado | Alto / recuperação de PI | Restore testado e manifesto autenticado; sem cópia externa sem autorização. |
| P2-04 | P2 | KS-I | Eventos sem telemetria persistente; padronizar eventos, proveniência e retenção. | `ks-i/**`, event contracts, migrations | KSI runtime | Médio / inteligência baseada em fatos | Métricas históricas reproduzíveis sem coletar conteúdo sensível. |
| P2-05 | P2 | KS-N | Falta adapter universal, webhooks e circuit breaker; criar contratos e testes. | `ks-n/**`, connector adapters | KS-S e runtime | Médio-alto / integrações confiáveis | Contratos versionados, retries e health checks testados. |
| P2-06 | P2 | KS-Ts | Custos/uso sem ledger persistente; registrar consumo e orçamento com consentimento. | `ks-ts/**`, event contracts | KS-I e KS-N | Médio / visibilidade financeira | Conciliação por provedor/moeda; nunca somar moedas sem conversão explícita. |
| P2-07 | P2 | KS-F | Adapter Git concreto ausente; desenhar adapter read-only primeiro e operações isoladas depois. | `ks-f/**`, GitHub adapter | STINGER approval; KS-S/V | Alto / versionamento consistente | Testes em branch isolada; sem operação real até aprovação. |
| P2-08 | P2 | KS-DB | Driver operacional ausente; implementar somente camada read-only isolada e testes adversariais. | módulo KS-DB (localização a confirmar), drivers e migrations | P0-02, KS-S/V | Crítico / dados protegidos | Driver isolado e rollback demonstrado; segue development-only sem autorização. |
| P2-09 | P2 | KS-3D | Sem editor/renderer/pipeline; definir formatos e fluxo mínimo antes de ampliar. | `ks-3d/**`, assets e testes | KS-BT | Médio / criação 3D útil | Importar, editar, exportar e validar asset real. |
| P2-10 | P2 | KSI | Modos não seguem decisão Gemini/OpenAI/ambos; alinhar roteamento e testes. | UI mode, provider router, Edge Function, testes | Credenciais de provedores | Médio / comportamento previsível | Conversar=Gemini; Analisar=OpenAI; Criar=ambos, com fallback explicitado. |
| P2-11 | P2 | KS-S / STINGER | Booleanos do cliente não bastam para todas ações críticas; aplicar grants server-issued por ação/escopo. | Edge Function, approvals, migrations, testes | P1-05 | Alto / autorização forte | Tokens de uso único, escopados e revogáveis. |
| P2-12 | P2 | KS-N | Tavily/Browserless sem teste no modal; implementar testes seguros e sanitizados. | UI integrations, Edge Function, testes | Credenciais configuradas | Baixo-médio / diagnóstico completo | Sucesso/falha sem expor tokens. |
| P2-13 | P2 | KS-BT | CI de molde-master inconclusivo; diagnóstico separado do escopo principal. | workflows de molde-master | Acesso repo/CI | Médio / qualidade do produto adjacente | CI reproduzível; não confundir com metas dos 13 componentes. |
| P2-14 | P2 | KSI | Revogação duplicada entre PRs #46/#47; manter um único contrato. | credential revoke UI/Edge/tests | Revisão do grafo de PRs | Médio / evita conflito de integração | Um endpoint, um contrato e um conjunto de testes. |
| P2-15 | P2 | KSI / KS-V | Histórico limitado e memória persistente sem uso; definir modelo e retenção. | sessions, local storage, Supabase, `stinger_project_memory` | RLS e consentimento | Médio / continuidade por projeto | Recuperação consistente, limites documentados e RLS testada. |
| P2-16 | P2 | KS-N / KS-T | OpenAI Developers não conecta; diagnosticar OAuth/redirect e avaliar plugins externos. | integração OAuth, callback, catálogo | Credenciais e fornecedor | Médio / conectividade | Relatório com causa reproduzida; nenhuma incorporação sem aprovação. |
| P3-01 | P3 | KSI | Modularizar rota principal (~1.483 linhas) sem redesign. | rota principal e componentes | Contratos estáveis | Médio / manutenção | Separação por domínio com testes e UI inalterada. |
| P3-02 | P3 | KSI | Mapa visual confunde provedores e componentes; separar as duas representações. | dashboard/nodes | Catálogo oficial | Baixo / clareza | Todos 13 componentes representados corretamente. |
| P3-03 | P3 | KSI / KS-N | Status de plugins não reflete vault/env sem expor segredos. | plugins, integrations API | P2-12 | Baixo / diagnóstico | Estado consistente e sem valores secretos. |
| P3-04 | P3 | Todos | Atualizar documentação e matriz de dependências a cada contrato. | docs/** | Execução contínua | Baixo / rastreabilidade | Docs e testes acompanham mudanças. |
| P4-01 | P4 | KS-C / KSI | Warnings de bundle/chunk e dependências deprecated. | Vite config, manifests | P1/P2 estáveis | Baixo / qualidade | Sem regressão e sem upgrades desnecessários. |
| P4-02 | P4 | KSI | Melhorar mensagens/observabilidade de operações não críticas. | UI, event logs | P2-04 | Baixo / UX | Mensagens sanitizadas e rastreáveis. |
| P5-01 | P5 | KS-T | Pesquisa contínua de tecnologias e plugins. | KS-T, KS-N | Aprovação humana | Variável / expansão | Fontes rastreáveis; integração só após aprovação. |
| P5-02 | P5 | KS-3D | Pipeline 3D avançado/multimídia. | KS-3D | P2-09 | Médio / expansão | Fluxo de asset validado. |
| P5-03 | P5 | KS-I / KS-Ts | Inteligência estratégica e financeira preditiva. | KS-I, KS-Ts | Dados históricos confiáveis | Médio / previsão | Modelos validados, explicáveis e sem alegações sem evidência. |
| P5-04 | P5 | KSI | Vídeo institucional sobre missão de apoiar MEIs. | branding/media | Identidade e roteiro aprovados | Baixo / comunicação | Material revisado pelo proprietário. |

## 2. Sequência por fases e gates

| Fase | Conteúdo | Gate para avançar |
|---|---|---|
| 0 — Diagnóstico | Baseline, inventário, dependências e registro de execução | Evidências e limites documentados |
| 1 — Estrutura | lockfiles, workflows, Windows, nomenclatura, configuração e task-history | CI verde e contratos estáveis |
| 2 — KSI/STINGER | runtime, worker, approvals SHA, escopo de arquivos e integração dos módulos | Retomada/idempotência/autorizações comprovadas |
| 3 — KS-C | intake por SHA, checkout isolado e builds genéricos | Artefato rastreável por SHA |
| 4 — KS-BT | runner isolado, regressão e evidências | Testes repetíveis e isolamento comprovado |
| 5 — KS-S/KS-V | SAST/DAST/SBOM, monitoramento, backup e restore | Gates de segurança e recuperação aprovados |
| 6 — KS-I/KS-T | telemetria, métricas e pesquisa com fontes | Proveniência e aprovação humana |
| 7 — KS-N/KS-DB | adapters, webhooks; driver read-only e hardening SQL | KS-DB permanece development-only |
| 8 — KS-Ts/KS-F | ledger e adapter Git | Sem operações reais não autorizadas |
| 9 — KS-3D | editor/renderer e pipeline | Asset real validado |
| 10 — Validação geral | testes integrados, segurança, builds e metas | Cada componente atinge meta ou tem bloqueio evidenciado |
| 11 — Intervenção do proprietário | hardware, certificados, visibilidade, credenciais faltantes, deploy/merge | Aprovação explícita |

A ordem foi ajustada: gates de segurança, runtime e SHA precedem integração ampla; KS-DB/KS-F só recebem drivers/adapters em sandbox e seguem bloqueados para uso real. KS-3D permanece depois das dependências de build/teste.

## 3. Registro de execução — checkpoint inicial

| ID | Componente | Prioridade | Status | Alterações | Testes | Resultado | Evidência | Pendência |
|---|---|---|---|---|---|---|---|---|
| EXEC-00 | KSI | P1 | Validado | Criada esta branch e este plano/registro | Verificação de branch e leitura da baseline #46 | Planejamento versionado; nenhum código de runtime alterado | Base SHA `20a0964f5119921ce6ffb4426ffb2dfe630725c9`; PR #46 | Iniciar correções técnicas independentes |

**Estados permitidos:** Não iniciado; Em análise; Em desenvolvimento; Em correção; Em testes; Validado; Bloqueado por dependência externa.

## 4. Bloqueios do proprietário (não transferir tarefas autônomas)

- Decidir se o repositório público deve ser privado.
- Autorizar deploy Edge/Supabase depois de contrato e testes.
- Fornecer credenciais externas ausentes, se forem necessárias.
- Aprovar tecnologias externas pesquisadas pelo KS-T.
- Disponibilizar hardware físico para testes e certificados de assinatura.
- Aprovar merges/release/alterações de produção.
- Dar acesso ao repositório `pdv-loja-paqueta`, caso faça parte do escopo.

Correções internas, testes automatizados, documentação, refatorações reversíveis e desenvolvimento em branches isoladas continuam sob execução autônoma.


## 5. Checkpoint de execução — revisão CI e correções adicionais

| ID | Componente | Prioridade | Status | Alterações | Testes | Resultado | Evidência | Pendência |
|---|---|---|---|---|---|---|---|---|
| EXEC-01 | KS-DB | P0 | Validado no CI | Gramática SQL restrita e validação de parâmetros/placeholders | Casos válidos dos quatro builders e payloads adversariais | 378 testes da suíte passaram no SHA `802aece02a7372a57b4949aad228a50afcb4cc4a` | [CI 48874572002](https://github.com/layonelhayes-dot/comando-master/actions/runs/48874572002) | Driver real permanece bloqueado; testes de banco real não fazem parte do escopo |
| EXEC-02 | KSI/STINGER | P1 | Validado no CI | Runtime central, permissões por operação, aprovação vinculada ao SHA e histórico de leitura sem mutação | Runtime, política de aprovação, contratos de tarefa e type-check Deno | Testes e type-check passaram no SHA acima | CI 48874572002 | Worker durável ainda não foi provisionado nem conectado ao handler |
| EXEC-03 | KS-C | P1 | Validado no CI | Build Android debug, AAB debug, ícone e Activity de entrada | Compilação e verificação do APK | Build concluído; pacote/Activity/ícones encontrados | [Android CI 48874572176](https://github.com/layonelhayes-dot/comando-master/actions/runs/48874572176) | Hardware e assinatura release pendentes |
| EXEC-04 | KS-BT | P2 | Validado como contrato | Plano isolado por SHA e validação de resultado | Testes do planner e validação de resultados | Testes aprovados | CI 48874572002 | Não existe executor sandbox real |
| EXEC-05 | KS-3D | P2 | Validado no CI | Transformações, composição, bounds e winding | Testes geométricos | Testes aprovados | CI 48874572002 | Editor/renderer/importadores pendentes |
| EXEC-06 | KS-T | P2 | Validado no CI | Confiança conservadora para referências não verificadas | Testes de avaliação e ranking | Testes aprovados | CI 48874572002 | Pesquisa externa rastreável pendente |
| EXEC-07 | KS-V | P2 | Validado no CI | Manifesto assinado ECDSA e preflight de restauração | Testes de assinatura, adulteração e chave confiável | Testes aprovados | CI 48874572002 | Backup/restore real e gestão de chaves pendentes |
| EXEC-08 | KS-I | P2 | Parcial | Migration e instrumentação inicial de eventos STINGER | Type-check e testes de integração local | Código compilado; migration não aplicada | CI 48874572002 | Aplicação e validação de migration exigem autorização externa |
| EXEC-09 | KS-N | P2 | Em validação | Validador de IP fixado endurecido para entrada malformada; testes de mismatch de IP, DNS privado e null | Novo teste unitário adicionado | Aguardando CI do SHA `afd440f9706177650de1d41fcaa7e46b3d650705` | [PR #51](https://github.com/layonelhayes-dot/comando-master/pull/51) | Adapter de transporte com socket pinning continua pendente |
| EXEC-10 | KSI | P3 | Validado documentalmente | Relatório final atualizado com evidências e limitações verificadas | Revisão dos logs dos workflows | Contagens confirmadas: 56 arquivos / 378 testes; 18 testes Deno; Android debug compilado | CI 48874572002 e 48874572176 | Atualizar SHA e status após o próximo CI |
 
### Evidência de CI no SHA `802aece02a7372a57b4949aad228a50afcb4cc4a`

- 56 arquivos de teste aprovados.
- 378 testes aprovados.
- 18 testes Deno de processamento de arquivos aprovados.
- Type-check da Edge Function STINGER aprovado.
- Build web aprovado.
- Template Android KS-C compilado.
- APK e AAB debug gerados; metadados do APK verificados.
- npm audit do app principal: zero vulnerabilidades.
- Dependência `node-tar` com advisory high restrita à ferramenta de build Capacitor; runtime auditado separadamente sem vulnerabilidades.

### Correção adicional após o checkpoint

- `src/lib/specialists/ks-n.ts`: o validador de destino fixado agora rejeita entrada nula/não-objeto sem lançar exceção.
- `src/test/ks-n.test.ts`: adicionados testes para socket fora da resposta DNS validada, resposta DNS com IP privado e entrada nula.
- O novo CI ainda precisa terminar antes de marcar EXEC-09 como Validado.



## 6. Inspeção externa somente leitura — Supabase

Projeto consultado: `yhesbpspjprmeuehxwyp` (ACTIVE_HEALTHY, PostgreSQL 17.12).

- Edge Functions ativas: `command-center` v160 e `ksi-access` v64.
- Histórico remoto de migrations termina em `20261210005235`.
- Migrations desta branch `202612110001`, `202612110002` e `202612110003` não foram aplicadas.
- Schema remoto confirma ausência de `ksi_operation_approvals.head_sha`, `stinger_tasks.lease_token` e da tabela `ksi_operational_events`.
- A função `command-center` não pôde ser baixada pelo conector para diff linha a linha; o serviço retornou erro interno de recuperação de bundle.
- Cinco tabelas server-only têm RLS ativo, sem policies, e ACL restrita a `postgres` e `service_role`; advisor INFO é consistente com esse desenho.
- Advisor reporta Leaked Password Protection Disabled. Nenhuma configuração Auth foi alterada.

**Bloqueio externo:** aplicar migrations ou mudar Auth é uma alteração remota de produção e requer aprovação do proprietário. Não executar sem autorização.



## EXEC-11 — STINGER durable worker integration

| ID | Componente | Prioridade | Status | Implementado | Validação | Bloqueio |
|---|---|---|---|---|---|---|
| EXEC-11 | STINGER / KSI | P1 | Código integrado; ativação externa pendente | Worker Node sem dependências, polling PostgREST, claim RPC, endpoint interno com segredo, lease heartbeat, finalização fenced, enqueue opt-in, task-status e polling do cliente | SHA `7929f9cead4604f54557528cc8c980368c778885`: Deno check success; 56 arquivos / 386 testes Vitest; 3 testes Node do worker; lint, specialist type-check, KS-C native tests e web build success | Aplicar migrations 001–003, deploy da Edge Function, configurar segredo nos dois serviços e provisionar Render worker; async flag fica off até então |

**Nota de segurança:** o caminho síncrono atual permanece ativo por padrão. A mudança para fila só acontece quando `STINGER_ASYNC_WORKER_ENABLED=true`; portanto, não há mudança de comportamento de produção até a ativação explícita pelo proprietário. A execução incerta não é repetida automaticamente.
