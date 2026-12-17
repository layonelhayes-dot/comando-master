# STINGER — auditoria da etapa 6.6 (2026-12-17)

## Resultado executivo

**Implementação de software da etapa 6.6: concluída na branch de trabalho. Homologação operacional com execução real do KS-BT: bloqueada por infraestrutura ainda não provisionada.**

A integração coordena KSI Programmer → KSI Test Engineer, vincula ambos à mesma tarefa, proprietário, repositório e SHA imutável, valida as propostas antes da geração do patch pelo STINGER e registra o plano de testes. O plano agora gera um envelope de encaminhamento KS-BT com digest SHA-256 determinístico, persistido no checkpoint da tarefa.

O envelope permanece explicitamente `prepared_not_enqueued`. Não há fila KS-BT persistente, worker dedicado, armazenamento de artefatos ou verificador criptográfico de produção neste ambiente. Portanto, nenhum teste real foi atribuído ao KS-BT ou declarado executado.

## Escopo auditado

- `supabase/functions/command-center/index.ts`: feature gates duplos, preflight de motores e memória, coordenação, persistência de checkpoint e evidência final.
- `native-agent-orchestration.ts` e testes: ordem Programmer → Test Engineer, identidade imutável, validação de propostas e envelope KS-BT.
- `native-intelligence.ts`, `native-intelligence-engines.ts` e testes: permissões, fallback, contexto, leitura de arquivos e separação entre plano e execução.
- `agent-memory.ts`, migração e testes: isolamento por agente/usuário/projeto, limites e bloqueio de conteúdo sensível.
- `programmer-tools.ts` e testes: leitura GitHub somente leitura, SHA de blob, caminhos permitidos e propostas sem escrita.
- `test-engineer-tools.ts` e testes: plano estruturado, validação de resultado, correspondência exata de SHA e exigência de verificador confiável.
- `task-orchestration.ts` e testes: sanitização de checkpoint, limites de payload, escopo de aprovação e comportamento não retomável após convocação dos agentes.
- Contratos KS-BT em `src/lib/specialists/ks-bt-jobs.ts` e `ks-bt-runner.ts`.
- Sandbox KS-BT: runner, workspace, normalização de relatórios, testes e documentação.
- Workflows de CI e documentação da arquitetura/integração.

## Correções e reforços realizados

1. Criado `prepareKsBtPlanDispatch`, que valida novamente o plano e cria um envelope vinculado a taskId, userId, repositório e SHA.
2. O digest SHA-256 é determinístico para o mesmo payload e muda quando o plano muda.
3. O envelope registra `prepared_not_enqueued`, `KS_BT_DURABLE_QUEUE_NOT_PROVISIONED` e `not_started`. Isso impede que o STINGER ou o Test Engineer apresentem o plano como execução.
4. O STINGER persiste a identidade e o digest do handoff junto à evidência de agentes no checkpoint.
5. Checkpoints após convocação de agentes continuam `resumeSafe=false`; interrupções não provocam replay automático das chamadas de modelo.
6. Adicionados testes de identidade, digest, interrupção do Test Engineer e persistência não retomável.
7. Documentada a fronteira entre o agente KSI Test Engineer e o componente independente KS-BT.

## Evidências automatizadas

Validação associada ao commit de código `76c3b8edcf14da938fd4f2f39d86de9ba4da1aeb`:

- KSI Native Intelligence / coordenação STINGER: 36 testes aprovados.
- Memória persistente: 4 testes aprovados.
- Ferramentas do Programmer: 6 testes aprovados.
- Contratos do Test Engineer: 8 testes aprovados.
- Adaptadores de motores: 5 testes aprovados.
- Aplicação web: 81 arquivos de teste e 666 testes aprovados.
- Lint STINGER, auditoria de dependências, testes do worker STINGER, contratos do sandbox KS-BT, testes Python do KS-C e build web: aprovados.
- Type-check completo da Edge Function Command Center: aprovado.
- Varredura Gitleaks do histórico: aprovada.

Runs observados:
- KSI pull request validation: run `49971837580`, jobs web e Edge Function aprovados.
- KSI Security Scan: run `49971837596`, aprovado.
- KSI Security Scan do HEAD documental mais recente: run `49971860659`, aprovado.
- A compilação isolada do template Android KS-C concluiu com sucesso no run `49971837580`.
- A geração do APK/AAB KSI permaneceu em andamento na última consulta, no run `49971837557`; esse workflow é complementar e não é evidência de execução do KS-BT.
- O workflow de empacotamento multiplataforma foi cancelado pela concorrência de execuções. Não foi contado como aprovado.

## Auditoria de segurança e recuperação

- Os agentes só são convocados quando ambos os gates `STINGER_NATIVE_AGENTS_ENABLED=true` e `STINGER_NATIVE_AGENTS_COST_APPROVED=true` estão ativos.
- Nenhuma chamada real/paga de GPT ou Nemotron foi executada nesta implementação.
- Nenhum agente escreve diretamente no GitHub; propostas do Programmer passam pelos validadores existentes do STINGER.
- A evidência de execução KS-BT continua exigindo verificação criptográfica confiável. Resumos de console não são aceitos como prova.
- Perda de lease ou interrupção após o início da operação exige reconciliação; não há repetição automática de uma execução incerta.
- O handoff preparado é vinculado ao SHA exato e não pode ser reaproveitado para outra revisão.

