# STINGER — execução persistente e histórico por repositório

## Objetivo

Permitir que o STINGER continue processando tarefas depois que a KSI for fechada. A KSI é a interface de interação e acompanhamento; o worker é um processo independente. O ambiente do repositório principal é compartilhado por KSI, STINGER e KS-C, sem criar chats separados para esses componentes.

## Arquitetura

`KSI` → `command-center` → `stinger_tasks` (Supabase) → `STINGER Background Worker` → `command-center/worker-execute` → GitHub e provedores de IA.

O worker consulta uma RPC global de reserva atômica, `ksi_claim_next_stinger_task`, que usa `FOR UPDATE SKIP LOCKED`. A seleção não depende mais de enumerar uma página limitada de 250 usuários. O worker mantém lease, heartbeat, backoff de transporte e encerramento gracioso.

## Isolamento e conversas

- Cada tarefa, memória e chat pertence a um `user_id` e a um identificador `owner/repository`.
- Existe um único chat por usuário e repositório; KSI, STINGER e KS-C compartilham o mesmo histórico nesse repositório.
- Chats de outros repositórios permanecem separados.
- `ksi_project_chats` armazena a conversa do repositório e `ksi_project_chat_messages` armazena mensagens ordenadas por ordinal.
- As tabelas possuem RLS, políticas por operação e restrição a membros KSI aprovados.
- A KSI carrega o histórico remoto paginado e grava mensagens em lotes idempotentes.
- Na reconciliação offline, um transcript que seja um trecho contíguo mais antigo de outro é descartado em favor do mais completo; caudas locais com sobreposição comprovada são anexadas sem duplicação.
- Quando os históricos realmente divergem e não há sequência comum comprovável, a cópia local é preservada com um marcador explícito `KSI — CONFLITO DE SINCRONIZAÇÃO`, em vez de ser descartada silenciosamente.
- Limitação ainda pendente: a gravação remota por ordinais ainda não possui compare-and-swap/versionamento transacional para concorrência entre dispositivos e processos; o fechamento desse problema exige função/transação de banco via fluxo de schema gerenciado pelo Lovable.
- O snapshot local continua sendo fallback offline: até 50 sessões arquivadas, 60 mensagens por sessão e limite total de 1 MB. O banco é a fonte durável do histórico completo.

## Painel de tarefas da KSI

- A tela de tarefas lista até 100 registros recentes do repositório selecionado.
- Atualiza a lista a cada 15 segundos enquanto o painel está aberto.
- Permite cancelar tarefas ainda ativas; a transição encerra o lease para que worker/executor detectem a perda de propriedade.
- Permite recolocar uma tarefa com falha na fila, preservando os checkpoints para retomada segura quando disponíveis.
- Exibe etapa, tentativas, erro sanitizado e link da Pull Request quando houver.


## Worker

Código: `workers/stinger-worker`

Variáveis obrigatórias no serviço privado:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — exclusivamente no ambiente privado do worker.
- `STINGER_WORKER_SECRET` — segredo compartilhado com a Edge Function; nunca expor no cliente.
- `STINGER_WORKER_POLL_INTERVAL_MS` — intervalo opcional, padrão 5000 ms.

O worker não expõe uma API pública. Ele inicia conexões de saída para Supabase e para a Edge Function.

## Migrations necessárias

Aplicar e validar em ambiente de desenvolvimento, antes de qualquer produção, as migrations na ordem:

1. `202612050006_stinger_durable_tasks_and_memory.sql` — tarefas duráveis e memória técnica.
2. `202612060001_harden_ksi_database_privileges_and_rls.sql` — endurecimento de privilégios e políticas.
3. `202612060002_stinger_retry_backoff.sql` — agendamento e retry.
4. `202612060003_stinger_global_queue_claim.sql` — reserva global e índice de leases expirados.
5. `202612060004_ksi_repository_chat_history.sql` — conversas e mensagens persistentes por repositório.

A presença dos arquivos no GitHub não significa que estejam aplicados no Supabase. O projeto ativo ainda precisa de validação de schema, advisors e testes RLS antes da aplicação.

## Checkpoints de execução

A Edge Function persiste a etapa e metadados sanitizados no registro da tarefa, incluindo:

- `repository_inspected`
- `files_loaded`
- `files_validated`
- `publishing_commit`
- `commit_created`
- `opening_pull_request`

Os checkpoints incluem branch-base, SHA e caminhos selecionados/alterados, respeitando o limite de 32 KB e sem armazenar credenciais. A KSI exibe a etapa atual durante o acompanhamento.

**Retomada parcial implementada na PR #12:** quando um checkpoint válido registra `commit_created` ou `opening_pull_request`, a nova tentativa valida o commit imutável, confirma que seu parent corresponde à mesma branch-base e retoma a publicação/reconciliação da branch e da PR sem repetir leitura e geração de arquivos. Se a branch-base avançou ou a branch determinística não corresponde ao SHA salvo, a retomada é bloqueada para evitar publicar código obsoleto.

**Limitação ainda existente:** antes do checkpoint `commit_created`, a execução ainda pode repetir análise, leitura, planejamento, geração e validação após interrupção. A chamada de engenharia continua sendo uma única chamada `worker-execute` para a Edge Function. Portanto, esta melhoria não equivale a retomada granular completa nem a execução ilimitada.

## Limite operacional conhecido

O worker persistente delega a execução de engenharia à Edge Function `command-center/worker-execute`. Portanto, o polling é independente da KSI, mas uma execução individual ainda depende dos limites de duração do executor Edge.

### Evolução necessária para autonomia de longa duração

1. Separar análise, planejamento, geração, validação e publicação em etapas executáveis independentes.
2. Persistir artefatos intermediários ou referências imutáveis e retomar da última etapa concluída.
3. Executar cada etapa pelo worker ou por jobs curtos, sem manter uma única requisição Edge aberta durante todo o processo.
4. Implementar fencing de lease e idempotência em cada efeito externo.
5. Testar reinício em cada etapa, falha de rede, concorrência e tentativa antiga.
6. Validar operação com KSI completamente fechada e o worker hospedado.

## Segurança e efeitos externos

- A chave privilegiada fica exclusivamente no worker/servidor.
- O endpoint interno exige `STINGER_WORKER_SECRET`.
- Cada execução é vinculada ao usuário, tarefa, tentativa e lease.
- Antes de publicar, o backend verifica novamente a posse da tarefa.
- As alterações são publicadas em branch isolada e Pull Request; não há merge automático.
- Não alterar `main`, não mesclar PRs e não fazer deploy de produção sem autorização explícita.

## Estado operacional desta branch

Implementado no código:
- Consumidor de fila global com reserva atômica.
- Retry de transporte e backoff.
- Checkpoints de etapa e exibição de progresso.
- Histórico remoto por repositório e reconciliação offline.
- Memória automática resumida após conclusão de tarefas.
- Escopo de engenharia ampliado com raízes de escrita controladas e validação de arquivos.
- Seleção da branch padrão atual do repositório, sem depender da antiga `android/local-native-app`.

Ainda não operacional:
- Migrations novas não aplicadas no Supabase ativo.
- Worker não provisionado na Render.
- Secrets privados não configurados.
- Testes reais de concorrência/reinício ainda pendentes.
- Retomada após criação do commit implementada no código da PR #12, ainda aguardando CI e validação operacional.
- Retomada granular das etapas anteriores à criação do commit ainda pendente.
- Nenhum deploy, merge ou alteração de `main` foi realizado.

A conclusão exige evidência de CI, testes de banco/RLS, worker ativo, execução com KSI fechada e recuperação após reinício.

