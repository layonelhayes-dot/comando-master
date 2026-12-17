# STINGER — resiliência, idempotência e recuperação (fase 3)

**Data:** 15/12/2026  
**Branch:** `ksi/master-reconstruction-2026-12-13`  
**PR:** #62, draft e não mesclada.

## Alterações

1. **Idempotência de execução:** antes de consumir novamente uma aprovação, a Edge Function procura a tarefa persistida pela chave `(user_id, project, idempotency_key)`. Só reconhece replay se aprovação, digest do pedido/contexto, branch e SHA coincidirem. Uma aprovação nunca cria uma segunda tarefa.
2. **Corrida entre requisições:** se duas chamadas concorrentes disputarem a mesma aprovação, a atualização condicional de `consumed_at` permite apenas uma vencedora. A perdedora consulta a tarefa já criada e devolve seu identificador quando o escopo coincide.
3. **Publicação idempotente:** a branch gerada pelo STINGER agora é determinística por tarefa (`ksi/stinger-<task-id>`). Se a criação da branch perder a resposta, o executor consulta a ref e só continua quando o SHA corresponde ao commit esperado. PR existente e aberta com o mesmo SHA é reutilizada; PR fechada não é reaberta nem duplicada automaticamente.
4. **Concorrência de workers:** mantida a reivindicação atômica por `FOR UPDATE SKIP LOCKED`, token de lease exclusivo e verificações de usuário/tarefa/token em heartbeat, checkpoint e finalização. Worker antigo não consegue atualizar o estado depois que perdeu a lease.
5. **Expiração e recuperação:** tarefas `running` com lease expirada são marcadas como resultado incerto e exigem revisão. Não são recolocadas automaticamente na fila. Checkpoints atuais permanecem `resumeSafe=false`, então não há retomada automática de operações externas parcialmente concluídas.
6. **Cancelamento seguro:** foi adicionada a ação `task-cancel`. Ela cancela atomicamente apenas tarefas `queued`, `retry_wait` ou `checkpointed` que ainda não possuem lease. Se a reivindicação do worker vencer a corrida, o cancelamento é recusado. Tarefas em execução não são interrompidas à força: podem já estar realizando efeitos externos no GitHub.

## Testes adicionados

- Geração de branch determinística e validação de UUID.
- Replay idempotente aceito apenas com correspondência integral do escopo aprovado.
- Rejeição de replay com SHA, digest ou aprovação diferentes.
- Regras de cancelamento para estados pendentes e tarefas já reivindicadas.

## Limites operacionais

- Nenhum worker foi provisionado ou ativado.
- Nenhuma Edge Function foi publicada.
- Nenhuma migração adicional foi aplicada ao Supabase.
- Nenhuma tarefa real foi executada.
- Nenhuma PR foi mesclada e a branch principal não foi alterada.

## Comportamento deliberadamente conservador

Não existe retomada automática após início de execução externa. Se o processo perder a lease ou a resposta de uma operação GitHub, o estado exige reconciliação. A branch estável e a consulta de PR reduzem duplicações quando a publicação é repetida, mas não transformam um resultado externo incerto em sucesso presumido.

**Resultado:** os caminhos de repetição, concorrência, expiração e cancelamento pré-execução receberam proteções de código e testes. A validação automatizada da PR #62 e a homologação operacional continuam sendo gates separados.

## Validação de CI e estado final

No commit intermediário `c72cc270e72fee04607aa9d9dac6170d66991914`, a CI reportou:
- Type-check da Edge Function STINGER: aprovado.
- Testes web e build de produção: aprovados.
- Varredura de segredos no histórico: aprovada.
- Compilação Android isolada e geração de APK foram canceladas durante a execução, sem conclusão funcional.

Depois desse run, foram extraídos os validadores de replay concluído para funções puras e adicionados testes unitários correspondentes. O HEAD final da PR é posterior a esse run e não possui execução de CI associada disponível nesta consulta. Portanto, os resultados acima são evidência da versão imediatamente anterior, não uma declaração de CI verde no HEAD final.

**Gate de homologação:** continua pendente o teste implantado de uma tarefa controlada, publicação da Edge Function e ativação do worker. Nenhuma dessas ações foi executada.