## Pendências externas, não mascaradas como conclusão

1. Criar/aplicar em ambiente autorizado a persistência durável da fila KS-BT.
2. Provisionar worker dedicado e imagens imutáveis com dependências offline.
3. Provisionar armazenamento de artefatos com integridade e retenção.
4. Implementar e validar o verificador criptográfico de manifestos de evidência.
5. Executar homologação end-to-end em repositório de teste e comprovar recuperação/limpeza do worker.
6. Autorizar separadamente qualquer ativação de motores que possa gerar custo e qualquer publicação/alteração de produção.

Esses itens pertencem à implementação operacional do componente KS-BT e à homologação controlada. Não foram simulados nem substituídos por respostas de teste.

## Integridade da entrega

- Branch: `ksi/master-reconstruction-2026-12-13`.
- PR #62 permanece aberta e draft.
- `main` não foi alterada.
- Nenhum merge, deploy, alteração de secrets, provisionamento de worker ou migração no Supabase principal foi realizado.
- A revisão foi conduzida no contexto implementador; não havia revisor independente/subagente disponível. A CI fornece validação automatizada, mas não substitui uma revisão humana independente nem teste físico do worker.

## Veredito

A etapa 6.6 está implementada no código e validada pelos testes automatizados disponíveis. O fluxo nativo está integrado ao STINGER e o plano do Test Engineer possui um contrato de handoff persistido para o KS-BT.

**A etapa não deve ser descrita como operacional de ponta a ponta enquanto a fila, o worker e o verificador confiável do KS-BT não forem provisionados e homologados.**

## Aditamento de auditoria — proteção contra fallback duplicado (2026-12-17)

### Achado e correção

A revisão posterior identificou que o ciclo de fallback do KNIA tentava o motor seguinte após qualquer erro do motor primário. Em timeouts, perda de conexão ou falha de servidor, a primeira solicitação poderia já ter sido processada pelo provedor, mesmo sem resposta recebida. Tentar outro motor nesse cenário poderia duplicar consumo/custo.

Foi introduzido o contrato `ProviderOutcomeUncertainError`:
- perda de transporte ou timeout após envio: interrompe a cadeia de fallback;
- HTTP 408, 409, 425 e respostas 5xx: interrompe a cadeia de fallback;
- resposta 2xx vazia, ilegível ou com stream interrompido: interrompe a cadeia de fallback;
- rejeições explícitas não ambíguas continuam podendo usar o motor alternativo;
- a falha é devolvida ao STINGER, sem repetir silenciosamente a chamada.

### Evidência RED → GREEN

- Commit de teste RED: `41a468b2548714b55fbf682895912f5dcb97bb5f`.
- CI RED: run `49972971696`, 36 testes passaram e o novo teste falhou, reproduzindo o fallback indevido.
- Commit de correção GREEN: `5b9213cead0dd0747b3f2728e22e3f6de9601a28`.
- CI GREEN: run `49973063391`, concluído com sucesso.
- Testes da arquitetura nativa: 37 passaram, 0 falharam.
- Coordenação de agentes: 10 passaram, 0 falharam.
- Contratos do Test Engineer: 8 passaram, 0 falharam.
- Memória persistente: 4 passaram, 0 falharam.
- Ferramentas do Programmer: 6 passaram, 0 falharam.
- Adaptadores OpenAI/Nemotron: 6 passaram, 0 falharam.
- Web: 81 arquivos de teste e 666 testes aprovados; lint, auditoria de dependências e build de produção aprovados.
- Contratos do worker STINGER, sandbox KS-BT e especificações KS-C também passaram.
- Type-check completo da Edge Function Command Center aprovado.

### Validação de banco e segurança

- Run isolado Supabase `49973063494`: sucesso. O stack descartável iniciou, todas as migrações foram reaplicadas do zero, schema/RLS/grants/RPCs foram verificados, a persistência e retenção de memória foram exercitadas e os contratos do worker passaram. O ambiente descartável foi encerrado com sucesso.
- Security scan `49973063371`: sucesso, incluindo varredura do histórico Git.
- A correção não adicionou migrações nem alterou o banco Supabase principal.

### Limites que permanecem

- Nenhuma chamada real a OpenAI ou Nemotron foi realizada; os testes dos adaptadores usam respostas controladas. Os dois feature gates de ativação/custo permanecem desativados.
- Nenhuma Edge Function foi publicada e nenhum worker foi provisionado/ativado.
- O KS-BT continua sem fila persistente, worker dedicado, armazenamento de artefatos e verificador de assinatura em produção. O handoff segue `prepared_not_enqueued`, sem alegação de teste executado.
- A homologação operacional ponta a ponta continua condicionada à infraestrutura KS-BT e às autorizações externas específicas.
- PR #62 permanece aberta, draft e não mesclada. A branch principal `main` permanece intocada.
